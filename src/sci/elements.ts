/**
 * Element data for structure handling.
 *  mass: standard atomic weight (IUPAC, conventional/abridged values), u
 *  rcov: single-bond covalent radius, Å (Cordero et al. 2008, Dalton Trans. 2832, doi:10.1039/b801115j;
 *        sp³ C, low-spin values where two are given)
 *  color: Jmol-style CPK colour, for display only
 */
export interface Element {
  Z: number;
  symbol: string;
  name: string;
  mass: number;
  rcov: number;
  color: string;
}

// Z, symbol, name, mass, rcov, colour
const RAW: [number, string, string, number, number, string][] = [
  [1, 'H', 'Hydrogen', 1.008, 0.31, '#ffffff'],
  [2, 'He', 'Helium', 4.0026, 0.28, '#d9ffff'],
  [3, 'Li', 'Lithium', 6.94, 1.28, '#cc80ff'],
  [4, 'Be', 'Beryllium', 9.0122, 0.96, '#c2ff00'],
  [5, 'B', 'Boron', 10.81, 0.84, '#ffb5b5'],
  [6, 'C', 'Carbon', 12.011, 0.76, '#909090'],
  [7, 'N', 'Nitrogen', 14.007, 0.71, '#3050f8'],
  [8, 'O', 'Oxygen', 15.999, 0.66, '#ff0d0d'],
  [9, 'F', 'Fluorine', 18.998, 0.57, '#90e050'],
  [10, 'Ne', 'Neon', 20.180, 0.58, '#b3e3f5'],
  [11, 'Na', 'Sodium', 22.990, 1.66, '#ab5cf2'],
  [12, 'Mg', 'Magnesium', 24.305, 1.41, '#8aff00'],
  [13, 'Al', 'Aluminium', 26.982, 1.21, '#bfa6a6'],
  [14, 'Si', 'Silicon', 28.085, 1.11, '#f0c8a0'],
  [15, 'P', 'Phosphorus', 30.974, 1.07, '#ff8000'],
  [16, 'S', 'Sulfur', 32.06, 1.05, '#ffff30'],
  [17, 'Cl', 'Chlorine', 35.45, 1.02, '#1ff01f'],
  [18, 'Ar', 'Argon', 39.948, 1.06, '#80d1e3'],
  [19, 'K', 'Potassium', 39.098, 2.03, '#8f40d4'],
  [20, 'Ca', 'Calcium', 40.078, 1.76, '#3dff00'],
  [21, 'Sc', 'Scandium', 44.956, 1.70, '#e6e6e6'],
  [22, 'Ti', 'Titanium', 47.867, 1.60, '#bfc2c7'],
  [23, 'V', 'Vanadium', 50.942, 1.53, '#a6a6ab'],
  [24, 'Cr', 'Chromium', 51.996, 1.39, '#8a99c7'],
  [25, 'Mn', 'Manganese', 54.938, 1.39, '#9c7ac7'],
  [26, 'Fe', 'Iron', 55.845, 1.32, '#e06633'],
  [27, 'Co', 'Cobalt', 58.933, 1.26, '#f090a0'],
  [28, 'Ni', 'Nickel', 58.693, 1.24, '#50d050'],
  [29, 'Cu', 'Copper', 63.546, 1.32, '#c88033'],
  [30, 'Zn', 'Zinc', 65.38, 1.22, '#7d80b0'],
  [31, 'Ga', 'Gallium', 69.723, 1.22, '#c28f8f'],
  [32, 'Ge', 'Germanium', 72.630, 1.20, '#668f8f'],
  [33, 'As', 'Arsenic', 74.922, 1.19, '#bd80e3'],
  [34, 'Se', 'Selenium', 78.971, 1.20, '#ffa100'],
  [35, 'Br', 'Bromine', 79.904, 1.20, '#a62929'],
  [36, 'Kr', 'Krypton', 83.798, 1.16, '#5cb8d1'],
  [37, 'Rb', 'Rubidium', 85.468, 2.20, '#702eb0'],
  [38, 'Sr', 'Strontium', 87.62, 1.95, '#00ff00'],
  [39, 'Y', 'Yttrium', 88.906, 1.90, '#94ffff'],
  [40, 'Zr', 'Zirconium', 91.224, 1.75, '#94e0e0'],
  [41, 'Nb', 'Niobium', 92.906, 1.64, '#73c2c9'],
  [42, 'Mo', 'Molybdenum', 95.95, 1.54, '#54b5b5'],
  [43, 'Tc', 'Technetium', 98, 1.47, '#3b9e9e'],
  [44, 'Ru', 'Ruthenium', 101.07, 1.46, '#248f8f'],
  [45, 'Rh', 'Rhodium', 102.91, 1.42, '#0a7d8c'],
  [46, 'Pd', 'Palladium', 106.42, 1.39, '#006985'],
  [47, 'Ag', 'Silver', 107.87, 1.45, '#c0c0c0'],
  [48, 'Cd', 'Cadmium', 112.41, 1.44, '#ffd98f'],
  [49, 'In', 'Indium', 114.82, 1.42, '#a67573'],
  [50, 'Sn', 'Tin', 118.71, 1.39, '#668080'],
  [51, 'Sb', 'Antimony', 121.76, 1.39, '#9e63b5'],
  [52, 'Te', 'Tellurium', 127.60, 1.38, '#d47a00'],
  [53, 'I', 'Iodine', 126.90, 1.39, '#940094'],
  [54, 'Xe', 'Xenon', 131.29, 1.40, '#429eb0'],
  [55, 'Cs', 'Caesium', 132.91, 2.44, '#57178f'],
  [56, 'Ba', 'Barium', 137.33, 2.15, '#00c900'],
  [57, 'La', 'Lanthanum', 138.91, 2.07, '#70d4ff'],
  [58, 'Ce', 'Cerium', 140.12, 2.04, '#ffffc7'],
  [59, 'Pr', 'Praseodymium', 140.91, 2.03, '#d9ffc7'],
  [60, 'Nd', 'Neodymium', 144.24, 2.01, '#c7ffc7'],
  [62, 'Sm', 'Samarium', 150.36, 1.98, '#8fffc7'],
  [63, 'Eu', 'Europium', 151.96, 1.98, '#61ffc7'],
  [64, 'Gd', 'Gadolinium', 157.25, 1.96, '#45ffc7'],
  [66, 'Dy', 'Dysprosium', 162.50, 1.92, '#1fffc7'],
  [68, 'Er', 'Erbium', 167.26, 1.89, '#00e675'],
  [70, 'Yb', 'Ytterbium', 173.05, 1.87, '#00bf38'],
  [71, 'Lu', 'Lutetium', 174.97, 1.87, '#00ab24'],
  [72, 'Hf', 'Hafnium', 178.49, 1.75, '#4dc2ff'],
  [73, 'Ta', 'Tantalum', 180.95, 1.70, '#4da6ff'],
  [74, 'W', 'Tungsten', 183.84, 1.62, '#2194d6'],
  [75, 'Re', 'Rhenium', 186.21, 1.51, '#267dab'],
  [76, 'Os', 'Osmium', 190.23, 1.44, '#266696'],
  [77, 'Ir', 'Iridium', 192.22, 1.41, '#175487'],
  [78, 'Pt', 'Platinum', 195.08, 1.36, '#d0d0e0'],
  [79, 'Au', 'Gold', 196.97, 1.36, '#ffd123'],
  [80, 'Hg', 'Mercury', 200.59, 1.32, '#b8b8d0'],
  [81, 'Tl', 'Thallium', 204.38, 1.45, '#a6544d'],
  [82, 'Pb', 'Lead', 207.2, 1.46, '#575961'],
  [83, 'Bi', 'Bismuth', 208.98, 1.48, '#9e4fb5'],
  [90, 'Th', 'Thorium', 232.04, 2.06, '#00baff'],
  [92, 'U', 'Uranium', 238.03, 1.96, '#008fff'],
];

export const ELEMENTS: Record<string, Element> = Object.fromEntries(RAW.map(([Z, symbol, name, mass, rcov, color]) => [symbol, { Z, symbol, name, mass, rcov, color }]));

const UNKNOWN: Element = { Z: 0, symbol: 'X', name: 'Unknown', mass: NaN, rcov: 1.5, color: '#ff1493' };

/** Normalise "FE", "fe", "Fe2+", "O1", "Fe_a" style labels to an element symbol. */
export function symbolOf(label: string): string {
  const m = /^([A-Za-z]{1,2})/.exec(label.trim());
  if (!m) return 'X';
  const two = m[1][0].toUpperCase() + (m[1][1] ?? '').toLowerCase();
  if (two.length === 2 && ELEMENTS[two]) return two;
  const one = m[1][0].toUpperCase();
  return ELEMENTS[one] ? one : two in ELEMENTS ? two : 'X';
}

export const element = (symbol: string): Element => ELEMENTS[symbol] ?? UNKNOWN;
