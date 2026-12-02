# Design system

## Direction

Three directions were explored before building:

| Direction | Idea | Verdict |
|---|---|---|
| **A. Studio light** | Light follows the story. A pale titanium photo studio for the liquid and crystal chapters, ink for dissolution and liquid, graphite for the lab, ink plus one slow bloom for the finale. | **Chosen.** Chrome needs a lit environment to look like chrome, and the change of light *is* the narrative of matter losing structure. |
| B. Void lab | Near-black page, plasma-orange accents throughout. | Rejected. It's the default look for "futuristic" pages, and orange everywhere means nothing. |
| C. Porcelain archive | Cream paper, high-contrast serif, museum captions. | Rejected. It's a common generated look and gives chrome nothing to reflect. |

Principles that came out of the choice:

1. **One material, one canvas.** A single fixed WebGL canvas; the page scrolls over it. Objects never "load in" per section.
2. **Colour comes from physics.** Plasma `#FF531F` appears only in blackbody emission (lab temperature, fast particles, the singularity bloom) and on the focus ring.
3. **Readouts are real.** Every number on screen (surface energy, order parameter, particle count, kinetic energy, frame rate) is computed live. There are no decorative statistics.
4. **Type is a physical layer.** The hero word sits *behind* the sculpture, the second line *in front of* it, and the liquid chapter's word lies *under* the fluid and is refracted by it.

## Colour

| Token | Hex | Use |
|---|---|---|
| Mist | `#D3D6DB` | Genesis background, studio walls |
| Crystal | `#C3C8D0` | Crystallization background (cooler, slightly darker) |
| Titanium | `#9AA1AB` | Secondary metal tone, icon gradients |
| Graphite | `#242426` | Reserved for dense UI surfaces |
| Lab | `#121417` | Laboratory background |
| Ink | `#08090B` | Dark chapters, type on light chapters |
| Porcelain | `#F2F0E9` | Type on dark chapters |
| Plasma | `#FF531F` | Heat only, plus focus outline |

The page background is not set per section in CSS. The engine writes `--bg` every frame as a coverage-weighted blend of the chapter colours (`src/app/director.ts`), so transitions between chapters are continuous. The header and rail flip tone when the blended luminance crosses 0.35.

Contrast (computed, WCAG 2): Ink on Mist 13.7:1, Porcelain on Ink 17.5:1. Secondary copy at 66% alpha measures 5.6:1 on Mist, 5.3:1 on Crystal, 7.7:1 on Ink and 7.5:1 on Lab, all above AA 4.5:1.

## Typography

- **Bricolage Grotesque** (variable: weight 200–800, width 75–100%, optical size). Display and body. SIL OFL 1.1. Self-hosted, Latin subset only (128 KB WOFF2), preloaded.
- **Geist Mono** (variable weight). Used only for computed values. SIL OFL 1.1. 23 KB WOFF2.

Scale: perfect fourth from 16px: 12 / 14 / 16 / 21.3 / 28.4. Display sizes are fluid:

| Role | Size | Notes |
|---|---|---|
| Hero back word, "Matter" | `clamp(5.5rem, 25.5vw, 30rem)` | 800 weight, −0.055em tracking, painted beneath the canvas |
| Hero front line, "in motion." | `clamp(3.2rem, 11.2vw, 13rem)` | 780 weight, in front of the canvas |
| Chapter title | `clamp(2.2rem, 4.6vw, 4.2rem)` | 720 weight, −0.035em, 0.95 line height |
| Lede | 21.3px | 480 weight |
| Body | 16px / 1.5 | max 34ch |
| Readout value | Geist Mono 14px | tabular numbers |

Kinetic behaviour: `font-stretch` on display type is `calc(100% − var(--vel) × 25%)`. Fast scrolling compresses the letterforms, which then relax with damping. Chapter titles reveal per character, driven by scroll coverage through CSS custom properties. The real text stays on the heading as `aria-label`; the character spans are `aria-hidden`.

## Spacing, radius, layout

- Spacing: 4 / 8 / 12 / 16 / 24 / 32 / 48. Gutter `clamp(1.1rem, 3.6vw, 3.5rem)`.
- Radius: controls 12px, panels and dialogs 20px, pills 999px. Rounding is used only where the object is glass. Readout chips use 5px.
- Layout is asymmetric. Copy anchors to the left gutter, instruments to the right gutter, and the matter takes the optical centre (or 64% width in crystallization, to leave the copy column clear).

## Liquid glass

`.glass` is layered rather than a single blur:

1. **Body:** `backdrop-filter: blur(16px) saturate(1.7) brightness(1.04)` over a faint vertical gradient.
2. **Specular caustic:** `::before` radial highlight at `--lx/--ly`, which follow the pointer within each element (contextual lighting).
3. **Fresnel rim:** `::after` gradient border, masked with `mask-composite: exclude`. It is brightest where light grazes the top-left edge.
4. **Chromatic edge:** 1px inset shadows, warm on the left and cool on the right.
5. **Real refraction (Chromium only):** an SVG `feDisplacementMap` inside `backdrop-filter` bends the backdrop at the rim like a thick lens. The displacement map is generated at runtime as a superellipse (`src/ui/lens.ts`).
6. **Elastic motion:** the navigation lens is a spring (k=260, c=24) that stretches along its direction of travel (`src/ui/chrome.ts`).

Fallbacks: an opaque tinted surface without `backdrop-filter` support, and the same under `prefers-reduced-transparency`.

## Components

Navigation pill with lens · glass button (default, hover, pressed, toggled) · icon button · material chip with a CSS-rendered swatch (7) · slider row (native `input[type=range]`, plasma fill for temperature) · technical readout (label + mono value) · annotation chip pinned to object space · chapter numeral (I–VI) · formation sequence list · settings dialog (`<dialog>`) · chapters dialog (mobile) · footer actions.

## Motion tokens

| Token | Value |
|---|---|
| `--dur-quick` | 160ms (opacity on hover) |
| `--dur-base` | 320ms (buttons, dialogs) |
| `--dur-slow` | 640ms (annotations) |
| `--dur-entrance` | 1100ms (hero letters, canvas fade) |
| `--ease-out` | `cubic-bezier(.16,1,.3,1)` |
| `--ease-spring` | `linear()` sampling of a ζ≈0.55 spring (elastic buttons, swatches, dialogs) |

See `MOTION_SYSTEM.md` for the choreography.
