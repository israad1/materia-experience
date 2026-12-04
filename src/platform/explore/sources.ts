/**
 * Live scientific databases. Each loader returns a Structure stamped with provenance.
 * PubChem and RCSB file downloads allow browser requests (CORS); Materials Project's
 * OPTIMADE API and the COD are reached through the allowlisted /api/proxy.
 */
import { parseCIF, parseMOL, parsePDB, type Structure, type Vec3 } from '../../sci/structure';

const proxied = (url: string) => `/api/proxy?url=${encodeURIComponent(url)}`;

async function get(url: string, what: string): Promise<Response> {
  let r: Response;
  try {
    r = await fetch(url);
  } catch {
    throw new Error(`${what} could not be reached. Check your connection and try again.`);
  }
  if (!r.ok) {
    let detail = '';
    try {
      detail = (await r.clone().json()).error ?? '';
    } catch {
      /* not JSON */
    }
    throw new Error(r.status === 404 ? `${what}: nothing found.` : `${what} returned an error (${r.status})${detail ? `: ${detail}` : ''}.`);
  }
  return r;
}

// --------------------------------------------------------------------- formulas

/** Parse "SiO2", "Mg2SiO4", "Fe2O3" into element counts. Parentheses supported: "Ca(OH)2". */
export function parseFormula(f: string): Map<string, number> | null {
  const s = f.replace(/\s+/g, '');
  if (!/^[A-Za-z0-9()]+$/.test(s)) return null;
  let i = 0;
  const group = (): Map<string, number> | null => {
    const m = new Map<string, number>();
    while (i < s.length && s[i] !== ')') {
      let part: Map<string, number> | null;
      if (s[i] === '(') {
        i++;
        part = group();
        if (s[i] !== ')') return null;
        i++;
      } else {
        const e = /^[A-Z][a-z]?/.exec(s.slice(i));
        if (!e) return null;
        i += e[0].length;
        part = new Map([[e[0], 1]]);
      }
      if (!part) return null;
      const n = /^\d+/.exec(s.slice(i));
      const k = n ? Number(n[0]) : 1;
      if (n) i += n[0].length;
      for (const [el, c] of part) m.set(el, (m.get(el) ?? 0) + c * k);
    }
    return m;
  };
  const out = group();
  return out && i === s.length && out.size ? out : null;
}

/** OPTIMADE chemical_formula_reduced: elements alphabetical, counts divided by their GCD, 1 omitted. */
export function optimadeReduced(f: string): string | null {
  const m = parseFormula(f);
  if (!m) return null;
  const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);
  const g = [...m.values()].reduce(gcd);
  return [...m.keys()]
    .sort()
    .map((e) => `${e}${m.get(e)! / g === 1 ? '' : m.get(e)! / g}`)
    .join('');
}

// --------------------------------------------------------------------- Materials Project (OPTIMADE)

export interface MPHit {
  id: string;
  formula: string;
  nsites: number;
  eHull: number | null;
  eForm: number | null;
}

const MP = 'https://optimade.materialsproject.org/v1/structures';
const MP_FIELDS = 'chemical_formula_reduced,chemical_formula_descriptive,nsites,lattice_vectors,cartesian_site_positions,species_at_sites,_mp_stability,last_modified';

export async function searchMP(formula: string): Promise<MPHit[]> {
  const red = optimadeReduced(formula);
  if (!red) throw new Error('Enter a chemical formula such as SiO2, Mg2SiO4 or Fe2O3.');
  const url = `${MP}?filter=${encodeURIComponent(`chemical_formula_reduced="${red}"`)}&page_limit=30&response_fields=chemical_formula_reduced,nsites,_mp_stability`;
  const d = await (await get(proxied(url), 'Materials Project')).json();
  const hits: MPHit[] = (d.data ?? []).map((x: { id: string; attributes: Record<string, unknown> }) => {
    const st = (x.attributes._mp_stability as Record<string, { energy_above_hull?: number; formation_energy_per_atom?: number }> | undefined)?.['gga_gga+u'];
    return { id: x.id, formula: String(x.attributes.chemical_formula_reduced), nsites: Number(x.attributes.nsites), eHull: st?.energy_above_hull ?? null, eForm: st?.formation_energy_per_atom ?? null };
  });
  return hits.sort((a, b) => (a.eHull ?? 9) - (b.eHull ?? 9));
}

export async function loadMP(id: string): Promise<{ structure: Structure; eHull: number | null; eForm: number | null }> {
  if (!/^mp-\d+$/.test(id)) throw new Error('Materials Project IDs look like mp-149.');
  const d = await (await get(proxied(`${MP}/${id}?response_fields=${MP_FIELDS}`), 'Materials Project')).json();
  const a = d.data?.attributes;
  if (!a?.lattice_vectors || !a.cartesian_site_positions) throw new Error('Materials Project returned no structure for that ID.');
  const st = a._mp_stability?.['gga_gga+u'];
  return {
    structure: {
      title: `${a.chemical_formula_reduced} (${id})`,
      atoms: (a.cartesian_site_positions as Vec3[]).map((pos, i) => ({ el: String(a.species_at_sites[i]).replace(/[^A-Za-z]/g, ''), pos })),
      lattice: a.lattice_vectors,
      provenance: {
        kind: 'dft',
        source: 'Materials Project, via OPTIMADE',
        id,
        url: `https://next-gen.materialsproject.org/materials/${id}`,
        license: 'CC BY 4.0',
        note: `DFT-relaxed structure (PBE/PBE+U or r²SCAN workflows), so lattice parameters typically differ from experiment by about 1–3%. Last modified ${String(a.last_modified ?? '').slice(0, 10)}. Cite: Jain et al., APL Mater. 1, 011002 (2013), doi:10.1063/1.4812323.`,
      },
    },
    eHull: st?.energy_above_hull ?? null,
    eForm: st?.formation_energy_per_atom ?? null,
  };
}

// --------------------------------------------------------------------- PubChem

const PUG = 'https://pubchem.ncbi.nlm.nih.gov/rest/pug';

export async function loadPubChem(name: string): Promise<{ structure: Structure; props: Record<string, string> }> {
  const q = name.trim();
  if (!q || q.length > 120) throw new Error('Enter a compound name, such as caffeine or aspirin.');
  const cids = await (await get(`${PUG}/compound/name/${encodeURIComponent(q)}/cids/JSON`, 'PubChem')).json();
  const cid = cids?.IdentifierList?.CID?.[0];
  if (!cid) throw new Error('PubChem: no compound with that name.');
  const [sdfR, propR] = await Promise.all([
    fetch(`${PUG}/compound/cid/${cid}/SDF?record_type=3d`),
    get(`${PUG}/compound/cid/${cid}/property/MolecularFormula,MolecularWeight,IUPACName,XLogP,ExactMass/JSON`, 'PubChem'),
  ]);
  if (!sdfR.ok) throw new Error(`PubChem has no 3D conformer for CID ${cid} (common for large, flexible or ionic compounds).`);
  const p = (await propR.json()).PropertyTable?.Properties?.[0] ?? {};
  const s = parseMOL(await sdfR.text(), {
    kind: 'computed-conformer',
    source: 'PubChem3D',
    id: `CID ${cid}`,
    url: `https://pubchem.ncbi.nlm.nih.gov/compound/${cid}`,
    license: 'Public domain (NCBI)',
    note: 'A computed 3D conformer (PubChem3D, MMFF94s-based), not an experimental geometry. Cite: Kim et al., Nucleic Acids Res. 51, D1373 (2023), doi:10.1093/nar/gkac956.',
  });
  s.title = p.IUPACName ? `${q} (${p.IUPACName})` : q;
  return { structure: s, props: { Formula: p.MolecularFormula ?? '', 'Molecular weight': p.MolecularWeight ? `${p.MolecularWeight} g/mol` : '', XLogP: p.XLogP !== undefined ? String(p.XLogP) : '' } };
}

// --------------------------------------------------------------------- RCSB PDB

export async function loadPDB(id: string): Promise<Structure> {
  const code = id.trim().toUpperCase();
  if (!/^[0-9][0-9A-Z]{3}$/.test(code)) throw new Error('PDB IDs have four characters, such as 1CRN or 4HHB.');
  const r = await get(`https://files.rcsb.org/download/${code}.pdb`, 'RCSB PDB');
  const len = Number(r.headers.get('content-length') ?? 0);
  if (len > 5 * 1024 * 1024) throw new Error('That entry is larger than 5 MB; try a smaller structure.');
  const s = parsePDB(await r.text(), {
    kind: 'experimental',
    source: 'RCSB Protein Data Bank',
    id: code,
    url: `https://www.rcsb.org/structure/${code}`,
    license: 'CC0 1.0',
    note: 'Experimental macromolecular structure (method in the entry). First model and first alternate location only. Cite: Berman et al., Nucleic Acids Res. 28, 235 (2000), doi:10.1093/nar/28.1.235.',
  });
  return s;
}

// --------------------------------------------------------------------- Crystallography Open Database

export async function loadCOD(id: string): Promise<Structure> {
  const code = id.trim().replace(/^COD\s*/i, '');
  if (!/^\d{7}$/.test(code)) throw new Error('COD IDs have seven digits, such as 9008460.');
  const text = await (await get(proxied(`https://www.crystallography.net/cod/${code}.cif`), 'Crystallography Open Database')).text();
  return parseCIF(text, {
    kind: 'experimental',
    source: 'Crystallography Open Database',
    id: `COD ${code}`,
    url: `https://www.crystallography.net/cod/${code}.html`,
    license: 'CC0 (public domain)',
  });
}
