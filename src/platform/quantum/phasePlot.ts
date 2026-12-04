/**
 * 1D complex wavefunction view: |ψ|² filled and coloured by phase arg(ψ),
 * with Re ψ, Im ψ and the potential V(x) drawn as lines. A phase wheel legend
 * explains the colours, and every curve also has a text legend.
 */
import { h } from '../dom';

export interface WaveFrame {
  x: ArrayLike<number>;
  re: ArrayLike<number>;
  im: ArrayLike<number>;
  V?: ArrayLike<number>;
  /** Horizontal energy line (same units as V). */
  E?: number;
  /** Vertical markers, e.g. barrier edges. */
  marks?: number[];
}

export const phaseColor = (re: number, im: number, light = 58) => `hsl(${(((Math.atan2(im, re) * 180) / Math.PI + 360) % 360).toFixed(0)} 78% ${light}%)`;

export class PhasePlot {
  readonly el: HTMLElement;
  private canvas: HTMLCanvasElement;
  private f: WaveFrame | null = null;
  private frame = 0;
  showParts = true;
  constructor(
    title: string,
    private opts: { xLabel: string; densityMax?: number; vRange?: [number, number]; height?: number },
  ) {
    this.canvas = h('canvas', { role: 'img', 'aria-label': title });
    this.canvas.style.height = `${opts.height ?? 260}px`;
    this.canvas.style.width = '100%';
    const wheel = h('canvas', { width: 28, height: 28, 'aria-hidden': 'true', style: 'width:14px;height:14px;display:inline-block;vertical-align:middle' });
    const g = wheel.getContext('2d');
    if (g)
      for (let a = 0; a < 360; a += 4) {
        g.fillStyle = `hsl(${a} 78% 58%)`;
        g.beginPath();
        g.moveTo(14, 14);
        g.arc(14, 14, 14, (a * Math.PI) / 180, ((a + 5) * Math.PI) / 180);
        g.fill();
      }
    this.el = h(
      'figure',
      { class: 'plot' },
      h('figcaption', {}, title),
      this.canvas,
      h(
        'ul',
        { class: 'plot__legend' },
        h('li', {}, wheel, '|ψ|², coloured by phase arg ψ'),
        h('li', {}, h('i', { style: 'background:#eceae4' }), 'Re ψ'),
        h('li', {}, h('i', { style: 'background:repeating-linear-gradient(90deg,#eceae4 0 3px,transparent 3px 6px)' }), 'Im ψ'),
        h('li', {}, h('i', { style: 'background:#d28e05' }), 'Potential V(x)'),
      ),
    );
    new ResizeObserver(() => this.schedule()).observe(this.canvas);
  }
  set(f: WaveFrame) {
    this.f = f;
    this.schedule();
  }
  private schedule() {
    if (!this.frame) this.frame = requestAnimationFrame(() => ((this.frame = 0), this.draw()));
  }
  private draw() {
    const c = this.canvas, f = this.f;
    const dpr = Math.min(2, devicePixelRatio || 1);
    const W = c.clientWidth, H = c.clientHeight;
    if (!W || !H || !f) return;
    c.width = Math.round(W * dpr);
    c.height = Math.round(H * dpr);
    const g = c.getContext('2d')!;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, W, H);
    const l = 8, r = 8, t = 8, b = 26;
    const pw = W - l - r, ph = H - t - b;
    const n = f.x.length;
    const x0 = f.x[0], x1 = f.x[n - 1];
    const X = (v: number) => l + ((v - x0) / (x1 - x0)) * pw;
    let dmax = this.opts.densityMax ?? 0;
    if (!dmax) for (let i = 0; i < n; i++) dmax = Math.max(dmax, f.re[i] ** 2 + f.im[i] ** 2);
    dmax = dmax || 1;
    const amp = Math.sqrt(dmax);
    const base = t + ph * 0.62; // zero line for Re/Im; density grows upward from here
    const Yd = (d: number) => base - (d / dmax) * ph * 0.58;
    const Ya = (a: number) => base - (a / amp) * ph * 0.3;
    // axis
    g.strokeStyle = 'rgba(236,234,228,0.25)';
    g.beginPath();
    g.moveTo(l, base + 0.5);
    g.lineTo(l + pw, base + 0.5);
    g.stroke();
    // phase-coloured density, column by column
    const cols = Math.min(pw, 900);
    for (let k = 0; k < cols; k++) {
      const i = Math.floor((k / cols) * (n - 1));
      const d = f.re[i] ** 2 + f.im[i] ** 2;
      if (d < dmax * 1e-4) continue;
      const px = l + (k / cols) * pw;
      g.fillStyle = phaseColor(f.re[i], f.im[i]);
      g.fillRect(px, Yd(d), pw / cols + 0.6, base - Yd(d));
    }
    // potential
    if (f.V) {
      let vmin = Infinity, vmax = -Infinity;
      for (let i = 0; i < n; i++) {
        vmin = Math.min(vmin, f.V[i]);
        vmax = Math.max(vmax, f.V[i]);
      }
      const [v0, v1] = this.opts.vRange ?? [Math.min(0, vmin, f.E ?? 0), Math.max(vmax, (f.E ?? 0) * 1.2, 1e-9)];
      const YV = (v: number) => t + ph - ((v - v0) / (v1 - v0 || 1)) * ph * 0.95;
      g.strokeStyle = '#d28e05';
      g.lineWidth = 2;
      g.beginPath();
      for (let i = 0; i < n; i += Math.max(1, Math.floor(n / 1200))) {
        const y = YV(Math.min(v1, Math.max(v0, f.V[i])));
        if (i === 0) g.moveTo(X(f.x[i]), y);
        else g.lineTo(X(f.x[i]), y);
      }
      g.stroke();
      if (f.E !== undefined) {
        g.setLineDash([4, 4]);
        g.strokeStyle = 'rgba(210,142,5,0.7)';
        g.lineWidth = 1;
        g.beginPath();
        g.moveTo(l, YV(f.E));
        g.lineTo(l + pw, YV(f.E));
        g.stroke();
        g.setLineDash([]);
        g.fillStyle = 'rgba(236,234,228,0.7)';
        g.font = '11px "Geist Mono Variable", monospace';
        g.fillText('⟨E⟩', l + 4, YV(f.E) - 4);
      }
    }
    if (this.showParts) {
      const parts: [ArrayLike<number>, number[]][] = [[f.re, []], [f.im, [3, 3]]];
      for (const [arr, dash] of parts) {
        g.strokeStyle = 'rgba(236,234,228,0.85)';
        g.lineWidth = 1.25;
        g.setLineDash(dash);
        g.beginPath();
        for (let k = 0; k <= cols; k++) {
          const i = Math.floor((k / cols) * (n - 1));
          const px = l + (k / cols) * pw;
          if (k === 0) g.moveTo(px, Ya(arr[i]));
          else g.lineTo(px, Ya(arr[i]));
        }
        g.stroke();
      }
      g.setLineDash([]);
    }
    for (const m of f.marks ?? []) {
      g.strokeStyle = 'rgba(236,234,228,0.3)';
      g.beginPath();
      g.moveTo(X(m), t);
      g.lineTo(X(m), t + ph);
      g.stroke();
    }
    g.fillStyle = 'rgba(236,234,228,0.62)';
    g.font = '11px "Geist Mono Variable", monospace';
    g.textAlign = 'left';
    g.fillText(String(Number(x0.toPrecision(3))).replace('-', '−'), l, H - 8);
    g.textAlign = 'right';
    g.fillText(String(Number(x1.toPrecision(3))).replace('-', '−'), l + pw, H - 8);
    g.textAlign = 'center';
    g.font = '12px "Bricolage Grotesque Variable", system-ui';
    g.fillText(this.opts.xLabel, l + pw / 2, H - 8);
  }
}
