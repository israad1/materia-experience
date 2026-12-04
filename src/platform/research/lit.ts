/** Literature sources: OpenAlex, arXiv (via the read-only proxy) and Crossref, plus BibTeX. */
export interface Paper {
  id: string; // doi:… or arxiv:…
  title: string;
  authors: string[];
  year: number | null;
  venue: string;
  doi?: string;
  url: string;
  cited?: number;
  abstract?: string;
  source: 'OpenAlex' | 'arXiv' | 'Crossref';
  oa?: string;
}

const proxied = (u: string) => `/api/proxy?url=${encodeURIComponent(u)}`;

async function json(url: string, what: string): Promise<unknown> {
  let r: Response;
  try {
    r = await fetch(url);
  } catch {
    throw new Error(`${what} could not be reached.`);
  }
  if (!r.ok) throw new Error(r.status === 404 ? `${what}: not found.` : `${what} returned an error (${r.status}).`);
  return r.json();
}

/** OpenAlex stores abstracts as an inverted index: word → positions. */
export function invertAbstract(idx: Record<string, number[]> | null | undefined): string | undefined {
  if (!idx) return undefined;
  const words: string[] = [];
  for (const [w, pos] of Object.entries(idx)) for (const p of pos) words[p] = w;
  return words.join(' ').trim() || undefined;
}

interface OAWork {
  id: string;
  title?: string;
  display_name?: string;
  publication_year?: number;
  doi?: string;
  cited_by_count?: number;
  authorships?: { author: { display_name: string } }[];
  primary_location?: { source?: { display_name?: string } | null; landing_page_url?: string } | null;
  abstract_inverted_index?: Record<string, number[]> | null;
  open_access?: { oa_url?: string | null };
}

export async function searchOpenAlex(q: string, sort: string): Promise<Paper[]> {
  const params = new URLSearchParams({ search: q, 'per-page': '20', select: 'id,display_name,publication_year,doi,cited_by_count,authorships,primary_location,abstract_inverted_index,open_access' });
  if (sort === 'cited') params.set('sort', 'cited_by_count:desc');
  if (sort === 'recent') params.set('sort', 'publication_date:desc');
  const d = (await json(`https://api.openalex.org/works?${params}`, 'OpenAlex')) as { results: OAWork[] };
  return d.results.map((w) => {
    const doi = w.doi?.replace(/^https?:\/\/doi\.org\//, '');
    return {
      id: doi ? `doi:${doi.toLowerCase()}` : `openalex:${w.id}`,
      title: w.display_name ?? w.title ?? '(untitled)',
      authors: (w.authorships ?? []).map((a) => a.author.display_name),
      year: w.publication_year ?? null,
      venue: w.primary_location?.source?.display_name ?? '',
      doi,
      url: doi ? `https://doi.org/${doi}` : w.primary_location?.landing_page_url ?? w.id,
      cited: w.cited_by_count,
      abstract: invertAbstract(w.abstract_inverted_index),
      source: 'OpenAlex',
      oa: w.open_access?.oa_url ?? undefined,
    };
  });
}

/** Parse an arXiv Atom feed. */
export function parseArxiv(xml: string): Paper[] {
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  return [...doc.getElementsByTagName('entry')].map((e) => {
    const t = (n: string) => e.getElementsByTagName(n)[0]?.textContent?.trim().replace(/\s+/g, ' ') ?? '';
    const absUrl = t('id');
    const arxivId = absUrl.replace(/^https?:\/\/arxiv\.org\/abs\//, '');
    const doi = [...e.getElementsByTagName('*')].find((x) => x.localName === 'doi')?.textContent?.trim();
    const venue = [...e.getElementsByTagName('*')].find((x) => x.localName === 'journal_ref')?.textContent?.trim();
    return {
      id: `arxiv:${arxivId.replace(/v\d+$/, '')}`,
      title: t('title'),
      authors: [...e.getElementsByTagName('author')].map((a) => a.getElementsByTagName('name')[0]?.textContent?.trim() ?? ''),
      year: Number(t('published').slice(0, 4)) || null,
      venue: venue ? venue : `arXiv:${arxivId}`,
      doi,
      url: absUrl,
      abstract: t('summary'),
      source: 'arXiv' as const,
      oa: absUrl.replace('/abs/', '/pdf/'),
    };
  });
}

export async function searchArxiv(q: string, sort: string): Promise<Paper[]> {
  const terms = q.trim().split(/\s+/).map((w) => `all:${w.replace(/[^\p{L}\p{N}-]/gu, '')}`).filter((w) => w.length > 4).join('+AND+');
  if (!terms) throw new Error('Enter at least one search word.');
  const by = sort === 'recent' ? 'submittedDate' : 'relevance';
  const url = `https://export.arxiv.org/api/query?search_query=${terms}&start=0&max_results=20&sortBy=${by}&sortOrder=descending`;
  let r: Response;
  try {
    r = await fetch(proxied(url));
  } catch {
    throw new Error('arXiv could not be reached.');
  }
  if (!r.ok) throw new Error(`arXiv returned an error (${r.status}).`);
  return parseArxiv(await r.text());
}

export async function lookupDOI(doi: string): Promise<Paper> {
  const clean = doi.trim().replace(/^https?:\/\/(dx\.)?doi\.org\//i, '').replace(/^doi:/i, '');
  if (!/^10\.\d{4,9}\/\S+$/.test(clean)) throw new Error('A DOI starts with 10. followed by a prefix and a suffix, such as 10.1103/PhysRev.159.98.');
  const d = (await json(`https://api.crossref.org/works/${encodeURIComponent(clean)}`, 'Crossref')) as {
    message: { title?: string[]; author?: { given?: string; family?: string; name?: string }[]; issued?: { 'date-parts'?: number[][] }; 'container-title'?: string[]; 'is-referenced-by-count'?: number; abstract?: string; DOI: string };
  };
  const m = d.message;
  return {
    id: `doi:${m.DOI.toLowerCase()}`,
    title: m.title?.[0] ?? '(untitled)',
    authors: (m.author ?? []).map((a) => a.name ?? [a.given, a.family].filter(Boolean).join(' ')),
    year: m.issued?.['date-parts']?.[0]?.[0] ?? null,
    venue: m['container-title']?.[0] ?? '',
    doi: m.DOI,
    url: `https://doi.org/${m.DOI}`,
    cited: m['is-referenced-by-count'],
    abstract: m.abstract?.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim(),
    source: 'Crossref',
  };
}

export function bibtex(p: Paper): string {
  const first = (p.authors[0] ?? 'anon').split(/\s+/).pop()!.replace(/[^A-Za-z]/g, '').toLowerCase();
  const key = `${first}${p.year ?? ''}${(p.title.match(/[A-Za-z]{4,}/)?.[0] ?? '').toLowerCase()}`;
  const esc = (s: string) => s.replace(/[{}]/g, '');
  const f: [string, string | undefined][] = [
    ['title', `{${esc(p.title)}}`],
    ['author', p.authors.map(esc).join(' and ') || undefined],
    ['year', p.year ? String(p.year) : undefined],
    [p.source === 'arXiv' && !p.doi ? 'eprint' : 'journal', p.source === 'arXiv' && !p.doi ? p.id.replace('arxiv:', '') : esc(p.venue) || undefined],
    ['doi', p.doi],
    ['url', p.url],
  ];
  return `@${p.source === 'arXiv' && !p.doi ? 'misc' : 'article'}{${key},\n${f.filter(([, v]) => v).map(([k, v]) => `  ${k} = {${v}}`).join(',\n')}\n}`;
}

