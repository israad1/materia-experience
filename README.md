# MATERIA® — The future of matter

*Nothing is static. Everything transforms.*

MATERIA is an experimental scroll-driven WebGL 2 experience. It follows matter through six chapters:

1. **Genesis:** a liquid-metal sculpture.
2. **Crystallization:** a reversible phase change.
3. **Dissolution:** GPU particles.
4. **Liquid state:** an interactive fluid.
5. **The laboratory:** an artistic simulation the reader can tune.
6. **Singularity:** the closing sequence.

- **Live site:** https://materia-experience.vercel.app
- **Source:** https://github.com/israad1/materia-experience
- **Creative direction (Figma, partial):** https://www.figma.com/design/Z5jKQgxcvpN9z2vECAKDlU

| | |
| --- | --- |
| ![Genesis](docs/screenshots/desktop-genesis.jpg) | ![Crystallization](docs/screenshots/desktop-crystallization.jpg) |
| ![Dissolution](docs/screenshots/desktop-dissolution.jpg) | ![Liquid state](docs/screenshots/desktop-liquid.jpg) |
| ![The laboratory](docs/screenshots/desktop-laboratory.jpg) | ![Singularity](docs/screenshots/desktop-singularity.jpg) |

## The platform

Beyond the experience, MATERIA is a scientific learning platform. Every number on it states where it comes from.

| Section | What it does |
| --- | --- |
| [Explore](https://materia-experience.vercel.app/explore/) | 3D viewer for crystals, molecules and proteins: a curated offline library, live Materials Project (OPTIMADE), PubChem, RCSB PDB and COD, plus CIF/XYZ/PDB/SDF uploads. Measurements, coordination polyhedra, Miller planes with Bragg angles, supercells, comparison, CIF/XYZ/PNG export. |
| [Simulate](https://materia-experience.vercel.app/simulate/) | Lennard-Jones molecular dynamics (velocity Verlet, Langevin, g(r), MSD, diffusion) in a Web Worker; Birch–Murnaghan, Vinet and Murnaghan fits with uncertainties. |
| [Quantum](https://materia-experience.vercel.app/quantum/) | Hydrogenic orbitals, particle in a box and harmonic oscillator, Crank–Nicolson wave packets and tunnelling, double slit, tight-binding bands, Bloch sphere. |
| [Academy](https://materia-experience.vercel.app/academy/) | Seven lessons with derivations, checked problems and links to the labs; glossary; progress saved locally. |
| [Research](https://materia-experience.vercel.app/research/) | Live OpenAlex and arXiv search, Crossref DOI lookup, reading list with BibTeX export, the papers behind each lab. |
| [Workbench](https://materia-experience.vercel.app/workbench/) | Python (numpy, scipy, pandas, matplotlib, scikit-learn) via Pyodide in a Web Worker, with templates, data attach and stop. |
| [Validation](https://materia-experience.vercel.app/validation/) | Benchmarks you can run in the browser, the test inventory, provenance labels and limitations. |

| | |
| --- | --- |
| ![Structure viewer](docs/screenshots/platform/explore-viewer.png) | ![Workbench](docs/screenshots/platform/workbench.png) |
| ![Academy](docs/screenshots/platform/academy.png) | ![Validation](docs/screenshots/platform/validation.png) |

Details: [platform architecture](docs/PLATFORM_ARCHITECTURE.md), [validation](docs/VALIDATION.md), [data sources](docs/DATA_SOURCES.md), [feature inventory and limitations](docs/FEATURES.md).

## Study mode

Press **Study** (or open [`/?study`](https://materia-experience.vercel.app/?study)) for notes that follow you through the chapters:

- **Predict → observe → explain** prompts for each chapter.
- **A phase diagram explorer** for water and CO₂, built from reference equations (IAPWS, Span & Wagner).
- **A unit cell explorer**, with metal densities computed from lattice constants.
- **A heating curve**, a **Reynolds number calculator** and an **E = mc² calculator**.
- **Real material properties** for the lab's presets.
- **An 8-question quiz.**

Every chapter also says honestly where the visuals take artistic liberties. Progress stays in the browser. Details: [docs/STUDY_MODE.md](docs/STUDY_MODE.md).

## Stack

- Vite (multi-page) and TypeScript (strict). Runtime dependencies: three.js and KaTeX. Pyodide loads on demand from a CDN, only on the Workbench.
- **Rendering:** an SDF raymarcher (metaballs, crystal lattice, dispersion, thin-film), GPGPU particles, and a stable-fluids solver.
- **Interface:** plain HTML and CSS with liquid-glass controls, self-hosted variable fonts, and no framework.
- **Tests:** Vitest for units, and Playwright for end-to-end runs in Chromium, Firefox, WebKit and mobile Chromium.

## Develop

```sh
npm ci
npm run dev          # http://localhost:5173
npm test             # unit tests
npm run build && npm run e2e   # end-to-end tests against the production build
npm run lint && npm run typecheck
```

## Deploy

```sh
vercel deploy        # preview
vercel deploy --prod # production
```

Rollback: `vercel rollback` (or promote any earlier deployment in the Vercel dashboard). Every production deployment stays available by its own URL.

## Docs

- [Platform architecture](docs/PLATFORM_ARCHITECTURE.md)
- [Validation](docs/VALIDATION.md)
- [Data sources](docs/DATA_SOURCES.md)
- [Features and limitations](docs/FEATURES.md)
- [Study mode](docs/STUDY_MODE.md)
- [Design system](docs/DESIGN_SYSTEM.md)
- [Graphics architecture](docs/GRAPHICS_ARCHITECTURE.md)
- [Motion system](docs/MOTION_SYSTEM.md)
- [Performance report](docs/PERFORMANCE_REPORT.md)
- [Test report](docs/TEST_REPORT.md)
- [Delivery report](docs/DELIVERY_REPORT.md)

## Accessibility and resilience

- The content is semantic HTML that never lives only in the canvas.
- Every control is keyboard-operable.
- Three motion modes (full, reduced and paused) follow the system setting, and the reader's choice is remembered.
- Without WebGL 2, or with software-only rendering, the page shows a complete static composition.

The laboratory is an artistic simulation, not a physical model.
