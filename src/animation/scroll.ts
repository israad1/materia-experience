import { CHAPTERS, type ChapterId, type Metrics } from '../app/director';
import { coverage, stickyProgress } from '../utilities/math';

/**
 * Measures chapter sections once per layout change and turns scroll position
 * into per-chapter progress/coverage. Native scrolling is untouched.
 */
export class ScrollModel {
  private rects = new Map<ChapterId, { top: number; height: number; el: HTMLElement }>();
  private ro: ResizeObserver;
  vw = window.innerWidth;
  vh = window.innerHeight;
  velocity = 0;
  private lastY = window.scrollY;
  private lastT = performance.now();

  constructor() {
    this.ro = new ResizeObserver(() => this.measure());
    for (const id of CHAPTERS) {
      const el = document.getElementById(id);
      if (el) this.ro.observe(el);
    }
    this.measure();
  }

  measure(): void {
    this.vw = window.innerWidth;
    this.vh = window.innerHeight;
    const y = window.scrollY;
    for (const id of CHAPTERS) {
      const el = document.getElementById(id);
      if (!el) continue;
      const r = el.getBoundingClientRect();
      this.rects.set(id, { top: r.top + y, height: r.height, el });
    }
  }

  /** Per-frame metrics. Also updates a smoothed scroll velocity (px/s). */
  metrics(now: number): Metrics {
    const y = window.scrollY;
    const dt = Math.max(1, now - this.lastT) / 1000;
    const v = (y - this.lastY) / dt;
    this.velocity += (v - this.velocity) * 0.2;
    this.lastY = y;
    this.lastT = now;
    const chapters = {} as Metrics['chapters'];
    for (const id of CHAPTERS) {
      const r = this.rects.get(id);
      chapters[id] = r
        ? { progress: stickyProgress(r.top, r.height, y, this.vh), coverage: coverage(r.top, r.height, y, this.vh) }
        : { progress: 0, coverage: 0 };
    }
    return { vw: this.vw, vh: this.vh, chapters };
  }

  /** Viewport-relative top of a chapter's sticky stage, derived from cached measurements. */
  stageTop(id: ChapterId): number {
    const r = this.rects.get(id);
    if (!r) return 0;
    const y = window.scrollY;
    const offset = r.top - y;
    return offset > 0 ? offset : Math.min(0, r.top + r.height - this.vh - y);
  }

  element(id: ChapterId): HTMLElement | undefined {
    return this.rects.get(id)?.el;
  }

  dispose(): void {
    this.ro.disconnect();
  }
}
