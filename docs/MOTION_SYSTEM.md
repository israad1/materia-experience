# Motion system

## One clock

`main.ts` owns the only `requestAnimationFrame` loop. Each frame it does the following, in order:

1. read scroll metrics (`ScrollModel`, measured on resize and layout change, never per frame);
2. compute `SceneState = direct(metrics)`, a pure function;
3. write DOM bindings through a write-if-changed cache: CSS custom properties, readouts, chrome;
4. call `Engine.frame()`.

CSS handles the simple things (button springs, dialog entry, hover opacity, character reveals that read `--reveal`). JavaScript drives only what depends on scroll or simulation. GSAP and Lenis were deliberately **not** used. All choreography is a pure function of native scroll position, which is reversible by construction, needs no timeline bookkeeping, and leaves keyboard, find-in-page, anchors and assistive tech scrolling untouched.

## Choreography

Chapter heights (in viewport heights) set the pacing: Genesis 1.7, Crystallization 2.4, Dissolution 3.2, Liquid 2.0, Laboratory 1 (not pinned), Singularity 2.7. The stages are `position: sticky`.

| Transition | Scroll range | What happens | Camera |
|---|---|---|---|
| Entrance | load, 1.1s | Hero letters rise 0.45em and widen from 75% to 100% stretch, staggered 45ms. The canvas fades in once shaders compile. Content is readable at first paint; nothing waits. | – |
| Genesis idle | – | Droplets orbit on springs. Idle spin 0.16 rad/s. Hover makes ripples; drag adds angular momentum that decays. | dist 4.6, centre |
| Genesis → Crystal | crystal coverage 0→1 | The sculpture glides to 64% width (portrait: upper half). The background cools from Mist to Crystal. | blended by coverage |
| Nucleation | crystal progress 0.08→0.82 | Per-cell crystallisation fronts. Turbulence 0.28→0.05, refraction 0→0.4, thin film appears. The order parameter readout and annotations ("Nucleation site" at 0.2, "Octahedral node" at 0.5, "Bond length" at 0.75) track `uMorph`. | dist 4.6→3.9 |
| Crystal → Dissolution | dissolution coverage | The raymarched lattice fades as identical particle lattice points fade in, locked to the same rotation. At progress < 0.02 attraction is 30 (rigid), then the lattice "lets go". | particle camera matches, then eases to dist 6.4 |
| Formations | dissolution progress 0.04→0.94 | lattice → shell → vortex → E=mc². Each segment holds 30% before blending (easeInOutCubic). Curl turbulence peaks mid-transition (`sin(πt)`) and is zero once the equation forms, so it stays legible. | – |
| Dissolution → Liquid | coverage crossfade | Particles fade while the fluid fades in. The background is ink. | – |
| Liquid → Laboratory | coverage crossfade | The fluid fades and the lab sculpture fades in on graphite. | lab: left of the panel |
| Singularity | progress 0→0.34 | Shell → point, with rising attraction (5→14) and swirl. | dist 6.2 |
| Burst | 0.38→0.5 | Point → outer shell. Glow `smoothstep(0.26,0.42)−smoothstep(0.46,0.66)`. A warm radial bloom behind the canvas peaks at 60% opacity. | – |
| Wordmark | 0.5→0.82 | Burst → MATERIA, high damping to settle. "Everything transforms." reveals at 0.78–0.95. | dist 6.2→7.5 |

**No flashing.** The bloom is tied to scroll, never to time. A unit test asserts that it changes by under 2.5% between any two of 400 scroll steps.

## Interaction motion

- **Inertial rotation:** a drag adds angular velocity (0.012 rad/px), which decays toward the idle spin with frame-rate-independent damping.
- **Ripples:** the pointer ray hits a unit sphere in object space, and a ring buffer of four ripples decays with `exp(−1.4·age)`.
- **Velocity typography:** scroll speed / 4000 px/s maps to `--vel`. It rises at rate 12/s and relaxes at 3.5/s, and display type compresses up to 25% in width.
- **Glass lens:** spring-driven x and width, stretching up to 35% with speed.
- **Buttons:** `scale(1.04)` on hover (fine pointers only), `0.94` pressed, with spring easing.

## Reduced motion and pause

| Mode | Behaviour |
|---|---|
| Full | Everything above. |
| Reduced (default when `prefers-reduced-motion: reduce`) | No idle spin, no ambient fluid splats, no velocity typography, no entrance animation, instant character reveals, instant scroll. Simulations run at 35% speed. Particles still settle into each formation, so every chapter keeps its meaning. |
| Paused (header button, persisted) | Time stops. A frame is drawn only on scroll, pointer or resize. Readouts freeze. |

The lab also has its own Pause/Resume simulation control, independent of the global mode.
