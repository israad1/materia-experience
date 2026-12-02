import * as THREE from 'three';
import { fullscreenVert, matterFrag } from '../shaders/matter.glsl';
import { BlobField } from '../simulation/blobs';
import type { MaterialOptics, PhysicalParams } from '../../lab/params';
import type { TierSettings } from '../../performance/quality';
import { damp } from '../../utilities/math';

export interface MatterView {
  /** Object centre in CSS pixels from the canvas' top-left. */
  cx: number;
  cy: number;
  /** Object scale relative to viewport height. */
  scale: number;
  camDist: number;
  morph: number;
  envTone: number;
  floor: number;
  alpha: number;
}

const RIPPLES = 4;

const vaporVert = /* glsl */ `
attribute vec4 seed;
uniform float uPhase, uTemp, uPressure, uGravity, uTurb, uSide, uCamDist, uScaleY, uPx;
uniform vec2 uRes, uCenter;
varying float vHeat;
varying float vFade;
void main() {
  float r = mix(1.35, 2.25, seed.x) * (1.08 - uPressure * 0.3);
  float speed = (0.25 + uTemp * 1.6) / r;
  float a = seed.y * 6.2831 + uPhase * speed;
  float incl = (seed.z - 0.5) * 1.4;
  vec3 p = vec3(cos(a) * r, sin(a * 0.5 + seed.w * 6.0) * 0.35 * r + incl, sin(a) * r);
  p.y -= mod(uPhase * uGravity * (0.2 + seed.w * 0.3) + seed.w * 3.0, 3.0) * uGravity;
  p += uTurb * 0.18 * vec3(sin(uPhase * 1.3 + seed.w * 40.0), sin(uPhase * 1.7 + seed.x * 30.0), sin(uPhase * 1.1 + seed.y * 20.0));
  vFade = (uSide > 0.0) == (p.z > 0.0) ? 1.0 : 0.0;
  vec3 v = p - vec3(0.0, 0.0, uCamDist);
  vec2 frag = uCenter + (v.xy / -v.z) * 1.75 * uScaleY;
  gl_Position = vec4(frag / uRes * 2.0 - 1.0, 0.0, 1.0);
  gl_PointSize = (1.2 + seed.w * 2.2) * uPx * (4.0 / -v.z);
  vHeat = uTemp;
}`;

const vaporFrag = /* glsl */ `
varying float vHeat;
varying float vFade;
uniform float uAlpha;
void main() {
  if (vFade < 0.5) discard;
  vec2 c = gl_PointCoord - 0.5;
  float a = smoothstep(0.5, 0.0, length(c));
  vec3 cool = vec3(0.78, 0.8, 0.84);
  vec3 hot = mix(vec3(1.0, 0.325, 0.12), vec3(1.0, 0.8, 0.55), smoothstep(0.7, 1.0, vHeat));
  vec3 col = mix(cool, hot, smoothstep(0.25, 0.75, vHeat));
  gl_FragColor = vec4(col * a * 0.55 * uAlpha, a * 0.55 * uAlpha);
}`;

export class MatterPass {
  readonly blobs = new BlobField();
  readonly mesh: THREE.Mesh;
  readonly material: THREE.ShaderMaterial;
  private vaporBack: THREE.Points;
  private vaporFront: THREE.Points;
  private vaporMat: THREE.ShaderMaterial;
  private vaporMatFront: THREE.ShaderMaterial;
  private readonly vaporMax = 3000;
  private phase = 0;
  private rippleIndex = 0;
  private ripples = Array.from({ length: RIPPLES }, () => new THREE.Vector4(0, 0, 0, 99));
  private rippleAmp = new Array<number>(RIPPLES).fill(0);
  private quat = new THREE.Quaternion();
  private angVel = new THREE.Vector3(0, 0.18, 0);
  private rotMat = new THREE.Matrix3();
  private tmp4 = new THREE.Matrix4();
  private axis = new THREE.Vector3();
  private dq = new THREE.Quaternion();
  /** User zoom factor (lab). */
  zoom = 1;
  private smoothZoom = 1;
  private view: MatterView = { cx: 0, cy: 0, scale: 1, camDist: 4.6, morph: 0, envTone: 1, floor: 1, alpha: 1 };

  constructor(tier: TierSettings) {
    const blobUniform = Array.from({ length: 6 }, () => new THREE.Vector4());
    this.material = new THREE.ShaderMaterial({
      vertexShader: fullscreenVert,
      fragmentShader: matterFrag,
      defines: this.defines(tier),
      transparent: true,
      depthTest: false,
      depthWrite: false,
      premultipliedAlpha: true,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      uniforms: {
        uRes: { value: new THREE.Vector2(1, 1) },
        uPhase: { value: 0 },
        uCenter: { value: new THREE.Vector2() },
        uScale: { value: 1 },
        uCamDist: { value: 4.6 },
        uRot: { value: this.rotMat },
        uMorph: { value: 0 },
        uBlobs: { value: blobUniform },
        uK: { value: 0.6 },
        uTurb: { value: 0.3 },
        uRipples: { value: this.ripples },
        uRippleAmp: { value: this.rippleAmp },
        uRippleFreq: { value: 18 },
        uSpikes: { value: 0 },
        uFacet: { value: 0 },
        uBase: { value: new THREE.Vector3(0.86, 0.87, 0.89) },
        uTint: { value: new THREE.Vector3(1, 1, 1) },
        uMetal: { value: 1 },
        uRough: { value: 0.06 },
        uRefl: { value: 0.9 },
        uTrans: { value: 0 },
        uIor: { value: 1.45 },
        uFilm: { value: 0 },
        uTemp: { value: 0 },
        uEnvTone: { value: 1 },
        uFloor: { value: 1 },
        uAlpha: { value: 1 },
      },
    });
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.material);
    this.mesh.frustumCulled = false;

    const geo = new THREE.BufferGeometry();
    const seeds = new Float32Array(this.vaporMax * 4);
    for (let i = 0; i < seeds.length; i++) seeds[i] = Math.random();
    geo.setAttribute('seed', new THREE.BufferAttribute(seeds, 4));
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.vaporMax * 3), 3));
    const vaporUniforms = {
      uPhase: { value: 0 }, uTemp: { value: 0 }, uPressure: { value: 0 }, uGravity: { value: 0 }, uTurb: { value: 0 },
      uSide: { value: -1 }, uCamDist: { value: 4.6 }, uScaleY: { value: 1 }, uPx: { value: 1 }, uAlpha: { value: 1 },
      uRes: { value: new THREE.Vector2(1, 1) }, uCenter: { value: new THREE.Vector2() },
    };
    const makeMat = (side: number): THREE.ShaderMaterial =>
      new THREE.ShaderMaterial({
        vertexShader: vaporVert,
        fragmentShader: vaporFrag,
        uniforms: { ...THREE.UniformsUtils.clone(vaporUniforms), uSide: { value: side } },
        transparent: true,
        depthTest: false,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
    this.vaporMat = makeMat(-1);
    this.vaporMatFront = makeMat(1);
    this.vaporBack = new THREE.Points(geo, this.vaporMat);
    this.vaporFront = new THREE.Points(geo, this.vaporMatFront);
    this.vaporBack.frustumCulled = this.vaporFront.frustumCulled = false;
    this.vaporBack.renderOrder = 0;
    this.mesh.renderOrder = 1;
    this.vaporFront.renderOrder = 2;
  }

  private defines(tier: TierSettings): Record<string, string | number> {
    const d: Record<string, string | number> = { STEPS: tier.steps };
    if (tier.rich) d.RICH = 1;
    return d;
  }

  setTier(tier: TierSettings): void {
    this.material.defines = this.defines(tier);
    this.material.needsUpdate = true;
  }

  /** Objects to add to the scene in draw order. */
  get objects(): THREE.Object3D[] {
    return [this.vaporBack, this.mesh, this.vaporFront];
  }

  setVisible(v: boolean, vapor: boolean): void {
    this.mesh.visible = v;
    this.vaporBack.visible = this.vaporFront.visible = v && vapor;
  }

  /** Spin the object from a drag gesture (pixels). */
  spin(dx: number, dy: number): void {
    this.angVel.y += dx * 0.012;
    this.angVel.x += dy * 0.012;
  }

  /** Convert a pointer position (CSS px) to an object-space hit point on the unit sphere, or null. */
  private hit(px: number, py: number, height: number): THREE.Vector3 | null {
    const v = this.view;
    const scaleY = height * v.scale;
    const ux = (px - v.cx) / scaleY;
    const uy = -(py - v.cy) / scaleY;
    const ro = new THREE.Vector3(0, 0, v.camDist * this.smoothZoom);
    const rd = new THREE.Vector3(ux, uy, -1.75).normalize();
    const b = ro.dot(rd);
    const c = ro.lengthSq() - 1.0;
    const h = b * b - c;
    if (h < 0) return null;
    const t = -b - Math.sqrt(h);
    const p = ro.addScaledVector(rd, t);
    return p.applyMatrix3(this.rotMat);
  }

  /** Disturb the surface at a pointer position. Returns true when the pointer is over the object. */
  disturb(px: number, py: number, dx: number, dy: number, height: number, strength = 1): boolean {
    const p = this.hit(px, py, height);
    if (!p) return false;
    const speed = Math.min(1, Math.hypot(dx, dy) / 40) * strength;
    if (speed < 0.05) return true;
    const cur = this.ripples[this.rippleIndex];
    // Reuse the current slot while it is fresh so a drag doesn't flood every slot.
    if (cur.w > 0.12) this.rippleIndex = (this.rippleIndex + 1) % RIPPLES;
    this.ripples[this.rippleIndex].set(p.x, p.y, p.z, 0);
    this.rippleAmp[this.rippleIndex] = Math.min(1.4, this.rippleAmp[this.rippleIndex] * 0.5 + speed);
    this.blobs.impulse(p.x, p.y, p.z, dx * 0.02, -dy * 0.02, speed * 2);
    return true;
  }

  update(dt: number, view: MatterView, params: PhysicalParams, optics: MaterialOptics, size: { w: number; h: number; dpr: number }, autoSpin: boolean): void {
    this.view = view;
    const speed = 0.15 + params.speed * 1.7;
    this.phase += dt * speed * (0.6 + params.temperature * 1.2);
    this.blobs.step(dt, params);

    // Inertial rotation: angular velocity decays toward a slow idle spin.
    const idle = autoSpin ? 0.16 * speed : 0;
    this.angVel.x = damp(this.angVel.x, 0, 1.6, dt);
    this.angVel.y = damp(this.angVel.y, idle, 1.2, dt);
    this.angVel.z = damp(this.angVel.z, 0, 2, dt);
    const w = this.angVel.length();
    if (w > 1e-5) {
      this.axis.copy(this.angVel).normalize();
      this.dq.setFromAxisAngle(this.axis, w * dt);
      this.quat.premultiply(this.dq).normalize();
    }
    // Object-space transform is the inverse of the visual rotation.
    this.tmp4.makeRotationFromQuaternion(this.quat).transpose();
    this.rotMat.setFromMatrix4(this.tmp4);

    for (let i = 0; i < RIPPLES; i++) {
      this.ripples[i].w += dt * speed;
      if (this.ripples[i].w > 4) this.rippleAmp[i] = 0;
    }

    this.smoothZoom = damp(this.smoothZoom, this.zoom, 8, dt);
    const u = this.material.uniforms;
    const pxW = size.w * size.dpr;
    const pxH = size.h * size.dpr;
    u.uRes.value.set(pxW, pxH);
    u.uCenter.value.set(view.cx * size.dpr, pxH - view.cy * size.dpr);
    u.uScale.value = view.scale;
    u.uCamDist.value = view.camDist * this.smoothZoom;
    u.uPhase.value = this.phase;
    u.uMorph.value = view.morph;
    u.uEnvTone.value = view.envTone;
    u.uFloor.value = view.floor;
    u.uAlpha.value = view.alpha;
    const blobs = u.uBlobs.value as THREE.Vector4[];
    for (let i = 0; i < 6; i++) blobs[i].fromArray(this.blobs.data, i * 4);

    u.uK.value = 0.1 + params.tension * 0.45;
    u.uTurb.value = params.turbulence + params.temperature * 0.6;
    u.uRippleFreq.value = 12 + params.pressure * 18;
    u.uSpikes.value = optics.spikes * (0.5 + params.tension * 0.5);
    u.uFacet.value = optics.facet;
    (u.uBase.value as THREE.Vector3).fromArray(optics.base);
    (u.uTint.value as THREE.Vector3).fromArray(optics.tint);
    u.uMetal.value = optics.metal;
    u.uRough.value = params.roughness;
    u.uRefl.value = params.reflectivity;
    u.uTrans.value = params.refraction;
    u.uIor.value = 1.12 + params.refraction * 0.55;
    u.uFilm.value = optics.film;
    u.uTemp.value = params.temperature;

    const count = Math.round(params.density * this.vaporMax);
    this.vaporBack.geometry.setDrawRange(0, count);
    for (const m of [this.vaporMat, this.vaporMatFront]) {
      const vu = m.uniforms;
      vu.uPhase.value = this.phase;
      vu.uTemp.value = params.temperature;
      vu.uPressure.value = params.pressure;
      vu.uGravity.value = params.gravity;
      vu.uTurb.value = params.turbulence;
      vu.uCamDist.value = view.camDist * this.smoothZoom;
      vu.uScaleY.value = pxH * view.scale;
      vu.uPx.value = size.dpr;
      vu.uAlpha.value = view.alpha;
      vu.uRes.value.set(pxW, pxH);
      vu.uCenter.value.copy(u.uCenter.value);
    }
  }

  get rotation(): THREE.Quaternion {
    return this.quat;
  }

  get surfaceEnergy(): number {
    return this.blobs.energy;
  }

  reset(): void {
    this.blobs.reset();
    this.quat.identity();
    this.angVel.set(0, 0.18, 0);
    this.zoom = 1;
    this.rippleAmp.fill(0);
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.material.dispose();
    this.vaporBack.geometry.dispose();
    this.vaporMat.dispose();
    this.vaporMatFront.dispose();
  }
}
