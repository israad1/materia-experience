/**
 * Atomic structures: lattices, file formats (CIF, XYZ/extended XYZ, PDB, MOL/SDF),
 * bonding, Miller planes and coordination polyhedra. Cartesian coordinates in Å.
 */
import { element, symbolOf } from './elements';

export type Vec3 = [number, number, number];
export type Mat3 = [Vec3, Vec3, Vec3]; // rows are lattice vectors a, b, c

export type SourceKind = 'experimental' | 'dft' | 'computed-conformer' | 'model' | 'upload';

export interface Provenance {
  kind: SourceKind;
  /** Human-readable source, e.g. "Materials Project (OPTIMADE)". */
  source: string;
  id?: string;
  url?: string;
  license?: string;
  /** Citation or notes, e.g. measurement temperature. */
  note?: string;
}

export interface Atom {
  el: string;
  label?: string;
  pos: Vec3;
  /** PDB residue name, chain etc., for macromolecules. */
  meta?: string;
}

export interface Structure {
  title: string;
  atoms: Atom[];
  /** Lattice vectors (rows) for periodic structures. */
  lattice?: Mat3;
  /** Explicit bonds (from MOL/SDF), as index pairs. */
  bonds?: [number, number, number][];
  spaceGroup?: { symbol?: string; number?: number };
  provenance: Provenance;
}

export const MAX_ATOMS = 20000;
export const MAX_FILE_BYTES = 5 * 1024 * 1024;

// ---------------------------------------------------------------------------
// Vector and lattice maths
// ---------------------------------------------------------------------------

export const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const addv = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const scale = (a: Vec3, s: number): Vec3 => [a[0] * s, a[1] * s, a[2] * s];
export const norm = (a: Vec3) => Math.hypot(a[0], a[1], a[2]);
const rad = (d: number) => (d * Math.PI) / 180;
const deg = (r: number) => (r * 180) / Math.PI;

/** Lattice vectors from cell parameters (a along x, b in the xy plane): the standard crystallographic convention. */
export function latticeFromParams(a: number, b: number, c: number, alpha: number, beta: number, gamma: number): Mat3 {
  const ca = Math.cos(rad(alpha)), cb = Math.cos(rad(beta)), cg = Math.cos(rad(gamma)), sg = Math.sin(rad(gamma));
  const cx = c * cb;
  const cy = (c * (ca - cb * cg)) / sg;
  const cz = Math.sqrt(Math.max(0, c * c - cx * cx - cy * cy));
  return [
    [a, 0, 0],
    [b * cg, b * sg, 0],
    [cx, cy, cz],
  ];
}

export function latticeParams(L: Mat3): { a: number; b: number; c: number; alpha: number; beta: number; gamma: number } {
  const [A, B, C] = L;
  const a = norm(A), b = norm(B), c = norm(C);
  return { a, b, c, alpha: deg(Math.acos(dot(B, C) / (b * c))), beta: deg(Math.acos(dot(A, C) / (a * c))), gamma: deg(Math.acos(dot(A, B) / (a * b))) };
}

export const cellVolume = (L: Mat3) => Math.abs(dot(L[0], cross(L[1], L[2])));

/** Cartesian = fᵀ L. */
export const fracToCart = (f: Vec3, L: Mat3): Vec3 => [
  f[0] * L[0][0] + f[1] * L[1][0] + f[2] * L[2][0],
  f[0] * L[0][1] + f[1] * L[1][1] + f[2] * L[2][1],
  f[0] * L[0][2] + f[1] * L[1][2] + f[2] * L[2][2],
];

/** Reciprocal vectors b_i with a_i · b_j = δ_ij (no 2π). */
export function reciprocal(L: Mat3): Mat3 {
  const V = dot(L[0], cross(L[1], L[2]));
  return [scale(cross(L[1], L[2]), 1 / V), scale(cross(L[2], L[0]), 1 / V), scale(cross(L[0], L[1]), 1 / V)];
}

export function cartToFrac(r: Vec3, L: Mat3): Vec3 {
  const R = reciprocal(L);
  return [dot(r, R[0]), dot(r, R[1]), dot(r, R[2])];
}

/** Interplanar spacing d_hkl = 1/|h b₁ + k b₂ + l b₃|. */
export function dSpacing(L: Mat3, h: number, k: number, l: number): number {
  const R = reciprocal(L);
  const g = addv(addv(scale(R[0], h), scale(R[1], k)), scale(R[2], l));
  return 1 / norm(g);
}

/** Minimum-image displacement for a periodic cell (exact for reasonably shaped cells; searches neighbours). */
export function minImage(d: Vec3, L: Mat3): Vec3 {
  const f = cartToFrac(d, L).map((x) => x - Math.round(x)) as Vec3;
  let best = fracToCart(f, L);
  let bn = norm(best);
  for (let i = -1; i <= 1; i++)
    for (let j = -1; j <= 1; j++)
      for (let k = -1; k <= 1; k++) {
        if (!i && !j && !k) continue;
        const v = fracToCart([f[0] + i, f[1] + j, f[2] + k], L);
        const n = norm(v);
        if (n < bn) {
          best = v;
          bn = n;
        }
      }
  return best;
}

// ---------------------------------------------------------------------------
// Composition, density
// ---------------------------------------------------------------------------

export function composition(s: Structure): Map<string, number> {
  const m = new Map<string, number>();
  for (const a of s.atoms) m.set(a.el, (m.get(a.el) ?? 0) + 1);
  return m;
}

const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);

/** Hill-order formula; reduced by the greatest common divisor when `reduce` is set. */
export function formula(s: Structure, reduce = true): string {
  const comp = composition(s);
  let g = 0;
  for (const n of comp.values()) g = gcd(g, n);
  const div = reduce && g > 0 ? g : 1;
  const keys = [...comp.keys()].sort((a, b) => {
    if (comp.has('C')) {
      if (a === 'C') return -1;
      if (b === 'C') return 1;
      if (a === 'H') return -1;
      if (b === 'H') return 1;
    }
    return a.localeCompare(b);
  });
  return keys.map((k) => `${k}${comp.get(k)! / div === 1 ? '' : comp.get(k)! / div}`).join('');
}

export function totalMass(s: Structure): number {
  return s.atoms.reduce((m, a) => m + element(a.el).mass, 0);
}

/** Density in g/cm³ for periodic structures: mass (u) / volume (Å³) × 1.66054. */
export function density(s: Structure): number | null {
  if (!s.lattice) return null;
  const m = totalMass(s);
  return Number.isFinite(m) ? (m * 1.66053907) / cellVolume(s.lattice) : null;
}

// ---------------------------------------------------------------------------
// Bonds and neighbours
// ---------------------------------------------------------------------------

export interface Bond {
  i: number;
  j: number;
  /** Lattice translation of atom j (periodic image), in cell units. */
  image: Vec3;
  length: number;
}

const NONMETALS = new Set(['H', 'B', 'C', 'N', 'O', 'F', 'Si', 'P', 'S', 'Cl', 'As', 'Se', 'Br', 'Te', 'I']);
const isMetal = (el: string) => !NONMETALS.has(el) && !['He', 'Ne', 'Ar', 'Kr', 'Xe'].includes(el);

/**
 * Covalent-radius bonding: d < tol · (r_i + r_j). Periodic images included for crystals. Cell-list O(N).
 * In compounds that contain non-metals, metal–metal contacts are not drawn as bonds (ionic solids).
 */
export function findBonds(s: Structure, tol = 1.15, maxBonds = 200000): Bond[] {
  const n = s.atoms.length;
  const compound = s.atoms.some((a) => NONMETALS.has(a.el)) && s.atoms.some((a) => isMetal(a.el));
  const out: Bond[] = [];
  const rmax = Math.max(...s.atoms.map((a) => element(a.el).rcov), 0.5);
  const cutoff = 2 * rmax * tol;
  const images: Vec3[] = [];
  if (s.lattice) {
    // Enough images to cover the cutoff in each direction.
    const R = reciprocal(s.lattice);
    const reach = R.map((r) => Math.ceil(cutoff * norm(r)));
    for (let i = -reach[0]; i <= reach[0]; i++) for (let j = -reach[1]; j <= reach[1]; j++) for (let k = -reach[2]; k <= reach[2]; k++) images.push([i, j, k]);
  } else images.push([0, 0, 0]);
  // Spatial hash for the home atoms.
  const cs = cutoff;
  const key = (p: Vec3) => `${Math.floor(p[0] / cs)},${Math.floor(p[1] / cs)},${Math.floor(p[2] / cs)}`;
  const grid = new Map<string, number[]>();
  s.atoms.forEach((a, i) => {
    const k = key(a.pos);
    const list = grid.get(k);
    if (list) list.push(i);
    else grid.set(k, [i]);
  });
  for (const img of images) {
    const shift = s.lattice ? fracToCart(img, s.lattice) : ([0, 0, 0] as Vec3);
    const home = !img[0] && !img[1] && !img[2];
    for (let j = 0; j < n; j++) {
      const pj = addv(s.atoms[j].pos, shift);
      const rj = element(s.atoms[j].el).rcov;
      const [gx, gy, gz] = [Math.floor(pj[0] / cs), Math.floor(pj[1] / cs), Math.floor(pj[2] / cs)];
      for (let dx = -1; dx <= 1; dx++)
        for (let dy = -1; dy <= 1; dy++)
          for (let dz = -1; dz <= 1; dz++) {
            const list = grid.get(`${gx + dx},${gy + dy},${gz + dz}`);
            if (!list) continue;
            for (const i of list) {
              if (home ? i >= j : false) continue; // each home pair once
              if (!home && i > j) continue; // image pairs: count i ≤ j to avoid duplicates of (i,j,img) and (j,i,−img)
              if (!home && i === j && (img[0] < 0 || (img[0] === 0 && (img[1] < 0 || (img[1] === 0 && img[2] < 0))))) continue;
              if (compound && isMetal(s.atoms[i].el) && isMetal(s.atoms[j].el)) continue;
              const d = norm(sub(pj, s.atoms[i].pos));
              if (d > 0.4 && d < tol * (element(s.atoms[i].el).rcov + rj)) {
                out.push({ i, j, image: img, length: d });
                if (out.length >= maxBonds) return out;
              }
            }
          }
    }
  }
  return out;
}

/** Neighbours of atom i: positions (Cartesian, including images) and distances, sorted. */
export function neighbours(s: Structure, i: number, bonds: Bond[]): { j: number; pos: Vec3; d: number }[] {
  const out: { j: number; pos: Vec3; d: number }[] = [];
  for (const b of bonds) {
    if (b.i === i) out.push({ j: b.j, pos: addv(s.atoms[b.j].pos, s.lattice ? fracToCart(b.image, s.lattice) : [0, 0, 0]), d: b.length });
    if (b.j === i) out.push({ j: b.i, pos: sub(s.atoms[b.i].pos, s.lattice ? fracToCart(b.image, s.lattice) : [0, 0, 0]), d: b.length });
  }
  return out.sort((a, b) => a.d - b.d);
}

/**
 * Coordination: all neighbours of atom i (any element, periodic images included) within
 * (1 + shell) × the nearest-neighbour distance. Independent of the bond-drawing heuristic.
 */
export function coordination(s: Structure, i: number, shell = 0.1, rmax = 6): { n: number; dmin: number; neighbours: { j: number; pos: Vec3; d: number }[] } {
  const p0 = s.atoms[i].pos;
  const found: { j: number; pos: Vec3; d: number }[] = [];
  const reach = s.lattice ? reciprocal(s.lattice).map((r) => Math.ceil(rmax * norm(r))) : [0, 0, 0];
  for (let a = -reach[0]; a <= reach[0]; a++)
    for (let b = -reach[1]; b <= reach[1]; b++)
      for (let c = -reach[2]; c <= reach[2]; c++) {
        const shift = s.lattice ? fracToCart([a, b, c], s.lattice) : ([0, 0, 0] as Vec3);
        s.atoms.forEach((at, j) => {
          const pos = addv(at.pos, shift);
          const d = norm(sub(pos, p0));
          if (d > 0.4 && d < rmax) found.push({ j, pos, d });
        });
      }
  found.sort((x, y) => x.d - y.d);
  if (!found.length) return { n: 0, dmin: NaN, neighbours: [] };
  const lim = found[0].d * (1 + shell);
  const nb = found.filter((f) => f.d <= lim);
  return { n: nb.length, dmin: found[0].d, neighbours: nb };
}

export function angle(a: Vec3, vertex: Vec3, c: Vec3): number {
  const u = sub(a, vertex), v = sub(c, vertex);
  return deg(Math.acos(Math.max(-1, Math.min(1, dot(u, v) / (norm(u) * norm(v))))));
}

// ---------------------------------------------------------------------------
// Convex hull (small point sets: coordination polyhedra)
// ---------------------------------------------------------------------------

/** Triangular faces of the convex hull of ≤ ~20 points (brute force, robust for polyhedra). */
export function convexHull(pts: Vec3[]): [number, number, number][] {
  const faces: [number, number, number][] = [];
  const n = pts.length;
  if (n < 4) return faces;
  const c = scale(pts.reduce((a, p) => addv(a, p), [0, 0, 0] as Vec3), 1 / n);
  const eps = 1e-7 * Math.max(...pts.map((p) => norm(sub(p, c))));
  for (let i = 0; i < n; i++)
    for (let j = i + 1; j < n; j++)
      for (let k = j + 1; k < n; k++) {
        const nrm = cross(sub(pts[j], pts[i]), sub(pts[k], pts[i]));
        if (norm(nrm) < eps) continue;
        let pos = 0, neg = 0;
        for (let m = 0; m < n; m++) {
          if (m === i || m === j || m === k) continue;
          const sd = dot(nrm, sub(pts[m], pts[i]));
          if (sd > eps) pos++;
          else if (sd < -eps) neg++;
        }
        if (pos && neg) continue;
        // Orient outward (away from centroid).
        const out = dot(nrm, sub(pts[i], c)) > 0;
        faces.push(out ? [i, j, k] : [i, k, j]);
      }
  return faces;
}

// ---------------------------------------------------------------------------
// Miller planes: polygon where plane (hkl) at offset crosses the unit cell
// ---------------------------------------------------------------------------

/** Vertices (Cartesian) of the intersection of h·x + k·y + l·z = offset (fractional) with the unit cell, ordered around the polygon. */
export function millerPolygon(L: Mat3, h: number, k: number, l: number, offset = 1): Vec3[] {
  if (!h && !k && !l) return [];
  const corners: Vec3[] = [];
  for (let i = 0; i < 8; i++) corners.push([i & 1, (i >> 1) & 1, (i >> 2) & 1]);
  const f = (p: Vec3) => h * p[0] + k * p[1] + l * p[2] - offset;
  const pts: Vec3[] = [];
  for (let a = 0; a < 8; a++)
    for (let b = a + 1; b < 8; b++) {
      const d = a ^ b;
      if (d !== 1 && d !== 2 && d !== 4) continue;
      const fa = f(corners[a]), fb = f(corners[b]);
      if (Math.abs(fa) < 1e-12 && Math.abs(fb) < 1e-12) continue;
      if (fa * fb <= 0 && fa !== fb) {
        const t = fa / (fa - fb);
        const p: Vec3 = [corners[a][0] + t * (corners[b][0] - corners[a][0]), corners[a][1] + t * (corners[b][1] - corners[a][1]), corners[a][2] + t * (corners[b][2] - corners[a][2])];
        if (!pts.some((q) => norm(sub(q, p)) < 1e-9)) pts.push(p);
      }
    }
  if (pts.length < 3) return [];
  const cart = pts.map((p) => fracToCart(p, L));
  const c = scale(cart.reduce((a, p) => addv(a, p), [0, 0, 0] as Vec3), 1 / cart.length);
  const nrm = addv(addv(scale(reciprocal(L)[0], h), scale(reciprocal(L)[1], k)), scale(reciprocal(L)[2], l));
  const u = sub(cart[0], c);
  const v = cross(nrm, u);
  return cart.sort((p, q) => Math.atan2(dot(sub(p, c), v), dot(sub(p, c), u)) - Math.atan2(dot(sub(q, c), v), dot(sub(q, c), u)));
}

// ---------------------------------------------------------------------------
// Supercells
// ---------------------------------------------------------------------------

export function supercell(s: Structure, n: Vec3): Structure {
  if (!s.lattice) return s;
  const L = s.lattice;
  const total = s.atoms.length * n[0] * n[1] * n[2];
  if (total > MAX_ATOMS) throw new Error(`A ${n.join('×')} supercell would have ${total} atoms; the limit is ${MAX_ATOMS}.`);
  const atoms: Atom[] = [];
  for (let i = 0; i < n[0]; i++)
    for (let j = 0; j < n[1]; j++)
      for (let k = 0; k < n[2]; k++) {
        const t = fracToCart([i, j, k], L);
        for (const a of s.atoms) atoms.push({ ...a, pos: addv(a.pos, t) });
      }
  return { ...s, title: `${s.title} (${n.join('×')} supercell)`, atoms, lattice: [scale(L[0], n[0]), scale(L[1], n[1]), scale(L[2], n[2])], bonds: undefined };
}

// ---------------------------------------------------------------------------
// Symmetry operations (CIF xyz strings)
// ---------------------------------------------------------------------------

/** Parse "x+1/2,-y,z" into a function on fractional coordinates. Throws on anything unexpected. */
export function parseSymop(op: string): (p: Vec3) => Vec3 {
  const parts = op.replace(/['"\s]/g, '').toLowerCase().split(',');
  if (parts.length !== 3) throw new Error(`Bad symmetry operation: ${op}`);
  const rows = parts.map((p) => {
    const coef: [number, number, number, number] = [0, 0, 0, 0];
    const terms = p.match(/[+-]?[^+-]+/g) ?? [];
    for (const t of terms) {
      const sgn = t.startsWith('-') ? -1 : 1;
      const body = t.replace(/^[+-]/, '');
      const m = /^(\d*\.?\d*(?:\/\d+)?)\*?([xyz])$/.exec(body) ?? /^([xyz])$/.exec(body);
      if (m && m.length === 3) {
        const num = m[1] ? frac(m[1]) : 1;
        coef['xyz'.indexOf(m[2])] += sgn * num;
      } else if (m && m.length === 2) coef['xyz'.indexOf(m[1])] += sgn;
      else if (/^\d*\.?\d+(?:\/\d+)?$/.test(body)) coef[3] += sgn * frac(body);
      else throw new Error(`Bad symmetry term "${t}" in ${op}`);
    }
    return coef;
  });
  return (p) => rows.map((r) => r[0] * p[0] + r[1] * p[1] + r[2] * p[2] + r[3]) as Vec3;
}
function frac(s: string): number {
  if (s.includes('/')) {
    const [a, b] = s.split('/').map(Number);
    return a / b;
  }
  return Number(s);
}

// ---------------------------------------------------------------------------
// Parsers
// ---------------------------------------------------------------------------

const num = (s: string) => Number(s.replace(/\(\d+\)$/, '')); // strip CIF uncertainties: 1.234(5)

/** Tokenise CIF respecting quotes and ;-delimited text fields. */
function cifTokens(text: string): string[] {
  const out: string[] = [];
  const lines = text.split(/\r?\n/);
  for (let li = 0; li < lines.length; li++) {
    const line = lines[li];
    if (line.startsWith(';')) {
      const buf = [line.slice(1)];
      while (++li < lines.length && !lines[li].startsWith(';')) buf.push(lines[li]);
      out.push(buf.join('\n'));
      continue;
    }
    const re = /'([^']*)'(?=\s|$)|"([^"]*)"(?=\s|$)|(\S+)/g;
    for (let m = re.exec(line); m; m = re.exec(line)) {
      if (m[3]?.startsWith('#')) break;
      out.push(m[1] ?? m[2] ?? m[3]);
    }
  }
  return out;
}

export function parseCIF(text: string, provenance?: Partial<Provenance>): Structure {
  const tok = cifTokens(text);
  const tags = new Map<string, string>();
  const loops: { cols: string[]; rows: string[][] }[] = [];
  let title = '';
  for (let i = 0; i < tok.length; ) {
    const t = tok[i];
    if (/^data_/i.test(t)) {
      if (title) break; // first data block only
      title = t.slice(5);
      i++;
    } else if (/^loop_$/i.test(t)) {
      i++;
      const cols: string[] = [];
      while (i < tok.length && tok[i].startsWith('_')) cols.push(tok[i++].toLowerCase());
      const vals: string[] = [];
      while (i < tok.length && !tok[i].startsWith('_') && !/^(loop_|data_)/i.test(tok[i])) vals.push(tok[i++]);
      const rows: string[][] = [];
      for (let r = 0; r + cols.length <= vals.length; r += cols.length) rows.push(vals.slice(r, r + cols.length));
      loops.push({ cols, rows });
    } else if (t.startsWith('_')) {
      tags.set(t.toLowerCase(), tok[i + 1] ?? '');
      i += 2;
    } else i++;
  }
  const g = (k: string) => tags.get(k);
  const cell = ['_cell_length_a', '_cell_length_b', '_cell_length_c', '_cell_angle_alpha', '_cell_angle_beta', '_cell_angle_gamma'].map((k) => num(g(k) ?? 'NaN'));
  if (cell.some((v) => !Number.isFinite(v) || v <= 0)) throw new Error('CIF: missing or invalid cell parameters.');
  const L = latticeFromParams(cell[0], cell[1], cell[2], cell[3], cell[4], cell[5]);
  const atomLoop = loops.find((l) => l.cols.includes('_atom_site_fract_x'));
  if (!atomLoop) throw new Error('CIF: no _atom_site_fract_x loop.');
  const c = (n: string) => atomLoop.cols.indexOf(n);
  const ix = c('_atom_site_fract_x'), iy = c('_atom_site_fract_y'), iz = c('_atom_site_fract_z');
  const isym = c('_atom_site_type_symbol'), ilab = c('_atom_site_label'), iocc = c('_atom_site_occupancy');
  const symLoop = loops.find((l) => l.cols.some((x) => x === '_symmetry_equiv_pos_as_xyz' || x === '_space_group_symop_operation_xyz'));
  const symCol = symLoop ? symLoop.cols.findIndex((x) => x === '_symmetry_equiv_pos_as_xyz' || x === '_space_group_symop_operation_xyz') : -1;
  const ops = symLoop ? symLoop.rows.map((r) => parseSymop(r[symCol])) : [(p: Vec3) => p];
  const atoms: Atom[] = [];
  const fracs: Vec3[] = [];
  let partial = false;
  for (const r of atomLoop.rows) {
    const label = ilab >= 0 ? r[ilab] : '';
    const el = symbolOf(isym >= 0 ? r[isym] : label);
    if (iocc >= 0 && num(r[iocc]) < 0.999) partial = true;
    const f0: Vec3 = [num(r[ix]), num(r[iy]), num(r[iz])];
    if (f0.some((v) => !Number.isFinite(v))) continue;
    for (const op of ops) {
      const f = op(f0).map((v) => v - Math.floor(v + 1e-9)) as Vec3;
      // Merge symmetry duplicates (periodic distance < 0.01 Å).
      if (fracs.some((q, qi) => atoms[qi].el === el && norm(minImage(fracToCart(sub(f, q), L), L)) < 0.01)) continue;
      fracs.push(f);
      atoms.push({ el, label, pos: fracToCart(f, L) });
      if (atoms.length > MAX_ATOMS) throw new Error(`CIF expands to more than ${MAX_ATOMS} atoms.`);
    }
  }
  if (!atoms.length) throw new Error('CIF: no atoms found.');
  const sg = g('_space_group_name_h-m_alt') ?? g('_symmetry_space_group_name_h-m');
  const sgn = g('_space_group_it_number') ?? g('_symmetry_int_tables_number');
  return {
    title: g('_chemical_name_mineral') ?? g('_chemical_name_common') ?? g('_chemical_formula_sum') ?? (title || 'CIF structure'),
    atoms,
    lattice: L,
    spaceGroup: sg || sgn ? { symbol: sg?.replace(/\s+/g, ' ').trim(), number: sgn ? Number(sgn) : undefined } : undefined,
    provenance: {
      kind: 'upload',
      source: 'CIF file',
      note: [g('_journal_name_full') ? `${g('_journal_name_full')} ${g('_journal_volume') ?? ''} (${g('_journal_year') ?? ''})` : '', partial ? 'Contains partially occupied sites; all sites are drawn.' : ''].filter(Boolean).join(' ') || undefined,
      ...provenance,
    },
  };
}

export function parseXYZ(text: string, provenance?: Partial<Provenance>): Structure {
  const lines = text.split(/\r?\n/);
  const n = Number.parseInt(lines[0]?.trim() ?? '', 10);
  if (!Number.isInteger(n) || n <= 0) throw new Error('XYZ: first line must be the atom count.');
  if (n > MAX_ATOMS) throw new Error(`XYZ: ${n} atoms exceeds the limit of ${MAX_ATOMS}.`);
  const comment = lines[1] ?? '';
  const atoms: Atom[] = [];
  for (let i = 0; i < n; i++) {
    const p = (lines[2 + i] ?? '').trim().split(/\s+/);
    const xyz = p.slice(1, 4).map(Number);
    if (p.length < 4 || xyz.some((v) => !Number.isFinite(v))) throw new Error(`XYZ: line ${3 + i} is not "element x y z".`);
    atoms.push({ el: symbolOf(p[0]), label: p[0], pos: xyz as Vec3 });
  }
  const lat = /Lattice="([^"]+)"/i.exec(comment);
  let lattice: Mat3 | undefined;
  if (lat) {
    const v = lat[1].trim().split(/\s+/).map(Number);
    if (v.length === 9 && v.every(Number.isFinite)) lattice = [[v[0], v[1], v[2]], [v[3], v[4], v[5]], [v[6], v[7], v[8]]];
  }
  return { title: comment.replace(/\w+="[^"]*"/g, '').trim().slice(0, 120) || 'XYZ structure', atoms, lattice, provenance: { kind: 'upload', source: 'XYZ file', ...provenance } };
}

export function parsePDB(text: string, provenance?: Partial<Provenance>): Structure {
  const atoms: Atom[] = [];
  let lattice: Mat3 | undefined;
  let title = '';
  for (const line of text.split(/\r?\n/)) {
    const rec = line.slice(0, 6).trim();
    if (rec === 'TITLE') title += line.slice(10).trim() + ' ';
    else if (rec === 'CRYST1') {
      const v = [line.slice(6, 15), line.slice(15, 24), line.slice(24, 33), line.slice(33, 40), line.slice(40, 47), line.slice(47, 54)].map(Number);
      // Proteins: a 1×1×1 Å CRYST1 is a placeholder (NMR, models); ignore it.
      if (v.every(Number.isFinite) && v[0] > 1.5) lattice = latticeFromParams(v[0], v[1], v[2], v[3], v[4], v[5]);
    } else if (rec === 'ATOM' || rec === 'HETATM') {
      const x = Number(line.slice(30, 38)), y = Number(line.slice(38, 46)), z = Number(line.slice(46, 54));
      if (![x, y, z].every(Number.isFinite)) continue;
      const altLoc = line[16];
      if (altLoc && altLoc !== ' ' && altLoc !== 'A') continue;
      const elField = line.slice(76, 78).trim();
      const name = line.slice(12, 16).trim();
      const el = symbolOf(elField || name.replace(/^\d+/, ''));
      atoms.push({ el, label: name, pos: [x, y, z], meta: `${line.slice(17, 20).trim()} ${line[21]}${line.slice(22, 26).trim()}${rec === 'HETATM' ? ' (hetero)' : ''}` });
      if (atoms.length > MAX_ATOMS) throw new Error(`PDB: more than ${MAX_ATOMS} atoms.`);
    } else if (rec === 'ENDMDL') break; // first model only
  }
  if (!atoms.length) throw new Error('PDB: no ATOM or HETATM records.');
  // A macromolecular crystal lattice is not drawn as a periodic solid.
  return { title: title.trim() || 'PDB structure', atoms, lattice: atoms.length > 500 ? undefined : lattice, provenance: { kind: 'upload', source: 'PDB file', ...provenance } };
}

/** MOL / SDF (V2000), first record. */
export function parseMOL(text: string, provenance?: Partial<Provenance>): Structure {
  const lines = text.split(/\r?\n/);
  const counts = lines[3] ?? '';
  if (/V3000/.test(counts)) throw new Error('SDF: V3000 records are not supported; please export V2000.');
  const na = Number.parseInt(counts.slice(0, 3), 10), nb = Number.parseInt(counts.slice(3, 6), 10);
  if (!Number.isInteger(na) || na <= 0 || !Number.isInteger(nb) || nb < 0) throw new Error('SDF: unreadable counts line.');
  if (na > MAX_ATOMS) throw new Error(`SDF: ${na} atoms exceeds the limit.`);
  const atoms: Atom[] = [];
  for (let i = 0; i < na; i++) {
    const l = lines[4 + i] ?? '';
    const x = Number(l.slice(0, 10)), y = Number(l.slice(10, 20)), z = Number(l.slice(20, 30));
    if (![x, y, z].every(Number.isFinite)) throw new Error(`SDF: bad atom line ${5 + i}.`);
    atoms.push({ el: symbolOf(l.slice(31, 34).trim()), pos: [x, y, z] });
  }
  const bonds: [number, number, number][] = [];
  for (let i = 0; i < nb; i++) {
    const l = lines[4 + na + i] ?? '';
    const a = Number.parseInt(l.slice(0, 3), 10) - 1, b = Number.parseInt(l.slice(3, 6), 10) - 1, order = Number.parseInt(l.slice(6, 9), 10);
    if (a >= 0 && b >= 0 && a < na && b < na) bonds.push([a, b, order || 1]);
  }
  return { title: lines[0]?.trim() || 'Molecule', atoms, bonds, provenance: { kind: 'upload', source: 'MOL/SDF file', ...provenance } };
}

export type Format = 'cif' | 'xyz' | 'pdb' | 'sdf';

export function detectFormat(name: string, text: string): Format | null {
  const ext = name.toLowerCase().split('.').pop();
  if (ext === 'cif' || ext === 'mcif') return 'cif';
  if (ext === 'xyz' || ext === 'extxyz') return 'xyz';
  if (ext === 'pdb' || ext === 'ent') return 'pdb';
  if (ext === 'sdf' || ext === 'mol') return 'sdf';
  if (/^data_/m.test(text) && /_cell_length_a/.test(text)) return 'cif';
  if (/^(ATOM {2}|HETATM|CRYST1)/m.test(text)) return 'pdb';
  if (/V2000/.test(text)) return 'sdf';
  if (/^\s*\d+\s*$/m.test(text.split('\n')[0])) return 'xyz';
  return null;
}

export function parseAny(name: string, text: string, provenance?: Partial<Provenance>): Structure {
  if (text.length > MAX_FILE_BYTES) throw new Error('File too large (limit 5 MB).');
  const f = detectFormat(name, text);
  switch (f) {
    case 'cif':
      return parseCIF(text, provenance);
    case 'xyz':
      return parseXYZ(text, provenance);
    case 'pdb':
      return parsePDB(text, provenance);
    case 'sdf':
      return parseMOL(text, provenance);
    default:
      throw new Error('Unrecognised format. Use CIF, XYZ, PDB, MOL or SDF.');
  }
}

// ---------------------------------------------------------------------------
// Writers
// ---------------------------------------------------------------------------

export function toXYZ(s: Structure): string {
  const lat = s.lattice ? ` Lattice="${s.lattice.flat().map((v) => v.toFixed(6)).join(' ')}" pbc="T T T"` : '';
  return [String(s.atoms.length), `${s.title.replace(/"/g, "'")}${lat} Properties=species:S:1:pos:R:3`, ...s.atoms.map((a) => `${a.el} ${a.pos.map((v) => v.toFixed(6)).join(' ')}`)].join('\n') + '\n';
}

export function toCIF(s: Structure): string {
  if (!s.lattice) throw new Error('CIF export needs a periodic structure.');
  const p = latticeParams(s.lattice);
  const lines = [
    `data_${formula(s).replace(/[^\w]/g, '') || 'structure'}`,
    `_audit_creation_method 'MATERIA Explore (P1 export)'`,
    `_chemical_formula_sum '${[...composition(s)].map(([e, n]) => `${e}${n}`).join(' ')}'`,
    `_cell_length_a ${p.a.toFixed(6)}`,
    `_cell_length_b ${p.b.toFixed(6)}`,
    `_cell_length_c ${p.c.toFixed(6)}`,
    `_cell_angle_alpha ${p.alpha.toFixed(4)}`,
    `_cell_angle_beta ${p.beta.toFixed(4)}`,
    `_cell_angle_gamma ${p.gamma.toFixed(4)}`,
    `_symmetry_space_group_name_H-M 'P 1'`,
    'loop_',
    '_symmetry_equiv_pos_as_xyz',
    "'x, y, z'",
    'loop_',
    '_atom_site_label',
    '_atom_site_type_symbol',
    '_atom_site_fract_x',
    '_atom_site_fract_y',
    '_atom_site_fract_z',
  ];
  s.atoms.forEach((a, i) => {
    const f = cartToFrac(a.pos, s.lattice!).map((v) => (v - Math.floor(v + 1e-9)).toFixed(6));
    lines.push(`${a.el}${i + 1} ${a.el} ${f.join(' ')}`);
  });
  return lines.join('\n') + '\n';
}
