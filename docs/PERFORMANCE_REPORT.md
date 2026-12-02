# Performance report

All numbers below were measured, and each applies only to the setup it names. Anything not measured is listed under "Not measured".

## Bundle (production build)

| Chunk | Raw | Gzip | Loading |
| --- | --- | --- | --- |
| Entry JS | 29.4 KB | 11.4 KB | Blocking |
| CSS | 24.2 KB | 6.6 KB | Blocking |
| Engine | 48.6 KB | 16.7 KB | Lazy, after first paint, at idle |
| three.js | 531.8 KB | 131.5 KB | Lazy, with the engine |
| Bricolage Grotesque (latin, variable) | 131 KB | woff2 | Preloaded |
| Geist Mono (latin, variable) | 23 KB | woff2 | On demand |

The page is readable and navigable before any WebGL code downloads. Hashed assets and fonts are served `immutable` (see `vercel.json`).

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
