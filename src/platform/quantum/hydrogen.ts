/** Hydrogenic orbitals: exact wavefunctions on a plane, radial distribution, energies and nodes. */
import { BOHR_A, HARTREE_EV, hydrogenEnergy, meanRadius, orbital, orbitalLabel, radialR, validQuantumNumbers } from '../../sci/quantum';
import { fmt, h, notes, prov, readouts, segmented, slider } from '../dom';
import { Plot } from '../plot';

type Plane = 'xz' | 'xy';

export function hydrogenLab(root: HTMLElement): void {
  let n = 3, l = 2, m = 0, Z = 1;
  let plane: Plane = 'xz';
  const q = new URLSearchParams(location.search);
  const qn = [Number(q.get('h.n')), Number(q.get('h.l')), Number(q.get('h.m'))];
  if (validQuantumNumbers(qn[0], qn[1], qn[2]) && qn[0] <= 6) [n, l, m] = qn;

  const canvas = h('canvas', { width: 360, height: 360, role: 'img', class: 'square' });
  const caption = h('p', { class: 'ctl__hint' });
  const ro = readouts([
    ['label', 'Orbital'],
    ['E', 'Energy Eₙ'],
    ['r', 'Mean radius ⟨r⟩'],
    ['rn', 'Radial nodes'],
    ['an', 'Angular nodes'],
    ['deg', 'Degeneracy of level n'],
  ]);
  const radial = new Plot({ title: 'Radial probability P(r) = r²R(r)²', xLabel: 'r (a₀)', yLabel: 'P(r) (1/a₀)' });

  const nS = slider({ id: 'h-n', label: 'Principal n', min: 1, max: 6, step: 1, value: n, onInput: (v) => ((n = v), fix(), draw()) });
  const lS = slider({ id: 'h-l', label: 'Orbital l', min: 0, max: 5, step: 1, value: l, format: (v) => `${v} (${'spdfgh'[v]})`, onInput: (v) => ((l = v), fix(), draw()) });
  const mS = slider({ id: 'h-m', label: 'Magnetic m (real combination)', min: -5, max: 5, step: 1, value: m, onInput: (v) => ((m = v), fix(), draw()) });
  const zS = slider({ id: 'h-z', label: 'Nuclear charge Z', min: 1, max: 6, step: 1, value: Z, hint: 'Z > 1 gives hydrogen-like ions (He⁺, Li²⁺…). Orbitals shrink as 1/Z, energies grow as Z².', onInput: (v) => ((Z = v), draw()) });
  const planeSeg = segmented<Plane>('Slice plane', [['xz', 'xz plane (y = 0)'], ['xy', 'xy plane (z = 0)']], plane, (v) => ((plane = v), draw()));

  /** Keep l < n and |m| ≤ l; reflect corrections back into the sliders. */
  const fix = () => {
    l = Math.min(l, n - 1);
    m = Math.max(-l, Math.min(l, m));
    lS.input.max = String(n - 1);
    mS.input.min = String(-l);
    mS.input.max = String(l);
    lS.set(l);
    mS.set(m);
  };

  const draw = () => {
    const E = hydrogenEnergy(n, Z);
    const rMean = meanRadius(n, l, Z);
    const extent = Math.max(4, 1.9 * (n * n) / Z + 4 / Z); // half-width in a₀
    const N = canvas.width;
    const img = canvas.getContext('2d')!.createImageData(N, N);
    const vals = new Float64Array(N * N);
    let max = 0;
    for (let j = 0; j < N; j++)
      for (let i = 0; i < N; i++) {
        const u = ((i + 0.5) / N - 0.5) * 2 * extent;
        const v = (0.5 - (j + 0.5) / N) * 2 * extent;
        const psi = plane === 'xz' ? orbital(n, l, m, u, 0, v, Z) : orbital(n, l, m, u, v, 0, Z);
        vals[j * N + i] = psi;
        max = Math.max(max, psi * psi);
      }
    // Sign of the real orbital: blue positive, amber negative. Brightness ∝ (|ψ|²/max)^0.5 for visibility.
    for (let k = 0; k < N * N; k++) {
      const p = vals[k];
      const a = max > 0 ? Math.sqrt((p * p) / max) : 0;
      const [r, g, b] = p >= 0 ? [51, 140, 237] : [210, 142, 5];
      img.data[4 * k] = 12 + (r - 12) * a;
      img.data[4 * k + 1] = 13 + (g - 13) * a;
      img.data[4 * k + 2] = 16 + (b - 16) * a;
      img.data[4 * k + 3] = 255;
    }
    const g = canvas.getContext('2d')!;
    g.putImageData(img, 0, 0);
    // nucleus and scale bar
    g.fillStyle = '#ff531f';
    g.beginPath();
    g.arc(N / 2, N / 2, 2.5, 0, Math.PI * 2);
    g.fill();
    const bar = Math.pow(10, Math.floor(Math.log10(extent)));
    const barPx = (bar / (2 * extent)) * N;
    g.fillStyle = 'rgba(236,234,228,0.9)';
    g.fillRect(12, N - 16, barPx, 2);
    g.font = '11px "Geist Mono Variable", monospace';
    g.fillText(`${bar} a₀ (${fmt(bar * BOHR_A, 2)} Å)`, 12, N - 22);
    g.fillText(plane === 'xz' ? 'z ↑  x →' : 'y ↑  x →', N - 70, 18);
    const label = orbitalLabel(n, l, m);
    canvas.setAttribute('aria-label', `Slice of the ${label} orbital in the ${plane} plane. Blue lobes are positive, amber negative.`);
    caption.textContent = `Exact ψ for ${label} on the ${plane} plane, ${fmt(2 * extent, 3)} a₀ across. Blue: ψ > 0; amber: ψ < 0; brightness ∝ |ψ|. The nucleus is the orange dot. Sign is a phase convention: only |ψ|² is measurable.`;
    ro.set('label', `${label}${Z > 1 ? ` (Z = ${Z})` : ''}`);
    ro.set('E', `${fmt(E, 5)} Eₕ = ${fmt(E * HARTREE_EV, 5)} eV`);
    ro.set('r', `${fmt(rMean, 4)} a₀ = ${fmt(rMean * BOHR_A, 4)} Å`);
    ro.set('rn', String(n - l - 1));
    ro.set('an', String(l));
    ro.set('deg', `n² = ${n * n} (2n² = ${2 * n * n} with spin)`);
    const rs = Array.from({ length: 400 }, (_, i) => (i / 399) * extent * 1.6);
    radial.set([{ name: 'P(r)', x: rs, y: rs.map((r) => r * r * radialR(n, l, r, Z) ** 2) }]);
    history.replaceState(null, '', `?h.n=${n}&h.l=${l}&h.m=${m}#hydrogen`);
  };

  root.append(
    h(
      'div',
      { class: 'lab' },
      h('div', { class: 'lab__controls' }, nS.el, lS.el, mS.el, zS.el, planeSeg.el),
      h(
        'div',
        { class: 'lab__stage' },
        h('div', { class: 'btns' }, prov('analytical', 'Exact solution of the Schrödinger equation for one electron')),
        h('div', { class: 'lab__plots' }, h('figure', { class: 'plot' }, h('figcaption', {}, 'Wavefunction on a plane'), canvas, caption), radial.el),
        ro.el,
      ),
    ),
    notes({
      equations: [
        '\\hat H\\psi = \\left[-\\tfrac12\\nabla^2 - \\tfrac{Z}{r}\\right]\\psi = E\\psi,\\qquad E_n = -\\frac{Z^2}{2n^2}\\,E_h',
        '\\psi_{nlm}(r,\\theta,\\phi) = R_{nl}(r)\\,Y_{lm}(\\theta,\\phi)',
        'R_{nl}(r) = \\sqrt{\\left(\\tfrac{2Z}{n}\\right)^3\\tfrac{(n-l-1)!}{2n\\,(n+l)!}}\\;e^{-\\rho/2}\\rho^{l}L^{2l+1}_{n-l-1}(\\rho),\\quad \\rho=\\tfrac{2Zr}{n}',
      ],
      variables: [
        ['a_0', 'Bohr radius, 0.529177 Å. All lengths here are in $a_0$.'],
        ['E_h', 'Hartree, 27.2114 eV. The ground state of hydrogen is −½ Eₕ = −13.606 eV.'],
        ['n,\\ l,\\ m', 'Principal ($n \\ge 1$), orbital ($0 \\le l < n$) and magnetic ($|m| \\le l$) quantum numbers.'],
        ['L^{\\alpha}_k', 'Generalised Laguerre polynomial.'],
      ],
      assumptions: [
        'One electron, a point nucleus of infinite mass, non-relativistic. No spin–orbit coupling, fine structure or Lamb shift.',
        'Real orbitals ($p_x$, $d_{xy}$…) are combinations of the complex $m$ and $-m$ states; they have the same energy.',
      ],
      method: [
        'Exact closed-form solution evaluated pointwise: Laguerre and associated Legendre polynomials by stable recurrences.',
        'Unit tests check normalisation, ⟨r⟩ = (3n² − l(l+1))/2Z, node counts and orthonormality of the angular functions.',
      ],
      limitations: [
        'A slice shows ψ on one plane only. An orbital is a three-dimensional function; py, for example, vanishes on the xz plane.',
        'This is a probability amplitude, not a path. The electron does not orbit along the coloured regions; |ψ|² gives the probability of finding it at each point when measured.',
        'For atoms with more than one electron, orbitals are only approximations (shapes are similar, energies are not).',
      ],
      references: [
        { text: 'Griffiths, D. J. & Schroeter, D. F. (2018). Introduction to Quantum Mechanics, 3rd ed., ch. 4. Cambridge University Press.' },
        { text: 'Bethe, H. A. & Salpeter, E. E. (1957). Quantum Mechanics of One- and Two-Electron Atoms. Springer.'},
      ],
    }),
  );
  fix();
  draw();
}
