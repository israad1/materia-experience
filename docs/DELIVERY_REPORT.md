# MATERIA® — delivery report

2 December 2026.

Status labels: **Verified** means checked directly against the running artefact. **Partial** means done with known gaps. **Unavailable** means blocked or not done, with the reason given.

## Links

| Item | Status | Value |
| --- | --- | --- |
| Production site | Verified | https://materia-experience.vercel.app |
| Vercel project | Verified | `materia-experience` (new project; no other projects were touched) |
| Figma file | Partial | https://www.figma.com/design/Z5jKQgxcvpN9z2vECAKDlU |
| Git | Verified | Local repository `~/materia-experience`, branch `master`, clean tree (see `git log`). **No remote:** nothing has been pushed to GitHub. |

## Production verification

All checks below ran against the public URL.

- **HTTP:** `/`, `/og.png`, `/favicon.svg`, `/site.webmanifest` and the self-hosted font all return 200. QA artefacts are not served (404).
- **End-to-end suite** against the URL: 87 pass, 14 skipped, 0 fail, across Chromium, Firefox, WebKit and mobile Chromium.
- **Real GPU check** (headless Chrome, Intel UHD 630): WebGL 2 starts, the balanced tier is selected automatically, and it holds 60 fps at 1440×900 and 390×844.
- **Lighthouse** (median of 3):
  - Mobile: 89 performance, 96 accessibility, 100 best practices, 100 SEO. LCP 2.7 s, TBT 405 ms, CLS 0.001.
  - Desktop: 99 / 96 / 100 / 100. LCP 0.6 s, TBT 93 ms, CLS 0.015.
- **Preview deployments** sit behind Vercel deployment protection and redirect to a login (302). That setting was left as it is, so the production URL was used for verification.

## What was built

Six chapters driven by scroll and fully reversible, built on one rAF clock and one pure function that maps scroll position to scene state:

1. **Genesis:** a raymarched liquid-metal metaball sculpture with spring dynamics. Pointer and drag disturb it.
2. **Crystallization:** a reversible liquid-to-lattice phase change, with a live order parameter.
3. **Dissolution:** 25k–65k GPGPU particles that move through lattice, shell, vortex and the "E=mc²" equation. They are pushed away along the pointer's ray.
4. **Liquid state:** a stable-fluids solver whose dye height refracts the word "LIQUID", with dispersion, specular highlights and caustics.
5. **The laboratory:** seven material presets, eleven controls that change the simulation or the optics, rotate and zoom, pause and reset, fullscreen, and a validated share URL. Preferences are saved, and the page says it is an artistic simulation.
6. **Singularity:** the particles contract, burst gently and form the MATERIA wordmark, followed by "Everything transforms." and links to return to the lab or begin again.

## Technologies

- **Build and language:** Vite 8, TypeScript 6 (strict).
- **Graphics:** three.js 0.187 on WebGL 2. WebGPU was deliberately not used; the reasons are in GRAPHICS_ARCHITECTURE.md.
- **Interface:** plain HTML and CSS with liquid-glass controls (backdrop blur, a specular highlight that follows the pointer, a Fresnel rim, and an SVG displacement lens in Chromium).
- **Fonts:** self-hosted Bricolage Grotesque and Geist Mono variable fonts.
- **Tests and tooling:** Vitest, Playwright, axe-core and ESLint.
- **Hosting:** Vercel, with static output, immutable caching and security headers.

## Tooling

- Playwright handled visual QA, frame-rate measurement and the e2e tests.
- Figma holds the design system and creative direction.
- The Vercel CLI handled deploys, and Lighthouse 12 the audits.

## Graphics techniques

- **Matter:** SDF raymarching with smooth-min metaballs, domain-repeated octahedral lattices and a per-cell nucleation morph.
- **Lighting:** Schlick Fresnel, thin-film iridescence, per-channel IOR dispersion, blackbody emission, a procedural studio environment, ambient occlusion and a contact shadow.
- **Particles:** a GPGPU velocity and position simulation (GPUComputationRenderer), with curl noise and shape targets rasterised from the live display font.
- **Fluid:** stable fluids (vorticity confinement and a Jacobi pressure solve), with a height-field refraction display.
- **Quality:** HIGH, BALANCED and LOW tiers with automatic selection, adaptive render scale with hysteresis, and detection of display refresh caps.
- **Start-up and resilience:** asynchronous shader compilation, passes built during idle time, and recovery from a lost WebGL context.

## Accessibility

- Semantic HTML, with no content that exists only in the canvas.
- Keyboard access throughout, with real `<input type=range>` sliders and native `<dialog>` that returns focus to its opener.
- Three motion modes (full, reduced and paused) that follow the system setting and persist.
- A complete static composition when WebGL 2 is missing or rendering is software-only.
- WCAG AA text contrast, checked per chapter against the live background.

## Tests

| Suite | Result |
| --- | --- |
| Unit (Vitest) | 42 of 42 |
| E2E (Playwright, 4 projects) | 87 pass, 14 skipped by design, 0 fail, both locally and against production |
| axe-core | No serious or critical violations |
| `npm audit` | 0 vulnerabilities |
| Typecheck and lint | Clean |

TEST_REPORT.md explains each skipped test.

## Browser compatibility

| Browser | Status |
| --- | --- |
| Chromium (desktop, emulated mobile) | Verified in e2e; hardware GPU checked by hand |
| Firefox (desktop) | Verified in e2e (headless WebGL 2) |
| WebKit / Safari engine (desktop) | Verified in e2e (headless WebGL 2) |
| iOS Safari, Android Chrome on real devices | **Unavailable:** not tested on physical hardware |

## Figma (partial)

The team the file lives in is on Figma's Starter plan, and its limits stopped the work partway:

- The file has 3 pages, not 10.
- Each variable collection gets one mode, so light and dark are separate variable groups.
- The plan's API usage cap was reached.

**Done:**

- Creative direction: three directions, with the rationale for the chosen one.
- Brand identity.
- Typography: 12 text styles.
- Design tokens: colour, spacing, radius and motion variables, each with scopes and code syntax.
- Three component sets: glass button (16 variants), icon button (8) and the motion toggle (4).

**Not done:**

- The remaining components.
- Desktop and mobile frames.
- Motion storyboards, interaction specifications and the implementation reference.

The plan was not upgraded and no other team was used.

## Known limitations

- Performance is measured on one Mac (Intel UHD 630, DPR 1) and with Lighthouse's simulated throttling. Headless runs say nothing about real phone GPUs, thermals, DPR 2–3 or 120 Hz displays.
- Lighthouse accessibility is 96 because it checks contrast against the background at the top of the page, which never sits behind the dark chapters' text on screen. PERFORMANCE_REPORT.md has the details.
- The lazy three.js chunk is 131 KB gzipped.
- WebGPU is not used.
- The lab is an artistic simulation, not a physical model.

## Commands

```sh
npm ci
npm run dev                       # http://localhost:5173
npm test                          # unit
npm run build && npm run e2e      # e2e against the production build
BASE_URL=https://materia-experience.vercel.app npx playwright test   # e2e against production
npm run lint && npm run typecheck
vercel deploy                     # preview
vercel deploy --prod              # production
```
