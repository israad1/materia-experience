# Study mode

Study mode turns MATERIA from an experience into something students can learn from. Open it with the **Study** button in the header. You can also link to it directly, which is handy for a lesson:

```
https://materia-experience.vercel.app/?study#crystallization
```

The panel follows the reader. As they scroll, it switches to the notes for the chapter on screen. It's plain HTML and SVG, so it works without WebGL and with keyboards and screen readers.

## What each chapter offers

| Chapter | Topic | Interactive tool |
| --- | --- | --- |
| Genesis | Surface tension | Real material properties (mercury, titanium, quartz…) |
| Crystallization | Crystals and unit cells | **Unit cell explorer**: simple, body-centred and face-centred cubic. Shows atoms per cell, coordination, packing fraction, a true-size view, and densities of real metals computed from their lattice constants |
| Dissolution | Energy and phase change | **Heating curve** of 1 g of water from −20 °C, with latent-heat plateaus |
| Liquid state | Viscosity and flow | **Reynolds number calculator** for air, water, olive oil and honey |
| The laboratory | Phase diagrams | **Phase diagram explorer** for water and CO₂ from reference equations, plus material fact cards that follow the lab and can load a material into it |
| Singularity | Mass and energy | **E = mc² calculator** with TNT and household-electricity comparisons |

Every chapter follows **Predict → Observe → Explain**. Students commit to an answer first, then look at the scene, then read why. Each chapter also lists key terms and, in a section called "Where the visuals take liberties", says honestly what is art and what is physics.

A **quiz** (8 questions) checks understanding across the chapters.

## Privacy

Predictions, the best quiz score and whether the panel is open are stored in `localStorage` under `materia:study:v1`. Nothing is sent anywhere, and there are no accounts or analytics.

## Where the numbers come from

All physics lives in `src/study/science.ts`. It is pure and unit-tested against reference values in `tests/unit/science.test.ts`.

| Model | Source | Checked against |
| --- | --- | --- |
| Water melting and sublimation (ice Ih) | IAPWS R14-08(2011) | Triple point; ~110 MPa to melt ice at −10 °C |
| Water vapour pressure | Wagner & Pruss (IAPWS) | Boils at 373.124 K at 1 atm; 3.17 kPa at 25 °C |
| CO₂ melting, sublimation and vapour pressure | Span & Wagner (1996) | Sublimes at −78.5 °C at 1 atm; meets the triple and critical points |
| Unit cells | Geometry | Packing 52.4%, 68.0% and 74.0%; seven metal densities within 1.5% of handbook values |
| Heating curve | Textbook specific and latent heats | Plateaus at 0 °C and 100 °C |
| Reynolds number | Re = ρvL/μ, pipe-flow thresholds 2,300 and 4,000 | Water at 1 m/s in a 1 cm pipe gives about 10,000 |
| Mass–energy | E = mc², 1 kt TNT = 4.184 × 10¹² J | 1 g gives about 9 × 10¹³ J, about 21.5 kt |

The water diagram covers ordinary ice (ice Ih) only, up to 200 MPa. Higher-pressure ices are not modelled, and the diagram says so.

## Adding content

- **Text, predictions, key terms and quiz questions:** edit `src/study/content.ts`. Unit tests check that every answer index points at a real option.
- **New tools:** add a builder to `src/study/widgets.ts`, register it in `Tool` (content.ts) and in `panel.ts`, and put its physics in `science.ts` with a test against a reference value.
- **Charts:** follow the existing pattern. Use an SVG with a `<title>`, a text readout in an `aria-live` region, native inputs for control, and a table where the figure has key values. Phase colours are validated for colour-vision deficiency on the panel surface, and every region also carries a text label.
