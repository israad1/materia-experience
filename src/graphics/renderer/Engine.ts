import * as THREE from 'three';
import { MatterPass } from '../passes/MatterPass';
import { ParticlePass } from '../particles/ParticlePass';
import { FluidPass } from '../simulation/FluidPass';
import type { Metrics, SceneState, View } from '../../app/director';
import type { Store } from '../../app/store';
import { AdaptiveQuality, TIERS, detectTier, lowerTier, resolveTier, type Capabilities, type Tier } from '../../performance/quality';
import { PRESETS } from '../../lab/params';
import { damp } from '../../utilities/math';

export interface FrameInfo {
  fps: number;
  scale: number;
  state: SceneState;
  surfaceEnergy: number;
  fluidEnergy: number;
  particles: number;
}

/** Probe WebGL 2 and the GPU without keeping a context alive. */
export function probeCapabilities(): Capabilities {
  const canvas = document.createElement('canvas');
  const gl = canvas.getContext('webgl2');
  let gpu = '';
  let floatTargets = false;
  if (gl) {
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    gpu = info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : String(gl.getParameter(gl.RENDERER));
    floatTargets = !!gl.getExtension('EXT_color_buffer_float') || !!gl.getExtension('EXT_color_buffer_half_float');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
  }
  // The browser reports a "major performance caveat" when WebGL would run in software (e.g. SwiftShader).
  const probe = document.createElement('canvas').getContext('webgl2', { failIfMajorPerformanceCaveat: true });
  const softwareOnly = !!gl && !probe;
  probe?.getExtension('WEBGL_lose_context')?.loseContext();
  const nav = navigator as Navigator & { deviceMemory?: number };
  return {
    webgl2: !!gl,
    softwareOnly,
    floatTargets,
    gpu,
    cores: navigator.hardwareConcurrency || 4,
    memoryGb: typeof nav.deviceMemory === 'number' ? nav.deviceMemory : null,
    coarsePointer: matchMedia('(pointer: coarse)').matches,
    screenArea: screen.width * screen.height,
  };
}

/**
 * The persistent rendering environment: one canvas, one WebGL context, one
 * animation loop. Passes are drawn only when their chapter is on screen.
 */
export class Engine {
  readonly renderer: THREE.WebGLRenderer;
  private matter: MatterPass;
  // Built lazily during idle time after first paint (see warm()), so boot only pays for the hero.
  private particles: ParticlePass | null = null;
  private fluid: FluidPass | null = null;
  private fontsLoaded = false;
  private matterScene = new THREE.Scene();
  private fluidScene = new THREE.Scene();
  private ortho = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private pcam = new THREE.PerspectiveCamera(35, 1, 0.1, 100);
  private adaptive: AdaptiveQuality;
  private fps = 60;
  private disposed = false;
  private dirty = true;
  private tier: Tier;
  private detected: Tier;
  private pointer = { x: -1, y: -1, dx: 0, dy: 0, inside: false, down: false, dragTarget: null as 'matter' | null, lastMove: 0 };
  private ownQuat = new THREE.Quaternion();
  private particleQuat = new THREE.Quaternion();
  private sway = 0;
  private euler = new THREE.Euler();
  private ray = new THREE.Raycaster();
  private ndc = new THREE.Vector2();
  private invQuat = new THREE.Quaternion();
  private lastState: SceneState | null = null;
  private cleanup: (() => void)[] = [];
  onFrame: ((f: FrameInfo) => void) | null = null;
  onContextLost: (() => void) | null = null;
  onContextRestored: (() => void) | null = null;
  private lost = false;

  constructor(private canvas: HTMLCanvasElement, private store: Store, caps: Capabilities) {
    this.renderer = new THREE.WebGLRenderer({ canvas, alpha: true, premultipliedAlpha: true, antialias: false, powerPreference: 'default', stencil: false, depth: false });
    if (!this.renderer.capabilities.isWebGL2) throw new Error('WebGL 2 is required');
    this.renderer.autoClear = false;
    this.renderer.setClearColor(0x000000, 0);
    this.detected = detectTier(caps);
    this.tier = resolveTier(store.get().quality, this.detected);
    const t = TIERS[this.tier];
    this.adaptive = new AdaptiveQuality(undefined, 1);
    this.matter = new MatterPass(t);
    this.matter.objects.forEach((o) => this.matterScene.add(o));
    this.resize();
    this.bind();
    store.set({ tier: this.tier, gfx: 'webgl2', renderer: caps.gpu || 'WebGL 2' });
    this.compileMatter();
  }

  /** True once the hero shader has finished compiling; the canvas fades in after that. */
  ready = false;
  onReady: (() => void) | null = null;

  /**
   * Compile the raymarcher off the main thread where KHR_parallel_shader_compile
   * is available. Nothing is drawn until it's ready, so the first frame never
   * blocks on a synchronous link.
   */
  private compileMatter(): void {
    this.ready = false;
    this.renderer
      .compileAsync(this.matterScene, this.ortho)
      .catch(() => this.renderer.compile(this.matterScene, this.ortho))
      .finally(() => {
        if (this.disposed) return;
        this.ready = true;
        this.dirty = true;
        this.onReady?.();
        this.warm();
      });
  }

  /** Build the remaining passes one per idle period, so no single task blocks input for long. */
  private warm(): void {
    const idle = (cb: () => void) => ('requestIdleCallback' in window ? requestIdleCallback(cb, { timeout: 2500 }) : setTimeout(cb, 200));
    const steps = [
      () => this.ensureParticles(),
      () => { if (this.fontsLoaded && this.particles && !this.particles.hasTextShapes) this.particles.loadTextShapes(); },
      () => this.ensureFluid(),
    ];
    const next = () => {
      const step = steps.shift();
      if (!step || this.disposed) return;
      step();
      idle(next);
    };
    idle(next);
  }

  private ensureParticles(): ParticlePass {
    if (!this.particles) {
      this.particles = new ParticlePass(this.renderer, TIERS[this.tier].particleSide);
      this.particles.bind();
      void this.renderer.compileAsync(this.particles.scene, this.pcam).catch(() => undefined);
    }
    return this.particles;
  }

  private ensureFluid(): FluidPass {
    if (!this.fluid) {
      const t = TIERS[this.tier];
      this.fluid = new FluidPass(this.renderer, t.fluidSim, t.fluidDye, t.pressureIterations);
      this.fluidScene.add(this.fluid.display);
      void this.renderer.compileAsync(this.fluidScene, this.ortho).catch(() => undefined);
    }
    return this.fluid;
  }

  fontsReady(): void {
    this.fontsLoaded = true;
    this.particles?.loadTextShapes();
    this.fluid?.drawType();
    this.dirty = true;
  }

  private bind(): void {
    const on = <K extends keyof WindowEventMap>(t: K, f: (e: WindowEventMap[K]) => void, o?: AddEventListenerOptions) => {
      window.addEventListener(t, f, o);
      this.cleanup.push(() => window.removeEventListener(t, f, o));
    };
    let resizeTimer = 0;
    let lastW = window.innerWidth;
    let lastH = window.innerHeight;
    on('resize', () => {
      window.clearTimeout(resizeTimer);
      resizeTimer = window.setTimeout(() => {
        const w = window.innerWidth;
        const h = window.innerHeight;
        // Mobile URL-bar changes only alter height slightly; don't reallocate the fluid for those.
        const big = w !== lastW || Math.abs(h - lastH) > h * 0.2;
        lastW = w;
        lastH = h;
        this.resize();
        if (big) {
          this.fluid?.resize();
          this.fluid?.drawType();
        }
      }, 120);
    });
    on('scroll', () => (this.dirty = true), { passive: true });
    on('pointermove', (e) => this.onPointerMove(e), { passive: true });
    on('pointerup', () => {
      this.pointer.down = false;
      this.pointer.dragTarget = null;
      document.documentElement.classList.remove('is-dragging');
    });
    on('pointercancel', () => {
      this.pointer.down = false;
      this.pointer.dragTarget = null;
    });
    on('touchmove', (e) => this.onTouchMove(e), { passive: true });
    const lost = (e: Event) => {
      e.preventDefault();
      this.lost = true;
      this.onContextLost?.();
    };
    const restored = () => {
      this.lost = false;
      this.rebuild();
      this.onContextRestored?.();
    };
    this.canvas.addEventListener('webglcontextlost', lost);
    this.canvas.addEventListener('webglcontextrestored', restored);
    this.cleanup.push(() => {
      this.canvas.removeEventListener('webglcontextlost', lost);
      this.canvas.removeEventListener('webglcontextrestored', restored);
    });
  }

  /** Attach drag-to-rotate to an element whose area shows the raymarched object. */
  attachMatterStage(el: HTMLElement): void {
    const down = (e: PointerEvent) => {
      if (e.button !== 0) return;
      this.pointer.down = true;
      this.pointer.dragTarget = 'matter';
      this.pointer.x = e.clientX;
      this.pointer.y = e.clientY;
      document.documentElement.classList.add('is-dragging');
      this.dirty = true;
    };
    el.addEventListener('pointerdown', down);
    this.cleanup.push(() => el.removeEventListener('pointerdown', down));
  }

  private onPointerMove(e: PointerEvent): void {
    const p = this.pointer;
    const dx = p.x < 0 ? 0 : e.clientX - p.x;
    const dy = p.y < 0 ? 0 : e.clientY - p.y;
    p.x = e.clientX;
    p.y = e.clientY;
    p.dx = dx;
    p.dy = dy;
    p.lastMove = performance.now();
    this.dirty = true;
    const s = this.lastState;
    if (!s) return;
    if (p.dragTarget === 'matter') this.matter.spin(dx, dy);
    if (s.matter.alpha > 0.3 && e.pointerType !== 'touch') {
      this.matter.disturb(e.clientX, e.clientY, dx, dy, window.innerHeight, p.down ? 0.5 : 1);
    }
    if (s.fluid.alpha > 0.25 && e.pointerType !== 'touch' && (dx || dy)) {
      this.fluid?.splat(e.clientX / window.innerWidth, 1 - e.clientY / window.innerHeight, dx, -dy);
    }
  }

  private touchPrev = new Map<number, { x: number; y: number }>();
  private onTouchMove(e: TouchEvent): void {
    const s = this.lastState;
    for (const t of Array.from(e.changedTouches)) {
      const prev = this.touchPrev.get(t.identifier);
      this.touchPrev.set(t.identifier, { x: t.clientX, y: t.clientY });
      if (!prev || !s) continue;
      const dx = t.clientX - prev.x;
      const dy = t.clientY - prev.y;
      this.dirty = true;
      if (s.fluid.alpha > 0.25) this.fluid?.splat(t.clientX / window.innerWidth, 1 - t.clientY / window.innerHeight, dx * 1.5, -dy * 1.5);
      if (s.matter.alpha > 0.3) this.matter.disturb(t.clientX, t.clientY, dx, dy, window.innerHeight);
    }
    if (this.touchPrev.size > 8) this.touchPrev.clear();
  }

  zoomBy(f: number): void {
    this.matter.zoom = Math.min(1.6, Math.max(0.65, this.matter.zoom * f));
    this.dirty = true;
  }

  resetLabView(): void {
    this.matter.reset();
    this.dirty = true;
  }

  get stats(): { tier: Tier; detected: Tier; scale: number; targetMs: number; fps: number; particles: number } {
    return { tier: this.tier, detected: this.detected, scale: this.adaptive.scale, targetMs: this.adaptive.targetMs, fps: this.fps, particles: this.particles?.count ?? TIERS[this.tier].particleSide ** 2 };
  }

  private resize(): void {
    const t = TIERS[this.tier];
    const dpr = Math.min(window.devicePixelRatio || 1, t.dprCap) * this.adaptive.scale;
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(window.innerWidth, window.innerHeight, false);
    this.dirty = true;
  }

  setTier(tier: Tier): void {
    if (tier === this.tier) return;
    this.tier = tier;
    const t = TIERS[tier];
    this.matter.setTier(t);
    this.fluid?.setQuality(t.fluidSim, t.fluidDye, t.pressureIterations);
    if (this.particles && t.particleSide !== this.particles.side) {
      this.particles.dispose();
      this.particles = null;
      this.ensureParticles();
    }
    this.adaptive.reset(1);
    this.resize();
    this.store.set({ tier });
  }

  /** Re-evaluate the preference (called when the user changes the quality setting). */
  applyQualityPreference(): void {
    this.setTier(resolveTier(this.store.get().quality, this.detected));
  }

  private rebuild(): void {
    this.matter.dispose();
    this.particles?.dispose();
    this.fluid?.dispose();
    this.particles = null;
    this.fluid = null;
    this.matterScene.clear();
    this.fluidScene.clear();
    this.matter = new MatterPass(TIERS[this.tier]);
    this.matter.objects.forEach((o) => this.matterScene.add(o));
    this.compileMatter();
    this.dirty = true;
  }

  private applyView(cam: THREE.PerspectiveCamera, v: View, vw: number, vh: number): void {
    cam.fov = (2 * Math.atan(1 / (3.5 * v.scale)) * 180) / Math.PI;
    cam.aspect = vw / vh;
    cam.position.set(0, 0, v.camDist);
    cam.lookAt(0, 0, 0);
    cam.setViewOffset(vw, vh, vw / 2 - v.cx, vh / 2 - v.cy, vw, vh);
    cam.updateProjectionMatrix();
  }

  /** Render one frame for the given scene state. `rawMs` is the measured frame interval. */
  frame(now: number, rawMs: number, m: Metrics, s: SceneState): void {
    if (this.lost || this.disposed || !this.ready) return;
    const dtReal = Math.min(rawMs / 1000, 0.1);
    const st = this.store.get();
    const motion = st.motion;
    const timeScale = motion === 'paused' ? 0 : motion === 'reduced' ? 0.35 : 1;
    const dt = dtReal * timeScale;
    const animating = motion !== 'paused';
    if (!animating && !this.dirty && !this.pointer.down) return;
    this.dirty = false;

    // Adaptive resolution (only measured while we're actually animating).
    if (animating && rawMs > 0) {
      this.fps += (1000 / rawMs - this.fps) * 0.05;
      const before = this.adaptive.scale;
      const d = this.adaptive.update(rawMs, st.quality === 'auto');
      if (d.tierDown && this.tier !== 'low') this.setTier(lowerTier(this.tier));
      else if (Math.abs(d.scale - before) > 1e-3) this.resize();
    }

    this.lastState = s;
    const { vw, vh } = m;
    const size = { w: vw, h: vh, dpr: this.renderer.getPixelRatio() };

    this.renderer.setRenderTarget(null);
    this.renderer.clear();

    // --- Matter ---
    const matterOn = s.matter.alpha > 0.004;
    if (matterOn) {
      const lab = s.matter.mode === 'lab';
      const preset = lab ? PRESETS[st.lab.material] : null;
      const params = lab ? st.lab.params : s.matter.params;
      const optics = preset ? preset.optics : s.matter.optics;
      const labDt = lab && !st.labRunning ? 0 : dt;
      this.matter.update(labDt, { ...s.matter.view, morph: s.matter.morph, envTone: s.matter.envTone, floor: s.matter.floor, alpha: s.matter.alpha }, params, optics, size, motion === 'full');
      this.matter.setVisible(true, lab);
      this.renderer.render(this.matterScene, this.ortho);
    } else {
      // Keep the rotation alive so the particle handoff matches the crystal's orientation.
      this.matter.setVisible(false, false);
    }

    // --- Fluid ---
    if (s.fluid.alpha > 0.004) {
      const fluid = this.ensureFluid();
      fluid.step(dt, motion === 'full');
      fluid.setLook(s.fluid.alpha, vw, vh);
      this.renderer.render(this.fluidScene, this.ortho);
    }

    // --- Particles ---
    const p = s.particles;
    const nearParticles = p.alpha > 0.004 || m.chapters.crystallization.coverage > 0.05;
    if (nearParticles) {
      const particles = this.ensureParticles();
      this.applyView(this.pcam, p.view, vw, vh);
      // Subtle parallax only; text formations must stay legible.
      this.sway = damp(this.sway, this.pointer.x >= 0 ? (this.pointer.x / vw - 0.5) * 0.16 : 0, 2, dtReal);
      this.euler.set(0.03, this.sway, 0);
      this.ownQuat.setFromEuler(this.euler);
      this.particleQuat.copy(this.ownQuat).slerp(this.matter.rotation, p.lockRotation);
      particles.setRotation(this.particleQuat);
      particles.setTargets(p.a, p.b, p.blend);
      particles.setForces({ attract: p.attract, curl: p.curl, swirl: p.swirl, damp: p.damp });
      // Pointer ray in particle-local space.
      const recent = now - this.pointer.lastMove < 600 && this.pointer.x >= 0;
      if (recent) {
        this.ndc.set((this.pointer.x / vw) * 2 - 1, -(this.pointer.y / vh) * 2 + 1);
        this.ray.setFromCamera(this.ndc, this.pcam);
        this.invQuat.copy(this.particleQuat).invert();
        const o = this.ray.ray.origin.clone().applyQuaternion(this.invQuat);
        const d = this.ray.ray.direction.clone().applyQuaternion(this.invQuat);
        particles.setPointerRay(o, d, 14);
      } else {
        particles.setPointerRay(new THREE.Vector3(0, 0, 100), new THREE.Vector3(0, 0, -1), 0);
      }
      // In reduced motion the particles still settle into each shape, just more calmly.
      const pdt = motion === 'paused' ? 0 : dtReal * (motion === 'reduced' ? 0.6 : 1);
      if (pdt > 0) particles.step(pdt);
      else particles.bind();
      if (p.alpha > 0.004) {
        // Small screens pack the same particles into fewer pixels; scale additive alpha so shapes don't blow out.
        const density = 0.45 + 0.55 * Math.min(1, vw / 1200);
        particles.setLook(p.alpha * density, p.glow, size.dpr);
        this.renderer.render(particles.scene, this.pcam);
      }
    }

    this.onFrame?.({
      fps: this.fps,
      scale: this.adaptive.scale,
      state: s,
      surfaceEnergy: this.matter.surfaceEnergy,
      fluidEnergy: this.fluid?.energy ?? 0,
      particles: this.particles?.count ?? TIERS[this.tier].particleSide ** 2,
    });
  }

  dispose(): void {
    this.disposed = true;
    this.cleanup.forEach((f) => f());
    this.matter.dispose();
    this.particles?.dispose();
    this.fluid?.dispose();
    this.renderer.dispose();
  }
}
