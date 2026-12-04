# Feature inventory and limitations

## Explore

- **Curated library.** 17 crystals and 6 molecules, each with experimental provenance.
- **Live databases.**
  - Materials Project: search by formula (sorted by energy above hull) or open by mp-ID.
  - PubChem: by name.
  - RCSB PDB: by ID.
  - COD: by ID.
- **Uploads.** CIF (with symmetry expansion and uncertainty stripping), XYZ and extended XYZ, PDB (first model, altloc A), and MOL/SDF V2000. Limits: 5 MB and 20 000 atoms. Files are parsed locally.
- **Viewer.**
  - Ball-and-stick, space-filling and sticks representations.
  - Unit cell, boundary atoms and element labels.
  - Rotate, zoom and keyboard control.
  - PNG export.
  - 2D fallback.
- **Measurements and crystallography.**
  - One atom gives its coordination and nearest neighbour; two a distance; three an angle.
  - Coordination polyhedra.
  - Miller planes with d-spacing and Cu Kα Bragg angle.
  - Supercells up to 5×5×5.
- **Properties.** Formula, composition, cell, volume per atom, density and space group (when stated). For Materials Project entries: energy above hull and formation energy.
- **Compare.** Up to four structures side by side.
- **Sharing and export.** Shareable URLs; CIF and XYZ export.

## Simulate

- **Molecular dynamics** (Lennard-Jones, 32–864 atoms).
  - Ensembles: NVE or Langevin NVT.
  - Readouts: energies, T, P (with tail corrections), g(r), coordination, MSD and D.
  - Argon units.
  - Exports: CSV, XYZ and JSON.
  - Shareable URL.
- **Equations of state.**
  - BM3, Vinet and Murnaghan, fitted to P–V or E–V data.
  - Multiple datasets.
  - Standard errors and correlation matrix; residuals.
  - CSV upload; CSV and JSON export.

## Quantum

- **Hydrogenic orbitals:** n ≤ 6, any Z, xz or xy slices, radial distribution.
- **Box and harmonic oscillator:** superpositions in time.
- **Wave packets:** tunnelling through barriers, steps, wells and double wells by Crank–Nicolson, with analytic comparison.
- **Double slit:** electrons, neutrons and C₆₀, with which-path detection.
- **Tight-binding bands:** chain, dimerised chain, graphene.
- **Bloch sphere:** gates, precession and measurement statistics.

## Academy

- **Seven lessons:**
  - crystals and diffraction;
  - interatomic forces and MD;
  - equations of state;
  - quantisation;
  - bands;
  - diffusion;
  - the Boltzmann factor.
- **Problems.** Thirteen auto-checked problems with worked solutions.
- **Glossary.** 21 terms.
- **Progress.** Saved locally.

## Research

- **Search.** OpenAlex (relevance, most cited, most recent) and arXiv.
- **DOI lookup.** Through Crossref.
- **Reading list.** BibTeX copy and export.
- **Papers behind the labs.** Each with live verification.

## Workbench

- **Environment.** Pyodide 314.0.8 in a worker, with numpy, scipy, pandas, matplotlib and scikit-learn loaded on import.
- **Templates.** Seven: LJ potential, BM3 fit, hydrogen radial functions, Debye heat capacity, random walk, ML with cross-validation, and CSV analysis.
- **Data.** Attach files up to 2 MB each into `/data`.
- **Control.** Stop at once (the worker is terminated).
- **Saving and sharing.** Code is saved locally; share links are limited to 6 KB; `.py`, output and figures can be downloaded.

## Site-wide

- **Global search.** Press `/`.
- **Provenance badges.** Experimental, DFT, simulation, analytical, synthetic, artistic and ML.
- **Validation page.** With live benchmarks.
- **Homepage.** It links into every section.

## Limitations

- **Molecular dynamics.**
  - It is a single-component Lennard-Jones model: no electrostatics and no many-body potentials.
  - Systems are small (at most 864 atoms).
- **Equations of state.** The bundled examples are synthetic.
- **Quantum.** The labs are one-electron and non-relativistic.
- **Materials Project.** Data come through OPTIMADE only, so band gaps, elastic tensors and phonons are not available.
- **Structures.**
  - Space groups are not detected.
  - Partial occupancies are drawn as full.
  - SDF V3000 is not supported.
- **COD and arXiv.** They depend on the proxy and on those services being up. The COD was unreachable from the development machine during testing, so the COD path is covered by unit tests of the CIF parser rather than a live end-to-end test.
- **Earth interior and machine learning.** The planned mineral-physics (Earth interior) module and dedicated ML-for-materials module were not built in this round. Real ML practice is covered only by the Workbench template, which uses labelled synthetic data. A PREM-style Earth model would need values checked against the published table first.
- **Homepage.** It remains an artistic experience and does not simulate physics.
