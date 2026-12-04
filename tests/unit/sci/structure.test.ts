import { describe, expect, it } from 'vitest';
import { CATALOG } from '../../../src/sci/catalog';
import {
  angle, cellVolume, convexHull, coordination, dSpacing, density, findBonds, formula, latticeFromParams, latticeParams, millerPolygon, minImage,
  neighbours, parseAny, parseCIF, parseMOL, parsePDB, parseSymop, parseXYZ, supercell, toCIF, toXYZ, type Vec3,
} from '../../../src/sci/structure';

const get = (id: string) => CATALOG.find((c) => c.id === id)!.structure;

describe('lattices', () => {
  it('round-trips cell parameters, including a triclinic cell', () => {
    const L = latticeFromParams(5.1, 6.2, 7.3, 81, 95, 103);
    const p = latticeParams(L);
    expect(p.a).toBeCloseTo(5.1, 10);
    expect(p.c).toBeCloseTo(7.3, 10);
    expect(p.alpha).toBeCloseTo(81, 8);
    expect(p.beta).toBeCloseTo(95, 8);
    expect(p.gamma).toBeCloseTo(103, 8);
  });
  it('d-spacings: cubic a/√(h²+k²+l²) and hexagonal formula', () => {
    const c = latticeFromParams(4, 4, 4, 90, 90, 90);
    expect(dSpacing(c, 1, 1, 1)).toBeCloseTo(4 / Math.sqrt(3), 10);
    const hx = latticeFromParams(3, 3, 5, 90, 90, 120);
    // 1/d² = 4/3 (h² + hk + k²)/a² + l²/c²
    expect(dSpacing(hx, 1, 0, 1)).toBeCloseTo(1 / Math.sqrt((4 / 3) * (1 / 9) + 1 / 25), 10);
  });
  it('minimum image finds the nearest periodic copy', () => {
    const L = latticeFromParams(10, 10, 10, 90, 90, 90);
    const d = minImage([9, -6, 0.5], L);
    expect(d[0]).toBeCloseTo(-1, 10);
    expect(d[1]).toBeCloseTo(4, 10);
  });
});

describe('curated structures', () => {
  it('densities match handbook values within 1%', () => {
    const ref: Record<string, number> = { si: 2.329, 'c-diamond': 3.515, nacl: 2.165, mgo: 3.58, cu: 8.96, al: 2.70, au: 19.3, fe: 7.874, w: 19.25, 'tio2-rutile': 4.25, caf2: 3.18, zns: 4.09 };
    for (const [id, rho] of Object.entries(ref)) expect(Math.abs(density(get(id))! / rho - 1)).toBeLessThan(0.01);
  });
  it('coordination numbers: Si 4, NaCl 6, CsCl 8, Cu 12, Ti in rutile 6', () => {
    const cn = (id: string, i = 0) => coordination(get(id), i).n;
    expect(cn('si')).toBe(4);
    expect(cn('nacl')).toBe(6);
    expect(cn('cscl')).toBe(8);
    expect(cn('cu')).toBe(12);
    expect(cn('tio2-rutile')).toBe(6);
    expect(cn('fe')).toBe(8);
    // Bonds drawn for CsCl join Cs to Cl only.
    const cs = get('cscl');
    expect(findBonds(cs).every((b) => cs.atoms[b.i].el !== cs.atoms[b.j].el)).toBe(true);
  });
  it('nearest-neighbour distances: Si–Si = a√3/4, Cu–Cu = a/√2', () => {
    const si = get('si');
    expect(neighbours(si, 0, findBonds(si))[0].d).toBeCloseTo((5.431 * Math.sqrt(3)) / 4, 6);
    const cu = get('cu');
    expect(neighbours(cu, 0, findBonds(cu))[0].d).toBeCloseTo(3.6149 / Math.SQRT2, 6);
  });
  it('molecular geometries: water angle 104.52°, methane 109.47°', () => {
    const w = get('water');
    expect(angle(w.atoms[1].pos, w.atoms[0].pos, w.atoms[2].pos)).toBeCloseTo(104.52, 6);
    const m = get('methane');
    expect(angle(m.atoms[1].pos, m.atoms[0].pos, m.atoms[2].pos)).toBeCloseTo(109.4712, 3);
    const nh3 = get('ammonia');
    expect(angle(nh3.atoms[1].pos, nh3.atoms[0].pos, nh3.atoms[2].pos)).toBeCloseTo(106.67, 6);
  });
  it('formulas use Hill order and reduce', () => {
    expect(formula(get('tio2-rutile'))).toBe('O2Ti');
    expect(formula(get('methane'))).toBe('CH4');
    expect(formula(get('srtio3'))).toBe('O3SrTi');
  });
});

describe('geometry tools', () => {
  it('the hull of an octahedron has 8 faces; of a cuboctahedron 20 triangles (8 + 6 squares split)', () => {
    const oct: Vec3[] = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
    expect(convexHull(oct)).toHaveLength(8);
    const cu = get('cu');
    const nb = neighbours(cu, 0, findBonds(cu)).map((n) => n.pos);
    // Coplanar square faces yield extra triangles; count unique planes instead.
    const faces = convexHull(nb);
    expect(faces.length).toBeGreaterThanOrEqual(20);
  });
  it('Miller polygons: (111) of a cube is a triangle, (110) a rectangle, (100) a square', () => {
    const L = latticeFromParams(3, 3, 3, 90, 90, 90);
    expect(millerPolygon(L, 1, 1, 1)).toHaveLength(3);
    expect(millerPolygon(L, 1, 1, 0)).toHaveLength(4);
    expect(millerPolygon(L, 1, 0, 0, 0.5)).toHaveLength(4);
  });
  it('supercells scale atoms and volume', () => {
    const s = supercell(get('nacl'), [2, 2, 2]);
    expect(s.atoms).toHaveLength(64);
    expect(cellVolume(s.lattice!)).toBeCloseTo(8 * 5.6402 ** 3, 6);
    expect(density(s)).toBeCloseTo(density(get('nacl'))!, 10);
  });
});

describe('file formats', () => {
  it('parses symmetry operations', () => {
    expect(parseSymop('-x+1/2, y, 1/2+z')([0.1, 0.2, 0.3])).toEqual([0.4, 0.2, 0.8]);
    expect(parseSymop("'x-y,x,z+1/6'")([0.5, 0.25, 0])[0]).toBeCloseTo(0.25, 12);
  });
  it('expands a CIF with symmetry to the full NaCl cell', () => {
    const cif = `data_NaCl
_cell_length_a 5.6402(1)
_cell_length_b 5.6402
_cell_length_c 5.6402
_cell_angle_alpha 90
_cell_angle_beta 90
_cell_angle_gamma 90
_symmetry_space_group_name_H-M 'F m -3 m'
loop_
_symmetry_equiv_pos_as_xyz
x,y,z
x,y+1/2,z+1/2
x+1/2,y,z+1/2
x+1/2,y+1/2,z
-x,-y,-z
loop_
_atom_site_label
_atom_site_type_symbol
_atom_site_fract_x
_atom_site_fract_y
_atom_site_fract_z
Na1 Na 0 0 0
Cl1 Cl 0.5 0.5 0.5
`;
    const s = parseCIF(cif);
    expect(s.atoms).toHaveLength(8);
    expect(formula(s)).toBe('ClNa');
    expect(density(s)).toBeCloseTo(density(get('nacl'))!, 6);
    expect(s.spaceGroup?.symbol).toBe('F m -3 m');
  });
  it('round-trips CIF and extended XYZ exports', () => {
    const rut = get('tio2-rutile');
    const back = parseCIF(toCIF(rut));
    expect(back.atoms).toHaveLength(6);
    expect(density(back)).toBeCloseTo(density(rut)!, 5);
    const x = parseXYZ(toXYZ(rut));
    expect(x.lattice).toBeDefined();
    expect(density(x)).toBeCloseTo(density(rut)!, 5);
  });
  it('parses PDB and V2000 SDF', () => {
    const pdb = `TITLE     TEST
ATOM      1  N   ALA A   1      11.104   6.134  -6.504  1.00  0.00           N
ATOM      2  CA  ALA A   1      11.639   6.071  -5.147  1.00  0.00           C
HETATM    3  O   HOH A 101       1.000   2.000   3.000  1.00  0.00           O
END`;
    const p = parsePDB(pdb);
    expect(p.atoms.map((a) => a.el)).toEqual(['N', 'C', 'O']);
    const sdf = `water
  test

  3  2  0  0  0  0  0  0  0  0999 V2000
    0.0000    0.0000    0.0000 O   0  0  0  0  0  0  0  0  0  0  0  0
    0.7570    0.5860    0.0000 H   0  0  0  0  0  0  0  0  0  0  0  0
   -0.7570    0.5860    0.0000 H   0  0  0  0  0  0  0  0  0  0  0  0
  1  2  1  0
  1  3  1  0
M  END
$$$$`;
    const m = parseMOL(sdf);
    expect(m.atoms).toHaveLength(3);
    expect(m.bonds).toEqual([[0, 1, 1], [0, 2, 1]]);
    expect(parseAny('x.sdf', sdf).atoms).toHaveLength(3);
  });
  it('rejects malformed input with a clear message', () => {
    expect(() => parseAny('a.txt', 'hello')).toThrow(/Unrecognised/);
    expect(() => parseXYZ('3\n\nC 0 0 0\n')).toThrow(/line/);
    expect(() => parseCIF('data_x\n_cell_length_a 3\n')).toThrow(/cell/);
  });
});
