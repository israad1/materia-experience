# Test report

Run on 2 Dec 2026 on macOS (Darwin 24.6), Node, Playwright 1.65.2, against a `vite preview` production build.

## Summary

| Suite | Result |
| --- | --- |
| TypeScript (`npm run typecheck`, strict) | Passes, no errors |
| ESLint (`npm run lint`) | Passes, no errors |
| Unit tests (Vitest, `npm test`) | 72 of 72 pass |
| End-to-end tests (Playwright, `npm run e2e`) | 134 pass, 16 skipped, 0 fail (150 in total) |
| `npm audit` | 0 vulnerabilities |

## Unit coverage

The six files in `tests/unit` cover the following:

- **Maths helpers:** clamp, smoothstep with reversed edges, segment, coverage and sticky progress.
- **Lab URL parsing:** strict 0–100 parsing, clamping, unknown keys and invalid values ignored, and an encode/decode round trip.
- **Quality tiers:** tier detection, and adaptive quality with hysteresis, a floor, no flapping, and display refresh caps told apart from GPU load.
- **Director:** every chapter's scene state is pure and reversible, and transitions are continuous at chapter boundaries.
- **Preference store:** parsing and persistence.
- **Study science:** phase boundaries against IAPWS and Span & Wagner reference points, unit-cell packing and metal densities, the heating curve, Reynolds number and E = mc².
- **Study formatting and progress:** units, scientific notation and validation of saved progress.
- **Geometry:** deterministic generators and sample counts.

## End-to-end coverage

The suite runs in five projects: `chromium`, `firefox` and `webkit` at 1440×900, and `mobile-chromium` on a Pixel 7.

It covers:

- **Start-up:** the page loads with no console errors, and content is visible before graphics start.
- **Assets and metadata:** fonts, icons, the social image and metadata all load.
- **Navigation:** chapter links work and mark the current chapter, direct deep links survive a refresh, and "Begin again" returns to the top.
- **Laboratory:** material presets, keyboard-operable range sliders, pause, resume and reset, and shared URLs with validation.
- **Fullscreen** laboratory.
- **Dialogs:** settings and chapter dialogs open, close with Escape, and return focus to the button that opened them.
- **Motion preferences:** reduced motion is honoured, and the pause preference persists across reloads.
- **Fallback:** without WebGL 2 the site stays complete and readable in a static composition, and it recovers from a lost WebGL context.
- **Responsive layout:** at 1920×1080, 1440×900, 1280×800, 768×1024, 390×844, 375×667 and 844×390, there is no horizontal overflow, navigation is reachable, and touch targets are at least 44 px.
- **Accessibility:**
  - axe-core finds no serious or critical violations (Chromium).
  - A per-chapter WCAG AA contrast check runs in Chromium, Firefox and WebKit. It scrolls into each chapter, waits for the background to settle over rendered frames, then checks the colour of every visible text element against what it actually sits on: the live chapter background, with any glass layers composited on top. axe can't do this here, because the fixed canvas overlaps the text and axe reports it as "incomplete". A sanity run that forced the wrong background made the check fail at 1.28:1.
- **Study mode:**
  - The panel opens, follows the chapter and closes with Escape, returning focus to the button that opened it. `?study` links open it directly.
  - Predictions are checked, explained and remembered across reloads.
  - The phase explorer gives correct phases and coexistence lines, and its sliders work from the keyboard.
  - The unit cell explorer computes packing fractions and densities.
  - The quiz scores answers and keeps the best score.
  - axe finds no serious issues with the panel open.
  - At every responsive size the panel fits the screen, causes no horizontal scrolling, and keeps controls at least 44 px tall.
- **Visual regression:** baselines of the static fallback at Genesis and the Laboratory (Chromium only, deterministic).

## Skipped tests and why

| Test | Projects | Reason |
| --- | --- | --- |
| Lab presets, sliders, pause/reset, shared link | chromium | Headless Chromium only offers SwiftShader (software) WebGL. MATERIA deliberately serves the static composition there, so the lab is disabled. These tests pass in Firefox and WebKit, and were checked by hand in headed Chromium on a hardware GPU. |
| Fullscreen | chromium, firefox, webkit | Headless browsers either reject the Fullscreen API or render in software. Checked by hand in headed Chromium (Intel UHD 630): the canvas moves into the lab and back. |
| Context-loss recovery | chromium, firefox, webkit | This test needs `WEBGL_lose_context` on a hardware context. Checked by hand in headed Chromium. |
| Visual regression, axe | firefox, webkit | Chromium-only by design. |

## Fixed while testing

- **WebKit dialog focus:** Safari doesn't focus a button when it is clicked, so focus fell to `<body>` when a dialog closed. Each dialog now returns focus to the button that opened it.
- **WebKit deep links:** with `scroll-behavior: smooth`, WebKit animates the jump to the anchor on load, and a late layout change could cut it short, leaving the page at the top. The jump on load is now instant (`html[data-anchoring]`), and the page re-anchors once fonts are ready unless the reader has already used the wheel, touch, keyboard or pointer. After the fix, these tests passed 18 of 18 times against production.
- **Contrast:** inactive steps in the dissolution sequence were 3.1:1. They now pass.
- **Header buttons on phones:** hiding the button labels with `display: none` removed their accessible names. The labels are now visually hidden, so they're still announced.
- **Static fallback:** the lab panel was only visually disabled, so keyboard users could still reach sliders that did nothing. It is now `inert`.
- Several layout, contrast and graphics issues were also fixed during visual QA. They are listed in the commit history.

## Limitations

- Headless browsers cannot prove real GPU performance or behaviour on physical phones. Mobile results come from Chromium device emulation only.
- Safari on iOS and Firefox on Android were not tested on real hardware.


## Platform (December 2026)

- **Unit tests:** 148 passing (`npm test`), covering MD, EOS, quantum, structures, catalog densities, the proxy policy, the literature helpers, the Academy answers and the live benchmarks.
- **End-to-end:** 209 passing and 16 skipped (mobile-only and desktop-only splits) across Chromium, Firefox, WebKit and mobile Chromium (`npm run build && npm run e2e`). Platform coverage is in `tests/e2e/platform.spec.ts` and `tests/e2e/platform.mobile.spec.ts`.
- **Fixed during testing:**
  - unfocusable scrollable equations (axe `scrollable-region-focusable`);
  - an `aria-label` on a `<pre>` (now `role="log"`);
  - invalid MathML from `r_{\min}` in Firefox;
  - a screen-reader-only header escaping a scroll container on mobile;
  - a race where a slow arXiv search replaced a newer DOI result.
- **Checked by hand against the live services:**
  - Materials Project search (15 Mg₂SiO₄ entries) and structure load;
  - PubChem (caffeine, 24 atoms) and RCSB (1CRN, 327 atoms);
  - OpenAlex, arXiv and Crossref;
  - all seven Workbench templates in Pyodide.
  The COD timed out from the development network.
