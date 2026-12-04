# Platform architecture

The platform is a set of static pages built by Vite next to the cinematic homepage. There is no application server: computation happens in the reader's browser, and one small serverless function relays read-only requests to scientific databases that do not allow browser requests.

## Pages

| Path | Entry | Notes |
| --- | --- | --- |
| `/` | `index.html`, `src/main.ts` | The cinematic experience; unchanged apart from a link block in the colophon. |
| `/explore/` | `src/platform/explore/main.ts` | Structure viewer, live sources, uploads, comparison. |
| `/simulate/` | `src/platform/simulate/main.ts` | MD lab (worker) and EOS lab. |
| `/quantum/` | `src/platform/quantum/main.ts` | Six quantum labs. |
| `/academy/` | `src/platform/academy/main.ts` | Lessons, problems, glossary. |
| `/research/` | `src/platform/research/main.ts` | Literature search, DOI lookup, bookmarks. |
| `/workbench/` | `src/platform/workbench/main.ts` | Pyodide in `py.worker.ts`. |
| `/validation/` | `src/platform/validation/main.ts` | Live benchmarks and the test inventory. |

Pages are listed in `PAGES` in `vite.config.ts`. Each platform page calls `mountShell()` (`src/platform/shell.ts`) for the masthead, global search (press `/`), and footer. The search index is static (`src/platform/searchIndex.ts`).

## Layers

```
src/sci/            pure science, no DOM: tested in Node
  rng, linalg       seeded RNG, small dense linear algebra
  md                Lennard-Jones MD, RDF, MSD
  eos               equations of state, Levenberg–Marquardt with covariance
  quantum           special functions, hydrogen, Crank–Nicolson, bands, spin, Jacobi
  elements          masses (IUPAC), covalent radii (Cordero 2008), display colours
  structure         lattices, CIF/XYZ/PDB/SDF parsing and writing, bonds, planes, hulls
  catalog           curated offline structures with provenance
src/platform/       UI: DOM helpers (dom.ts), Plot (plot.ts), shell, one folder per page
api/proxy.ts        Vercel Function: allowlisted read-only proxy (policy in src/platform/proxyPolicy.ts)
```

Rules:

- **Science code is pure.** Everything in `src/sci` is deterministic given its inputs and seed, and is unit-tested.
- **Heavy work leaves the main thread.** MD runs in `md.worker.ts`; Python in `py.worker.ts`. Stopping Python terminates its worker.
- **Nothing executes uploaded content.** Structure files are parsed as text in the browser; code typed into the Workbench runs only in the reader's own browser sandbox.
- **Provenance travels with data.** `Structure.provenance` records kind, source, ID, URL, licence and notes. The UI shows it beside every structure and writes "not available from this source" for missing fields.

## The data proxy

`api/proxy.ts` handles `GET /api/proxy?url=…`. It is needed only for the Materials Project OPTIMADE API, the COD and arXiv, which do not send CORS headers.

- **Allowlist.** Only https; no credentials or ports. Host and path must match `PROXY_ALLOW`:
  - `optimade.materialsproject.org` `/v1/structures|info`
  - `www.crystallography.net` `/cod/<7 digits>.cif`
  - `export.arxiv.org` `/api/query`
  - `data.rcsb.org` entry metadata
- **Requests.** GET only, 15 s timeout, 4 MB response cap.
- **Caching.** Successful responses are cached at the edge (`s-maxage=86400`).
- **No secrets.** There are no API keys in the client or the function.
- **Local runs.** The same handler is mounted in `vite dev` and `vite preview` by a small plugin in `vite.config.ts`.

## Persistence

All personal state stays in `localStorage` on the reader's device:

| Key | Holds |
| --- | --- |
| `materia.bookmarks.v1` | Research bookmarks |
| `materia.academy.v1` | Completed lessons and solved problems |
| `materia.workbench.code.v1` | Workbench code |

Shareable state lives in URLs:

- Explore: `?s=cat:si`, `?s=mp:mp-149`, `?s=cid:caffeine`, `?s=pdb:1CRN`, `?s=cod:…`
- MD: `?md.n=…&md.rho=…`
- Hydrogen: `?h.n=…`
- Research: `?q=…&src=arxiv`
- Workbench: `#code=` (base64, up to 6 KB)

## Rendering

- **The structure viewer** uses three.js: instanced spheres and cylinders, orthographic camera, `OrbitControls`, raycast picking. Without WebGL 2 (or with `data-gfx=static`) it falls back to an orthographic 2D canvas with the same picking and measurements.
- **Plots** are hand-written canvas (`plot.ts`) with HiDPI, hover tooltips and CSV export.
- **Equations** are rendered by KaTeX to HTML and MathML.
