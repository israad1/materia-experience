# Data sources

| Source | Used for | Access | Licence | Provenance label |
| --- | --- | --- | --- | --- |
| Curated library (`src/sci/catalog.ts`) | 17 crystals, 6 molecules, offline | Bundled | Values from Wyckoff, *Crystal Structures* (1963–71); CRC Handbook; NIST CCCBDB | Experimental |
| Materials Project, via OPTIMADE | Structures, energy above hull, formation energy | Proxy (no CORS) | CC BY 4.0 | DFT |
| PubChem (PUG REST) | Molecules by name: 3D conformer, formula, weight, XLogP | Direct | Public domain | Simulation (computed conformer) |
| RCSB Protein Data Bank | Macromolecules by 4-character ID | Direct (`files.rcsb.org`) | CC0 1.0 | Experimental |
| Crystallography Open Database | CIF by 7-digit ID | Proxy | CC0 | Experimental |
| OpenAlex | Literature search | Direct | CC0 | n/a (bibliographic) |
| arXiv API | Preprint search | Proxy | Metadata CC0 | n/a |
| Crossref | DOI lookup, verifying cited references | Direct | Metadata open | n/a |
| Pyodide | Python runtime for the Workbench | CDN (jsDelivr), v314.0.8 | MPL 2.0 | n/a |

## What is deliberately not shown

- **Materials Project band gaps, elastic tensors and phonons.** The public OPTIMADE endpoint does not serve them, and the full MP API needs a personal key that must not ship in a browser. Each one is shown as "not available from this source".
- **Space groups the source does not state.** They are never guessed.
- **Measured values from the curated library** beyond what the cited references give.

## Synthetic data

Synthetic data are labelled in the UI and in code comments. They appear in:

- the EOS lab examples;
- the Workbench templates for EOS fitting and machine learning.

They are generated from stated parameters plus seeded noise, so the correct answer is known.

## Citations

Every DOI cited in the source was checked against Crossref (21 DOIs, all resolving to the cited work). The Research page's "Verify" button repeats that check live.
