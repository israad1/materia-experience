import * as THREE from 'three';

/**
 * Stable-fluids solver (Stam 1999) on the GPU, written for this project.
 * Per step: curl → vorticity confinement → divergence → Jacobi pressure
 * solve → gradient subtraction (projection) → semi-Lagrangian advection of
 * velocity and dye. Boundaries are no-slip via clamped texture reads.
 *
 * The display pass treats dye density as a height field: its gradient gives
 * a surface normal used for refraction (with per-channel dispersion) of a
 * typography texture, Fresnel reflection of a studio strip light, specular
 * highlights and a Laplacian-based caustic approximation.
 */

const baseVert = /* glsl */ `
varying vec2 vUv;
varying vec2 vL; varying vec2 vR; varying vec2 vT; varying vec2 vB;
uniform vec2 texel;
void main() {
  vUv = uv;
  vL = uv - vec2(texel.x, 0.0); vR = uv + vec2(texel.x, 0.0);
  vT = uv + vec2(0.0, texel.y); vB = uv - vec2(0.0, texel.y);
  gl_Position = vec4(position.xy, 0.0, 1.0);
}`;

const splatFrag = /* glsl */ `
varying vec2 vUv;
uniform sampler2D uTarget;
uniform float aspect;
uniform vec3 color;
uniform vec2 point;
uniform float radius;
void main() {
  vec2 p = vUv - point;
  p.x *= aspect;
  vec3 s = exp(-dot(p, p) / radius) * color;
  gl_FragColor = vec4(texture2D(uTarget, vUv).xyz + s, 1.0);
}`;

const advectFrag = /* glsl */ `
varying vec2 vUv;
uniform sampler2D uVelocity;
uniform sampler2D uSource;
uniform vec2 texel;
uniform float dt;
uniform float dissipation;
void main() {
  vec2 coord = vUv - dt * texture2D(uVelocity, vUv).xy * texel;
  gl_FragColor = texture2D(uSource, coord) / (1.0 + dissipation * dt);
}`;

const divergenceFrag = /* glsl */ `
varying vec2 vUv; varying vec2 vL; varying vec2 vR; varying vec2 vT; varying vec2 vB;
uniform sampler2D uVelocity;
void main() {
  float L = texture2D(uVelocity, vL).x; float R = texture2D(uVelocity, vR).x;
  float T = texture2D(uVelocity, vT).y; float B = texture2D(uVelocity, vB).y;
  vec2 C = texture2D(uVelocity, vUv).xy;
  if (vL.x < 0.0) L = -C.x; if (vR.x > 1.0) R = -C.x;
  if (vT.y > 1.0) T = -C.y; if (vB.y < 0.0) B = -C.y;
  gl_FragColor = vec4(0.5 * (R - L + T - B), 0.0, 0.0, 1.0);
}`;

const curlFrag = /* glsl */ `
varying vec2 vUv; varying vec2 vL; varying vec2 vR; varying vec2 vT; varying vec2 vB;
uniform sampler2D uVelocity;
void main() {
  float L = texture2D(uVelocity, vL).y; float R = texture2D(uVelocity, vR).y;
  float T = texture2D(uVelocity, vT).x; float B = texture2D(uVelocity, vB).x;
  gl_FragColor = vec4(0.5 * (R - L - T + B), 0.0, 0.0, 1.0);
}`;

const vorticityFrag = /* glsl */ `
varying vec2 vUv; varying vec2 vL; varying vec2 vR; varying vec2 vT; varying vec2 vB;
uniform sampler2D uVelocity;
uniform sampler2D uCurl;
uniform float curl;
uniform float dt;
void main() {
  float L = texture2D(uCurl, vL).x; float R = texture2D(uCurl, vR).x;
  float T = texture2D(uCurl, vT).x; float B = texture2D(uCurl, vB).x;
  float C = texture2D(uCurl, vUv).x;
  vec2 force = 0.5 * vec2(abs(T) - abs(B), abs(R) - abs(L));
  force /= length(force) + 0.0001;
  force *= curl * C;
  force.y *= -1.0;
  vec2 v = texture2D(uVelocity, vUv).xy + force * dt;
  gl_FragColor = vec4(clamp(v, -1000.0, 1000.0), 0.0, 1.0);
}`;

const pressureFrag = /* glsl */ `
varying vec2 vUv; varying vec2 vL; varying vec2 vR; varying vec2 vT; varying vec2 vB;
uniform sampler2D uPressure;
uniform sampler2D uDivergence;
void main() {
  float L = texture2D(uPressure, vL).x; float R = texture2D(uPressure, vR).x;
  float T = texture2D(uPressure, vT).x; float B = texture2D(uPressure, vB).x;
  float div = texture2D(uDivergence, vUv).x;
  gl_FragColor = vec4((L + R + B + T - div) * 0.25, 0.0, 0.0, 1.0);
}`;

const gradientFrag = /* glsl */ `
varying vec2 vUv; varying vec2 vL; varying vec2 vR; varying vec2 vT; varying vec2 vB;
uniform sampler2D uPressure;
uniform sampler2D uVelocity;
void main() {
  float L = texture2D(uPressure, vL).x; float R = texture2D(uPressure, vR).x;
  float T = texture2D(uPressure, vT).x; float B = texture2D(uPressure, vB).x;
  vec2 v = texture2D(uVelocity, vUv).xy - vec2(R - L, T - B);
  gl_FragColor = vec4(v, 0.0, 1.0);
}`;

const clearFrag = /* glsl */ `
varying vec2 vUv;
uniform sampler2D uTexture;
uniform float value;
void main() { gl_FragColor = value * texture2D(uTexture, vUv); }`;

const displayFrag = /* glsl */ `
varying vec2 vUv;
uniform sampler2D uDye;
uniform sampler2D uType;
uniform vec2 dyeTexel;
uniform vec2 uRes;
uniform float uAlpha;
uniform float uTime;
float h(vec2 uv) { return texture2D(uDye, uv).r; }
void main() {
  float c = h(vUv);
  float l = h(vUv - vec2(dyeTexel.x, 0.0)), r = h(vUv + vec2(dyeTexel.x, 0.0));
  float b = h(vUv - vec2(0.0, dyeTexel.y)), t = h(vUv + vec2(0.0, dyeTexel.y));
  vec2 g = vec2(r - l, t - b);
  vec3 n = normalize(vec3(-g * 9.0, 1.0));
  float lap = (l + r + b + t - 4.0 * c);

  // Refract the typography layer through the surface; R, G, B bend by different amounts.
  vec2 off = n.xy * 0.045;
  vec3 type;
  type.r = texture2D(uType, vUv + off * 1.0).r;
  type.g = texture2D(uType, vUv + off * 1.12).g;
  type.b = texture2D(uType, vUv + off * 1.26).b;

  vec3 ink = vec3(0.016, 0.018, 0.022);
  vec3 col = ink + type * 0.92;
  float body = smoothstep(0.04, 0.7, c);

  // Mercury body: reflect a studio strip light along the surface normal.
  float fres = pow(1.0 - n.z, 2.0);
  vec2 aspect = vec2(uRes.x / uRes.y, 1.0);
  vec3 L = normalize(vec3(-0.45, 0.6, 0.65));
  vec3 R = reflect(vec3(0.0, 0.0, -1.0), n);
  float spec = pow(max(dot(R, L), 0.0), 90.0) * 2.2;
  float strip = smoothstep(0.86, 0.98, R.y * 0.6 + R.x * 0.4 + 0.55) * 0.9;
  vec3 metal = mix(vec3(0.42, 0.44, 0.48), vec3(0.88, 0.9, 0.93), fres + strip);
  col = mix(col, metal * (0.55 + 0.45 * type.g) + type * 0.35, body * 0.5);
  col += vec3(1.0, 0.98, 0.95) * spec * smoothstep(0.0, 0.2, c);
  // Caustic approximation: converging curvature focuses light onto the layer below.
  col += vec3(0.85, 0.9, 1.0) * max(-lap, 0.0) * 12.0 * (1.0 - body * 0.5);
  // Thin dispersive rim where the surface slope is steep.
  float slope = length(g) * 18.0;
  col += vec3(1.0, 0.325, 0.12) * smoothstep(0.35, 1.0, slope) * 0.12 * fres;
  col = col / (1.0 + col * 0.12);
  gl_FragColor = vec4(col * uAlpha, uAlpha);
}`;

type DoubleTarget = { read: THREE.WebGLRenderTarget; write: THREE.WebGLRenderTarget; swap(): void };

export class FluidPass {
  private scene = new THREE.Scene();
  private camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private quad: THREE.Mesh;
  private mats: Record<string, THREE.ShaderMaterial> = {};
  private velocity!: DoubleTarget;
  private dye!: DoubleTarget;
  private pressure!: DoubleTarget;
  private divergence!: THREE.WebGLRenderTarget;
  private curl!: THREE.WebGLRenderTarget;
  private simTexel = new THREE.Vector2();
  private dyeTexel = new THREE.Vector2();
  readonly display: THREE.Mesh;
  private typeTex: THREE.CanvasTexture;
  private typeCanvas: HTMLCanvasElement;
  private time = 0;
  private idleClock = 0;
  energy = 0;

  constructor(private renderer: THREE.WebGLRenderer, private simRes: number, private dyeRes: number, private iterations: number) {
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
    this.quad.frustumCulled = false;
    this.scene.add(this.quad);
    const mk = (frag: string, uniforms: Record<string, THREE.IUniform>) =>
      new THREE.ShaderMaterial({ vertexShader: baseVert, fragmentShader: frag, uniforms: { texel: { value: this.simTexel }, ...uniforms }, depthTest: false, depthWrite: false });
    this.mats.splat = mk(splatFrag, { uTarget: { value: null }, aspect: { value: 1 }, color: { value: new THREE.Vector3() }, point: { value: new THREE.Vector2() }, radius: { value: 0.002 } });
    this.mats.advect = mk(advectFrag, { uVelocity: { value: null }, uSource: { value: null }, dt: { value: 0.016 }, dissipation: { value: 0.2 } });
    this.mats.divergence = mk(divergenceFrag, { uVelocity: { value: null } });
    this.mats.curl = mk(curlFrag, { uVelocity: { value: null } });
    this.mats.vorticity = mk(vorticityFrag, { uVelocity: { value: null }, uCurl: { value: null }, curl: { value: 10 }, dt: { value: 0.016 } });
    this.mats.pressure = mk(pressureFrag, { uPressure: { value: null }, uDivergence: { value: null } });
    this.mats.gradient = mk(gradientFrag, { uPressure: { value: null }, uVelocity: { value: null } });
    this.mats.clear = mk(clearFrag, { uTexture: { value: null }, value: { value: 0.8 } });

    this.typeCanvas = document.createElement('canvas');
    this.typeTex = new THREE.CanvasTexture(this.typeCanvas);
    this.typeTex.minFilter = THREE.LinearFilter;
    this.typeTex.generateMipmaps = false;
    this.allocate();

    const displayMat = new THREE.ShaderMaterial({
      vertexShader: baseVert,
      fragmentShader: displayFrag,
      uniforms: {
        texel: { value: this.simTexel },
        uDye: { value: this.dye.read.texture },
        uType: { value: this.typeTex },
        dyeTexel: { value: this.dyeTexel },
        uRes: { value: new THREE.Vector2(1, 1) },
        uAlpha: { value: 1 },
        uTime: { value: 0 },
      },
      transparent: true,
      depthTest: false,
      depthWrite: false,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
    });
    this.display = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), displayMat);
    this.display.frustumCulled = false;
  }

  private target(w: number, h: number, filter: THREE.MagnificationTextureFilter): THREE.WebGLRenderTarget {
    return new THREE.WebGLRenderTarget(w, h, {
      type: THREE.HalfFloatType,
      format: THREE.RGBAFormat,
      minFilter: filter,
      magFilter: filter,
      wrapS: THREE.ClampToEdgeWrapping,
      wrapT: THREE.ClampToEdgeWrapping,
      depthBuffer: false,
      stencilBuffer: false,
    });
  }

  private double(w: number, h: number, filter: THREE.MagnificationTextureFilter): DoubleTarget {
    const d = {
      read: this.target(w, h, filter),
      write: this.target(w, h, filter),
      swap() {
        const t = d.read;
        d.read = d.write;
        d.write = t;
      },
    };
    return d;
  }

  private dims(res: number): [number, number] {
    const aspect = Math.max(0.3, window.innerWidth / Math.max(1, window.innerHeight));
    return aspect >= 1 ? [Math.round(res * aspect), res] : [res, Math.round(res / aspect)];
  }

  private allocate(): void {
    this.disposeTargets();
    const [sw, sh] = this.dims(this.simRes);
    const [dw, dh] = this.dims(this.dyeRes);
    this.simTexel.set(1 / sw, 1 / sh);
    this.dyeTexel.set(1 / dw, 1 / dh);
    this.velocity = this.double(sw, sh, THREE.LinearFilter);
    this.dye = this.double(dw, dh, THREE.LinearFilter);
    this.pressure = this.double(sw, sh, THREE.NearestFilter);
    this.divergence = this.target(sw, sh, THREE.NearestFilter);
    this.curl = this.target(sw, sh, THREE.NearestFilter);
    this.drawType();
  }

  /** Draw the typography layer that the liquid refracts. */
  drawType(): void {
    const w = Math.min(2048, Math.round(window.innerWidth * Math.min(2, window.devicePixelRatio || 1)));
    const h = Math.round(w * (window.innerHeight / Math.max(1, window.innerWidth)));
    const c = this.typeCanvas;
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, w, h);
    // Measurement grid, like a sample stage under a microscope.
    ctx.strokeStyle = 'rgba(184,190,199,0.10)';
    ctx.lineWidth = Math.max(1, w / 1600);
    const step = Math.round(Math.min(w, h) / 12);
    for (let x = (w % step) / 2; x < w; x += step) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke(); }
    for (let y = (h % step) / 2; y < h; y += step) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke(); }
    const portrait = h > w;
    ctx.fillStyle = 'rgba(242,240,233,0.95)';
    ctx.textBaseline = 'alphabetic';
    const fam = '"Bricolage Grotesque Variable", "Arial Black", sans-serif';
    if (portrait) {
      const size = w * 0.36;
      ctx.font = `800 ${size}px ${fam}`;
      ctx.textAlign = 'center';
      ['LIQ', 'UID'].forEach((s, i) => ctx.fillText(s, w / 2, h * 0.42 + i * size * 0.86));
    } else {
      const size = Math.min(h * 0.4, w * 0.17);
      ctx.font = `800 ${size}px ${fam}`;
      ctx.textAlign = 'right';
      ctx.fillText('LIQUID', w * 0.94, h * 0.5 + size * 0.34);
    }
    this.typeTex.needsUpdate = true;
  }

  resize(): void {
    this.allocate();
    (this.display.material as THREE.ShaderMaterial).uniforms.uDye.value = this.dye.read.texture;
  }

  setQuality(simRes: number, dyeRes: number, iterations: number): void {
    this.simRes = simRes;
    this.dyeRes = dyeRes;
    this.iterations = iterations;
    this.resize();
  }

  private blit(mat: THREE.ShaderMaterial, target: THREE.WebGLRenderTarget | null): void {
    this.quad.material = mat;
    this.renderer.setRenderTarget(target);
    this.renderer.render(this.scene, this.camera);
  }

  /** Inject velocity and dye. x, y in [0,1] (y up); dx, dy in pixels. */
  splat(x: number, y: number, dx: number, dy: number, amount = 1): void {
    const m = this.mats.splat;
    const aspect = window.innerWidth / Math.max(1, window.innerHeight);
    m.uniforms.aspect.value = aspect;
    m.uniforms.point.value.set(x, y);
    m.uniforms.radius.value = 0.0035 * (window.innerWidth < 700 ? 1.6 : 1);
    m.uniforms.uTarget.value = this.velocity.read.texture;
    m.uniforms.color.value.set(dx * 6, dy * 6, 0);
    this.blit(m, this.velocity.write);
    this.velocity.swap();
    m.uniforms.uTarget.value = this.dye.read.texture;
    m.uniforms.color.value.set(0.32 * amount, 0.32 * amount, 0.32 * amount);
    m.uniforms.radius.value *= 1.6;
    this.blit(m, this.dye.write);
    this.dye.swap();
    this.energy = Math.min(1, this.energy + Math.hypot(dx, dy) * 0.004);
  }

  step(dt: number, ambient: boolean): void {
    const h = Math.min(dt, 1 / 30);
    this.time += h;
    this.energy *= Math.exp(-h * 1.2);
    if (ambient) {
      this.idleClock += h;
      if (this.idleClock > 1.6) {
        this.idleClock = 0;
        const a = this.time * 0.7;
        this.splat(0.5 + Math.cos(a) * 0.3, 0.5 + Math.sin(a * 1.3) * 0.25, Math.cos(a + 1.6) * 18, Math.sin(a * 1.3 + 1.6) * 18, 0.6);
      }
    }
    const m = this.mats;
    m.curl.uniforms.uVelocity.value = this.velocity.read.texture;
    this.blit(m.curl, this.curl);

    m.vorticity.uniforms.uVelocity.value = this.velocity.read.texture;
    m.vorticity.uniforms.uCurl.value = this.curl.texture;
    m.vorticity.uniforms.dt.value = h;
    this.blit(m.vorticity, this.velocity.write);
    this.velocity.swap();

    m.divergence.uniforms.uVelocity.value = this.velocity.read.texture;
    this.blit(m.divergence, this.divergence);

    m.clear.uniforms.uTexture.value = this.pressure.read.texture;
    this.blit(m.clear, this.pressure.write);
    this.pressure.swap();

    m.pressure.uniforms.uDivergence.value = this.divergence.texture;
    for (let i = 0; i < this.iterations; i++) {
      m.pressure.uniforms.uPressure.value = this.pressure.read.texture;
      this.blit(m.pressure, this.pressure.write);
      this.pressure.swap();
    }

    m.gradient.uniforms.uPressure.value = this.pressure.read.texture;
    m.gradient.uniforms.uVelocity.value = this.velocity.read.texture;
    this.blit(m.gradient, this.velocity.write);
    this.velocity.swap();

    m.advect.uniforms.uVelocity.value = this.velocity.read.texture;
    m.advect.uniforms.uSource.value = this.velocity.read.texture;
    m.advect.uniforms.dt.value = h;
    m.advect.uniforms.dissipation.value = 0.25;
    this.blit(m.advect, this.velocity.write);
    this.velocity.swap();

    m.advect.uniforms.uVelocity.value = this.velocity.read.texture;
    m.advect.uniforms.uSource.value = this.dye.read.texture;
    m.advect.uniforms.dissipation.value = 0.9;
    this.blit(m.advect, this.dye.write);
    this.dye.swap();
    this.renderer.setRenderTarget(null);
  }

  setLook(alpha: number, w: number, h: number): void {
    const u = (this.display.material as THREE.ShaderMaterial).uniforms;
    u.uDye.value = this.dye.read.texture;
    u.uAlpha.value = alpha;
    u.uRes.value.set(w, h);
    u.uTime.value = this.time;
  }

  private disposeTargets(): void {
    for (const d of [this.velocity, this.dye, this.pressure]) {
      d?.read.dispose();
      d?.write.dispose();
    }
    this.divergence?.dispose();
    this.curl?.dispose();
  }

  dispose(): void {
    this.disposeTargets();
    Object.values(this.mats).forEach((m) => m.dispose());
    (this.display.material as THREE.Material).dispose();
    this.display.geometry.dispose();
    this.quad.geometry.dispose();
    this.typeTex.dispose();
  }
}
