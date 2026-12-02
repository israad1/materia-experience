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

- Vite and TypeScript (strict), with three.js as the only runtime dependency.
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

## Docs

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
