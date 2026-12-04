/** Stationary states and superpositions: particle in a box and harmonic oscillator (analytic). */
import { boxEnergy, boxPsi, hoEnergy, hoPsiAll, superpose } from '../../sci/quantum';
import { fmt, h, notes, prov, readouts, segmented, slider } from '../dom';
import { PhasePlot } from './phasePlot';

type System = 'box' | 'ho';
const NS = 5;

export function wellsLab(root: HTMLElement): void {
  let sys: System = 'box';
  const L = 1; // box width (a.u.)
  const coeffs = [1, 1, 0, 0, 0];
  let t = 0;
  let playing = false;
  let last = 0;
  const plot = new PhasePlot('Ψ(x, t): superposition of eigenstates', { xLabel: 'Position x', height: 280 });
  const ro = readouts([
    ['t', 'Time t'],
    ['E', '⟨E⟩'],
    ['x', '⟨x⟩'],
    ['T', 'Revival period'],
  ]);
  const sysSeg = segmented<System>('System', [['box', 'Particle in a box'], ['ho', 'Harmonic oscillator']], sys, (v) => {
    sys = v;
    t = 0;
    render();
  });
  const sliders = coeffs.map((c, i) =>
    slider({
      id: `w-c${i}`,
      label: `Weight of state ${i + 1}`,
      min: 0,
      max: 1,
      step: 0.05,
      value: c,
      format: (v) => v.toFixed(2),
      onInput: (v) => {
        coeffs[i] = v;
        render();
      },
    }),
  );
  const play = h('button', { class: 'btn btn--primary', type: 'button' }, 'Play');
  const reset = h('button', { class: 'btn', type: 'button' }, 'Reset time');
  play.addEventListener('click', () => {
    playing = !playing;
    play.textContent = playing ? 'Pause' : 'Play';
    last = performance.now();
    if (playing) requestAnimationFrame(tick);
  });
  reset.addEventListener('click', () => {
    t = 0;
    render();
  });
  const speedRef = () => (sys === 'box' ? (2 * Math.PI) / (boxEnergy(2, L) - boxEnergy(1, L)) : 2 * Math.PI);
  const tick = (now: number) => {
    if (!playing) return;
    // One revival period every 6 s of wall time.
    t += ((now - last) / 6000) * speedRef();
    last = now;
    render();
    requestAnimationFrame(tick);
  };

  const render = () => {
    const nPts = 500;
    const [xa, xb] = sys === 'box' ? [0, L] : [-6, 6];
    const x = Array.from({ length: nPts }, (_, i) => xa + ((xb - xa) * i) / (nPts - 1));
    const re = new Float64Array(nPts), im = new Float64Array(nPts), V = new Float64Array(nPts);
    const E = (k: number) => (sys === 'box' ? boxEnergy(k + 1, L) : hoEnergy(k));
    let sumC = 0, sumE = 0;
    coeffs.forEach((c, k) => {
      sumC += c * c;
      sumE += c * c * E(k);
    });
    let mx = 0, norm = 0;
    const dx = (xb - xa) / (nPts - 1);
    x.forEach((xi, i) => {
      const hp = sys === 'ho' ? hoPsiAll(NS, xi) : null;
      const [r, m] = superpose(coeffs, (k) => (sys === 'box' ? boxPsi(k + 1, xi, L) : hp![k]), E, t);
      re[i] = r;
      im[i] = m;
      V[i] = sys === 'box' ? 0 : 0.5 * xi * xi;
      mx += xi * (r * r + m * m) * dx;
      norm += (r * r + m * m) * dx;
    });
    const Emean = sumC ? sumE / sumC : NaN;
    plot.set({ x, re, im, V: sys === 'ho' ? V : undefined, E: sys === 'ho' ? Emean : undefined, marks: sys === 'box' ? [0, L] : [] });
    const unitE = sys === 'box' ? 'ħ²/(mL²)' : 'ħω';
    ro.set('t', `${fmt(t, 3)} ${sys === 'box' ? 'mL²/ħ' : '1/ω'}`);
    ro.set('E', sumC ? `${fmt(Emean, 4)} ${unitE}` : 'choose a state');
    ro.set('x', sumC ? `${fmt(mx / norm, 3)} ${sys === 'box' ? 'L' : '√(ħ/mω)'}` : '—');
    const used = coeffs.map((c, k) => (c ? k : -1)).filter((k) => k >= 0);
    ro.set('T', used.length > 1 ? `${fmt(speedRef(), 4)} ${sys === 'box' ? 'mL²/ħ' : '1/ω'}` : 'stationary state: |Ψ|² does not change');
    sliders.forEach((s, k) => s.el.querySelector('label')!.replaceChildren(`n = ${sys === 'box' ? k + 1 : k}  (E = ${fmt(E(k), 3)} ${unitE})`));
  };

  root.append(
    h(
      'div',
      { class: 'lab' },
      h('div', { class: 'lab__controls' }, sysSeg.el, ...sliders.map((s) => s.el), h('div', { class: 'btns' }, play, reset), h('p', { class: 'ctl__hint' }, 'One eigenstate alone is stationary: only its phase rotates. Mix two and the density sloshes at the difference of their energies.')),
      h('div', { class: 'lab__stage' }, h('div', { class: 'btns' }, prov('analytical')), plot.el, ro.el),
    ),
    notes({
      equations: [
        '\\Psi(x,t) = \\sum_n c_n\\,\\psi_n(x)\\,e^{-iE_nt/\\hbar}',
        '\\text{Box: } \\psi_n = \\sqrt{\\tfrac{2}{L}}\\sin\\tfrac{n\\pi x}{L},\\quad E_n = \\frac{n^2\\pi^2\\hbar^2}{2mL^2}',
        '\\text{Oscillator: } \\psi_n = \\frac{1}{\\sqrt{2^n n!}}\\left(\\tfrac{m\\omega}{\\pi\\hbar}\\right)^{1/4} H_n(\\xi)\\,e^{-\\xi^2/2},\\quad E_n = \\left(n+\\tfrac12\\right)\\hbar\\omega',
      ],
      variables: [
        ['c_n', 'Real weights you choose; the state is renormalised so that $\\sum |c_n|^2 = 1$.'],
        ['\\xi = x\\sqrt{m\\omega/\\hbar}', 'Dimensionless position for the oscillator.'],
      ],
      assumptions: ['Infinitely high walls for the box; an exactly quadratic potential for the oscillator.', 'Time is shown in natural units of each system.'],
      method: ['Exact eigenfunctions; time evolution is analytic, so there is no numerical error beyond floating point.', 'Hermite functions use a normalised recurrence that is stable to high n.'],
      limitations: ['Only five states are offered; any finite superposition is exact but cannot represent arbitrary shapes.', 'Real molecular vibrations are anharmonic, so their levels are not evenly spaced.'],
      references: [{ text: 'Griffiths, D. J. & Schroeter, D. F. (2018). Introduction to Quantum Mechanics, 3rd ed., ch. 2. Cambridge University Press.' }],
    }),
  );
  render();
}
