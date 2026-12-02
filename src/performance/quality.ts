/**
 * Graphics quality tiers, capability-based tier selection and an adaptive
 * controller with hysteresis. Pure logic: no DOM or GL access, so it is unit-tested.
 */
export type Tier = 'high' | 'balanced' | 'low';
export type QualityPreference = Tier | 'auto';

export interface TierSettings {
  tier: Tier;
  /** Upper bound on device pixel ratio. */
  dprCap: number;
  /** Raymarch step budget. */
  steps: number;
  /** Particle simulation texture side (count = side²). */
  particleSide: number;
  fluidSim: number;
  fluidDye: number;
  pressureIterations: number;
  /** Ambient occlusion + chromatic dispersion in the raymarcher. */
  rich: boolean;
}

export const TIERS: Record<Tier, TierSettings> = {
  high: { tier: 'high', dprCap: 2, steps: 96, particleSide: 256, fluidSim: 192, fluidDye: 1024, pressureIterations: 24, rich: true },
  balanced: { tier: 'balanced', dprCap: 1.5, steps: 72, particleSide: 160, fluidSim: 128, fluidDye: 512, pressureIterations: 16, rich: true },
  low: { tier: 'low', dprCap: 1, steps: 48, particleSide: 96, fluidSim: 64, fluidDye: 256, pressureIterations: 10, rich: false },
};

export const TIER_ORDER: readonly Tier[] = ['low', 'balanced', 'high'];

export interface Capabilities {
  webgl2: boolean;
  /** WebGL is only available through a software rasteriser. */
  softwareOnly?: boolean;
  floatTargets: boolean;
  /** Unmasked GPU renderer string, when exposed. */
  gpu: string;
  cores: number;
  memoryGb: number | null;
  coarsePointer: boolean;
  screenArea: number;
}

const SOFTWARE_GPU = /swiftshader|llvmpipe|software|basic render|mesa offscreen/i;
const INTEGRATED_GPU = /intel|mali|adreno [1-5]\d\d\b|powervr|videocore/i;

export function isSoftwareRenderer(gpu: string): boolean {
  return SOFTWARE_GPU.test(gpu);
}

/** Choose the starting tier from device capabilities. Deliberately conservative. */
export function detectTier(c: Capabilities): Tier {
  if (!c.webgl2 || !c.floatTargets) return 'low';
  if (isSoftwareRenderer(c.gpu)) return 'low';
  if (c.memoryGb !== null && c.memoryGb <= 2) return 'low';
  if (c.coarsePointer) return c.cores >= 6 && !INTEGRATED_GPU.test(c.gpu) ? 'balanced' : 'low';
  if (INTEGRATED_GPU.test(c.gpu) || c.cores <= 4) return 'balanced';
  return 'high';
}

export function resolveTier(pref: QualityPreference, detected: Tier): Tier {
  return pref === 'auto' ? detected : pref;
}

export interface AdaptiveConfig {
  /** Target frame time in ms. */
  targetMs: number;
  minScale: number;
  maxScale: number;
  /** Seconds a condition must persist before acting. */
  downAfter: number;
  upAfter: number;
  /** Seconds at minimum scale while still slow before dropping a tier. */
  tierDownAfter: number;
}

export const DEFAULT_ADAPTIVE: AdaptiveConfig = {
  targetMs: 1000 / 58,
  minScale: 0.55,
  maxScale: 1,
  downAfter: 0.75,
  upAfter: 3,
  tierDownAfter: 2.5,
};

export interface AdaptiveDecision {
  scale: number;
  /** Set when the controller wants a lower tier. Only emitted in auto mode. */
  tierDown: boolean;
}

/**
 * Adaptive resolution controller.
 * - Smooths frame time with an EMA so single hitches don't trigger changes.
 * - Scales down quickly, scales up slowly (asymmetric hysteresis).
 * - Only requests a tier drop after sustained slowness at minimum scale.
 * - Never raises the tier on its own, so it cannot oscillate between tiers.
 */
export class AdaptiveQuality {
  scale: number;
  private ema: number;
  private slowFor = 0;
  private fastFor = 0;
  private floorFor = 0;
  /** Fast-settling frame time, used only to judge whether a scale-down helped. */
  private recent: number;
  /** `recent` just before the last scale-down. */
  private beforeDrop: number | null = null;
  private target: number;
  constructor(private cfg: AdaptiveConfig = DEFAULT_ADAPTIVE, initialScale = 1) {
    this.scale = initialScale;
    this.ema = cfg.targetMs;
    this.recent = cfg.targetMs;
    this.target = cfg.targetMs;
  }

  /** Current frame-time target. Rises above the configured one when the display itself is capped. */
  get targetMs(): number {
    return this.target;
  }

  get averageMs(): number {
    return this.ema;
  }

  reset(scale = this.scale): void {
    this.scale = scale;
    this.ema = this.cfg.targetMs;
    this.slowFor = this.fastFor = this.floorFor = 0;
    this.beforeDrop = null;
    this.recent = this.cfg.targetMs;
    this.target = this.cfg.targetMs;
  }

  /** Feed one frame. `frameMs` is the measured frame interval. */
  update(frameMs: number, auto: boolean): AdaptiveDecision {
    // Ignore hitches from tab switches or GC pauses entirely.
    const ms = Math.min(frameMs, 100);
    const dt = ms / 1000;
    this.ema += (ms - this.ema) * 0.08;
    this.recent += (ms - this.recent) * 0.3;
    const { minScale, maxScale, downAfter, upAfter, tierDownAfter } = this.cfg;
    const targetMs = this.target;
    let tierDown = false;

    if (this.ema > targetMs * 1.18) {
      this.slowFor += dt;
      this.fastFor = 0;
    } else if (this.ema < targetMs * 0.92) {
      this.fastFor += dt;
      this.slowFor = 0;
    } else {
      this.slowFor = Math.max(0, this.slowFor - dt);
      this.fastFor = Math.max(0, this.fastFor - dt);
    }

    if (this.slowFor > downAfter && this.scale > minScale) {
      if (this.beforeDrop !== null && this.recent > this.beforeDrop * 0.95) {
        // The last drop in resolution didn't shorten frames: the limit is the display
        // cadence (a 30 Hz power-saving cap, say), not the GPU. Accept that cadence
        // as the target and restore the resolution instead of degrading further.
        this.target = this.recent * 1.05;
        this.scale = Math.min(maxScale, this.scale + 0.1);
        this.beforeDrop = null;
      } else {
        this.beforeDrop = this.recent;
        this.scale = Math.max(minScale, this.scale - 0.1);
      }
      this.slowFor = 0;
    } else if (this.fastFor > upAfter && this.target > this.cfg.targetMs && this.ema < this.cfg.targetMs * 1.05) {
      // The display cap has lifted (back on mains power, say): aim for full frame rate again.
      this.target = this.cfg.targetMs;
      this.fastFor = 0;
    } else if (this.fastFor > upAfter && this.scale < maxScale) {
      this.scale = Math.min(maxScale, this.scale + 0.05);
      this.fastFor = 0;
    }

    if (this.scale <= minScale + 1e-6 && this.ema > targetMs * 1.18) {
      this.floorFor += dt;
      if (auto && this.floorFor > tierDownAfter) {
        tierDown = true;
        this.floorFor = 0;
      }
    } else {
      this.floorFor = 0;
    }
    return { scale: this.scale, tierDown };
  }
}

export function lowerTier(t: Tier): Tier {
  const i = TIER_ORDER.indexOf(t);
  return TIER_ORDER[Math.max(0, i - 1)];
}
