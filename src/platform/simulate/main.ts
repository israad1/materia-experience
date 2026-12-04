import { h } from '../dom';
import { hero, mountShell, section } from '../shell';
import { eosLab } from './eosLab';
import { mdLab } from './mdLab';

const main = mountShell('simulate');
main.append(
  hero(
    'Simulate',
    'Computational laboratories',
    'Real numerical models running in your browser. Every lab states its equations, units, assumptions, numerical method and limits, and every result can be exported.',
  ),
);
const index = h(
  'ul',
  { class: 'p-index', 'aria-label': 'Laboratories' },
  h('li', {}, h('a', { href: '#md' }, h('strong', {}, 'Molecular dynamics'), h('span', {}, 'Lennard-Jones fluid with velocity Verlet, g(r), MSD and diffusion.'))),
  h('li', {}, h('a', { href: '#eos' }, h('strong', {}, 'Equations of state'), h('span', {}, 'Fit Birch–Murnaghan, Vinet and Murnaghan to P–V or E–V data, with uncertainties.'))),
  h('li', {}, h('a', { href: '/quantum/' }, h('strong', {}, 'Quantum mechanics'), h('span', {}, 'Orbitals, wave packets, tunnelling and bands.'))),
);
const idx = section('labs', '00', 'Laboratories');
idx.append(index);
const md = section('md', '01', 'Molecular dynamics', 'A Lennard-Jones fluid in a periodic box. Choose a density and temperature, run it, and watch structure (g(r)), transport (MSD and diffusion) and energy conservation emerge from Newton’s equations.');
const eos = section('eos', '02', 'Equation-of-state fitting', 'How does volume shrink under pressure? Fit the three standard equations of state to pressure–volume or energy–volume data, compare them, and see how well the data constrain each parameter.');
main.append(idx, md, eos);
mdLab(md);
eosLab(eos);
