/**
 * Policy for the scientific-data proxy (api/proxy.ts). Only public, keyless, read-only
 * endpoints of named scientific databases are reachable; everything else is refused.
 * Shared by the Vercel function and the local Vite middleware so both behave identically.
 */
export const PROXY_ALLOW: Record<string, RegExp> = {
  // Materials Project OPTIMADE API (public, CC BY 4.0 data)
  'optimade.materialsproject.org': /^\/v1\/(structures|info)(\/|$|\?)/,
  // Crystallography Open Database (public domain): CIF files and search
  'www.crystallography.net': /^\/cod\/(\d{7}\.cif|result)(\?|$)/,
  // arXiv API (metadata only)
  'export.arxiv.org': /^\/api\/query(\?|$)/,
  // RCSB PDB data API (metadata)
  'data.rcsb.org': /^\/rest\/v1\/core\/entry\/[0-9A-Za-z]{4}$/,
};

export const PROXY_MAX_BYTES = 4 * 1024 * 1024;
export const PROXY_TIMEOUT_MS = 15000;

export function checkTarget(raw: string | null): { ok: true; url: URL } | { ok: false; status: number; error: string } {
  if (!raw) return { ok: false, status: 400, error: 'Missing url parameter.' };
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return { ok: false, status: 400, error: 'Invalid URL.' };
  }
  if (url.protocol !== 'https:') return { ok: false, status: 400, error: 'Only https is allowed.' };
  if (url.username || url.password || url.port) return { ok: false, status: 400, error: 'Credentials and ports are not allowed.' };
  const rule = PROXY_ALLOW[url.hostname];
  if (!rule || !rule.test(url.pathname + url.search)) return { ok: false, status: 403, error: 'This host or path is not on the allowlist.' };
  return { ok: true, url };
}

/** Handle a GET for /api/proxy?url=… using the Web Fetch API. */
export async function handleProxy(request: Request, fetchImpl: typeof fetch = fetch): Promise<Response> {
  const json = (status: number, error: string) => new Response(JSON.stringify({ error }), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
  if (request.method !== 'GET') return json(405, 'Only GET is supported.');
  const t = checkTarget(new URL(request.url).searchParams.get('url'));
  if (!t.ok) return json(t.status, t.error);
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), PROXY_TIMEOUT_MS);
  try {
    const upstream = await fetchImpl(t.url.toString(), { signal: ctrl.signal, headers: { accept: 'application/json, application/vnd.api+json, text/plain, chemical/x-cif, application/atom+xml, */*;q=0.5', 'user-agent': 'MATERIA-educational-proxy/1.0' }, redirect: 'follow' });
    const buf = await upstream.arrayBuffer();
    if (buf.byteLength > PROXY_MAX_BYTES) return json(413, 'The upstream response is too large.');
    return new Response(buf, {
      status: upstream.status,
      headers: {
        'content-type': upstream.headers.get('content-type') ?? 'application/octet-stream',
        // Cache successful responses at the edge for a day; scientific records change rarely.
        'cache-control': upstream.ok ? 'public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800' : 'no-store',
        'x-materia-upstream': t.url.hostname,
      },
    });
  } catch (e) {
    return json(504, (e as Error).name === 'AbortError' ? 'The database did not respond in time.' : 'The database could not be reached.');
  } finally {
    clearTimeout(timer);
  }
}
