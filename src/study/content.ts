/**
 * Study mode content. Plain data, rendered as HTML by panel.ts.
 * Each chapter follows Predict → Observe → Explain: commit to an answer,
 * look at the scene, then read why. Every figure quoted here is either
 * computed in science.ts or a standard reference value.
 */
import type { ChapterId } from '../app/director';
import type { MaterialId } from '../lab/params';

export type Tool = 'unit-cell' | 'heating' | 'reynolds' | 'phase' | 'mass-energy' | 'materials';

export interface Predict {
  question: string;
  options: string[];
  answer: number;
  explain: string;
}

export interface ChapterStudy {
  topic: string;
  idea: string[];
  predict: Predict;
  observe: string;
  tools: Tool[];
  /** Where the visual takes liberties with the physics. */
  liberties: string;
  terms: [string, string][];
}

export const STUDY: Record<ChapterId, ChapterStudy> = {
  genesis: {
    topic: 'Surface tension',
    idea: [
      'Molecules inside a liquid are pulled equally in every direction by their neighbours. At the surface they have neighbours on one side only, so they sit at higher energy.',
      'A liquid lowers its energy by shrinking its surface. For a given volume, a sphere has the least surface of any shape, which is why small drops are round.',
    ],
    predict: {
      question: 'Two drops of mercury roll into each other. What happens?',
      options: ['They stay as two drops, just touching', 'They merge into one larger drop', 'They bounce apart'],
      answer: 1,
      explain:
        'One drop holding both volumes has less surface than two separate drops. Two 1 mm drops merge into one of 1.26 mm radius, with about 21% less surface, so merging releases energy and happens on its own.',
    },
    observe: 'Drag the sculpture at the top of the page. Watch the bodies stretch apart and then pull back into one rounded mass.',
    tools: ['materials'],
    liberties:
      'The sculpture moves with a spring model chosen to look liquid, and its surface-energy readout is a relative measure of how stretched it is, not joules. Real mercury has a surface tension of about 0.485 N/m, nearly seven times that of water (0.073 N/m).',
    terms: [
      ['Surface tension', 'The energy needed to create new surface, per unit area (N/m or J/m²).'],
      ['Cohesion', 'Attraction between molecules of the same substance.'],
    ],
  },
  crystallization: {
    topic: 'Crystals and unit cells',
    idea: [
      'Cool a liquid slowly and its particles settle into a repeating pattern: a crystal. The smallest box that tiles space to build the whole crystal is the unit cell.',
      'Most metals use one of three simple cells. How tightly the atoms pack decides a lot, from density to how easily the metal bends.',
    ],
    predict: {
      question: 'Which arrangement packs equal spheres most tightly?',
      options: ['Simple cubic', 'Body-centred cubic', 'Face-centred cubic'],
      answer: 2,
      explain:
        'Face-centred cubic fills about 74% of space. No arrangement of equal spheres can do better: Kepler guessed this in 1611, and Thomas Hales proved it in 1998.',
    },
    observe: 'Scroll through Crystallization and watch disorder lock into a lattice. Then compare the three cells below.',
    tools: ['unit-cell'],
    liberties:
      'The lattice in the scene is drawn with octahedra and bonds so its structure reads clearly; it isn’t a specific mineral. The order parameter shows how far the transition has progressed, from 0 (liquid) to 1 (crystal).',
    terms: [
      ['Unit cell', 'The smallest repeating box of a crystal lattice.'],
      ['Coordination number', 'How many nearest neighbours each atom touches.'],
      ['Packing fraction', 'The share of the cell’s volume filled by atoms.'],
    ],
  },
  dissolution: {
    topic: 'Energy and phase change',
    idea: [
      'Heating gives particles more kinetic energy, so temperature rises. But while a substance melts or boils, its temperature stays flat.',
      'During a phase change the added energy goes into breaking the attractions between particles, not into speeding them up. That hidden energy is called latent heat.',
    ],
    predict: {
      question: 'You heat ice from −20 °C at a steady rate. While it is melting, what does a thermometer in it show?',
      options: ['A steady rise, the same as before', 'It stays at 0 °C until all the ice has melted', 'It dips briefly, then rises'],
      answer: 1,
      explain:
        'The energy goes into loosening the crystal, so the temperature stays at 0 °C until the last ice has melted. Boiling is the same story but bigger: 1 g of water needs 2,257 J to boil, almost seven times the 334 J needed to melt it, because boiling pulls the molecules fully apart.',
    },
    observe: 'Scroll through Dissolution: the lattice gains energy, then breaks apart into free particles.',
    tools: ['heating'],
    liberties:
      'The particles move through shapes (lattice, shell, vortex, an equation) as choreography; their paths aren’t a model of real melting. The particle count readout is real: it is how many particles the GPU is simulating.',
    terms: [
      ['Latent heat', 'Energy absorbed or released during a phase change at constant temperature.'],
      ['Specific heat', 'Energy to raise 1 g of a substance by 1 K.'],
    ],
  },
  liquid: {
    topic: 'Viscosity and flow',
    idea: [
      'Viscosity is a fluid’s resistance to flowing. Honey is thousands of times more viscous than water.',
      'The Reynolds number compares how strongly a flow carries itself forward (inertia) against how strongly viscosity smooths it out. When it is low, flow is smooth and layered (laminar); when it is high, it breaks into eddies (turbulent).',
    ],
    predict: {
      question: 'You stir a glass of water and a jar of honey the same way, then stop. Which keeps swirling longer?',
      options: ['Honey', 'Water', 'They stop at the same time'],
      answer: 1,
      explain:
        'Viscosity drains the energy out of the swirl. Water’s viscosity is about 1 mPa·s at 20 °C, while honey’s is typically 2,000 to 10,000 times higher, so honey stops almost at once.',
    },
    observe: 'Move your pointer across the Liquid chapter. The swirls you leave behind slowly spread and fade as the simulated viscosity damps them.',
    tools: ['reynolds'],
    liberties:
      'This chapter runs a real fluid solver: the “stable fluids” method (Jos Stam, 1999), which solves the incompressible Navier–Stokes equations on a grid. It adds artificial damping and isn’t calibrated to a real fluid, and the way the word LIQUID bends is a display effect.',
    terms: [
      ['Viscosity', 'Resistance to flow (Pa·s). Water is about 0.001 Pa·s.'],
      ['Laminar flow', 'Smooth flow in parallel layers.'],
      ['Turbulent flow', 'Chaotic flow full of eddies.'],
    ],
  },
  laboratory: {
    topic: 'Phase diagrams',
    idea: [
      'A phase diagram shows which state of a substance is stable at each temperature and pressure. Each line marks conditions where two phases can exist together.',
      'At the triple point, solid, liquid and gas all coexist. Beyond the critical point, liquid and gas stop being different and become one supercritical fluid.',
    ],
    predict: {
      question: 'You leave a piece of dry ice (solid CO₂) on a table at normal air pressure. What does it become?',
      options: ['A liquid, then a gas', 'A gas, skipping the liquid', 'It stays solid'],
      answer: 1,
      explain:
        'Liquid CO₂ can only exist above its triple-point pressure, about 5.1 atm. At 1 atm, dry ice sublimes straight to gas at −78.5 °C. Find that point on the CO₂ diagram below.',
    },
    observe: 'Try the lab’s presets, then use the diagram below. Its numbers come from reference equations, not from the sculpture.',
    tools: ['phase', 'materials'],
    liberties:
      'The laboratory sculpture is an artistic simulation: its sliders change real simulation and lighting settings, but they aren’t calibrated to physical units. The phase diagram and material facts in this panel are real data.',
    terms: [
      ['Triple point', 'The one temperature and pressure where solid, liquid and gas coexist.'],
      ['Critical point', 'Where the liquid–gas boundary ends.'],
      ['Sublimation', 'Solid turning straight into gas.'],
    ],
  },
  singularity: {
    topic: 'Mass and energy',
    idea: [
      'E = mc² says mass and energy are two forms of the same thing. Because c² is huge (about 9 × 10¹⁶ m²/s²), a little mass holds an enormous amount of energy.',
      'Nuclear fission of uranium-235 turns only about 0.1% of the fuel’s mass into energy. The Sun converts around 4 million tonnes of mass into light every second.',
    ],
    predict: {
      question: 'If all the mass of a 1 g paperclip turned into energy, about how much energy would that be?',
      options: ['About one phone charge', 'About one lightning bolt', 'More than the Hiroshima bomb'],
      answer: 2,
      explain:
        '1 g × c² is about 9 × 10¹³ J, roughly 21 kilotonnes of TNT. The Hiroshima bomb released about 15 kilotonnes. In everyday terms, it is about 2,400 years of a typical household’s electricity.',
    },
    observe: 'Scroll to the end: the particles collapse to a point, then burst. It is a metaphor for energy concentrated in matter.',
    tools: ['mass-energy'],
    liberties: 'The collapse and burst are visual storytelling; nothing in the scene models a nuclear process.',
    terms: [
      ['Mass–energy equivalence', 'E = mc²: mass and energy convert into each other.'],
      ['Speed of light, c', '299,792,458 m/s exactly, by definition of the metre.'],
    ],
  },
};

export interface MaterialFacts {
  name: string;
  what: string;
  facts: [string, string][];
  note: string;
}

/** Real-world reference properties for the lab's material presets (typical values at room conditions). */
export const MATERIAL_FACTS: Record<MaterialId, MaterialFacts> = {
  mercury: {
    name: 'Mercury',
    what: 'The only metal that is liquid at 25 °C. Caesium and gallium melt just above it, at about 29 °C.',
    facts: [['Density', '13.53 g/cm³'], ['Melts', '−38.8 °C'], ['Boils', '356.7 °C'], ['Surface tension', '0.485 N/m']],
    note: 'Its strong surface tension is why spilled mercury breaks into round beads. Its vapour is toxic.',
  },
  titanium: {
    name: 'Titanium',
    what: 'A light, strong, corrosion-resistant metal used in aircraft and implants.',
    facts: [['Density', '4.51 g/cm³'], ['Melts', '1,668 °C'], ['Crystal', 'Hexagonal close-packed (below 882 °C)']],
    note: 'About as strong as many steels at around 57% of the weight.',
  },
  obsidian: {
    name: 'Obsidian',
    what: 'Volcanic glass: lava that cooled too fast for crystals to form.',
    facts: [['Structure', 'Amorphous (no lattice)'], ['Main oxide', 'SiO₂, about 70–75%'], ['Density', 'About 2.4 g/cm³']],
    note: 'Without a lattice it breaks along smooth, curved (conchoidal) fractures, sharp enough for ancient blades.',
  },
  crystal: {
    name: 'Quartz crystal',
    what: 'Crystalline silicon dioxide, one of the most common minerals in Earth’s crust.',
    facts: [['Density', '2.65 g/cm³'], ['Refractive index', '1.54–1.55'], ['Hardness', '7 on the Mohs scale']],
    note: 'Quartz is piezoelectric: squeezing it makes a voltage, which keeps time in quartz watches.',
  },
  plasma: {
    name: 'Plasma',
    what: 'Gas heated until electrons are stripped from atoms: an ionised gas, often called the fourth state of matter.',
    facts: [['Examples', 'Stars, lightning, neon signs'], ['Conducts electricity', 'Yes'], ['Responds to', 'Electric and magnetic fields']],
    note: 'Almost all the visible ordinary matter in the universe is plasma, because stars are made of it.',
  },
  glass: {
    name: 'Glass',
    what: 'An amorphous solid: its atoms are frozen in a disordered, liquid-like arrangement.',
    facts: [['Window glass density', 'About 2.5 g/cm³'], ['Refractive index', 'About 1.52'], ['Softens', 'Gradually, over hundreds of degrees']],
    note: 'Old church windows aren’t thicker at the bottom because glass flows: they were made unevenly. At room temperature glass doesn’t measurably flow.',
  },
  ferrofluid: {
    name: 'Ferrofluid',
    what: 'A liquid carrying magnetic nanoparticles about 10 nm across, coated so they don’t clump together.',
    facts: [['Particles', 'Magnetite, about 10 nm'], ['Invented', 'At NASA in the 1960s'], ['Responds to', 'Magnetic fields']],
    note: 'Near a magnet it rises into spikes, where magnetic forces balance surface tension and gravity.',
  },
};

export interface QuizItem {
  q: string;
  options: string[];
  answer: number;
  why: string;
  chapter: ChapterId;
}

export const QUIZ: QuizItem[] = [
  {
    chapter: 'genesis',
    q: 'Why are small raindrops nearly spherical?',
    options: ['Air pressure squeezes them evenly', 'Surface tension pulls them into the shape with the least surface', 'Gravity pulls equally on every side'],
    answer: 1,
    why: 'A sphere has the smallest surface for its volume, so it has the lowest surface energy.',
  },
  {
    chapter: 'crystallization',
    q: 'How many atoms belong to one face-centred cubic unit cell?',
    options: ['1', '2', '4', '14'],
    answer: 2,
    why: '8 corners × ⅛ + 6 faces × ½ = 4. Corner and face atoms are shared with neighbouring cells.',
  },
  {
    chapter: 'crystallization',
    q: 'Lava cools so fast that its atoms can’t line up. What forms?',
    options: ['A larger crystal', 'A glass, such as obsidian', 'A gas'],
    answer: 1,
    why: 'With no time to order, the atoms freeze in a disordered, amorphous arrangement: a glass.',
  },
  {
    chapter: 'dissolution',
    q: 'Why does steam at 100 °C burn worse than water at 100 °C?',
    options: ['Steam is actually hotter', 'Condensing steam releases its latent heat into your skin', 'Steam moves faster'],
    answer: 1,
    why: 'Each gram of steam releases about 2,257 J as it condenses, before it even starts to cool.',
  },
  {
    chapter: 'liquid',
    q: 'Which flow is most likely to be laminar?',
    options: ['Honey slowly pouring from a spoon', 'A fast river', 'Exhaust from a jet engine'],
    answer: 0,
    why: 'High viscosity and low speed mean a low Reynolds number, which gives smooth, layered flow.',
  },
  {
    chapter: 'laboratory',
    q: 'Water’s solid–liquid line tilts backwards on its phase diagram. What does that tell you?',
    options: ['Ice can melt when squeezed', 'Ice can’t melt at high pressure', 'Water has no triple point'],
    answer: 0,
    why: 'Ice is less dense than liquid water, so pressure favours the liquid and lowers the melting point.',
  },
  {
    chapter: 'laboratory',
    q: 'Above its critical point, a substance is…',
    options: ['Always solid', 'A supercritical fluid, neither liquid nor gas', 'A plasma'],
    answer: 1,
    why: 'Past the critical point there is no boundary between liquid and gas. Supercritical CO₂ is used to decaffeinate coffee.',
  },
  {
    chapter: 'singularity',
    q: 'Why does a small amount of mass hold so much energy?',
    options: ['Because mass is very dense', 'Because c², the speed of light squared, is enormous', 'Because atoms are always moving'],
    answer: 1,
    why: 'c² ≈ 9 × 10¹⁶ m²/s², so even a gram corresponds to about 9 × 10¹³ J.',
  },
];
