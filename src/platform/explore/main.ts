import { CATALOG } from '../../sci/catalog';
import { element } from '../../sci/elements';
import {
  MAX_FILE_BYTES, angle, cellVolume, dSpacing, composition, coordination, density, formula, latticeParams, norm, parseAny, sub, supercell, toCIF, toXYZ,
  type Structure,
} from '../../sci/structure';
import { download, fmt, h, notes, prov, segmented, type Provenance } from '../dom';
import { hero, mountShell, section } from '../shell';
import { loadCOD, loadMP, loadPDB, loadPubChem, searchMP } from './sources';
import { StructureViewer, type DrawnAtom, type Representation } from './viewer';

const main = mountShell('explore');
main.append(
  hero(
    'Explore',
    'Materials and molecules',
    'Open crystals and molecules from a curated offline library, from Materials Project, PubChem, the Protein Data Bank and the Crystallography Open Database, or from your own CIF, XYZ, PDB and SDF files. Every structure states where it came from; anything a source does not provide is marked as not available.',
  ),
);
const sec = section('viewer', '01', 'Structure viewer', 'Drag to rotate, scroll to zoom, click atoms to measure: one atom gives its coordination, two a distance, three an angle. Press Escape to clear.');
main.append(sec);

// ------------------------------------------------------------------ state
interface Loaded {
  s: Structure;
  key: string; // shareable identifier: cat:si, mp:mp-149, cid:caffeine, pdb:1CRN, cod:9008460, file:name
  extra: [string, string][];
}
let cur: Loaded | null = null;
const pinned: Loaded[] = [];

const viewer = new StructureViewer();
const status = h('p', { class: 'status', role: 'status', 'aria-live': 'polite' });
const setStatus = (t: string, tone: 'info' | 'error' = 'info') => {
  status.textContent = t;
  status.dataset.tone = tone;
};

// ------------------------------------------------------------------ library
const lib = h('ul', { class: 'lib', 'aria-label': 'Curated structures' });
for (const c of CATALOG) {
  const b = h('button', { type: 'button', 'data-id': c.id }, h('span', {}, c.structure.title), h('small', {}, formula(c.structure)));
  b.addEventListener('click', () => show({ s: c.structure, key: `cat:${c.id}`, extra: [] }));
  lib.append(h('li', {}, b));
}

const kindToProv = (k: Structure['provenance']['kind']): Provenance => (k === 'experimental' ? 'experimental' : k === 'dft' ? 'dft' : k === 'computed-conformer' ? 'simulation' : k === 'model' ? 'synthetic' : 'experimental');

// ------------------------------------------------------------------ live sources
function form(label: string, placeholder: string, id: string, onSubmit: (v: string) => Promise<void>): HTMLElement {
  const input = h('input', { type: 'text', id, placeholder, autocomplete: 'off', spellcheck: 'false' });
  const btn = h('button', { class: 'btn', type: 'submit' }, 'Load');
  const f = h('form', { class: 'ctl' }, h('label', { for: id }, label), h('div', { class: 'inline-form' }, input, btn));
  f.addEventListener('submit', async (e) => {
    e.preventDefault();
    const v = input.value.trim();
    if (!v) return;
    btn.disabled = true;
    setStatus(`Loading ${v}…`);
    try {
      await onSubmit(v);
    } catch (err) {
      setStatus((err as Error).message, 'error');
    } finally {
      btn.disabled = false;
    }
  });
  return f;
}

const mpHits = h('ul', { class: 'lib', 'aria-label': 'Materials Project results' });
async function openMP(id: string): Promise<void> {
  setStatus(`Loading ${id} from Materials Project…`);
  const r = await loadMP(id);
  show({ s: r.structure, key: `mp:${id}`, extra: [['Energy above hull', r.eHull === null ? '' : `${fmt(r.eHull, 3)} eV/atom (GGA/GGA+U)`], ['Formation energy', r.eForm === null ? '' : `${fmt(r.eForm, 4)} eV/atom (GGA/GGA+U)`], ['Band gap', ''], ['Elastic tensor', ''], ['Phonons', '']] });
}
const mpForm = form('Materials Project: formula or mp-ID', 'SiO2, Mg2SiO4 or mp-149', 'src-mp', async (v) => {
  if (/^mp-\d+$/i.test(v)) return openMP(v.toLowerCase());
  const hits = await searchMP(v);
  mpHits.replaceChildren(
    ...hits.map((x) => {
      const b = h('button', { type: 'button' }, h('span', {}, `${x.id}, ${x.nsites} sites`), h('small', {}, x.eHull === null ? 'E above hull n/a' : `${fmt(x.eHull, 2)} eV/atom above hull`));
      b.addEventListener('click', () => openMP(x.id).catch((e) => setStatus((e as Error).message, 'error')));
      return h('li', {}, b);
    }),
  );
  setStatus(hits.length ? `${hits.length} Materials Project entries for ${v}, most stable first.` : `Materials Project has no entries with formula ${v}.`);
});
const pcForm = form('PubChem: compound name', 'caffeine, aspirin, ethanol', 'src-pc', async (v) => {
  const r = await loadPubChem(v);
  show({ s: r.structure, key: `cid:${v}`, extra: Object.entries(r.props) });
});
const pdbForm = form('Protein Data Bank: 4-character ID', '1CRN, 1UBQ, 4HHB', 'src-pdb', async (v) => {
  show({ s: await loadPDB(v), key: `pdb:${v.toUpperCase()}`, extra: [] });
});
const codForm = form('Crystallography Open Database: 7-digit ID', '9008460', 'src-cod', async (v) => {
  show({ s: await loadCOD(v), key: `cod:${v}`, extra: [] });
});

// ------------------------------------------------------------------ upload
const fileInput = h('input', { type: 'file', id: 'src-file', accept: '.cif,.xyz,.extxyz,.pdb,.ent,.sdf,.mol' });
fileInput.addEventListener('change', async () => {
  const f = fileInput.files?.[0];
  if (!f) return;
  if (f.size > MAX_FILE_BYTES) return setStatus(`${f.name} is ${fmt(f.size / 1048576, 3)} MB; the limit is 5 MB.`, 'error');
  try {
    // Parsed locally as text; nothing is uploaded to a server and nothing in the file is executed.
    const s = parseAny(f.name, await f.text());
    show({ s, key: `file:${f.name}`, extra: [] });
  } catch (e) {
    setStatus(`${f.name}: ${(e as Error).message}`, 'error');
  }
});
const upload = h('div', { class: 'ctl' }, h('label', { for: 'src-file' }, 'Open a file (CIF, XYZ, PDB, SDF; up to 5 MB)'), fileInput, h('p', { class: 'ctl__hint' }, 'Files are read in your browser and never leave your device.'));

// ------------------------------------------------------------------ view controls
const rep = segmented<Representation>('Representation', [['ball-stick', 'Ball and stick'], ['space-filling', 'Space filling'], ['sticks', 'Sticks']], 'ball-stick', (v) => viewer.set({ rep: v }));
const check = (label: string, on: boolean, cb: (v: boolean) => void) => {
  const i = h('input', { type: 'checkbox', checked: on });
  i.addEventListener('change', () => cb(i.checked));
  return h('label', { class: 'check' }, i, label);
};
const cellCk = check('Unit cell', true, (v) => viewer.set({ cell: v }));
const bndCk = check('Atoms on cell boundaries', true, (v) => viewer.set({ boundary: v }));
const lblCk = check('Element labels', false, (v) => viewer.set({ labels: v }));
const polyCk = check('Coordination polyhedron of the selected atom', false, (v) => viewer.set({ polyhedra: v }));

const hkl = [1, 1, 1].map((v, i) => h('input', { type: 'number', min: -6, max: 6, step: 1, value: v, 'aria-label': `Miller index ${'hkl'[i]}` }));
const planeCk = h('input', { type: 'checkbox' });
const dOut = h('p', { class: 'ctl__hint' });
const updatePlane = () => {
  const [hh, kk, ll] = hkl.map((x) => Math.round(Number(x.value)) || 0);
  const L = cur?.s.lattice;
  if (!L || (!hh && !kk && !ll)) {
    dOut.textContent = L ? 'Choose at least one non-zero index.' : 'Miller planes need a periodic structure.';
    viewer.set({ plane: null });
    return;
  }
  const d = dSpacing(L, hh, kk, ll);
  dOut.textContent = `d(${hh}${kk}${ll}) = ${fmt(d, 4)} Å. Bragg angle for Cu Kα (1.5406 Å): ${d > 0.7703 ? `2θ = ${fmt((2 * Math.asin(1.5406 / (2 * d)) * 180) / Math.PI, 4)}°` : 'no reflection (λ/2d > 1)'}.`;
  viewer.set({ plane: planeCk.checked ? { h: hh, k: kk, l: ll, offset: 1 } : null });
};
for (const x of [...hkl, planeCk]) x.addEventListener('input', updatePlane);
const planeCtl = h('fieldset', { class: 'ctl' }, h('legend', {}, 'Miller plane (hkl)'), h('div', { class: 'hkl' }, ...hkl), h('label', { class: 'check' }, planeCk, 'Show the plane'), dOut);

const superN = h('input', { type: 'number', min: 1, max: 5, step: 1, value: 1, id: 'sc-n' });
const superBtn = h('button', { class: 'btn', type: 'button' }, 'Build supercell');
superBtn.addEventListener('click', () => {
  if (!cur?.s.lattice) return setStatus('Supercells need a periodic structure.', 'error');
  const n = Math.max(1, Math.min(5, Math.round(Number(superN.value)) || 1));
  try {
    show({ s: supercell(cur.s, [n, n, n]), key: cur.key, extra: cur.extra });
  } catch (e) {
    setStatus((e as Error).message, 'error');
  }
});
const superCtl = h('div', { class: 'ctl' }, h('label', { for: 'sc-n' }, 'Supercell n × n × n'), h('div', { class: 'inline-form' }, superN, superBtn));

const exports = h(
  'div',
  { class: 'btns' },
  btn('PNG image', () => {
    const a = h('a', { href: viewer.png(), download: `${slug()}.png` });
    a.click();
  }),
  btn('XYZ', () => cur && download(`${slug()}.xyz`, toXYZ(cur.s))),
  btn('CIF', () => {
    if (!cur?.s.lattice) return setStatus('CIF export needs a periodic structure.', 'error');
    download(`${slug()}.cif`, toCIF(cur.s));
  }),
  btn('Copy link', async () => {
    if (!cur || cur.key.startsWith('file:')) return setStatus('Uploaded files cannot be shared by link.', 'error');
    await navigator.clipboard?.writeText(location.href).catch(() => {});
    setStatus('Link copied.');
  }),
  btn('Pin for comparison', () => {
    if (!cur) return;
    if (!pinned.some((p) => p.key === cur!.key && p.s.atoms.length === cur!.s.atoms.length)) pinned.push(cur);
    if (pinned.length > 4) pinned.shift();
    renderCompare();
  }),
);
function btn(label: string, on: () => void): HTMLButtonElement {
  const b = h('button', { class: 'btn', type: 'button' }, label);
  b.addEventListener('click', on);
  return b;
}
const slug = () => (cur ? formula(cur.s).replace(/[^\w]/g, '') || 'structure' : 'structure');

// ------------------------------------------------------------------ info panel
const info = h('div', { class: 'panel', 'aria-live': 'polite' });
const measure = h('div', { class: 'panel' }, h('h3', {}, 'Measurement'), h('p', { class: 'ctl__hint' }, 'Click an atom.'));

const kv = (rows: [string, string | Node][]) =>
  h('dl', { class: 'kv' }, ...rows.flatMap(([k, v]) => [h('dt', {}, k), v === '' ? h('dd', { class: 'na' }, 'not available from this source') : h('dd', { class: typeof v === 'string' && /^[-−\d]/.test(v) ? 'num' : '' }, v)]));

function renderInfo(): void {
  if (!cur) return;
  const s = cur.s;
  const p = s.provenance;
  const comp = composition(s);
  const rows: [string, string | Node][] = [
    ['Formula', formula(s)],
    ['Atoms', String(s.atoms.length)],
    ['Composition', [...comp].map(([e, n]) => `${element(e).name} ${n}`).join(', ')],
  ];
  if (s.lattice) {
    const lp = latticeParams(s.lattice);
    rows.push(
      ['a, b, c', `${fmt(lp.a, 5)}, ${fmt(lp.b, 5)}, ${fmt(lp.c, 5)} Å`],
      ['α, β, γ', `${fmt(lp.alpha, 5)}°, ${fmt(lp.beta, 5)}°, ${fmt(lp.gamma, 5)}°`],
      ['Cell volume', `${fmt(cellVolume(s.lattice), 5)} Å³`],
      ['Volume per atom', `${fmt(cellVolume(s.lattice) / s.atoms.length, 4)} Å³`],
      ['Density', `${fmt(density(s), 4)} g/cm³ (from cell and composition)`],
      ['Space group', s.spaceGroup ? `${s.spaceGroup.symbol ?? ''}${s.spaceGroup.number ? ` (No. ${s.spaceGroup.number})` : ''}` : ''],
    );
  } else rows.push(['Periodic cell', 'none (finite molecule or cluster)']);
  rows.push(...cur.extra);
  const link = p.url ? h('a', { href: p.url, target: '_blank', rel: 'noopener' }, p.id ?? 'source record') : p.id ?? '';
  info.replaceChildren(
    h('h3', {}, s.title),
    h('div', { class: 'btns' }, prov(kindToProv(p.kind), p.source), p.kind === 'computed-conformer' ? h('span', { class: 'ctl__hint' }, 'computed conformer') : null),
    kv(rows),
    h('h3', {}, 'Source'),
    kv([['Database', p.source], ['Record', link], ['Licence', p.license ?? ''], ['Notes', p.note ?? '']]),
  );
}

function renderMeasure(sel: DrawnAtom[]): void {
  const body: (string | Node)[] = [];
  if (!cur || !sel.length) body.push(h('p', { class: 'ctl__hint' }, 'Click an atom. Shift is not needed: up to three atoms stay selected; click again to deselect.'));
  else if (sel.length === 1) {
    const a = sel[0];
    const c = coordination(cur.s, a.index);
    const byEl = new Map<string, number>();
    for (const n of c.neighbours) byEl.set(cur.s.atoms[n.j].el, (byEl.get(cur.s.atoms[n.j].el) ?? 0) + 1);
    body.push(
      kv([
        ['Atom', `${element(a.el).name} (${a.el}${a.index + 1})`],
        ['Position', a.pos.map((v) => fmt(v, 4)).join(', ') + ' Å'],
        ['Coordination', c.n ? `${c.n} (${[...byEl].map(([e, n]) => `${n} ${e}`).join(', ')})` : 'no neighbours within 6 Å'],
        ['Nearest neighbour', c.n ? `${fmt(c.dmin, 4)} Å` : ''],
      ]),
      h('p', { class: 'ctl__hint' }, 'Neighbours within 10% of the nearest distance, periodic images included.'),
    );
  } else if (sel.length === 2) body.push(kv([['Distance', `${fmt(norm(sub(sel[0].pos, sel[1].pos)), 5)} Å`], ['Between', `${sel[0].el}${sel[0].index + 1} and ${sel[1].el}${sel[1].index + 1}`]]));
  else body.push(kv([['Angle', `${fmt(angle(sel[0].pos, sel[1].pos, sel[2].pos), 5)}°`], ['Vertex', `${sel[1].el}${sel[1].index + 1}`], ['Distances', `${fmt(norm(sub(sel[0].pos, sel[1].pos)), 4)} Å, ${fmt(norm(sub(sel[2].pos, sel[1].pos)), 4)} Å`]]));
  measure.replaceChildren(h('h3', {}, 'Measurement'), ...body);
}
viewer.onSelect(renderMeasure);

// ------------------------------------------------------------------ comparison
const compare = section('compare', '02', 'Compare', 'Pin up to four structures to compare them side by side. Values are computed from each structure exactly as loaded; differences between experimental and DFT cells are expected.');
const compareBody = h('div', { class: 'table-wrap' });
compare.append(compareBody);
function renderCompare(): void {
  if (!pinned.length) {
    compareBody.replaceChildren(h('p', { class: 'ctl__hint' }, 'Nothing pinned yet. Load a structure and choose “Pin for comparison”.'));
    return;
  }
  const rows: [string, (l: Loaded) => string][] = [
    ['Formula', (l) => formula(l.s)],
    ['Source', (l) => l.s.provenance.source],
    ['Atoms', (l) => String(l.s.atoms.length)],
    ['Volume per atom (Å³)', (l) => (l.s.lattice ? fmt(cellVolume(l.s.lattice) / l.s.atoms.length, 4) : 'not periodic')],
    ['Density (g/cm³)', (l) => (l.s.lattice ? fmt(density(l.s), 4) : 'not periodic')],
    ['Nearest-neighbour distance (Å)', (l) => fmt(coordination(l.s, 0).dmin, 4)],
    ['Coordination of atom 1', (l) => String(coordination(l.s, 0).n)],
  ];
  const table = h(
    'table',
    { class: 'data' },
    h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, 'Property'), ...pinned.map((p) => h('th', { scope: 'col' }, p.s.title)))),
    h('tbody', {}, ...rows.map(([k, f]) => h('tr', {}, h('th', { scope: 'row' }, k), ...pinned.map((p) => h('td', {}, f(p)))))),
  );
  const clear = btn('Clear comparison', () => {
    pinned.length = 0;
    renderCompare();
  });
  compareBody.replaceChildren(table, h('div', { class: 'btns' }, clear));
}

// ------------------------------------------------------------------ show
function show(l: Loaded): void {
  cur = l;
  viewer.load(l.s);
  renderInfo();
  updatePlane();
  for (const b of lib.querySelectorAll('button')) b.setAttribute('aria-current', String(l.key === `cat:${b.dataset.id}`));
  if (!l.key.startsWith('file:')) history.replaceState(null, '', `?s=${encodeURIComponent(l.key)}${location.hash}`);
  setStatus(`${l.s.title}: ${l.s.atoms.length} atoms${l.s.atoms.length > 5000 ? ' (large: bonds and labels are simplified)' : ''}.`);
}

// ------------------------------------------------------------------ layout
const left = h(
  'div',
  { class: 'panel' },
  h('h3', {}, 'Library'),
  lib,
  h('h3', {}, 'Databases'),
  mpForm,
  mpHits,
  pcForm,
  pdbForm,
  codForm,
  upload,
);
const centre = h(
  'div',
  { class: 'lab__stage' },
  h('div', { class: 'viewer-wrap' }, viewer.el),
  status,
  h('div', { class: 'panel' }, rep.el, h('div', { class: 'btns' }, cellCk, bndCk, lblCk, polyCk), planeCtl, superCtl, exports),
);
sec.append(h('div', { class: 'explore' }, left, centre, h('div', { class: 'lab__stage' }, info, measure)));
if (!viewer.gl) setStatus('WebGL is unavailable, so the viewer is drawing in 2D. All measurements still work.');

sec.append(
  notes({
    equations: [
      '\\mathbf r = x\\,\\mathbf a + y\\,\\mathbf b + z\\,\\mathbf c,\\qquad \\rho = \\frac{\\sum_i m_i}{V_{\\text{cell}}}',
      'd_{hkl} = \\frac{1}{\\lVert h\\,\\mathbf a^{*} + k\\,\\mathbf b^{*} + l\\,\\mathbf c^{*} \\rVert},\\qquad \\lambda = 2 d_{hkl} \\sin\\theta',
    ],
    variables: [
      ['x, y, z', 'Fractional coordinates of an atom in the cell.'],
      ['\\mathbf a^{*}', 'Reciprocal lattice vectors, $\\mathbf a \\cdot \\mathbf a^{*} = 1$ (no factor of $2\\pi$).'],
      ['d_{hkl}', 'Spacing between neighbouring lattice planes with Miller indices (hkl).'],
    ],
    assumptions: [
      'Bonds are drawn when two atoms are closer than 1.15 × the sum of their covalent radii (Cordero et al. 2008). In compounds of metals with non-metals, metal–metal contacts are not drawn. Bonds are a drawing aid, not a statement about chemical bonding.',
      'Coordination counts every atom within 10% of the nearest-neighbour distance, periodic images included, independent of the drawn bonds.',
      'Partially occupied sites in a CIF are all drawn; the density then counts them as fully occupied.',
    ],
    method: [
      'CIF symmetry operations are applied to the asymmetric unit, then duplicates closer than 0.01 Å (minimum image) are merged.',
      'Unit tests check densities of twelve curated crystals against handbook values (within 1%), coordination numbers, nearest-neighbour distances, Miller polygons, CIF expansion and file round trips.',
    ],
    limitations: [
      'Materials Project data here come from its public OPTIMADE interface, which provides structures and thermodynamic stability but not band gaps, elastic tensors or phonons; those fields are shown as not available rather than estimated.',
      'PubChem 3D structures are computed conformers, not experimental geometries. PDB entries show the first model and first alternate location only.',
      'Space groups are reported when the source provides them; they are not detected from the coordinates.',
    ],
    references: [
      { text: 'Cordero, B. et al. (2008). Covalent radii revisited. Dalton Trans., 2832–2838.', doi: '10.1039/b801115j' },
      { text: 'Jain, A. et al. (2013). The Materials Project. APL Materials 1, 011002.', doi: '10.1063/1.4812323' },
      { text: 'Evans, M. L. et al. (2024). Developments and applications of the OPTIMADE API. Digital Discovery 3, 1509.', doi: '10.1039/D4DD00039K' },
      { text: 'Gražulis, S. et al. (2012). Crystallography Open Database (COD). Nucleic Acids Res. 40, D420.', doi: '10.1093/nar/gkr900' },
      { text: 'Hall, S. R., Allen, F. H. & Brown, I. D. (1991). The Crystallographic Information File (CIF). Acta Cryst. A47, 655.', doi: '10.1107/S010876739101067X' },
    ],
  }),
);
main.append(compare);
renderCompare();

// ------------------------------------------------------------------ initial structure
(async () => {
  const key = new URLSearchParams(location.search).get('s') ?? 'cat:nacl';
  const [kind, id] = [key.slice(0, key.indexOf(':')), key.slice(key.indexOf(':') + 1)];
  const fallback = () => show({ s: CATALOG.find((c) => c.id === 'nacl')!.structure, key: 'cat:nacl', extra: [] });
  try {
    if (kind === 'cat') {
      const c = CATALOG.find((x) => x.id === id);
      return c ? show({ s: c.structure, key, extra: [] }) : fallback();
    }
    fallback();
    if (kind === 'mp') await openMP(id);
    else if (kind === 'cid') {
      const r = await loadPubChem(id);
      show({ s: r.structure, key, extra: Object.entries(r.props) });
    } else if (kind === 'pdb') show({ s: await loadPDB(id), key, extra: [] });
    else if (kind === 'cod') show({ s: await loadCOD(id), key, extra: [] });
  } catch (e) {
    setStatus((e as Error).message, 'error');
  }
})();
