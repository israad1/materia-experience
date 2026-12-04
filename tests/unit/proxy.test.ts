import { describe, expect, it } from 'vitest';
import { checkTarget, handleProxy } from '../../src/platform/proxyPolicy';

describe('scientific data proxy policy', () => {
  it('allows only listed hosts and paths over https', () => {
    expect(checkTarget('https://optimade.materialsproject.org/v1/structures?filter=x').ok).toBe(true);
    expect(checkTarget('https://www.crystallography.net/cod/9008460.cif').ok).toBe(true);
    expect(checkTarget('https://export.arxiv.org/api/query?search_query=all:x').ok).toBe(true);
    for (const bad of [
      'http://optimade.materialsproject.org/v1/structures',
      'https://evil.example.com/v1/structures',
      'https://optimade.materialsproject.org/admin',
      'https://user:pw@optimade.materialsproject.org/v1/structures',
      'https://optimade.materialsproject.org:8443/v1/structures',
      'https://www.crystallography.net/cod/../../etc/passwd',
      'https://169.254.169.254/latest/meta-data',
      'not a url',
      null,
    ])
      expect(checkTarget(bad).ok).toBe(false);
  });
  it('rejects non-GET and passes through upstream bodies with cache headers', async () => {
    const post = await handleProxy(new Request('https://x/api/proxy?url=https://optimade.materialsproject.org/v1/info', { method: 'POST' }));
    expect(post.status).toBe(405);
    const fake = (async () => new Response('{"ok":1}', { status: 200, headers: { 'content-type': 'application/json' } })) as unknown as typeof fetch;
    const r = await handleProxy(new Request('https://x/api/proxy?url=' + encodeURIComponent('https://optimade.materialsproject.org/v1/info')), fake);
    expect(r.status).toBe(200);
    expect(await r.text()).toBe('{"ok":1}');
    expect(r.headers.get('cache-control')).toMatch(/s-maxage/);
    const denied = await handleProxy(new Request('https://x/api/proxy?url=' + encodeURIComponent('https://example.com/')), fake);
    expect(denied.status).toBe(403);
  });
  it('refuses oversized responses', async () => {
    const big = (async () => new Response(new Uint8Array(5 * 1024 * 1024))) as unknown as typeof fetch;
    const r = await handleProxy(new Request('https://x/api/proxy?url=' + encodeURIComponent('https://optimade.materialsproject.org/v1/info')), big);
    expect(r.status).toBe(413);
  });
});
