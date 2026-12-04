/**
 * Curated structures that work offline. Every entry states where its numbers come from.
 * Crystals: room-temperature experimental lattice parameters as tabulated in standard references
 * (Wyckoff, Crystal Structures, 2nd ed., 1963–71; CRC Handbook of Chemistry and Physics), with the
 * conventional cell and Wyckoff positions written out explicitly. Molecules: experimental gas-phase
 * geometries (NIST CCCBDB, rounded).
 */
import { fracToCart, latticeFromParams, type Atom, type Structure, type Vec3 } from './structure';

const FCC: Vec3[] = [[0, 0, 0], [0, 0.5, 0.5], [0.5, 0, 0.5], [0.5, 0.5, 0]];
const BCC: Vec3[] = [[0, 0, 0], [0.5, 0.5, 0.5]];
const t = (base: Vec3[], shift: Vec3): Vec3[] => base.map((b) => [(b[0] + shift[0]) % 1, (b[1] + shift[1]) % 1, (b[2] + shift[2]) % 1] as Vec3);

interface CrystalDef {
  id: string;
  title: string;
  cell: [number, number, number, number, number, number];
  sites: [string, Vec3[]][];
  sg: { symbol: string; number: number };
  note: string;
  tags: string;
}

const REF = 'Wyckoff, R. W. G. (1963) Crystal Structures, 2nd ed.; CRC Handbook of Chemistry and Physics';

const CRYSTALS: CrystalDef[] = [
  { id: 'si', title: 'Silicon (diamond structure)', cell: [5.431, 5.431, 5.431, 90, 90, 90], sites: [['Si', [...FCC, ...t(FCC, [0.25, 0.25, 0.25])]]], sg: { symbol: 'F d -3 m', number: 227 }, note: 'a = 5.431 Å at room temperature.', tags: 'semiconductor covalent tetrahedral' },
  { id: 'c-diamond', title: 'Diamond', cell: [3.5668, 3.5668, 3.5668, 90, 90, 90], sites: [['C', [...FCC, ...t(FCC, [0.25, 0.25, 0.25])]]], sg: { symbol: 'F d -3 m', number: 227 }, note: 'a = 3.5668 Å at room temperature.', tags: 'carbon covalent hardest' },
  { id: 'graphite', title: 'Graphite (hexagonal, AB stacking)', cell: [2.464, 2.464, 6.711, 90, 90, 120], sites: [['C', [[0, 0, 0.25], [0, 0, 0.75], [1 / 3, 2 / 3, 0.25], [2 / 3, 1 / 3, 0.75]]]], sg: { symbol: 'P 63/m m c', number: 194 }, note: 'a = 2.464 Å, c = 6.711 Å at room temperature.', tags: 'carbon layered van der waals' },
  { id: 'nacl', title: 'Sodium chloride (rock salt)', cell: [5.6402, 5.6402, 5.6402, 90, 90, 90], sites: [['Na', FCC], ['Cl', t(FCC, [0.5, 0, 0])]], sg: { symbol: 'F m -3 m', number: 225 }, note: 'a = 5.640 Å at room temperature.', tags: 'ionic halite octahedral' },
  { id: 'mgo', title: 'Magnesium oxide (periclase)', cell: [4.2117, 4.2117, 4.2117, 90, 90, 90], sites: [['Mg', FCC], ['O', t(FCC, [0.5, 0, 0])]], sg: { symbol: 'F m -3 m', number: 225 }, note: 'a = 4.212 Å at room temperature. A major phase of Earth’s lower mantle (as ferropericlase).', tags: 'ionic oxide mantle rock salt' },
  { id: 'cscl', title: 'Caesium chloride', cell: [4.123, 4.123, 4.123, 90, 90, 90], sites: [['Cs', [[0, 0, 0]]], ['Cl', [[0.5, 0.5, 0.5]]]], sg: { symbol: 'P m -3 m', number: 221 }, note: 'a = 4.123 Å at room temperature.', tags: 'ionic eightfold' },
  { id: 'zns', title: 'Zinc sulfide (sphalerite, zinc blende)', cell: [5.4093, 5.4093, 5.4093, 90, 90, 90], sites: [['Zn', FCC], ['S', t(FCC, [0.25, 0.25, 0.25])]], sg: { symbol: 'F -4 3 m', number: 216 }, note: 'a = 5.409 Å at room temperature.', tags: 'semiconductor tetrahedral' },
  { id: 'caf2', title: 'Calcium fluoride (fluorite)', cell: [5.4626, 5.4626, 5.4626, 90, 90, 90], sites: [['Ca', FCC], ['F', [...t(FCC, [0.25, 0.25, 0.25]), ...t(FCC, [0.75, 0.75, 0.75])]]], sg: { symbol: 'F m -3 m', number: 225 }, note: 'a = 5.463 Å at room temperature.', tags: 'ionic cubic eightfold' },
  { id: 'srtio3', title: 'Strontium titanate (cubic perovskite)', cell: [3.905, 3.905, 3.905, 90, 90, 90], sites: [['Sr', [[0, 0, 0]]], ['Ti', [[0.5, 0.5, 0.5]]], ['O', [[0.5, 0.5, 0], [0.5, 0, 0.5], [0, 0.5, 0.5]]]], sg: { symbol: 'P m -3 m', number: 221 }, note: 'a = 3.905 Å at room temperature (cubic above ~105 K).', tags: 'perovskite oxide octahedra dielectric' },
  { id: 'tio2-rutile', title: 'Titanium dioxide (rutile)', cell: [4.5937, 4.5937, 2.9587, 90, 90, 90], sites: [['Ti', [[0, 0, 0], [0.5, 0.5, 0.5]]], ['O', [[0.3048, 0.3048, 0], [0.6952, 0.6952, 0], [0.8048, 0.1952, 0.5], [0.1952, 0.8048, 0.5]]]], sg: { symbol: 'P 42/m n m', number: 136 }, note: 'a = 4.594 Å, c = 2.959 Å, x(O) = 0.3048.', tags: 'oxide octahedra pigment photocatalyst' },
  { id: 'zno', title: 'Zinc oxide (wurtzite)', cell: [3.2498, 3.2498, 5.2066, 90, 90, 120], sites: [['Zn', [[1 / 3, 2 / 3, 0], [2 / 3, 1 / 3, 0.5]]], ['O', [[1 / 3, 2 / 3, 0.3819], [2 / 3, 1 / 3, 0.8819]]]], sg: { symbol: 'P 63 m c', number: 186 }, note: 'a = 3.250 Å, c = 5.207 Å, u = 0.382.', tags: 'semiconductor hexagonal tetrahedral piezoelectric' },
  { id: 'cu', title: 'Copper', cell: [3.6149, 3.6149, 3.6149, 90, 90, 90], sites: [['Cu', FCC]], sg: { symbol: 'F m -3 m', number: 225 }, note: 'a = 3.615 Å at room temperature.', tags: 'metal fcc close packed' },
  { id: 'al', title: 'Aluminium', cell: [4.0495, 4.0495, 4.0495, 90, 90, 90], sites: [['Al', FCC]], sg: { symbol: 'F m -3 m', number: 225 }, note: 'a = 4.050 Å at room temperature.', tags: 'metal fcc light' },
  { id: 'au', title: 'Gold', cell: [4.0782, 4.0782, 4.0782, 90, 90, 90], sites: [['Au', FCC]], sg: { symbol: 'F m -3 m', number: 225 }, note: 'a = 4.078 Å at room temperature.', tags: 'metal fcc noble' },
  { id: 'fe', title: 'Iron (α, ferrite)', cell: [2.8665, 2.8665, 2.8665, 90, 90, 90], sites: [['Fe', BCC]], sg: { symbol: 'I m -3 m', number: 229 }, note: 'a = 2.867 Å at room temperature.', tags: 'metal bcc magnetic steel' },
  { id: 'w', title: 'Tungsten', cell: [3.1652, 3.1652, 3.1652, 90, 90, 90], sites: [['W', BCC]], sg: { symbol: 'I m -3 m', number: 229 }, note: 'a = 3.165 Å at room temperature.', tags: 'metal bcc refractory' },
  { id: 'mg', title: 'Magnesium (hcp)', cell: [3.2094, 3.2094, 5.2105, 90, 90, 120], sites: [['Mg', [[1 / 3, 2 / 3, 0.25], [2 / 3, 1 / 3, 0.75]]]], sg: { symbol: 'P 63/m m c', number: 194 }, note: 'a = 3.209 Å, c = 5.211 Å (c/a = 1.624).', tags: 'metal hcp hexagonal close packed light' },
];

function crystal(d: CrystalDef): Structure {
  const L = latticeFromParams(...d.cell);
  const atoms: Atom[] = [];
  for (const [el, fr] of d.sites) for (const f of fr) atoms.push({ el, pos: fracToCart(f, L) });
  return { title: d.title, atoms, lattice: L, spaceGroup: d.sg, provenance: { kind: 'experimental', source: 'Curated reference structure', id: d.id, note: `${d.note} Source: ${REF}.` } };
}

const deg = (x: number) => (x * Math.PI) / 180;

/** Molecules from experimental bond lengths and angles. */
function molecules(): Structure[] {
  const prov = (note: string) => ({ kind: 'experimental' as const, source: 'Experimental gas-phase geometry', note: `${note} Source: NIST Computational Chemistry Comparison and Benchmark Database (CCCBDB), rounded.` });
  const water = (() => {
    const r = 0.9572, a = deg(104.52) / 2;
    return { title: 'Water', atoms: [{ el: 'O', pos: [0, 0, 0] as Vec3 }, { el: 'H', pos: [r * Math.sin(a), r * Math.cos(a), 0] as Vec3 }, { el: 'H', pos: [-r * Math.sin(a), r * Math.cos(a), 0] as Vec3 }], provenance: prov('r(O–H) = 0.9572 Å, ∠HOH = 104.52°.') };
  })();
  const co2 = { title: 'Carbon dioxide', atoms: [{ el: 'C', pos: [0, 0, 0] as Vec3 }, { el: 'O', pos: [1.16, 0, 0] as Vec3 }, { el: 'O', pos: [-1.16, 0, 0] as Vec3 }], provenance: prov('r(C=O) = 1.160 Å, linear.') };
  const methane = (() => {
    const r = 1.087 / Math.sqrt(3);
    return { title: 'Methane', atoms: [{ el: 'C', pos: [0, 0, 0] as Vec3 }, ...([[1, 1, 1], [1, -1, -1], [-1, 1, -1], [-1, -1, 1]] as Vec3[]).map((v) => ({ el: 'H', pos: [v[0] * r, v[1] * r, v[2] * r] as Vec3 }))], provenance: prov('r(C–H) = 1.087 Å, tetrahedral (109.47°).') };
  })();
  const ammonia = (() => {
    const r = 1.012, hnh = deg(106.67);
    // H atoms on a cone around z: angle θ from the axis satisfies cos(HNH) = 1 − (3/2) sin²θ.
    const th = Math.asin(Math.sqrt((2 / 3) * (1 - Math.cos(hnh))));
    return { title: 'Ammonia', atoms: [{ el: 'N', pos: [0, 0, 0] as Vec3 }, ...[0, 120, 240].map((p) => ({ el: 'H', pos: [r * Math.sin(th) * Math.cos(deg(p)), r * Math.sin(th) * Math.sin(deg(p)), -r * Math.cos(th)] as Vec3 }))], provenance: prov('r(N–H) = 1.012 Å, ∠HNH = 106.67°.') };
  })();
  const benzene = (() => {
    const rc = 1.397, rh = 1.397 + 1.084;
    const atoms: Atom[] = [];
    for (let k = 0; k < 6; k++) atoms.push({ el: 'C', pos: [rc * Math.cos(deg(60 * k)), rc * Math.sin(deg(60 * k)), 0] });
    for (let k = 0; k < 6; k++) atoms.push({ el: 'H', pos: [rh * Math.cos(deg(60 * k)), rh * Math.sin(deg(60 * k)), 0] });
    return { title: 'Benzene', atoms, provenance: prov('r(C–C) = 1.397 Å, r(C–H) = 1.084 Å, planar hexagon (D6h).') };
  })();
  const n2 = { title: 'Nitrogen', atoms: [{ el: 'N', pos: [0, 0, 0] as Vec3 }, { el: 'N', pos: [1.0977, 0, 0] as Vec3 }], provenance: prov('r(N≡N) = 1.0977 Å.') };
  return [water, co2, methane, ammonia, benzene, n2];
}

export interface CatalogEntry {
  id: string;
  structure: Structure;
  kind: 'crystal' | 'molecule';
  tags: string;
}

export const CATALOG: CatalogEntry[] = [
  ...CRYSTALS.map((d) => ({ id: d.id, structure: crystal(d), kind: 'crystal' as const, tags: d.tags })),
  ...molecules().map((m) => ({ id: m.title.toLowerCase().replace(/\s+/g, '-'), structure: m, kind: 'molecule' as const, tags: 'molecule' })),
];
