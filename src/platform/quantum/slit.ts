/** Double-slit interference: analytic far-field pattern plus single detections drawn from |ψ|². */
import { deBroglie, doubleSlit } from '../../sci/quantum';
import { rng } from '../../sci/rng';
import { fmt, h, notes, prov, readouts, segmented, slider } from '../dom';
import { Plot } from '../plot';

type Particle = 'electron' | 'neutron' | 'c60';
const MASS: Record<Particle, [number, string]> = {
  electron: [9.1093837e-31, 'Electron'],
  neutron: [1.67492750e-27, 'Neutron'],
  c60: [720 * 1.66053907e-27, 'C₆₀ molecule'],
};

export function slitLab(root: HTMLElement): void {
  let particle: Particle = 'electron';
  let which = false;
  let hits: number[] = [];
  const R = rng(1801);
  const speed = slider({ id: 'ds-v', label: 'Speed', min: 2, max: 7, step: 0.01, value: 6, format: (v) => `${fmt(10 ** v, 3)} m/s` });
  const dS = slider({ id: 'ds-d', label: 'Slit separation d', min: 0.05, max: 5, step: 0.05, value: 1, format: (v) => `${v.toFixed(2)} μm` });
  const wS = slider({ id: 'ds-w', label: 'Slit width w', min: 0.02, max: 1, step: 0.01, value: 0.2, format: (v) => `${v.toFixed(2)} μm` });
  const pSeg = segmented<Particle>('Particle', [['electron', 'Electron'], ['neutron', 'Neutron'], ['c60', 'C₆₀']], particle, (v) => {
    particle = v;
    reset();
  });
  const whichBox = h('input', { type: 'checkbox' }) as HTMLInputElement;
  whichBox.addEventListener('change', () => {
    which = whichBox.checked;
    reset();
  });
  const screen = h('canvas', { role: 'img', 'aria-label': 'Detection screen: each dot is one particle arriving.', style: 'width:100%;height:150px' });
  const pattern = new Plot({ title: 'Probability on the screen', xLabel: 'Angle θ (mrad)', yLabel: 'Relative intensity' });
  const ro = readouts([
    ['lambda', 'de Broglie λ'],
    ['fringe', 'Fringe spacing'],
    ['n', 'Particles detected'],
  ]);
  const fire = (n: number) => {
    // Rejection sampling from the analytic intensity: each hit is an independent measurement.
    const { lambda, thetaMax } = geom();
    for (let k = 0; k < n; k++) {
      for (let tries = 0; tries < 200; tries++) {
        const th = (R() * 2 - 1) * thetaMax;
        if (R() < intensity(th, lambda)) {
          hits.push(th);
          break;
        }
      }
    }
    draw();
  };
  const intensity = (th: number, lambda: number) =>
    which ? doubleSlit(th, lambda, dS.get() * 1e-6, wS.get() * 1e-6, 1) : doubleSlit(th, lambda, dS.get() * 1e-6, wS.get() * 1e-6, 2);
  const geom = () => {
    const lambda = deBroglie(MASS[particle][0], 10 ** speed.get());
    const thetaMax = Math.min(Math.PI / 2, (2.2 * lambda) / (wS.get() * 1e-6));
    return { lambda, thetaMax };
  };
  const reset = () => {
    hits = [];
    draw();
  };
  const draw = () => {
    const { lambda, thetaMax } = geom();
    const th = Array.from({ length: 600 }, (_, i) => -thetaMax + (2 * thetaMax * i) / 599);
    pattern.set([{ name: which ? 'With which-path detection' : 'Both paths open', x: th.map((t) => t * 1e3), y: th.map((t) => intensity(t, lambda)) }]);
    const c = screen;
    const dpr = Math.min(2, devicePixelRatio || 1);
    const W = c.clientWidth, H = c.clientHeight;
    if (W && H) {
      c.width = Math.round(W * dpr);
      c.height = Math.round(H * dpr);
      const g = c.getContext('2d')!;
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.fillStyle = '#0c0d10';
      g.fillRect(0, 0, W, H);
      const R2 = rng(hits.length + 7);
      g.fillStyle = 'rgba(152,135,239,0.85)';
      for (const t of hits) {
        const x = W / 2 + (t / thetaMax) * (W / 2);
        g.fillRect(x, R2() * H, 1.6, 1.6);
      }
    }
    ro.set('lambda', `${fmt(lambda * 1e12, 4)} pm`);
    const sep = Math.asin(Math.min(1, lambda / (dS.get() * 1e-6)));
    ro.set('fringe', which ? 'no fringes: paths are distinguishable' : `${fmt(sep * 1e3, 3)} mrad`);
    ro.set('n', String(hits.length));
  };
  for (const s of [speed, dS, wS]) s.input.addEventListener('input', reset);
  const b1 = h('button', { class: 'btn btn--primary', type: 'button', onclick: () => fire(1) }, 'Send 1');
  const b100 = h('button', { class: 'btn', type: 'button', onclick: () => fire(100) }, 'Send 100');
  const b5k = h('button', { class: 'btn', type: 'button', onclick: () => fire(5000) }, 'Send 5,000');
  const bR = h('button', { class: 'btn', type: 'button', onclick: reset }, 'Clear');
  new ResizeObserver(draw).observe(screen);
  root.append(
    h(
      'div',
      { class: 'lab' },
      h('div', { class: 'lab__controls' }, pSeg.el, speed.el, dS.el, wS.el, h('label', { class: 'check' }, whichBox, 'Detect which slit each particle passes'), h('div', { class: 'btns' }, b1, b100, b5k, bR)),
      h(
        'div',
        { class: 'lab__stage' },
        h('div', { class: 'btns' }, prov('analytical', 'Fraunhofer diffraction formula'), prov('simulation', 'Detections are random samples from that distribution')),
        h('figure', { class: 'plot' }, h('figcaption', {}, 'Detection screen'), screen, h('p', { class: 'ctl__hint' }, 'Each dot is one particle. Single arrivals look random; the pattern appears only statistically.')),
        pattern.el,
        ro.el,
      ),
    ),
    notes({
      equations: [
        'I(\\theta) = \\cos^2\\!\\left(\\frac{\\pi d\\sin\\theta}{\\lambda}\\right)\\,\\mathrm{sinc}^2\\!\\left(\\frac{\\pi w\\sin\\theta}{\\lambda}\\right),\\qquad \\lambda = \\frac{h}{mv}',
        '\\text{which-path known: } I = |\\psi_1|^2 + |\\psi_2|^2 \\ (\\text{no interference term})',
      ],
      variables: [
        ['d,\\ w', 'Centre-to-centre slit separation and slit width.'],
        ['\\lambda', 'de Broglie wavelength from the particle’s mass and speed (non-relativistic).'],
      ],
      assumptions: ['Far field (Fraunhofer): the screen is far from the slits compared with d²/λ.', 'A perfectly monochromatic, coherent source and ideal slits.', 'Which-path detection is modelled as complete decoherence.'],
      method: ['The intensity is analytic. Detections are independent random samples (rejection sampling, seed 1801) from it.'],
      limitations: [
        'For C₆₀ the real experiments used gratings with ~100 nm periods and a velocity spread, which blurs the fringes.',
        'Speeds above ~10⁷ m/s for electrons need relativistic corrections to λ (about 0.06% at 10⁷ m/s).',
        'Partial which-path information gives partially visible fringes; only the two limits are shown.',
      ],
      references: [
        { text: 'Tonomura, A. et al. (1989). Demonstration of single-electron buildup of an interference pattern. Am. J. Phys. 57, 117.', doi: '10.1119/1.16104' },
        { text: 'Arndt, M. et al. (1999). Wave–particle duality of C₆₀ molecules. Nature 401, 680.', doi: '10.1038/44348' },
      ],
    }),
  );
}
