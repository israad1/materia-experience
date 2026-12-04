/**
 * Academy lessons. Text uses $…$ for inline maths; `eq` entries are display LaTeX.
 * Every problem answer was computed numerically (see tests/unit/academy.test.ts).
 */
export interface Problem {
  q: string;
  answer: number;
  unit: string;
  /** Relative tolerance for checking a typed answer. */
  tol: number;
  solution: string[];
}

export interface Lesson {
  id: string;
  title: string;
  level: 'Foundations' | 'Intermediate';
  minutes: number;
  objectives: string[];
  body: (string | { eq: string })[];
  problems: Problem[];
  labs: { label: string; href: string }[];
  further: string[];
}

export const LESSONS: Lesson[] = [
  {
    id: 'crystals',
    title: 'Crystal lattices, Miller indices and diffraction',
    level: 'Foundations',
    minutes: 20,
    objectives: ['Describe a crystal as a lattice plus a basis.', 'Name planes with Miller indices and compute their spacing.', 'Use Bragg’s law to predict a diffraction angle.'],
    body: [
      'A crystal is a pattern that repeats in three dimensions. The repeat is described by three lattice vectors $\\mathbf a, \\mathbf b, \\mathbf c$; every lattice point sits at an integer combination of them. The atoms attached to each lattice point form the basis. Rock salt, for example, is a face-centred cubic lattice with a two-atom basis: one Na and one Cl.',
      'A plane that cuts the axes at $a/h$, $b/k$ and $c/l$ is labelled $(hkl)$. A whole family of parallel planes shares the label, and the distance between neighbours follows from the reciprocal lattice vectors $\\mathbf a^*, \\mathbf b^*, \\mathbf c^*$ (defined by $\\mathbf a\\cdot\\mathbf a^* = 1$ and so on):',
      { eq: 'd_{hkl} = \\frac{1}{\\lVert h\\mathbf a^* + k\\mathbf b^* + l\\mathbf c^*\\rVert}\\quad\\xrightarrow{\\text{cubic}}\\quad d_{hkl} = \\frac{a}{\\sqrt{h^2+k^2+l^2}}' },
      'X-rays scattered from successive planes add up in phase when the extra path, $2d\\sin\\theta$, is a whole number of wavelengths. That is Bragg’s law, and it is why a powder diffraction pattern is a fingerprint of the lattice:',
      { eq: 'n\\lambda = 2 d_{hkl} \\sin\\theta' },
      'Not every $(hkl)$ gives a peak. In a face-centred cubic lattice, waves from the four lattice points cancel unless $h, k, l$ are all even or all odd, so the first peaks are (111), (200) and (220).',
    ],
    problems: [
      { q: 'Silicon is cubic with $a = 5.431$ Å. What is the spacing of the (111) planes, in Å?', answer: 3.1356, unit: 'Å', tol: 0.005, solution: ['$d_{111} = a/\\sqrt{3} = 5.431/1.7321$', '$= 3.136$ Å.'] },
      { q: 'At what angle $2\\theta$ (degrees) does Si (111) diffract Cu Kα radiation, $\\lambda = 1.5406$ Å?', answer: 28.442, unit: '°', tol: 0.003, solution: ['$\\sin\\theta = \\lambda/2d = 1.5406/(2 \\times 3.1356) = 0.24566$', '$\\theta = 14.221°$, so $2\\theta = 28.44°$. Measured patterns show the Si (111) peak at this angle.'] },
      { q: 'What fraction of space is filled by touching spheres in a face-centred cubic arrangement?', answer: 0.74048, unit: '', tol: 0.002, solution: ['Spheres touch along the face diagonal: $4r = a\\sqrt2$.', 'Four spheres per cell: $f = 4\\cdot\\tfrac43\\pi r^3 / a^3 = \\pi/(3\\sqrt2) = 0.7405$.'] },
      { q: 'NaCl has $a = 5.6402$ Å and four formula units per cubic cell. What is its density in g/cm³? (Na 22.990 u, Cl 35.453 u, 1 u/Å³ = 1.66054 g/cm³)', answer: 2.1635, unit: 'g/cm³', tol: 0.005, solution: ['Mass per cell $= 4 \\times 58.443 = 233.77$ u.', 'Volume $= 5.6402^3 = 179.43$ Å³.', '$\\rho = 233.77/179.43 \\times 1.66054 = 2.163$ g/cm³ (handbook value 2.165).'] },
    ],
    labs: [{ label: 'Open NaCl in the structure viewer and show the (111) plane', href: '/explore/?s=cat:nacl' }],
    further: ['Kittel, C. Introduction to Solid State Physics, 8th ed., ch. 1–2. Wiley (2005).', 'Ashcroft, N. W. & Mermin, N. D. Solid State Physics, ch. 4–6. Saunders (1976).'],
  },
  {
    id: 'potentials',
    title: 'Interatomic forces and molecular dynamics',
    level: 'Foundations',
    minutes: 25,
    objectives: ['Read a pair potential: well depth, equilibrium distance, repulsion.', 'Explain how molecular dynamics turns forces into trajectories.', 'Connect kinetic energy to temperature.'],
    body: [
      'Atoms attract at long range (fluctuating dipoles: the van der Waals force) and repel strongly at short range (overlapping electron clouds and the Pauli principle). For noble gases the Lennard-Jones potential captures both:',
      { eq: 'U(r) = 4\\varepsilon\\left[\\left(\\frac{\\sigma}{r}\\right)^{12} - \\left(\\frac{\\sigma}{r}\\right)^{6}\\right],\\qquad r_{\\text{min}} = 2^{1/6}\\sigma,\\quad U(r_{\\text{min}}) = -\\varepsilon' },
      'Molecular dynamics integrates Newton’s equations for every atom. Velocity Verlet is the standard method: half a velocity kick, a full position drift, new forces, another half kick. It is time-reversible and symplectic, so energy does not drift systematically even over millions of steps; the energy error is bounded and scales as $\\Delta t^2$.',
      { eq: '\\mathbf v_{n+\\frac12} = \\mathbf v_n + \\tfrac{\\Delta t}{2m}\\mathbf F_n,\\quad \\mathbf r_{n+1} = \\mathbf r_n + \\Delta t\\,\\mathbf v_{n+\\frac12},\\quad \\mathbf v_{n+1} = \\mathbf v_{n+\\frac12} + \\tfrac{\\Delta t}{2m}\\mathbf F_{n+1}' },
      'Temperature is not put in by hand; it is measured from motion. Each quadratic degree of freedom holds $\\tfrac12 k_B T$ on average (equipartition), so for $N$ atoms with $3N - 3$ free momenta, $T = 2K/[(3N-3)k_B]$.',
      'A crystal started at temperature $T_0$ with zero potential energy above the minimum quickly shares its kinetic energy with the potential, and settles near $T_0/2$: half the energy ends up stored in the springs. You can see this in the MD lab.',
    ],
    problems: [
      { q: 'For argon, $\\sigma = 3.405$ Å. At what separation (Å) is the Lennard-Jones energy lowest?', answer: 3.822, unit: 'Å', tol: 0.003, solution: ['$r_{\\text{min}} = 2^{1/6}\\sigma = 1.12246 \\times 3.405 = 3.822$ Å.'] },
      { q: 'What is the mean kinetic energy of one atom at 300 K, in eV? ($k_B = 8.617\\,333 \\times 10^{-5}$ eV/K)', answer: 0.038778, unit: 'eV', tol: 0.003, solution: ['$\\langle K\\rangle = \\tfrac32 k_B T = 1.5 \\times 8.6173\\times10^{-5} \\times 300 = 0.03878$ eV.'] },
    ],
    labs: [{ label: 'Run the molecular dynamics lab', href: '/simulate/#md' }],
    further: ['Allen, M. P. & Tildesley, D. J. Computer Simulation of Liquids, 2nd ed. Oxford University Press (2017).', 'Frenkel, D. & Smit, B. Understanding Molecular Simulation, 3rd ed. Academic Press (2023).'],
  },
  {
    id: 'eos',
    title: 'Compression and equations of state',
    level: 'Intermediate',
    minutes: 20,
    objectives: ['Define the bulk modulus and its pressure derivative.', 'Use the Murnaghan and Birch–Murnaghan equations.', 'Explain why $B_0$ and $B_0\'$ are correlated in fits.'],
    body: [
      'Squeeze a solid and its volume shrinks; how much depends on its stiffness. The isothermal bulk modulus measures it:',
      { eq: 'B = -V\\left(\\frac{\\partial P}{\\partial V}\\right)_T,\\qquad B_0\' = \\left(\\frac{\\partial B}{\\partial P}\\right)_{P=0}' },
      'If $B$ grows linearly with pressure, $B = B_0 + B_0\' P$, integrating gives the Murnaghan equation. It is simple and accurate for small compressions:',
      { eq: '\\frac{V}{V_0} = \\left(1 + \\frac{B_0\'}{B_0}P\\right)^{-1/B_0\'}' },
      'Birch expanded the energy in Eulerian finite strain $f = \\tfrac12[(V_0/V)^{2/3} - 1]$. To third order this gives the Birch–Murnaghan equation, the standard choice in mineral physics:',
      { eq: 'P = \\tfrac32 B_0\\left[x^{7} - x^{5}\\right]\\left[1 + \\tfrac34(B_0\'-4)(x^2-1)\\right],\\qquad x = (V_0/V)^{1/3}' },
      'Data at moderate pressure can be explained almost equally well by a stiffer solid that stiffens slowly or a softer one that stiffens fast. That trade-off makes $B_0$ and $B_0\'$ strongly anti-correlated in fits (often $r < -0.9$), which is why both uncertainties must be reported together.',
    ],
    problems: [
      { q: 'A solid has $B_0 = 160$ GPa and $B_0\' = 4$. Using the Murnaghan equation, what is $V/V_0$ at 20 GPa?', answer: 0.9036, unit: '', tol: 0.002, solution: ['$1 + B_0\'P/B_0 = 1 + 4 \\times 20/160 = 1.5$.', '$V/V_0 = 1.5^{-1/4} = 0.9036$: about 10% compression.'] },
    ],
    labs: [{ label: 'Fit equations of state to data', href: '/simulate/#eos' }],
    further: ['Angel, R. J. (2000). Equations of state. Rev. Mineral. Geochem. 41, 35. doi:10.2138/rmg.2000.41.2', 'Birch, F. (1947). Finite elastic strain of cubic crystals. Phys. Rev. 71, 809. doi:10.1103/PhysRev.71.809'],
  },
  {
    id: 'quantum',
    title: 'Quantisation: boxes and atoms',
    level: 'Foundations',
    minutes: 25,
    objectives: ['Explain why confinement quantises energy.', 'Compute particle-in-a-box and hydrogen energies.', 'Relate an energy difference to a photon wavelength.'],
    body: [
      'A particle confined to a region can only have wavelengths that fit. In a one-dimensional box of length $L$ with hard walls, the wavefunction must vanish at both ends, so $L$ holds a whole number of half-wavelengths. The allowed energies follow from $E = p^2/2m$ with $p = h/\\lambda$:',
      { eq: '\\psi_n(x) = \\sqrt{\\tfrac{2}{L}}\\sin\\frac{n\\pi x}{L},\\qquad E_n = \\frac{n^2h^2}{8mL^2}' },
      'Smaller boxes mean larger spacings. This is why quantum dots change colour with size.',
      'The hydrogen atom confines its electron with the Coulomb attraction instead of walls. Solving the Schrödinger equation gives energies that depend only on the principal quantum number:',
      { eq: 'E_n = -\\frac{13.606\\ \\text{eV}}{n^2},\\qquad \\lambda = \\frac{hc}{E_{n_2} - E_{n_1}},\\quad hc = 1239.84\\ \\text{eV nm}' },
    ],
    problems: [
      { q: 'An electron is confined to a 1 nm box. What is its ground-state energy in eV?', answer: 0.37603, unit: 'eV', tol: 0.005, solution: ['$E_1 = h^2/(8 m_e L^2) = (6.626\\times10^{-34})^2 / (8 \\times 9.109\\times10^{-31} \\times 10^{-18})$ J', '$= 6.025\\times10^{-20}$ J $= 0.376$ eV.'] },
      { q: 'What wavelength (nm) does hydrogen emit in the $n = 2 \\to 1$ transition (Lyman α), in the infinite-nuclear-mass model?', answer: 121.50, unit: 'nm', tol: 0.002, solution: ['$\\Delta E = 13.6057 \\times (1 - \\tfrac14) = 10.204$ eV.', '$\\lambda = 1239.84/10.204 = 121.50$ nm. Including the finite proton mass gives the measured 121.57 nm.'] },
    ],
    labs: [
      { label: 'Explore hydrogen orbitals', href: '/quantum/#hydrogen' },
      { label: 'Superpose states in a box', href: '/quantum/#wells' },
    ],
    further: ['Griffiths, D. J. & Schroeter, D. F. Introduction to Quantum Mechanics, 3rd ed., ch. 2 and 4. Cambridge University Press (2018).'],
  },
  {
    id: 'bands',
    title: 'From atoms to bands',
    level: 'Intermediate',
    minutes: 25,
    objectives: ['Build a band from overlapping atomic orbitals.', 'Read a band structure: bandwidth, gaps, Fermi velocity.', 'Explain why graphene’s electrons behave as if massless.'],
    body: [
      'Bring $N$ identical atoms into a ring and let an electron hop between neighbours with amplitude $t$. The $N$ atomic levels spread into $N$ states labelled by a wavevector $k$ (Bloch’s theorem). For a chain with spacing $a$:',
      { eq: 'E(k) = \\varepsilon_0 - 2t\\cos(ka),\\qquad -\\frac{\\pi}{a} < k \\le \\frac{\\pi}{a}' },
      'The band is $4t$ wide: stronger overlap, wider band, lighter electrons. With two different atoms per cell, a gap opens at the zone boundary; that is the simplest model of a semiconductor.',
      'In graphene the two carbon sublattices give two bands that touch at the corners (K points) of the hexagonal Brillouin zone. Near K the energy is linear in momentum, like light, with a slope set by the hopping $t \\approx 2.7$ eV and the C–C distance $a = 1.42$ Å:',
      { eq: 'E(\\mathbf q) \\approx \\pm\\hbar v_F |\\mathbf q|,\\qquad v_F = \\frac{3ta}{2\\hbar}' },
    ],
    problems: [
      { q: 'A chain has hopping $t = 1$ eV. How wide (eV) is its band?', answer: 4, unit: 'eV', tol: 0.001, solution: ['$E$ runs from $\\varepsilon_0 - 2t$ at $k = 0$ to $\\varepsilon_0 + 2t$ at $k = \\pi/a$, so the width is $4t = 4$ eV.'] },
      { q: 'Estimate graphene’s Fermi velocity (m/s) with $t = 2.7$ eV and $a = 1.42$ Å ($\\hbar = 6.582\\times10^{-16}$ eV s).', answer: 873730, unit: 'm/s', tol: 0.01, solution: ['$v_F = 3 \\times 2.7 \\times 1.42\\times10^{-10} / (2 \\times 6.582\\times10^{-16})$', '$= 8.7\\times10^{5}$ m/s, about 1/340 of the speed of light. Measurements give about $1\\times10^6$ m/s.'] },
    ],
    labs: [{ label: 'Compute tight-binding bands', href: '/quantum/#bands' }],
    further: ['Castro Neto, A. H. et al. (2009). The electronic properties of graphene. Rev. Mod. Phys. 81, 109. doi:10.1103/RevModPhys.81.109'],
  },
  {
    id: 'diffusion',
    title: 'Diffusion and random walks',
    level: 'Foundations',
    minutes: 15,
    objectives: ['Connect random atomic jumps to a diffusion coefficient.', 'Use the Einstein relation to estimate how far atoms travel.'],
    body: [
      'An atom in a liquid is kicked in random directions by its neighbours. After many independent steps, its displacement is random too, but its mean-square displacement grows steadily with time. In three dimensions:',
      { eq: '\\langle |\\mathbf r(t) - \\mathbf r(0)|^2\\rangle = 6Dt' },
      'For a random walk with steps of length $a$ every $\\tau$, $D = a^2/6\\tau$. Distance grows only as $\\sqrt t$: travelling ten times farther takes a hundred times longer, which is why diffusion is fast across nanometres and slow across centimetres.',
    ],
    problems: [
      { q: 'Water molecules diffuse with $D \\approx 2.3\\times10^{-9}$ m²/s at room temperature. What is the root-mean-square distance travelled in 1 ns, in nm?', answer: 3.715, unit: 'nm', tol: 0.005, solution: ['$\\sqrt{6Dt} = \\sqrt{6 \\times 2.3\\times10^{-9} \\times 10^{-9}}$ m', '$= 3.71\\times10^{-9}$ m $= 3.7$ nm: about a dozen molecular diameters.'] },
    ],
    labs: [
      { label: 'Measure D from the mean-square displacement', href: '/simulate/#md' },
      { label: 'Simulate random walkers in Python', href: '/workbench/' },
    ],
    further: ['Einstein, A. (1905). Über die von der molekularkinetischen Theorie der Wärme geforderte Bewegung von in ruhenden Flüssigkeiten suspendierten Teilchen. Ann. Phys. 322, 549.'],
  },
  {
    id: 'boltzmann',
    title: 'The Boltzmann factor',
    level: 'Foundations',
    minutes: 15,
    objectives: ['Use the Boltzmann factor to compare populations.', 'Estimate how thermally activated processes depend on temperature.'],
    body: [
      'In thermal equilibrium the probability of finding a system in a state of energy $E$ is proportional to $e^{-E/k_BT}$. Two states separated by $\\Delta E$ are therefore populated in the ratio:',
      { eq: '\\frac{N_2}{N_1} = \\frac{g_2}{g_1}\\,e^{-\\Delta E/k_B T},\\qquad k_B T(300\\ \\text{K}) = 25.85\\ \\text{meV}' },
      'Barriers work the same way. The rate of hopping over a barrier $E_a$ is roughly $\\nu e^{-E_a/k_BT}$ (Arrhenius). Because of the exponential, a modest change of temperature changes rates enormously, which is why diffusion in solids, chemical reactions and defect motion are so sensitive to heat.',
    ],
    problems: [
      { q: 'Two non-degenerate levels are 0.1 eV apart. At 300 K, what is the ratio of upper to lower population?', answer: 0.020897, unit: '', tol: 0.01, solution: ['$\\Delta E/k_BT = 0.1/0.025852 = 3.868$.', '$e^{-3.868} = 0.0209$: about 2%.'] },
    ],
    labs: [{ label: 'See temperature measured from kinetic energy in the MD lab', href: '/simulate/#md' }],
    further: ['Schroeder, D. V. An Introduction to Thermal Physics, ch. 6. Addison Wesley Longman (2000).'],
  },
];

export const GLOSSARY: [string, string][] = [
  ['Basis', 'The group of atoms attached to every lattice point. Lattice plus basis gives the crystal.'],
  ['Bloch’s theorem', 'In a periodic potential, electron states can be written as a plane wave times a function with the lattice periodicity, labelled by a wavevector k.'],
  ['Bragg’s law', 'nλ = 2d sin θ: the condition for constructive interference of waves scattered from lattice planes.'],
  ['Brillouin zone', 'The set of distinct wavevectors in a crystal; the unit cell of the reciprocal lattice centred on k = 0.'],
  ['Bulk modulus', 'Resistance to uniform compression, B = −V dP/dV. Units of pressure (GPa).'],
  ['Coordination number', 'The number of nearest neighbours of an atom: 4 in silicon, 6 in rock salt, 8 in CsCl, 12 in close-packed metals.'],
  ['DFT', 'Density functional theory: a quantum-mechanical method that computes energies and structures from the electron density. Its results depend on the approximate exchange–correlation functional used.'],
  ['Diffusion coefficient', 'D in the Einstein relation MSD = 6Dt (3D). Units m²/s.'],
  ['Energy above hull', 'How far (eV/atom) a compound’s computed energy lies above the most stable combination of phases with the same composition. Zero means thermodynamically stable in that calculation.'],
  ['Equation of state', 'A relation between pressure, volume and temperature (or energy and volume) for a material.'],
  ['Equipartition', 'In classical equilibrium, each quadratic degree of freedom holds ½k_BT of energy on average.'],
  ['Hartree', 'Atomic unit of energy, 27.2114 eV; twice the ionisation energy of hydrogen.'],
  ['Lennard-Jones potential', 'A pair potential with r⁻¹² repulsion and r⁻⁶ attraction, a good model for noble gases.'],
  ['Miller indices', 'Three integers (hkl) naming a family of lattice planes, from the reciprocals of their axis intercepts.'],
  ['Minimum image', 'In a periodic simulation, the convention that each pair of particles interacts through its nearest periodic copy.'],
  ['Provenance', 'Where a number comes from: experiment, calculation, simulation, or a teaching example. Every value in MATERIA is labelled with it.'],
  ['Radial distribution function', 'g(r): the density of neighbours at distance r relative to an ideal gas. Peaks reveal shells of neighbours.'],
  ['Reciprocal lattice', 'The lattice of wavevectors G with G·R an integer (times 2π) for every lattice vector R; diffraction peaks sit on it.'],
  ['Symplectic integrator', 'A time-stepping method that preserves the geometry of Hamiltonian motion, so energy errors stay bounded over long runs.'],
  ['Tight binding', 'A model of electrons hopping between atomic orbitals on neighbouring sites, giving bands from overlap.'],
  ['Tunnelling', 'Quantum passage through a barrier higher than the particle’s energy, with probability falling exponentially with barrier width.'],
];
