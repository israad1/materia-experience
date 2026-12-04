import { h } from '../dom';
import { hero, mountShell, section } from '../shell';
import { bandsLab } from './bands';
import { blochLab } from './bloch';
import { hydrogenLab } from './hydrogen';
import { packetLab } from './packet';
import { slitLab } from './slit';
import { wellsLab } from './wells';

const main = mountShell('quantum');
main.append(
  hero(
    'Quantum',
    'Interactive quantum mechanics',
    'Wavefunctions computed exactly where the mathematics allows, and numerically where it does not. Colour shows phase, height shows probability density. Nothing here is a classical orbit.',
  ),
);
const labs: [string, string, string, string, (el: HTMLElement) => void][] = [
  ['hydrogen', 'Hydrogenic orbitals', 'Exact one-electron wavefunctions, their nodes and radial distributions.', 'The hydrogen atom is one of the few real systems the Schrödinger equation solves exactly. Choose n, l and m and look at ψ on a plane.', hydrogenLab],
  ['wells', 'Particle in a box and the harmonic oscillator', 'Eigenstates and superpositions evolving in time.', 'Stationary states, energy quantisation and the beating of superpositions, all from analytic solutions.', wellsLab],
  ['tunnelling', 'Wave packets and tunnelling', 'Crank–Nicolson solution of the time-dependent equation.', 'Send a wave packet at a barrier and watch part of it pass through, then compare with the analytic transmission coefficient.', packetLab],
  ['double-slit', 'Double-slit interference', 'Single particles, one at a time, building a pattern.', 'Matter waves interfere. Each detection is random; the fringes are a statistical pattern set by the de Broglie wavelength.', slitLab],
  ['bands', 'Tight-binding bands', 'How orbitals on a lattice become energy bands and gaps.', 'From one atom to a crystal: overlapping orbitals spread into bands, and a two-atom basis opens a gap.', bandsLab],
  ['spin', 'Bloch sphere and spin', 'Qubit states, gates, precession and the Born rule.', 'Every state of a spin ½ is a point on a sphere. Gates rotate it, a field makes it precess, and a measurement returns only up or down.', blochLab],
];
const idx = section('experiments', '00', 'Experiments');
idx.append(h('ul', { class: 'p-index' }, ...labs.map(([id, title, sub]) => h('li', {}, h('a', { href: `#${id}` }, h('strong', {}, title), h('span', {}, sub))))));
main.append(idx);
labs.forEach(([id, title, , intro, build], i) => {
  const s = section(id, String(i + 1).padStart(2, '0'), title, intro);
  main.append(s);
  build(s);
});
