# Test report

Run on 2 Dec 2026 on macOS (Darwin 24.6), Node, Playwright 1.65.2, against a `vite preview` production build.

## Summary

| Suite | Result |
| --- | --- |
| TypeScript (`npm run typecheck`, strict) | Passes, no errors |
| ESLint (`npm run lint`) | Passes, no errors |
| Unit tests (Vitest, `npm test`) | 42 of 42 pass |
| End-to-end tests (Playwright, `npm run e2e`) | 68 pass, 12 skipped, 0 fail (80 in total) |
| `npm audit` | 0 vulnerabilities |

## Unit coverage

The six files in `tests/unit` cover the following:

- **Maths helpers:** clamp, smoothstep with reversed edges, segment, coverage and sticky progress.
- **Lab URL parsing:** strict 0–100 parsing, clamping, unknown keys and invalid values ignored, and an encode/decode round trip.
- **Quality tiers:** tier detection, and adaptive quality with hysteresis, a floor, no flapping, and display refresh caps told apart from GPU load.
- **Director:** every chapter's scene state is pure and reversible, and transitions are continuous at chapter boundaries.
- **Preference store:** parsing and persistence.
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
- **Visual regression:** baselines of the static fallback at Genesis and the Laboratory (Chromium only, deterministic).

## Skipped tests and why

| Test | Projects | Reason |
| --- | --- | --- |
| Lab presets, sliders, pause/reset, shared link | chromium | Headless Chromium only offers SwiftShader (software) WebGL. MATERIA deliberately serves the static composition there, so the lab is disabled. These tests pass in Firefox and WebKit, and were checked by hand in headed Chromium on a hardware GPU. |
| Fullscreen | chromium, firefox, webkit | Headless browsers either reject the Fullscreen API or render in software. Checked by hand in headed Chromium (Intel UHD 630): the canvas moves into the lab and back. |
| Context-loss recovery | chromium, firefox, webkit | This test needs `WEBGL_lose_context` on a hardware context. Checked by hand in headed Chromium. |
| Visual regression | firefox, webkit | Baselines are Chromium-only by design. |

## Fixed while testing

- **WebKit dialog focus:** Safari doesn't focus a button when it is clicked, so focus fell to `<body>` when a dialog closed. Each dialog now returns focus to the button that opened it.
- **WebKit deep links:** the native hash jump was sometimes lost when fonts changed section heights. The page now re-anchors once fonts are ready, unless the reader has already scrolled. After the fix, these tests passed 18 of 18 times over three repeated runs.
- Several layout, contrast and graphics issues were also fixed during visual QA. They are listed in the commit history.

## Limitations

- Headless browsers cannot prove real GPU performance or behaviour on physical phones. Mobile results come from Chromium device emulation only.
- Safari on iOS and Firefox on Android were not tested on real hardware.
