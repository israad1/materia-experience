/** Static site-wide search index. Each page registers its labs, lessons and entries here. */
export interface SearchEntry {
  title: string;
  section: string;
  url: string;
  summary?: string;
  keywords?: string;
}

export const SEARCH_INDEX: SearchEntry[] = [
  { title: 'The experience', section: 'MATERIA', url: '/', summary: 'Cinematic scroll through six states of matter', keywords: 'home genesis crystallization dissolution liquid laboratory singularity study mode' },
  { title: 'Molecular dynamics', section: 'Simulate', url: '/simulate/#md', summary: 'Lennard-Jones fluid, velocity Verlet, RDF, MSD, diffusion', keywords: 'md lennard jones verlet nve nvt langevin thermostat radial distribution function mean square displacement diffusion coefficient pressure virial temperature argon periodic boundary minimum image' },
  { title: 'Equation-of-state fitting', section: 'Simulate', url: '/simulate/#eos', summary: 'Birch–Murnaghan, Vinet and Murnaghan fits with uncertainties', keywords: 'eos bulk modulus birch murnaghan vinet pressure volume energy fitting levenberg marquardt covariance compressibility' },
  { title: 'Hydrogenic orbitals', section: 'Quantum', url: '/quantum/#hydrogen', summary: 'Exact wavefunctions, nodes, radial distributions', keywords: 'hydrogen atom orbital s p d f quantum numbers laguerre spherical harmonics bohr radius energy levels nodes' },
  { title: 'Particle in a box and harmonic oscillator', section: 'Quantum', url: '/quantum/#wells', summary: 'Eigenstates and superpositions in time', keywords: 'infinite square well quantisation superposition hermite zero point energy stationary state' },
  { title: 'Wave packets and tunnelling', section: 'Quantum', url: '/quantum/#tunnelling', summary: 'Crank–Nicolson time evolution, transmission coefficient', keywords: 'tunneling tunnelling barrier transmission wave packet schrodinger time dependent crank nicolson' },
  { title: 'Double-slit interference', section: 'Quantum', url: '/quantum/#double-slit', summary: 'de Broglie waves, single detections, which-path', keywords: 'double slit interference diffraction de broglie electron c60 decoherence' },
  { title: 'Tight-binding bands', section: 'Quantum', url: '/quantum/#bands', summary: 'Chain, diatomic chain and graphene band structures', keywords: 'band structure tight binding graphene dirac brillouin zone gap hopping bloch theorem ssh' },
  { title: 'Bloch sphere and spin', section: 'Quantum', url: '/quantum/#spin', summary: 'Qubit states, gates, precession, measurement', keywords: 'qubit spin bloch sphere pauli hadamard gate larmor precession born rule measurement' },
  { title: 'Structure viewer', section: 'Explore', url: '/explore/', summary: 'Crystals and molecules in 3D with measurements and Miller planes', keywords: 'crystal structure unit cell lattice cif xyz pdb sdf upload viewer bonds coordination polyhedra miller plane d spacing bragg supercell density' },
  { title: 'Materials Project search', section: 'Explore', url: '/explore/#viewer', summary: 'DFT structures and stability via OPTIMADE', keywords: 'materials project optimade dft energy above hull formation energy mp id' },
  { title: 'PubChem and Protein Data Bank', section: 'Explore', url: '/explore/#viewer', summary: 'Molecules and proteins by name or ID', keywords: 'pubchem molecule compound conformer protein pdb rcsb cod crystallography open database' },
  { title: 'Compare structures', section: 'Explore', url: '/explore/#compare', summary: 'Side-by-side density, volume and coordination', keywords: 'compare comparison experimental vs dft' },
  { title: 'Literature search', section: 'Research', url: '/research/#search', summary: 'OpenAlex and arXiv, live', keywords: 'papers literature search openalex arxiv preprint citations journal articles' },
  { title: 'DOI lookup and reading list', section: 'Research', url: '/research/#saved', summary: 'Crossref lookup, bookmarks, BibTeX export', keywords: 'doi crossref bookmark bibtex reference manager citation export reading list' },
  { title: 'Papers behind the labs', section: 'Research', url: '/research/#papers', summary: 'Primary sources each lab implements', keywords: 'verlet vinet birch murnaghan crank nicolson wallace graphene ssh references sources' },
  { title: 'Python workbench', section: 'Workbench', url: '/workbench/', summary: 'numpy, scipy, pandas, matplotlib in the browser', keywords: 'python pyodide notebook code numpy scipy pandas matplotlib scikit learn csv analysis script debye random walk machine learning' },
  { title: 'Crystal lattices, Miller indices and diffraction', section: 'Academy', url: '/academy/#crystals', summary: 'Lesson with worked problems', keywords: 'lattice basis miller bragg diffraction fcc packing density xrd' },
  { title: 'Interatomic forces and molecular dynamics', section: 'Academy', url: '/academy/#potentials', summary: 'Lesson with worked problems', keywords: 'lennard jones potential verlet equipartition temperature kinetic energy' },
  { title: 'Compression and equations of state', section: 'Academy', url: '/academy/#eos', summary: 'Lesson with worked problems', keywords: 'bulk modulus murnaghan birch compression pressure' },
  { title: 'Quantisation: boxes and atoms', section: 'Academy', url: '/academy/#quantum', summary: 'Lesson with worked problems', keywords: 'particle in a box hydrogen energy levels lyman photon wavelength quantum dot' },
  { title: 'From atoms to bands', section: 'Academy', url: '/academy/#bands', summary: 'Lesson with worked problems', keywords: 'band structure tight binding graphene fermi velocity dirac bloch' },
  { title: 'Diffusion and random walks', section: 'Academy', url: '/academy/#diffusion', summary: 'Lesson with worked problems', keywords: 'einstein relation msd random walk diffusion coefficient' },
  { title: 'The Boltzmann factor', section: 'Academy', url: '/academy/#boltzmann', summary: 'Lesson with worked problems', keywords: 'boltzmann population arrhenius activation thermal kT' },
  { title: 'Glossary', section: 'Academy', url: '/academy/#glossary', summary: 'Definitions of key terms', keywords: 'glossary definitions terms dictionary' },
  { title: 'Scientific validation', section: 'MATERIA', url: '/validation/', summary: 'What is tested, against which references, and with which tolerances', keywords: 'tests accuracy reference tolerance limitations provenance' },
];
