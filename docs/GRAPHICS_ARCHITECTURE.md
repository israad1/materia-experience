# Graphics architecture

## Technology decision: WebGL 2 (three.js 0.187), not WebGPU

The brief favoured WebGPU, `WebGPURenderer` and TSL. I evaluated that path and chose a WebGL 2 renderer for the shipped site:

- **Reach and fallback.** Everything here needs float render targets and fragment-shader GPGPU, which WebGL 2 provides essentially everywhere. With WebGPU as the primary path, the particle and fluid systems would have to be written twice: compute shaders plus a WebGL 2 fallback. Every visitor without WebGPU would get the secondary path anyway.
- **Testability.** Headless and CI browsers expose WebGL 2 (including software SwiftShader) far more consistently than WebGPU. That let every chapter be verified automatically in Chromium, Firefox and WebKit.
- **Nothing here is compute-bound in a way WebGL 2 can't handle.** 65,536 particles and a 192-cell stable-fluids grid run at 60 fps on an Intel UHD 630 integrated GPU (see `PERFORMANCE_REPORT.md`).

WebGPU availability is still detected and shown in Settings. The pass boundaries (`MatterPass`, `ParticlePass`, `FluidPass`) are the natural seams for a future WebGPU compute port.

## One canvas, one context, one clock

```
main.ts  ── requestAnimationFrame ──►  ScrollModel.metrics()  ──►  direct(metrics)  ──►  SceneState
                                                 │                                             │
                                                 ▼                                             ▼
                                         DOM bindings (CSS vars,                       Engine.frame()
                                         readouts, chrome)                     ├─ MatterPass   (raymarch)
                                                                               ├─ FluidPass    (stable fluids)
                                                                               └─ ParticlePass (GPGPU)
```

- `#gl` is a single fixed, transparent canvas (`alpha: true`, premultiplied). The page scrolls over it.
- `direct()` (`src/app/director.ts`) is a **pure function** of scroll metrics. It never integrates over time, so every chapter is exactly reversible, and it is unit-tested. The simulations then *chase* the targets it sets, which adds physical inertia without breaking reversibility.
- A pass runs only when its chapter covers part of the viewport. Its alpha is that coverage, which also gives the crossfade between chapters.
- The loop stops when the tab is hidden. In Paused mode a frame is drawn only when scroll, pointer or resize marks the scene dirty.
- GPU simulation state never enters the UI store. The store (`src/app/store.ts`) holds preferences and lab parameters; the engine reads it once per frame and nothing re-renders from the frame loop.

## Pass 1: Matter (SDF raymarcher), `src/graphics/shaders/matter.glsl.ts`

A full-screen fragment shader raymarches one signed distance field.

- **Liquid:** six metaballs joined with a polynomial smooth-min (`k` = surface tension), plus two octaves of trigonometric surface turbulence, plus up to four travelling ripples injected by the pointer. Ferrofluid adds spikes on an angular lattice, faded in toward the rim.
- **Crystal:** domain-repeated cubic lattice (cell 0.46). Each node is an octahedron SDF and the bonds are three axis-aligned capsules. Nodes shrink toward the edge of the volume instead of being cut by it.
- **Nucleation:** `mix(liquid, crystal, local)` where `local` is a per-cell threshold (`hash(cell) + distance from centre`) compared against the global `uMorph`. Crystals appear at scattered sites and spread, rather than crossfading globally.
- **Acceleration:** an analytic bounding-sphere test skips empty pixels. The step size is 0.72× the distance for Lipschitz safety under displacement, and the step budget is set per tier (48/72/96).
- **Anti-aliasing:** the march records its closest miss relative to pixel footprint, and near-miss pixels get fractional coverage alpha. This gives a 1px soft silhouette without MSAA.
- **Shading:** a procedural studio environment (`env()`). Softboxes have a hard core plus a gaussian halo, with strip lights, a dark floor and a horizon line; roughness widens the light edges. Schlick Fresnel with F0 = base colour for metals. Thin-film iridescence comes from a cosine palette driven by N·V. Refraction samples the environment through `refract()` with **per-channel IOR**, which produces chromatic dispersion. Light sources get up to 5× HDR gain on low-F0 materials, so black obsidian and ferrofluid still show crisp highlights. Blackbody emission ramps from deep red through #FF531F to white. A single-sample SDF ambient-occlusion term runs on the High and Balanced tiers.
- **Contact shadow:** where a ray misses, it intersects an invisible floor plane and writes a soft alpha-only shadow, so the sculpture floats over the real CSS page background.
- **Text behind the object:** the sticky stage is its own stacking context. The hero's back word is therefore cloned into a fixed layer *beneath* the canvas (`Backdrop`, `src/animation/typography.ts`) and moved with the stage each frame.

### CPU droplet dynamics, `src/graphics/simulation/blobs.ts`

The six metaball centres are integrated on the CPU (semi-implicit Euler, two substeps), as springs toward slowly orbiting anchors. This is where the lab parameters become real physics.

### Laboratory mapping

| Control | What it changes |
|---|---|
| Temperature | Blackbody emission and colour; turbulence amplitude (+0.6×); phase speed (+1.2×); droplet forcing; orbit spread; vapour orbital speed and colour |
| Pressure | Droplet radii ×(1.12 − 0.38p); ripple spatial frequency 12→30; vapour orbit radius |
| Gravity | Constant −3.2g acceleration on droplets (core at 40%); vapour drifts downward |
| Viscosity | Velocity damping 0.6→9.6 |
| Turbulence | SDF displacement amplitude; stochastic droplet force; vapour jitter |
| Surface tension | Spring stiffness 3→25; smooth-union radius 0.1→0.55 (merging vs. separate droplets); orbit contraction; ferrofluid spike height |
| Particle density | Vapour particle count, 0–3,000 (draw range) |
| Reflectivity | Specular environment term ×(0.25 + 0.95r) |
| Refraction | Transmission mix and IOR 1.12→1.67 |
| Roughness | Environment light-edge width (blur) |
| Simulation speed | Global time scale 0.15→1.85 for droplets, ripples and phase |

Vapour particles are drawn in two passes, one behind and one in front of the raymarched object, split by the sign of view-space z. They use the raymarcher's own projection, so they orbit *around* it.

## Pass 2: Particles (GPGPU), `src/graphics/particles/ParticlePass.ts`

- Position and velocity live in two half-float RGBA textures (side² particles: 96², 160² or 256² by tier), updated with `GPUComputationRenderer` ping-pong.
- Velocity kernel: `v = v·damp^(dt·60) + dt·(attraction to mix(targetA, targetB, blend) · per-particle stiffness + curl noise + swirl + pointer repulsion)`.
  - Curl noise: finite-difference curl of a trigonometric potential field, so it is divergence-free and gives no clumping.
  - Pointer repulsion: distance to the pointer **ray**, transformed into particle-local space, with a Gaussian falloff.
- Targets are float `DataTexture`s generated once: lattice (matches the raymarched crystal cell for cell), sphere shell, three-arm spiral vortex, point, burst shell, and two typographic silhouettes (`E=mc²`, `MATERIA`) rasterised from the display face with Canvas 2D after fonts load.
- **Handoff from the crystal:** the particle camera reproduces the raymarcher's projection (`fov = 2·atan(1/(3.5·scale))`, plus `setViewOffset` to the object centre), and the particle group takes the sculpture's exact quaternion while `lockRotation = 1`. The lattice of points therefore lands where the lattice of octahedra was.
- Rendering: points with size attenuation, depth fog, colour from speed (titanium → plasma), additive blending. Alpha is scaled by viewport width so dense mobile formations don't blow out.

## Pass 3: Fluid (stable fluids), `src/graphics/simulation/FluidPass.ts`

Stam's stable fluids, written for this project. Each step runs curl → vorticity confinement (ε=10) → divergence → pressure clear (×0.8 warm start) → Jacobi pressure (10/16/24 iterations) → gradient subtraction → semi-Lagrangian advection of velocity (dissipation 0.25) and dye (0.9). Boundaries are reflective via clamped reads and negated edge velocities. The grid is aspect-correct, 64/128/192 cells on the short side; dye is 256/512/1024.

Display: dye density is a height field. Its gradient gives a normal, which drives:

- refraction of a Canvas 2D typography layer (the word LIQUID and a measurement grid), with R/G/B offsets of 1.0/1.12/1.26 for dispersion;
- a mercury body tinted by Fresnel and a reflected strip light;
- a Phong specular glint;
- a **caustic approximation** from the negative Laplacian of height (converging curvature focuses light);
- a faint plasma rim where the slope is steep.

Input: pointer movement splats velocity and dye. On touch, passive `touchmove` listeners stir the fluid *while the page scrolls natively*. When idle, a gentle ambient splat runs every 1.6s (Full motion only).

## Quality tiers, `src/performance/quality.ts`

| | High | Balanced | Low |
|---|---|---|---|
| DPR cap | 2 | 1.5 | 1 |
| Raymarch steps | 96 | 72 | 48 |
| AO + dispersion | yes | yes | no |
| Particles | 65,536 | 25,600 | 9,216 |
| Fluid sim / dye | 192 / 1024 | 128 / 512 | 64 / 256 |
| Pressure iterations | 24 | 16 | 10 |

Automatic selection is conservative. Software renderers, ≤2 GB memory, or coarse pointers with ≤4 cores go to Low. Integrated GPUs or ≤4 cores go to Balanced. Everything else gets High.

`AdaptiveQuality` then tracks an EMA of frame time. It scales resolution down by 0.1 after 0.75s over target and up by 0.05 only after 3s under target (asymmetric hysteresis), with a floor of 0.55. After 2.5s at the floor it may drop **one** tier, in Auto mode only. It never raises the tier by itself, so it cannot oscillate. All of this is unit-tested.

## Resilience

- No WebGL 2, or no float render targets: `data-gfx="static"`. CSS-rendered stand-ins (chrome sphere gradient, lattice dot grid, particle field, metallic text) appear, and the lab explains why its controls are inactive. All text and navigation work.
- `webglcontextlost` is caught with `preventDefault()` and the page switches to static. On `webglcontextrestored` all passes are rebuilt and rendering resumes. Covered by an e2e test.
- Shaders are compiled up front (`renderer.compile`) so entering a chapter doesn't hitch.
- Every pass implements `dispose()` (geometries, materials, render targets, data textures, the GPGPU renderer). HMR disposes the engine.
