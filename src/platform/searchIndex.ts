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
  { title: 'Scientific validation', section: 'MATERIA', url: '/validation/', summary: 'What is tested, against which references, and with which tolerances', keywords: 'tests accuracy reference tolerance limitations provenance' },
];
