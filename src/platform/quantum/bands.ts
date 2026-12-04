/** Tight-binding electronic bands: 1D chain, diatomic chain and graphene, with a numerical check. */
import { chainBand, diatomicBands, grapheneBands, hexPath, jacobiEigenvalues, ringHamiltonian } from '../../sci/quantum';
import { fmt, h, notes, prov, readouts, segmented, slider } from '../dom';
import { Plot } from '../plot';

type Model = 'chain' | 'diatomic' | 'graphene';

export function bandsLab(root: HTMLElement): void {
  let model: Model = 'chain';
  const t1 = slider({ id: 'tb-t1', label: 'Hopping t₁', min: 0, max: 3, step: 0.05, value: 1, format: (v) => `${v.toFixed(2)} eV` });
  const t2 = slider({ id: 'tb-t2', label: 'Hopping t₂ (diatomic)', min: 0, max: 3, step: 0.05, value: 0.6, format: (v) => `${v.toFixed(2)} eV` });
  const dE = slider({ id: 'tb-de', label: 'On-site difference ε_A − ε_B', min: 0, max: 3, step: 0.05, value: 0, format: (v) => `${v.toFixed(2)} eV` });
  const ring = slider({ id: 'tb-n', label: 'Ring size for numerical check', min: 4, max: 40, step: 1, value: 12 });
  const mSeg = segmented<Model>('Model', [['chain', 'Monatomic chain'], ['diatomic', 'Diatomic chain'], ['graphene', 'Graphene']], model, (v) => ((model = v), draw()));
  const plot = new Plot({ title: 'Band structure E(k)', xLabel: 'Wavevector k (π/a)', yLabel: 'Energy (eV)' });
  const ro = readouts([
    ['w', 'Bandwidth'],
    ['gap', 'Band gap'],
    ['check', 'Numerical vs analytic'],
  ]);
  const draw = () => {
    t2.el.hidden = model !== 'diatomic';
    dE.el.hidden = model !== 'diatomic';
    ring.el.hidden = model !== 'chain';
    if (model === 'graphene') {
      const t = t1.get() * 2.7; // scale so t₁ = 1 gives graphene's t ≈ 2.7 eV
      const p = hexPath(1, 120);
      const lo = p.k.map(([x, y]) => grapheneBands(x, y, t)[0]);
      const hi = p.k.map(([x, y]) => grapheneBands(x, y, t)[1]);
      const sMax = p.s[p.s.length - 1];
      plot.setOptions({ xLabel: `Path Γ → K → M → Γ (${p.ticks.map(([s, l]) => `${l} at ${fmt(s / sMax, 2)}`).join(', ')})` });
      plot.set([
        { name: 'π band', x: p.s.map((s) => s / sMax), y: lo },
        { name: 'π* band', x: p.s.map((s) => s / sMax), y: hi },
      ]);
      ro.set('w', `${fmt(6 * t, 3)} eV (from −3t to +3t)`);
      ro.set('gap', 'zero: the bands touch at K (Dirac point)');
      ro.set('check', 'not applicable');
      return;
    }
    plot.setOptions({ xLabel: 'Wavevector k (π/a)' });
    const ks = Array.from({ length: 241 }, (_, i) => -Math.PI + (2 * Math.PI * i) / 240);
    if (model === 'chain') {
      const t = t1.get();
      const N = ring.get();
      const ev = jacobiEigenvalues(ringHamiltonian(N, 0, t));
      const kn = Array.from({ length: N }, (_, j) => {
        let k = (2 * Math.PI * j) / N;
        if (k > Math.PI) k -= 2 * Math.PI;
        return k;
      });
      const analytic = kn.map((k) => chainBand(k, 0, t)).sort((a, b) => a - b);
      const err = Math.max(...ev.map((e, i) => Math.abs(e - analytic[i])));
      plot.set([
        { name: 'Analytic band −2t cos ka', x: ks.map((k) => k / Math.PI), y: ks.map((k) => chainBand(k, 0, t)) },
        { name: `N = ${N} ring, diagonalised`, x: kn.map((k) => k / Math.PI), y: kn.map((k) => chainBand(k, 0, t)), mode: 'points' },
      ]);
      ro.set('w', `${fmt(4 * t, 3)} eV`);
      ro.set('gap', 'none (one band)');
      ro.set('check', `max |ΔE| = ${fmt(err, 2)} eV`);
    } else {
      const d = dE.get();
      const b = ks.map((k) => diatomicBands(k, d / 2, -d / 2, t1.get(), t2.get()));
      plot.set([
        { name: 'Lower band', x: ks.map((k) => k / Math.PI), y: b.map((x) => x[0]) },
        { name: 'Upper band', x: ks.map((k) => k / Math.PI), y: b.map((x) => x[1]) },
      ]);
      const [lo, hi] = diatomicBands(Math.PI, d / 2, -d / 2, t1.get(), t2.get());
      ro.set('w', `${fmt(Math.max(...b.map((x) => x[1])) - Math.min(...b.map((x) => x[0])), 3)} eV total`);
      ro.set('gap', `${fmt(hi - lo, 3)} eV at k = π/a`);
      ro.set('check', 'analytic 2 × 2 diagonalisation');
    }
  };
  for (const s of [t1, t2, dE, ring]) s.input.addEventListener('input', draw);
  root.append(
    h(
      'div',
      { class: 'lab' },
      h('div', { class: 'lab__controls' }, mSeg.el, t1.el, t2.el, dE.el, ring.el),
      h('div', { class: 'lab__stage' }, h('div', { class: 'btns' }, prov('analytical'), prov('simulation', 'Exact diagonalisation of a finite ring')), plot.el, ro.el),
    ),
    notes({
      equations: [
        'E(k) = \\varepsilon_0 - 2t\\cos(ka)',
        'E_\\pm(k) = \\bar\\varepsilon \\pm \\sqrt{\\Delta^2 + |t_1 + t_2e^{-ika}|^2},\\quad \\Delta = \\tfrac{\\varepsilon_A-\\varepsilon_B}{2}',
        'E_\\pm(\\mathbf k) = \\pm t\\,\\big|1 + e^{i\\mathbf k\\cdot\\mathbf a_1} + e^{i\\mathbf k\\cdot\\mathbf a_2}\\big|',
      ],
      variables: [
        ['t', 'Hopping integral (eV): how easily an electron moves to a neighbouring site.'],
        ['k', 'Crystal momentum, within the first Brillouin zone $-\\pi/a < k \\le \\pi/a$.'],
      ],
      assumptions: ['One orbital per site, nearest-neighbour hopping only, orthogonal orbitals, no electron–electron interaction.', 'For graphene, t ≈ 2.7 eV when the hopping slider is 1.'],
      method: ['Bloch’s theorem reduces the infinite crystal to a small matrix at each k.', 'For the chain, an N-site ring is also diagonalised numerically (Jacobi rotations); its levels fall exactly on the analytic band at k = 2πj/N.'],
      limitations: [
        'Real band structures need many orbitals per atom and longer-range hopping (or density functional theory).',
        'Graphene’s bands here are symmetric; next-nearest-neighbour hopping breaks this electron–hole symmetry in reality.',
      ],
      references: [
        { text: 'Ashcroft, N. W. & Mermin, N. D. (1976). Solid State Physics, ch. 10. Saunders.' },
        { text: 'Castro Neto, A. H. et al. (2009). The electronic properties of graphene. Rev. Mod. Phys. 81, 109.', doi: '10.1103/RevModPhys.81.109' },
        { text: 'Su, W. P., Schrieffer, J. R. & Heeger, A. J. (1979). Solitons in polyacetylene. Phys. Rev. Lett. 42, 1698.', doi: '10.1103/PhysRevLett.42.1698' },
      ],
    }),
  );
  draw();
}
