import type { ChapterId } from '../app/director';
import { savePrefs, type MotionMode, type Store } from '../app/store';
import type { QualityPreference } from '../performance/quality';

const LABELS: Record<ChapterId, string> = {
  genesis: 'Genesis',
  crystallization: 'Crystallization',
  dissolution: 'Dissolution',
  liquid: 'Liquid state',
  laboratory: 'Laboratory',
  singularity: 'Singularity',
};

/** Critically damped-ish spring for the nav lens. Returns velocity for the stretch effect. */
class Spring {
  v = 0;
  constructor(public x: number, private k = 260, private c = 24) {}
  step(target: number, dt: number): number {
    const a = (target - this.x) * this.k - this.v * this.c;
    this.v += a * dt;
    this.x += this.v * dt;
    return this.v;
  }
}

export class Chrome {
  private header = document.querySelector<HTMLElement>('.masthead')!;
  private nav = document.querySelector<HTMLElement>('.chapters')!;
  private links = Array.from(document.querySelectorAll<HTMLAnchorElement>('.chapters a[data-chapter]'));
  private rail = document.querySelector<HTMLElement>('.rail')!;
  private railLabel = document.querySelector<HTMLElement>('.rail__label')!;
  private motionBtn = document.getElementById('motion-toggle') as HTMLButtonElement;
  private settings = document.getElementById('settings') as HTMLDialogElement;
  private chaptersDialog = document.getElementById('chapters-dialog') as HTMLDialogElement;
  private lensX = new Spring(0);
  private lensW = new Spring(0);
  private active: ChapterId | null = null;
  get activeChapter(): ChapterId | null {
    return this.active;
  }
  private tone: 'light' | 'dark' | null = null;
  private lastStats = 0;
  onQualityChange: (() => void) | null = null;
  onRestart: (() => void) | null = null;
  statsProvider: (() => Record<string, string>) | null = null;

  constructor(private store: Store) {
    this.bind();
    window.addEventListener('resize', () => this.measureLens());
    this.syncMotion();
    this.syncSettings();
    store.subscribe((s, p) => {
      if (s.motion !== p.motion) this.syncMotion();
      if (s.quality !== p.quality || s.motion !== p.motion || s.tier !== p.tier) this.syncSettings();
    });
  }

  private bind(): void {
    this.motionBtn.addEventListener('click', () => {
      const s = this.store.get();
      // Pausing remembers nothing else; resuming returns to the system preference.
      const sys = matchMedia('(prefers-reduced-motion: reduce)').matches ? 'reduced' : 'full';
      this.setMotion(s.motion === 'paused' ? sys : 'paused');
    });
    const settingsOpen = document.getElementById('settings-open')!;
    const chaptersOpen = document.getElementById('chapters-open')!;
    settingsOpen.addEventListener('click', () => this.open(this.settings));
    chaptersOpen.addEventListener('click', () => this.open(this.chaptersDialog));
    // Return focus to the opener explicitly: Safari doesn't focus buttons on click,
    // so the dialog's own focus restoration would otherwise land on <body>.
    this.settings.addEventListener('close', () => settingsOpen.focus({ preventScroll: true }));
    this.chaptersDialog.addEventListener('close', () => chaptersOpen.focus({ preventScroll: true }));
    this.chaptersDialog.addEventListener('click', (e) => {
      if ((e.target as HTMLElement).closest('a')) this.chaptersDialog.close();
    });
    for (const d of [this.settings, this.chaptersDialog]) {
      // Light dismiss: clicking the backdrop closes the dialog.
      d.addEventListener('click', (e) => {
        if (e.target === d) d.close();
      });
    }
    this.settings.addEventListener('change', (e) => {
      const t = e.target as HTMLInputElement;
      if (t.name === 'quality') {
        this.store.set({ quality: t.value as QualityPreference });
        this.persist();
        this.onQualityChange?.();
      } else if (t.name === 'motion') {
        this.setMotion(t.value as MotionMode);
      }
    });
    document.querySelector('[data-restart]')?.addEventListener('click', () => this.onRestart?.());

    // Contextual lighting for glass: the specular highlight follows the pointer.
    window.addEventListener(
      'pointermove',
      (e) => {
        if (e.pointerType !== 'mouse') return;
        const el = (e.target as HTMLElement).closest?.<HTMLElement>('.glass');
        if (!el) return;
        const r = el.getBoundingClientRect();
        el.style.setProperty('--lx', `${(((e.clientX - r.left) / r.width) * 100).toFixed(1)}%`);
        el.style.setProperty('--ly', `${(((e.clientY - r.top) / r.height) * 100).toFixed(1)}%`);
      },
      { passive: true },
    );
  }

  private open(d: HTMLDialogElement): void {
    if (d === this.settings) this.syncSettings();
    d.showModal();
  }

  private setMotion(m: MotionMode): void {
    this.store.set({ motion: m });
    this.persist();
  }

  private persist(): void {
    const s = this.store.get();
    savePrefs({ quality: s.quality, motion: s.motion });
  }

  private syncMotion(): void {
    const m = this.store.get().motion;
    document.documentElement.dataset.motion = m;
    const paused = m === 'paused';
    this.motionBtn.setAttribute('aria-pressed', String(paused));
    this.motionBtn.querySelector('.label')!.textContent = paused ? 'Resume motion' : 'Pause motion';
    this.motionBtn.setAttribute('aria-label', paused ? 'Resume motion' : 'Pause motion');
  }

  private syncSettings(): void {
    const s = this.store.get();
    this.settings.querySelectorAll<HTMLInputElement>('input[name="quality"]').forEach((i) => (i.checked = i.value === s.quality));
    this.settings.querySelectorAll<HTMLInputElement>('input[name="motion"]').forEach((i) => (i.checked = i.value === s.motion));
    this.updateStats(true);
  }

  updateStats(force = false): void {
    const now = performance.now();
    if (!force && (now - this.lastStats < 500 || !this.settings.open)) return;
    this.lastStats = now;
    const stats = this.statsProvider?.() ?? {};
    for (const [k, v] of Object.entries(stats)) {
      const el = this.settings.querySelector(`[data-stat="${k}"]`);
      if (el) el.textContent = v;
    }
    const det = this.settings.querySelector('[data-detected]');
    if (det && stats.detected) det.textContent = `currently ${stats.detected}`;
  }

  /** Called each frame with the active chapter, page progress and background luminance. */
  update(active: ChapterId, pageProgress: number, bgLum: number, dt: number): void {
    const tone = bgLum > 0.35 ? 'light' : 'dark';
    if (tone !== this.tone) {
      this.tone = tone;
      this.header.dataset.tone = tone;
      this.rail.dataset.tone = tone;
      document.querySelector('meta[name="theme-color"]')?.setAttribute('content', tone === 'light' ? '#D3D6DB' : '#08090B');
    }
    this.rail.style.setProperty('--progress', pageProgress.toFixed(4));
    if (active !== this.active) {
      this.active = active;
      this.railLabel.textContent = LABELS[active];
      for (const a of this.links) {
        if (a.dataset.chapter === active) a.setAttribute('aria-current', 'true');
        else a.removeAttribute('aria-current');
      }
      this.measureLens();
      // Keep the address bar pointing at the current chapter so a refresh returns here.
      if (location.hash !== `#${active}` && !document.fullscreenElement) {
        history.replaceState(null, '', `${location.pathname}${location.search}#${active}`);
      }
    }
    this.stepLens(dt);
  }

  private lensTarget: { x: number; w: number } | null = null;
  private lensSig = '';

  /** Measure the active link once (on chapter change or resize), never per frame. */
  measureLens(): void {
    const a = this.links.find((l) => l.dataset.chapter === this.active);
    if (!a || !this.nav.offsetParent) {
      this.lensTarget = null;
      return;
    }
    const navR = this.nav.getBoundingClientRect();
    const r = a.getBoundingClientRect();
    this.lensTarget = { x: r.left - navR.left, w: r.width };
  }

  private stepLens(dt: number): void {
    if (!this.lensTarget) return;
    const { x: tx, w: tw } = this.lensTarget;
    const reduced = this.store.get().motion !== 'full';
    const h = Math.min(dt, 1 / 30);
    let v = 0;
    if (reduced || this.lensW.x === 0) {
      this.lensX.x = tx;
      this.lensW.x = tw;
    } else {
      v = this.lensX.step(tx, h);
      this.lensW.step(tw, h);
    }
    // Moving glass stretches along its direction of travel, like a droplet.
    const stretch = 1 + Math.min(0.35, Math.abs(v) / 2200);
    const sig = `${this.lensX.x.toFixed(1)}|${this.lensW.x.toFixed(1)}|${stretch.toFixed(2)}`;
    if (sig === this.lensSig) return;
    this.lensSig = sig;
    this.nav.style.setProperty('--lens-x', `${this.lensX.x.toFixed(2)}px`);
    this.nav.style.setProperty('--lens-w', `${this.lensW.x.toFixed(2)}px`);
    this.nav.style.setProperty('--lens-stretch', stretch.toFixed(3));
  }
}
