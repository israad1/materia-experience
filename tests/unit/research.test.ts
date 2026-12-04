// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { bibtex, invertAbstract, parseArxiv } from '../../src/platform/research/lit';

describe('research helpers', () => {
  it('rebuilds OpenAlex inverted abstracts in order', () => {
    expect(invertAbstract({ fluids: [2], Classical: [0], simple: [1] })).toBe('Classical simple fluids');
    expect(invertAbstract(null)).toBeUndefined();
  });
  it('parses an arXiv Atom entry', () => {
    const xml = `<?xml version="1.0"?><feed xmlns="http://www.w3.org/2005/Atom" xmlns:arxiv="http://arxiv.org/schemas/atom">
<entry><id>http://arxiv.org/abs/2401.00001v2</id><published>2024-01-01T00:00:00Z</published>
<title>A  test
 title</title><summary>Abstract text.</summary><author><name>A. Author</name></author><author><name>B. Writer</name></author>
<arxiv:doi>10.1000/xyz</arxiv:doi></entry></feed>`;
    const [p] = parseArxiv(xml);
    expect(p.id).toBe('arxiv:2401.00001');
    expect(p.title).toBe('A test title');
    expect(p.authors).toEqual(['A. Author', 'B. Writer']);
    expect(p.year).toBe(2024);
    expect(p.doi).toBe('10.1000/xyz');
  });
  it('writes BibTeX with a stable key and only present fields', () => {
    const b = bibtex({ id: 'doi:10.1103/physrev.159.98', title: 'Computer “experiments” on classical fluids', authors: ['Loup Verlet'], year: 1967, venue: 'Physical Review', doi: '10.1103/PhysRev.159.98', url: 'https://doi.org/10.1103/PhysRev.159.98', source: 'Crossref' });
    expect(b).toMatch(/^@article\{verlet1967computer,/);
    expect(b).toContain('doi = {10.1103/PhysRev.159.98}');
    expect(b).not.toContain('undefined');
  });
});
