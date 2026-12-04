/** Validation: live benchmarks, the full test inventory, provenance labels and known limitations. */
import { h, prov, PROVENANCE, type Provenance } from '../dom';
import { hero, mountShell, section } from '../shell';
import { CHECKS } from './checks';

const main = mountShell(null);
main.append(hero('Validation', 'How we know the numbers are right', 'Every laboratory is tested against exact solutions or published reference values, with stated tolerances. Run the benchmarks below in your own browser, see what the automated test suite covers, and read the limits of each model.'));

const live = section('live', '01', 'Run the benchmarks', 'These checks call the same code the laboratories use. They take a few seconds.');
const tbody = h('tbody');
const summary = h('p', { class: 'status', role: 'status', 'aria-live': 'polite' }, 'Not run yet.');
const runBtn = h('button', { class: 'btn btn--primary', type: 'button' }, 'Run all benchmarks');
for (const c of CHECKS)
  tbody.append(h('tr', {}, h('td', {}, c.area), h('td', {}, c.name), h('td', {}, c.reference), h('td', {}, c.tolerance), h('td', { class: 'num' }, '…'), h('td', {}, '')));
runBtn.addEventListener('click', async () => {
  runBtn.disabled = true;
  let pass = 0;
  const rows = [...tbody.rows];
  for (let i = 0; i < CHECKS.length; i++) {
    summary.textContent = `Running ${i + 1} of ${CHECKS.length}: ${CHECKS[i].name}`;
    await new Promise((r) => setTimeout(r, 20)); // let the page paint between checks
    const t0 = performance.now();
    let res: { value: string; pass: boolean };
    try {
      res = CHECKS[i].run();
    } catch (e) {
      res = { value: `error: ${(e as Error).message}`, pass: false };
    }
    if (res.pass) pass++;
    rows[i].cells[4].textContent = `${res.value} (${Math.round(performance.now() - t0)} ms)`;
    rows[i].cells[5].textContent = res.pass ? 'Pass' : 'Fail';
    rows[i].cells[5].dataset.tone = res.pass ? 'good' : 'error';
  }
  summary.textContent = `${pass} of ${CHECKS.length} benchmarks passed.`;
  runBtn.disabled = false;
});
live.append(
  h('div', { class: 'btns' }, runBtn),
  summary,
  h(
    'div',
    { class: 'table-wrap' },
    h('table', { class: 'data validation' }, h('thead', {}, h('tr', {}, ...['Area', 'Check', 'Reference', 'Tolerance', 'Result', 'Status'].map((t) => h('th', { scope: 'col' }, t)))), tbody),
  ),
);

const suite = section('suite', '02', 'Automated tests', 'Run on every change with Vitest (science) and Playwright (pages, in Chromium, Firefox, WebKit and a mobile viewport, with automated accessibility checks).');
const SUITE: [string, string[]][] = [
  ['Molecular dynamics', ['Force equals −dU/dr by finite differences', 'Energy conservation in NVE; error scales as Δt² (measured ratio 3.1–4.1 for halving Δt)', 'Langevin thermostat holds ⟨T⟩', 'Ideal-gas limit of the virial pressure', 'g(r) → 1 at long range; first-shell coordination 10–14 in the dense fluid', 'MSD linear in time; same seed gives the same trajectory']],
  ['Equations of state', ['P = −dE/dV for every form', 'All forms agree at small strain and diverge at large strain', 'Fits recover generating parameters; standard errors cover the truth at the expected rate']],
  ['Quantum', ['Hydrogen normalisation, ⟨r⟩ and node counts', 'Orthonormal spherical harmonics', 'Crank–Nicolson keeps the norm to 1e−10 and the energy constant', 'Packet spreading within 1% of the analytic free-particle result', 'Tunnelling probability within 0.01 of the packet-averaged analytic value', 'Graphene Dirac points; ring eigenvalues to 3e−15; Pauli and Hadamard algebra']],
  ['Structures', ['Densities of 12 crystals within 1% of handbook values', 'Coordination numbers and nearest-neighbour distances', 'Cell parameters round-trip for triclinic cells', 'CIF symmetry expansion, CIF/XYZ/PDB/SDF parsing and export', 'Data proxy refuses non-allowlisted hosts, non-GET methods and oversized responses']],
  ['Academy', ['Every problem answer recomputed independently within its tolerance', 'Answer parser accepts common number formats']],
];
suite.append(h('div', { class: 'p-index-list' }, ...SUITE.map(([t, items]) => h('div', { class: 'panel' }, h('h3', {}, t), h('ul', {}, ...items.map((x) => h('li', {}, x)))))));

const pv = section('provenance', '03', 'Provenance labels', 'Every number and dataset carries one of these labels.');
const DESCR: Record<Provenance, string> = {
  experimental: 'Measured in a laboratory and published, or taken from a curated experimental database (COD, PDB, handbook tables).',
  dft: 'Computed with density functional theory, for example by the Materials Project. Typically within a few per cent of experiment for lattice parameters; band gaps are often underestimated.',
  simulation: 'Produced by a simulation running on this page (molecular dynamics, time-dependent Schrödinger equation) or a computed molecular conformer.',
  analytical: 'An exact mathematical solution of the stated model.',
  synthetic: 'Generated from known parameters plus noise, for teaching. Useful because the right answer is known; never presented as a measurement.',
  artistic: 'Visual interpretation on the cinematic homepage. Physically motivated but not quantitative.',
  ml: 'Output of a statistical model trained on data, reported with its cross-validated error.',
};
pv.append(h('dl', { class: 'glossary' }, ...(Object.keys(PROVENANCE) as Provenance[]).flatMap((k) => [h('dt', {}, prov(k)), h('dd', {}, DESCR[k])])));

const lim = section('limits', '04', 'Known limitations');
lim.append(
  h(
    'ul',
    { class: 'refs' },
    ...[
      'Molecular dynamics uses at most 864 atoms and a truncated potential; finite-size effects and cutoff artefacts are visible, and the Δt² error law holds only when the cutoff is not clipped by the box.',
      'The equation-of-state examples are synthetic. Real data need care with pressure scales and temperature.',
      'Quantum labs are one-electron, non-relativistic models in one or two dimensions or exact hydrogen. Many-electron effects are not modelled.',
      'Materials Project data are read through its public OPTIMADE interface, which does not provide band gaps, elastic tensors or phonons; these are shown as not available.',
      'Space groups are shown only when the source states them; they are not detected from coordinates. Partial occupancies are drawn as full.',
      'The Workbench runs Python compiled to WebAssembly; long computations are slower than native Python.',
      'The cinematic homepage is an artistic experience. Its visuals are inspired by physics but are not simulations.',
    ].map((t) => h('li', {}, t)),
  ),
);
main.append(live, suite, pv, lim);
