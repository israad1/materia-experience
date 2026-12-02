import * as THREE from 'three';
import { GPUComputationRenderer, type Variable } from 'three/examples/jsm/misc/GPUComputationRenderer.js';
import { fromMask, lattice, mulberry32, point, rasterText, sphereShell, vortex } from '../geometry/shapes';

/**
 * GPU particle simulation (WebGL 2 GPGPU, ping-pong float textures).
 * Position and velocity live entirely on the GPU; each frame a velocity
 * kernel applies target attraction, curl-noise turbulence, swirl and pointer
 * repulsion, then a position kernel integrates. The CPU only uploads uniforms.
 */
export type ShapeName = 'lattice' | 'sphere' | 'vortex' | 'equation' | 'point' | 'burst' | 'wordmark';

const velocityShader = /* glsl */ `
uniform sampler2D uTargetA;
uniform sampler2D uTargetB;
uniform float uBlend;
uniform float uAttract;
uniform float uCurl;
uniform float uSwirl;
uniform float uDt;
uniform float uTime;
uniform float uDamp;
uniform vec3 uRayO;
uniform vec3 uRayD;
uniform float uRepel;

vec3 pot(vec3 p) {
  return vec3(sin(p.y * 1.7 + cos(p.z * 1.3 + uTime * 0.2)), sin(p.z * 1.9 + cos(p.x * 1.1 - uTime * 0.17)), sin(p.x * 1.5 + cos(p.y * 1.7 + uTime * 0.13)));
}
vec3 curl(vec3 p) {
  const float e = 0.05;
  vec3 dx = vec3(e, 0.0, 0.0), dy = vec3(0.0, e, 0.0), dz = vec3(0.0, 0.0, e);
  vec3 px0 = pot(p - dx), px1 = pot(p + dx);
  vec3 py0 = pot(p - dy), py1 = pot(p + dy);
  vec3 pz0 = pot(p - dz), pz1 = pot(p + dz);
  return vec3((py1.z - py0.z) - (pz1.y - pz0.y), (pz1.x - pz0.x) - (px1.z - px0.z), (px1.y - px0.y) - (py1.x - py0.x)) / (2.0 * e);
}

void main() {
  vec2 uv = gl_FragCoord.xy / resolution.xy;
  vec4 pos = texture2D(texturePosition, uv);
  vec3 p = pos.xyz;
  vec3 v = texture2D(textureVelocity, uv).xyz;
  vec4 ta = texture2D(uTargetA, uv);
  vec3 target = mix(ta.xyz, texture2D(uTargetB, uv).xyz, uBlend);
  // Per-particle stiffness variation keeps the motion organic instead of rigid.
  float k = uAttract * (0.65 + ta.w * 0.7);
  vec3 f = (target - p) * k;
  f += curl(p * 0.65 + ta.w * 0.3) * uCurl;
  f += vec3(-p.z, 0.0, p.x) * uSwirl;
  vec3 w = p - uRayO;
  vec3 c = uRayO + uRayD * dot(w, uRayD);
  vec3 dd = p - c;
  float l2 = dot(dd, dd);
  f += normalize(dd + 1e-5) * uRepel * exp(-l2 * 5.0);
  v = v * uDamp + f * uDt;
  gl_FragColor = vec4(v, 1.0);
}`;

const positionShader = /* glsl */ `
uniform float uDt;
void main() {
  vec2 uv = gl_FragCoord.xy / resolution.xy;
  vec4 pos = texture2D(texturePosition, uv);
  vec3 v = texture2D(textureVelocity, uv).xyz;
  gl_FragColor = vec4(pos.xyz + v * uDt, pos.w);
}`;

const renderVert = /* glsl */ `
uniform sampler2D tPos;
uniform sampler2D tVel;
uniform float uSize;
uniform float uPx;
attribute vec2 ref;
varying float vSpeed;
varying float vDepth;
varying float vSeed;
void main() {
  vec4 p = texture2D(tPos, ref);
  vec3 v = texture2D(tVel, ref).xyz;
  vSpeed = length(v);
  vSeed = p.w;
  vec4 mv = modelViewMatrix * vec4(p.xyz, 1.0);
  vDepth = -mv.z;
  gl_Position = projectionMatrix * mv;
  gl_PointSize = uSize * uPx * (0.6 + p.w * 0.8) * (6.0 / -mv.z);
}`;

const renderFrag = /* glsl */ `
varying float vSpeed;
varying float vDepth;
varying float vSeed;
uniform float uAlpha;
uniform float uGlow;
uniform float uHeat;
void main() {
  vec2 c = gl_PointCoord - 0.5;
  float r = length(c);
  float a = smoothstep(0.5, 0.05, r);
  vec3 cold = mix(vec3(0.72, 0.75, 0.8), vec3(1.0, 0.99, 0.96), vSeed);
  vec3 hot = vec3(1.0, 0.325, 0.12);
  float energy = clamp(vSpeed * 0.35 * uHeat + uGlow * 0.6, 0.0, 1.0);
  vec3 col = mix(cold, hot, energy);
  col = mix(col, vec3(1.0, 0.92, 0.82), uGlow * 0.5);
  // Depth cue: far particles dim.
  float fog = clamp(1.7 - vDepth * 0.1, 0.45, 1.0);
  float alpha = a * fog * uAlpha * 0.9;
  gl_FragColor = vec4(col * alpha, alpha);
}`;

export class ParticlePass {
  readonly scene = new THREE.Scene();
  readonly side: number;
  readonly count: number;
  private gpu: GPUComputationRenderer;
  private velVar: Variable;
  private posVar: Variable;
  private shapes = new Map<ShapeName, THREE.DataTexture>();
  private points: THREE.Points;
  private material: THREE.ShaderMaterial;
  private time = 0;
  private baseDamp = 0.9;
  ready = false;

  constructor(renderer: THREE.WebGLRenderer, side: number) {
    this.side = side;
    this.count = side * side;
    this.gpu = new GPUComputationRenderer(side, side, renderer);
    this.gpu.setDataType(THREE.HalfFloatType);
    const rng = mulberry32(7);
    const posTex = this.gpu.createTexture();
    const lat = lattice(this.count, rng);
    (posTex.image.data as Float32Array).set(lat);
    const velTex = this.gpu.createTexture();

    this.velVar = this.gpu.addVariable('textureVelocity', velocityShader, velTex);
    this.posVar = this.gpu.addVariable('texturePosition', positionShader, posTex);
    this.gpu.setVariableDependencies(this.velVar, [this.velVar, this.posVar]);
    this.gpu.setVariableDependencies(this.posVar, [this.velVar, this.posVar]);

    this.addShape('lattice', lat);
    this.addShape('sphere', sphereShell(this.count, rng, 1.65, 0.1));
    this.addShape('vortex', vortex(this.count, rng));
    this.addShape('point', point(this.count, rng));
    this.addShape('burst', sphereShell(this.count, rng, 5.5, 1.5));
    // Text shapes are filled once the display font has loaded (see loadTextShapes).
    const placeholder = sphereShell(this.count, rng, 1.2, 0.3);
    this.addShape('equation', placeholder);
    this.addShape('wordmark', placeholder);

    const vu = this.velVar.material.uniforms;
    vu.uTargetA = { value: this.shapes.get('lattice') };
    vu.uTargetB = { value: this.shapes.get('lattice') };
    vu.uBlend = { value: 0 };
    vu.uAttract = { value: 6 };
    vu.uCurl = { value: 0 };
    vu.uSwirl = { value: 0 };
    vu.uDt = { value: 0.016 };
    vu.uTime = { value: 0 };
    vu.uDamp = { value: 0.9 };
    vu.uRayO = { value: new THREE.Vector3(0, 0, 100) };
    vu.uRayD = { value: new THREE.Vector3(0, 0, -1) };
    vu.uRepel = { value: 0 };
    this.posVar.material.uniforms.uDt = { value: 0.016 };

    const err = this.gpu.init();
    if (err !== null) throw new Error(`Particle simulation unavailable: ${err}`);

    const geo = new THREE.BufferGeometry();
    const refs = new Float32Array(this.count * 2);
    for (let i = 0; i < this.count; i++) {
      refs[i * 2] = ((i % side) + 0.5) / side;
      refs[i * 2 + 1] = (Math.floor(i / side) + 0.5) / side;
    }
    geo.setAttribute('ref', new THREE.BufferAttribute(refs, 2));
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.count * 3), 3));
    this.material = new THREE.ShaderMaterial({
      vertexShader: renderVert,
      fragmentShader: renderFrag,
      uniforms: {
        tPos: { value: null },
        tVel: { value: null },
        uSize: { value: side > 200 ? 2.2 : side > 128 ? 2.9 : 3.6 },
        uPx: { value: 1 },
        uAlpha: { value: 1 },
        uGlow: { value: 0 },
        uHeat: { value: 1 },
      },
      transparent: true,
      depthTest: false,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.points = new THREE.Points(geo, this.material);
    this.points.frustumCulled = false;
    this.scene.add(this.points);
    this.ready = true;
  }

  private addShape(name: ShapeName, data: Float32Array): void {
    const old = this.shapes.get(name);
    const tex = new THREE.DataTexture(data, this.side, this.side, THREE.RGBAFormat, THREE.FloatType);
    tex.needsUpdate = true;
    this.shapes.set(name, tex);
    // Keep any bound uniform pointing at the live texture.
    if (old) {
      const vu = this.velVar?.material.uniforms;
      if (vu?.uTargetA.value === old) vu.uTargetA.value = tex;
      if (vu?.uTargetB.value === old) vu.uTargetB.value = tex;
      old.dispose();
    }
  }

  /** Rasterise the text silhouettes with the display face. Call after fonts load. */
  hasTextShapes = false;

  loadTextShapes(): void {
    this.hasTextShapes = true;
    const rng = mulberry32(11);
    const eq = rasterText('E=mc²', 800);
    this.addShape('equation', fromMask(eq.data, eq.w, eq.h, this.count, rng, 4.4, 0.06));
    const wm = rasterText('MATERIA', 800);
    this.addShape('wordmark', fromMask(wm.data, wm.w, wm.h, this.count, rng, 5.6, 0.08));
  }

  setTargets(a: ShapeName, b: ShapeName, blend: number): void {
    const vu = this.velVar.material.uniforms;
    vu.uTargetA.value = this.shapes.get(a);
    vu.uTargetB.value = this.shapes.get(b);
    vu.uBlend.value = blend;
  }

  setForces(f: { attract: number; curl: number; swirl: number; damp: number }): void {
    const vu = this.velVar.material.uniforms;
    vu.uAttract.value = f.attract;
    vu.uCurl.value = f.curl;
    vu.uSwirl.value = f.swirl;
    this.baseDamp = f.damp;
  }

  setPointerRay(o: THREE.Vector3, d: THREE.Vector3, strength: number): void {
    const vu = this.velVar.material.uniforms;
    vu.uRayO.value.copy(o);
    vu.uRayD.value.copy(d);
    vu.uRepel.value = strength;
  }

  setLook(alpha: number, glow: number, dpr: number, heat = 1): void {
    const u = this.material.uniforms;
    u.uAlpha.value = alpha;
    u.uGlow.value = glow;
    u.uPx.value = dpr;
    u.uHeat.value = heat;
  }

  setRotation(q: THREE.Quaternion): void {
    this.points.quaternion.copy(q);
  }

  step(dt: number): void {
    const h = Math.min(dt, 1 / 30);
    this.time += h;
    const vu = this.velVar.material.uniforms;
    vu.uDt.value = h;
    vu.uTime.value = this.time;
    // Frame-rate independent damping, authored at 60 Hz.
    vu.uDamp.value = Math.pow(this.baseDamp, h * 60);
    this.posVar.material.uniforms.uDt.value = h;
    this.gpu.compute();
    this.material.uniforms.tPos.value = this.gpu.getCurrentRenderTarget(this.posVar).texture;
    this.material.uniforms.tVel.value = this.gpu.getCurrentRenderTarget(this.velVar).texture;
  }

  /** Make sure the render material has textures even before the first step. */
  bind(): void {
    if (!this.material.uniforms.tPos.value) {
      this.material.uniforms.tPos.value = this.gpu.getCurrentRenderTarget(this.posVar).texture;
      this.material.uniforms.tVel.value = this.gpu.getCurrentRenderTarget(this.velVar).texture;
    }
  }

  dispose(): void {
    this.gpu.dispose();
    this.shapes.forEach((t) => t.dispose());
    this.points.geometry.dispose();
    this.material.dispose();
  }
}
