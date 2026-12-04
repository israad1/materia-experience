/**
 * Research: live literature search (OpenAlex, arXiv), DOI lookup (Crossref), local bookmarks with
 * BibTeX export, and the papers behind each MATERIA lab. Nothing here is generated: every record
 * comes from the database it names, and the curated list cites only references with DOIs.
 */
import { download, h, segmented } from '../dom';
import { bibtex, lookupDOI, searchArxiv, searchOpenAlex, type Paper } from './lit';
import { hero, mountShell, section } from '../shell';

// ------------------------------------------------------------------ bookmarks
const KEY = 'materia.bookmarks.v1';
const loadBookmarks = (): Paper[] => {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
};
let bookmarks = loadBookmarks();
const saveBookmarks = () => {
  try {
    localStorage.setItem(KEY, JSON.stringify(bookmarks));
  } catch {
    /* storage full or disabled: bookmarks last for this visit */
  }
};

// ------------------------------------------------------------------ page
const main = mountShell('research');
main.append(hero('Research', 'Literature and sources', 'Search the scholarly record live, look up any DOI, keep a reading list on this device, and see which papers each MATERIA laboratory implements. Records come straight from OpenAlex, arXiv and Crossref; nothing on this page is generated.'));

const status = h('p', { class: 'status', role: 'status', 'aria-live': 'polite' });
const say = (t: string, tone: 'info' | 'error' = 'info') => {
  status.textContent = t;
  status.dataset.tone = tone;
};
const results = h('ol', { class: 'papers', 'aria-label': 'Search results' });
const bmList = h('ol', { class: 'papers', 'aria-label': 'Bookmarks' });

function card(p: Paper, inBookmarks = false): HTMLElement {
  const saved = bookmarks.some((b) => b.id === p.id);
  const save = h('button', { class: 'btn', type: 'button', 'aria-pressed': String(saved) }, saved ? 'Saved' : 'Save');
  save.addEventListener('click', () => {
    if (bookmarks.some((b) => b.id === p.id)) bookmarks = bookmarks.filter((b) => b.id !== p.id);
    else bookmarks.unshift(p);
    saveBookmarks();
    renderBookmarks();
    const now = bookmarks.some((b) => b.id === p.id);
    save.textContent = now ? 'Saved' : 'Save';
    save.setAttribute('aria-pressed', String(now));
  });
  const authors = p.authors.length > 6 ? `${p.authors.slice(0, 5).join(', ')} and ${p.authors.length - 5} more` : p.authors.join(', ');
  const abs = p.abstract ? h('details', {}, h('summary', {}, 'Abstract'), h('p', {}, p.abstract)) : h('p', { class: 'na' }, 'No abstract in this record.');
  return h(
    'li',
    { class: 'paper' },
    h('h3', {}, h('a', { href: p.url, target: '_blank', rel: 'noopener' }, p.title)),
    h('p', { class: 'paper__meta' }, [authors, p.year, p.venue].filter(Boolean).join('. ')),
    h(
      'p',
      { class: 'paper__ids' },
      p.doi ? h('span', {}, `doi:${p.doi}`) : null,
      p.cited !== undefined ? h('span', {}, `cited by ${p.cited.toLocaleString('en')}`) : null,
      h('span', {}, `via ${p.source}`),
      p.oa ? h('a', { href: p.oa, target: '_blank', rel: 'noopener' }, 'open-access copy') : null,
    ),
    abs,
    h('div', { class: 'btns' }, save, inBookmarks ? btn('BibTeX', () => navigator.clipboard?.writeText(bibtex(p)).then(() => say('BibTeX copied.'))) : null),
  );
}
function btn(label: string, on: () => void): HTMLButtonElement {
  const b = h('button', { class: 'btn', type: 'button' }, label);
  b.addEventListener('click', on);
  return b;
}

function renderBookmarks(): void {
  bmList.replaceChildren(...(bookmarks.length ? bookmarks.map((p) => card(p, true)) : [h('li', { class: 'na' }, 'No saved papers yet. Use Save on any result.')]));
  exportBtn.disabled = !bookmarks.length;
}

// Search
type Src = 'openalex' | 'arxiv';
let src: Src = 'openalex';
let sort = 'relevance';
const srcSeg = segmented<Src>('Database', [['openalex', 'OpenAlex (all fields)'], ['arxiv', 'arXiv (preprints)']], src, (v) => (src = v));
const sortSeg = segmented('Order', [['relevance', 'Relevance'], ['cited', 'Most cited'], ['recent', 'Most recent']], sort, (v) => (sort = v));
const q = h('input', { type: 'search', id: 'r-q', placeholder: 'e.g. machine learning interatomic potentials', autocomplete: 'off' });
const go = h('button', { class: 'btn btn--primary', type: 'submit' }, 'Search');
const searchForm = h('form', { class: 'panel', role: 'search' }, h('div', { class: 'ctl' }, h('label', { for: 'r-q' }, 'Search the literature'), h('div', { class: 'inline-form' }, q, go)), srcSeg.el, sortSeg.el);

let ticket = 0; // the latest request wins; slower earlier responses are dropped
async function runSearch(text: string): Promise<void> {
  if (!text.trim()) return;
  const my = ++ticket;
  go.disabled = true;
  say(`Searching ${src === 'openalex' ? 'OpenAlex' : 'arXiv'} for “${text}”…`);
  try {
    if (src === 'arxiv' && sort === 'cited') say('arXiv does not record citations; showing by relevance.');
    const list = src === 'openalex' ? await searchOpenAlex(text, sort) : await searchArxiv(text, sort);
    if (my !== ticket) return;
    results.replaceChildren(...list.map((p) => card(p)));
    say(list.length ? `${list.length} results from ${src === 'openalex' ? 'OpenAlex' : 'arXiv'}.` : 'No results.');
    history.replaceState(null, '', `?q=${encodeURIComponent(text)}&src=${src}#search`);
  } catch (e) {
    if (my === ticket) say((e as Error).message, 'error');
  } finally {
    go.disabled = false;
  }
}
searchForm.addEventListener('submit', (e) => {
  e.preventDefault();
  void runSearch(q.value);
});

const doiIn = h('input', { type: 'text', id: 'r-doi', placeholder: '10.1103/PhysRev.159.98', autocomplete: 'off', spellcheck: 'false' });
const doiForm = h('form', { class: 'panel' }, h('div', { class: 'ctl' }, h('label', { for: 'r-doi' }, 'Look up a DOI (Crossref)'), h('div', { class: 'inline-form' }, doiIn, h('button', { class: 'btn', type: 'submit' }, 'Look up'))));
doiForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const my = ++ticket;
  try {
    say('Looking up DOI…');
    const p = await lookupDOI(doiIn.value);
    if (my !== ticket) return;
    results.replaceChildren(card(p));
    say(`Found in Crossref: ${p.title}`);
  } catch (err) {
    say((err as Error).message, 'error');
  }
});

const exportBtn = btn('Export bookmarks as BibTeX', () => download('materia-bookmarks.bib', bookmarks.map(bibtex).join('\n\n') + '\n', 'application/x-bibtex'));
const clearBtn = btn('Clear bookmarks', () => {
  bookmarks = [];
  saveBookmarks();
  renderBookmarks();
});

const sSearch = section('search', '01', 'Search', 'OpenAlex indexes over 250 million scholarly works across all fields; arXiv holds preprints in physics, materials science and computing. Queries go directly from your browser (arXiv through a small read-only relay because it does not allow browser requests).');
sSearch.append(h('div', { class: 'research-grid' }, h('div', {}, searchForm, doiForm, status), results));

const sSaved = section('saved', '02', 'Reading list', 'Saved on this device only (browser storage). Nothing is sent anywhere.');
sSaved.append(h('div', { class: 'btns' }, exportBtn, clearBtn), bmList);

// ------------------------------------------------------------------ papers behind the labs
interface Link {
  ref: string;
  doi: string;
  lab: string;
  href: string;
  what: string;
}
const LINKS: Link[] = [
  { ref: 'Verlet, L. (1967). Computer “experiments” on classical fluids. I. Phys. Rev. 159, 98.', doi: '10.1103/PhysRev.159.98', lab: 'Molecular dynamics', href: '/simulate/#md', what: 'The velocity-Verlet style integrator and the Lennard-Jones fluid the lab simulates.' },
  { ref: 'Leimkuhler, B. & Matthews, C. (2013). Rational construction of stochastic numerical methods for molecular sampling. AMRX 2013, 34.', doi: '10.1093/amrx/abs010', lab: 'Molecular dynamics (NVT)', href: '/simulate/#md', what: 'The BAOAB Langevin splitting used for the thermostat.' },
  { ref: 'Vinet, P., Ferrante, J., Smith, J. R. & Rose, J. H. (1986). A universal equation of state for solids. J. Phys. C 19, L467.', doi: '10.1088/0022-3719/19/20/001', lab: 'Equation-of-state fitting', href: '/simulate/#eos', what: 'The Vinet equation of state.' },
  { ref: 'Birch, F. (1947). Finite elastic strain of cubic crystals. Phys. Rev. 71, 809.', doi: '10.1103/PhysRev.71.809', lab: 'Equation-of-state fitting', href: '/simulate/#eos', what: 'The third-order Birch–Murnaghan equation of state.' },
  { ref: 'Murnaghan, F. D. (1944). The compressibility of media under extreme pressures. PNAS 30, 244.', doi: '10.1073/pnas.30.9.244', lab: 'Equation-of-state fitting', href: '/simulate/#eos', what: 'The Murnaghan equation of state.' },
  { ref: 'Crank, J. & Nicolson, P. (1947). A practical method for numerical evaluation of solutions of partial differential equations of the heat-conduction type. Math. Proc. Camb. Phil. Soc. 43, 50.', doi: '10.1017/S0305004100023197', lab: 'Wave packets and tunnelling', href: '/quantum/#tunnelling', what: 'The unitary time-stepping scheme for the Schrödinger equation.' },
  { ref: 'Wallace, P. R. (1947). The band theory of graphite. Phys. Rev. 71, 622.', doi: '10.1103/PhysRev.71.622', lab: 'Tight-binding bands', href: '/quantum/#bands', what: 'The nearest-neighbour tight-binding bands of graphene, including the Dirac points.' },
  { ref: 'Su, W. P., Schrieffer, J. R. & Heeger, A. J. (1979). Solitons in polyacetylene. Phys. Rev. Lett. 42, 1698.', doi: '10.1103/PhysRevLett.42.1698', lab: 'Tight-binding bands', href: '/quantum/#bands', what: 'The dimerised (two-site) chain model.' },
  { ref: 'Cordero, B. et al. (2008). Covalent radii revisited. Dalton Trans., 2832.', doi: '10.1039/b801115j', lab: 'Structure viewer', href: '/explore/', what: 'The covalent radii used to draw bonds.' },
  { ref: 'Jain, A. et al. (2013). Commentary: The Materials Project. APL Mater. 1, 011002.', doi: '10.1063/1.4812323', lab: 'Structure viewer', href: '/explore/', what: 'The DFT database behind the Materials Project search.' },
];
const sLabs = section('papers', '03', 'Papers behind the labs', 'The primary sources each laboratory implements. Check any of them live with “Verify”, which looks the DOI up in Crossref.');
sLabs.append(
  h(
    'div',
    { class: 'table-wrap' },
    h(
      'table',
      { class: 'data' },
      h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, 'Reference'), h('th', { scope: 'col' }, 'Used in'), h('th', { scope: 'col' }, 'For'), h('th', { scope: 'col' }, h('span', { class: 'sr-only' }, 'Actions')))),
      h(
        'tbody',
        {},
        ...LINKS.map((l) =>
          h(
            'tr',
            {},
            h('td', {}, l.ref, ' ', h('a', { href: `https://doi.org/${l.doi}`, target: '_blank', rel: 'noopener' }, `doi:${l.doi}`)),
            h('td', {}, h('a', { href: l.href }, l.lab)),
            h('td', {}, l.what),
            h('td', {}, btn('Verify', async () => {
              try {
                const p = await lookupDOI(l.doi);
                say(`Crossref confirms: “${p.title}” (${p.year}).`);
              } catch (e) {
                say((e as Error).message, 'error');
              }
            })),
          ),
        ),
      ),
    ),
  ),
);

main.append(sSearch, sSaved, sLabs);
renderBookmarks();

const init = new URLSearchParams(location.search);
if (init.get('src') === 'arxiv') {
  src = 'arxiv';
  srcSeg.set('arxiv');
}
if (init.get('q')) {
  q.value = init.get('q')!;
  void runSearch(q.value);
}
