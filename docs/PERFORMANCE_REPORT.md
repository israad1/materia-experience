# Performance report

All numbers below were measured, and each applies only to the setup it names. Anything not measured is listed under "Not measured".

## Bundle (production build)

| Chunk | Raw | Gzip | Loading |
| --- | --- | --- | --- |
| Entry JS | 33.8 KB | 13.1 KB | Blocking |
| CSS | 24.4 KB | 6.7 KB | Blocking |
| Study mode | 41.0 KB | 16.2 KB | Lazy, on first open (or a `?study` link) |
| Engine | 47.6 KB | 16.3 KB | Lazy, after first paint, at idle |
| three.js | 531.8 KB | 131.5 KB | Lazy, with the engine |
| Bricolage Grotesque (latin, variable) | 131 KB | woff2 | Preloaded |
| Geist Mono (latin, variable) | 23 KB | woff2 | On demand |

The page is readable and navigable before any WebGL code downloads. Hashed assets and fonts are served `immutable` (see `vercel.json`).

## Lighthouse 12 (production URL)

**Setup:** headless Chrome on macOS, against https://materia-experience.vercel.app on 2 Dec 2026. Each figure is the median of three runs, using Lighthouse's default throttling (mobile: simulated slow 4G with 4× CPU slowdown; desktop preset: no CPU slowdown).

| | Performance | Accessibility | Best practices | SEO | FCP | LCP | TBT | CLS | Speed Index |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Mobile | 89 | 96 | 100 | 100 | 1.6 s | 2.7 s | 405 ms | 0.001 | 1.7 s |
| Desktop | 99 | 96 | 100 | 100 | 0.4 s | 0.6 s | 93 ms | 0.015 | 0.7 s |

**Before this round** (single runs): mobile performance was 47 with 4.7 s TBT, and desktop was 70 with 890 ms TBT. Two fixes made the difference:

1. **No discrete-GPU wake-up.** The renderer asked for `powerPreference: 'high-performance'`. On dual-GPU Macs that powers up the discrete GPU, which blocks the main thread for about 0.7 s even without throttling (measured: 740 ms for the first such context, against about 10 ms for a default one). It now uses `'default'`. The integrated GPU already holds 60 fps (see below), and the change also saves battery.
2. **Smaller idle tasks.** Rasterising the particle text shapes now runs in its own idle step, separate from building the particle pass, and the two placeholder shapes share one array.

**Why accessibility is 96:**

- **Colour contrast:** Lighthouse checks every element against the background at the top of the page (Mist), including light text in chapters that are only ever seen on Ink. The background cross-fades with scroll, so that comparison never happens on screen. The e2e suite checks contrast chapter by chapter against the live background instead (see TEST_REPORT.md), and all text meets WCAG AA.
- **Source maps:** "Missing source maps" is a best-practice note, and source maps are deliberately not shipped.

## Frame rate

**Setup:** headed Chromium, 1440×900, DPR 1, Intel UHD 630 (ANGLE / Metal). Each sample is 180 consecutive rAF frames per chapter.

| Tier | Particles | Render scale | Average | p95 frame time |
| --- | --- | --- | --- | --- |
| Balanced (auto-detected) | 25,600 | 0.9 | 60 fps in all six chapters | 17.4–17.6 ms |
| High (forced) | 65,536 | 1.0 | 60 fps in Genesis, Crystallization, Dissolution, Liquid and the Lab | 17.4–17.6 ms |

The display refresh rate (60 Hz) caps these results. The p95 frame time sits at vsync, which means the GPU budget wasn't exhausted.

## Runtime safeguards

- **Quality tiers:** HIGH, BALANCED and LOW, plus automatic selection from GPU and renderer hints (`src/performance/quality.ts`).
- **Adaptive scaling:** render scale follows an EMA of frame time with asymmetric hysteresis, down to a floor of 0.55. In auto mode the tier only ever steps down, so it doesn't oscillate. A 30 Hz or 60 Hz display cap is not mistaken for GPU load.
- **Software renderers:** on SwiftShader or llvmpipe, the site serves the static composition unless the reader chooses a tier explicitly.
- **Deferred start-up:** shaders compile asynchronously (`KHR_parallel_shader_compile`). Secondary passes (particles, fluid) are built at idle, and the frame loop does no layout reads.
- **Offscreen work stops:** passes outside the current chapter don't simulate. Hidden tabs pause, and so does `data-motion="paused"`.

## Not measured

- Lighthouse, LCP, CLS and INP from field or lab tools.
- DPR 2 or 3, and high-refresh (120 Hz) displays.
- Physical mobile devices. Headless or emulated runs say nothing about real mobile GPU throughput or thermals.
- Discrete GPUs and Apple Silicon.


## Platform pages (December 2026)

Local production build, Chromium, desktop, warm disk cache off.

| Page | First contentful paint | Transferred |
| --- | --- | --- |
| Home | 188 ms | 333 KB |
| Explore | 496 ms | 479 KB |
| Simulate | 308 ms | 350 KB |
| Quantum | 564 ms | 362 KB |
| Academy | 304 ms | 334 KB |
| Research | 104 ms | 252 KB |
| Workbench | 116 ms | 253 KB |
| Validation | 156 ms | 268 KB |

**Bundles (gzip):**

| Chunk | Size |
| --- | --- |
| three.js | 139 KB (shared; homepage and Explore only) |
| Shared platform shell with KaTeX | 81 KB |
| Page chunks | 5–14 KB each |

The homepage bundle is unchanged. Pyodide (about 10 MB) downloads only when a reader first runs code on the Workbench. Molecular dynamics and Python run in Web Workers.
