/**
 * Lightweight canvas plot for live scientific data: lines and points, linear axes,
 * a legend (with direct identity, never colour alone), hover crosshair + tooltip,
 * HiDPI rendering and CSV export of exactly what is drawn.
 */
import { h, toCSV } from './dom';

export interface Series {
  name: string;
  x: ArrayLike<number>;
  y: ArrayLike<number>;
  color?: string;
  mode?: 'line' | 'points' | 'both';
  dash?: number[];
}

export interface PlotOptions {
  title: string;
  xLabel: string;
  yLabel: string;
  xRange?: [number, number];
  yRange?: [number, number];
  /** Horizontal reference line (e.g. y = 0 or g = 1). */
  yRef?: number;
  height?: number;
  /** Values in tooltips. */
  fmt?: (v: number) => string;
  /** Custom legend (overrides the per-series legend). */
  legend?: { name: string; color: string; dash?: number[]; points?: boolean }[];
}

const COLORS = ['#338ced', '#00a888', '#d28e05', '#9887ef', '#e0607e'];

function niceTicks(lo: number, hi: number, n = 5): number[] {
  const span = hi - lo || 1;
  const raw = span / n;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => span / s <= n + 1) ?? raw;
  const out: number[] = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi + step * 1e-9; v += step) out.push(Math.abs(v) < step * 1e-9 ? 0 : v);
  return out;
}

const tickLabel = (v: number) => {
  const a = Math.abs(v);
  if (a !== 0 && (a < 1e-3 || a >= 1e5)) return v.toExponential(1).replace('-', '−');
  return String(Number(v.toPrecision(4))).replace('-', '−');
};

export class Plot {
  readonly el: HTMLElement;
  private canvas: HTMLCanvasElement;
  private legend: HTMLUListElement;
  private tip: HTMLElement;
  private series: Series[] = [];
  private hoverX: number | null = null;
  private frame = 0;
  private box = { l: 52, r: 12, t: 8, b: 34, w: 0, h: 0 };
  private xr: [number, number] = [0, 1];
  private yr: [number, number] = [0, 1];

  constructor(private o: PlotOptions) {
    this.canvas = h('canvas', { role: 'img', 'aria-label': o.title });
    if (o.height) this.canvas.style.height = `${o.height}px`;
    this.legend = h('ul', { class: 'plot__legend' });
    this.tip = h('div', { class: 'plot__tip', hidden: true });
    this.el = h('figure', { class: 'plot' }, h('figcaption', {}, o.title), this.canvas, this.legend, this.tip);
    new ResizeObserver(() => this.schedule()).observe(this.canvas);
    this.canvas.addEventListener('pointermove', (e) => {
      const r = this.canvas.getBoundingClientRect();
      const px = e.clientX - r.left;
      if (px < this.box.l || px > r.width - this.box.r) return this.leave();
      this.hoverX = this.xr[0] + ((px - this.box.l) / (r.width - this.box.l - this.box.r)) * (this.xr[1] - this.xr[0]);
      this.schedule();
    });
    this.canvas.addEventListener('pointerleave', () => this.leave());
  }

  private leave() {
    this.hoverX = null;
    this.tip.hidden = true;
    this.schedule();
  }

  setOptions(o: Partial<PlotOptions>): void {
    this.o = { ...this.o, ...o };
    this.schedule();
  }

  set(series: Series[]): void {
    this.series = series;
    const items = this.o.legend ?? (series.length > 1 ? series.map((s, i) => ({ name: s.name, color: s.color ?? COLORS[i % COLORS.length], dash: s.dash, points: s.mode === 'points' })) : []);
    const key = JSON.stringify(items);
    if (this.legend.dataset.key !== key) {
      this.legend.dataset.key = key;
      this.legend.replaceChildren(
        ...items.map((it) => {
          const sw = it.points
            ? `background:${it.color};width:.55rem;height:.55rem;border-radius:50%`
            : it.dash
              ? `background:repeating-linear-gradient(90deg,${it.color} 0 ${it.dash[0] / 2}px,transparent ${it.dash[0] / 2}px ${(it.dash[0] + it.dash[1]) / 2}px)`
              : `background:${it.color}`;
          return h('li', {}, h('i', { style: sw }), it.name);
        }),
      );
    }
    this.schedule();
  }

  private schedule() {
    if (this.frame) return;
    this.frame = requestAnimationFrame(() => {
      this.frame = 0;
      this.draw();
    });
  }

  private range(): void {
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const s of this.series)
      for (let i = 0; i < s.x.length; i++) {
        const x = s.x[i], y = s.y[i];
        if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
    if (!Number.isFinite(x0)) {
      x0 = 0; x1 = 1; y0 = 0; y1 = 1;
    }
    if (this.o.yRef !== undefined) {
      y0 = Math.min(y0, this.o.yRef);
      y1 = Math.max(y1, this.o.yRef);
    }
    if (x1 === x0) x1 = x0 + 1;
    if (y1 === y0) {
      y0 -= Math.abs(y0) * 0.1 || 0.5;
      y1 += Math.abs(y1) * 0.1 || 0.5;
    }
    const pad = (y1 - y0) * 0.06;
    this.xr = this.o.xRange ?? [x0, x1];
    this.yr = this.o.yRange ?? [y0 - pad, y1 + pad];
  }

  private draw(): void {
    const c = this.canvas;
    const dpr = Math.min(2, devicePixelRatio || 1);
    const W = c.clientWidth, H = c.clientHeight;
    if (!W || !H) return;
    if (c.width !== Math.round(W * dpr)) c.width = Math.round(W * dpr);
    if (c.height !== Math.round(H * dpr)) c.height = Math.round(H * dpr);
    const g = c.getContext('2d')!;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, W, H);
    this.range();
    const { l, r, t, b } = this.box;
    const pw = W - l - r, ph = H - t - b;
    const [x0, x1] = this.xr, [y0, y1] = this.yr;
    const X = (v: number) => l + ((v - x0) / (x1 - x0)) * pw;
    const Y = (v: number) => t + ph - ((v - y0) / (y1 - y0)) * ph;

    g.font = '11px "Geist Mono Variable", ui-monospace, monospace';
    g.lineWidth = 1;
    g.strokeStyle = 'rgba(236,234,228,0.09)';
    g.fillStyle = 'rgba(236,234,228,0.62)';
    g.textAlign = 'right';
    g.textBaseline = 'middle';
    for (const v of niceTicks(y0, y1)) {
      const y = Math.round(Y(v)) + 0.5;
      g.beginPath();
      g.moveTo(l, y);
      g.lineTo(l + pw, y);
      g.stroke();
      g.fillText(tickLabel(v), l - 6, y);
    }
    g.textAlign = 'center';
    g.textBaseline = 'top';
    for (const v of niceTicks(x0, x1, Math.max(3, Math.floor(pw / 80)))) {
      const x = Math.round(X(v)) + 0.5;
      g.beginPath();
      g.moveTo(x, t);
      g.lineTo(x, t + ph);
      g.stroke();
      g.fillText(tickLabel(v), x, t + ph + 5);
    }
    g.font = '12px "Bricolage Grotesque Variable", system-ui, sans-serif';
    g.fillStyle = 'rgba(236,234,228,0.75)';
    g.fillText(this.o.xLabel, l + pw / 2, H - 14);
    g.save();
    g.translate(11, t + ph / 2);
    g.rotate(-Math.PI / 2);
    g.textBaseline = 'middle';
    g.fillText(this.o.yLabel, 0, 0);
    g.restore();

    if (this.o.yRef !== undefined && this.o.yRef >= y0 && this.o.yRef <= y1) {
      g.strokeStyle = 'rgba(236,234,228,0.4)';
      g.setLineDash([3, 4]);
      g.beginPath();
      g.moveTo(l, Y(this.o.yRef));
      g.lineTo(l + pw, Y(this.o.yRef));
      g.stroke();
      g.setLineDash([]);
    }

    g.save();
    g.beginPath();
    g.rect(l, t, pw, ph);
    g.clip();
    this.series.forEach((s, i) => {
      const col = s.color ?? COLORS[i % COLORS.length];
      const mode = s.mode ?? 'line';
      g.strokeStyle = col;
      g.fillStyle = col;
      g.lineWidth = 2;
      g.lineJoin = 'round';
      g.setLineDash(s.dash ?? []);
      if (mode !== 'points') {
        g.beginPath();
        let pen = false;
        for (let k = 0; k < s.x.length; k++) {
          const yv = s.y[k];
          if (!Number.isFinite(yv)) {
            pen = false;
            continue;
          }
          const px = X(s.x[k]), py = Y(yv);
          if (pen) g.lineTo(px, py);
          else g.moveTo(px, py);
          pen = true;
        }
        g.stroke();
      }
      g.setLineDash([]);
      if (mode !== 'line')
        for (let k = 0; k < s.x.length; k++) {
          if (!Number.isFinite(s.y[k])) continue;
          g.beginPath();
          g.arc(X(s.x[k]), Y(s.y[k]), 3.5, 0, Math.PI * 2);
          g.fill();
          g.strokeStyle = '#191c20';
          g.lineWidth = 1.5;
          g.stroke();
        }
    });
    g.restore();

    // Crosshair: nearest sample in each series.
    if (this.hoverX !== null && this.series.length) {
      const hx = X(this.hoverX);
      g.strokeStyle = 'rgba(236,234,228,0.45)';
      g.lineWidth = 1;
      g.beginPath();
      g.moveTo(hx, t);
      g.lineTo(hx, t + ph);
      g.stroke();
      const f = this.o.fmt ?? ((v: number) => tickLabel(v));
      const parts: string[] = [];
      let tipY = t + ph;
      let nearX = this.hoverX;
      this.series.forEach((s, i) => {
        let best = -1, bd = Infinity;
        for (let k = 0; k < s.x.length; k++) {
          const d = Math.abs(s.x[k] - (this.hoverX as number));
          if (d < bd) {
            bd = d;
            best = k;
          }
        }
        if (best < 0 || !Number.isFinite(s.y[best])) return;
        if (i === 0) nearX = s.x[best];
        const py = Y(s.y[best]);
        tipY = Math.min(tipY, py);
        g.fillStyle = s.color ?? COLORS[i % COLORS.length];
        g.beginPath();
        g.arc(X(s.x[best]), py, 4, 0, Math.PI * 2);
        g.fill();
        parts.push(`${this.series.length > 1 ? `${s.name} ` : ''}${f(s.y[best])}`);
      });
      if (parts.length) {
        this.tip.hidden = false;
        this.tip.textContent = `${this.o.xLabel.split(' (')[0]} ${f(nearX)}: ${parts.join(', ')}`;
        const fig = this.el.getBoundingClientRect();
        const cr = c.getBoundingClientRect();
        const left = Math.min(Math.max(cr.left - fig.left + hx, 90), fig.width - 90);
        this.tip.style.left = `${left}px`;
        this.tip.style.top = `${cr.top - fig.top + Math.max(tipY, 24)}px`;
      }
    }
  }

  /** CSV of every series as drawn (long format). */
  csv(): string {
    const rows: (number | string)[][] = [];
    for (const s of this.series) for (let i = 0; i < s.x.length; i++) rows.push([s.name, s.x[i], s.y[i]]);
    return toCSV(['series', this.o.xLabel, this.o.yLabel], rows);
  }
}
