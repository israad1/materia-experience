# Scientific validation

Every model is tested against an exact solution or a cited reference value with a stated tolerance. The unit tests (`npm test`, 148 tests) run in Node. Ten of the checks also run live in the browser on [/validation/](https://materia-experience.vercel.app/validation/).

## Molecular dynamics (`src/sci/md.ts`, `tests/unit/sci/md.test.ts`)

| Check | Reference | Tolerance | Result |
| --- | --- | --- | --- |
| LJ minimum at 2^(1/6)σ, depth −ε | Exact | 1e−12 | Pass |
| Forces equal −∇U | Central finite differences | 1e−6 relative | Pass |
| Tail-correction integrals | Closed form | 1e−10 | Pass |
| NVE energy conservation | Symplectic integrator | \|ΔE/E\| < 1e−3 over 2000 steps | Drift about 1e−4 |
| Energy error ∝ Δt² | Verlet order | Halving Δt divides the error by 3–5 | 3.1–4.1 measured |
| Langevin (BAOAB) thermostat | Target T | ⟨T⟩ within 5% | Pass |
| Ideal-gas limit | P = ρT | 3% | Pass |
| g(r) → 1 at large r; first-shell coordination | Liquid structure | 10–14 neighbours | 12.7 |
| MSD linear in time; same seed gives the same trajectory | Einstein relation; determinism | r² > 0.98; exact | Pass |

**Limitation.** With fewer than 4 cells the cutoff is clipped to L/2. The force discontinuity then adds a first-order error, and the Δt² law no longer holds. This is documented in the lab.

## Equations of state (`src/sci/eos.ts`)

- **Consistency.** P = −dE/dV holds for BM3, Vinet and Murnaghan, numerically to 1e−6.
- **Agreement and divergence.** The forms agree at small strain and diverge at large strain.
- **Parameter recovery.** Levenberg–Marquardt recovers the generating parameters of noisy synthetic data, within 3 standard errors.
- **Calibrated errors.** The standard errors cover the truth at the expected rate across seeds.
- **Live check.** Vinet B₀ is recovered within 3σ.

## Quantum (`src/sci/quantum.ts`)

| Check | Reference | Tolerance |
| --- | --- | --- |
| Hydrogen ∫r²R² = 1 and ⟨r⟩ = (3n² − l(l+1))/2 | Exact | 1e−6 |
| Radial and angular node counts | n − l − 1 and l | Exact |
| Spherical harmonics orthonormal | Exact | 1e−6 |
| Box and oscillator energies; superposition beat period | Exact | 1e−9 |
| Crank–Nicolson norm | Unitarity | 1e−10 over 2000 steps |
| Free-packet spreading | σ(t) = σ₀√(1 + (t/2σ₀²)²) | 1% |
| Packet group velocity | Discrete dispersion sin(kΔx)/Δx | 1% |
| Barrier transmission (packet) | Plane-wave formula averaged over the packet's k distribution | 0.01 absolute (measured 0.3065 vs 0.3072) |
| Ring eigenvalues (Jacobi) | −2t cos(2πj/N) | 1e−10 (3e−15 measured) |
| Graphene Dirac points; Pauli and Hadamard algebra | Exact | 1e−12 |

## Structures (`src/sci/structure.ts`, `src/sci/catalog.ts`)

- **Densities.** Twelve curated crystals match handbook densities within 1%: Si, diamond, NaCl, MgO, Cu, Al, Au, Fe, W, rutile, CaF₂ and ZnS.
- **Coordination numbers.**

  | Si | NaCl | CsCl | α-Fe | Cu | Ti in rutile |
  | --- | --- | --- | --- | --- | --- |
  | 4 | 6 | 8 | 8 | 12 | 6 |
- **Nearest-neighbour distances.** Si–Si = a√3/4 and Cu–Cu = a/√2, to 1e−6.
- **Molecular angles.**

  | H₂O | CH₄ | NH₃ |
  | --- | --- | --- |
  | 104.52° | 109.47° | 106.67° |
- **Geometry.**
  - Triclinic cell parameters round-trip.
  - Cubic and hexagonal d-spacing formulas hold.
  - Miller polygons have the right number of vertices.
- **File formats.**
  - CIF symmetry expansion: NaCl expands to 8 atoms.
  - CIF and extended-XYZ exports round-trip.
  - PDB and V2000 SDF parse correctly.
  - Malformed files are rejected with readable messages.

## Proxy and Academy

- **Proxy.** It refuses non-https URLs, unknown hosts and paths, credentials, ports, path traversal and metadata IPs. It also refuses non-GET methods and responses over 4 MB.
- **Academy.** Every problem answer is recomputed independently and agrees within half its checking tolerance. The answer parser accepts `3,14`, `−0.5`, `8.7e5` and `8.7×10^5`.

## Literature

All 21 DOIs cited in the source resolve in Crossref to the cited title and year (checked during development; the Research page re-checks live).

## End-to-end

Playwright runs 210 tests across Chromium, Firefox, WebKit and mobile Chromium. On every platform page they check:

- the page loads with no console errors;
- axe finds no serious or critical WCAG 2 A/AA violations;
- there is no horizontal overflow at 390 px.

They also exercise the key interactions:

- global search;
- structure selection, measurement and comparison;
- uploads, including rejection of bad files;
- the 2D fallback without WebGL;
- answer checking with persistence;
- the live benchmarks;
- an MD step;
- loading Workbench templates without downloading Python.
