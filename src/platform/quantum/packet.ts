/** Wave packets and tunnelling: Crank–Nicolson solution of the 1D time-dependent Schrödinger equation. */
import { Wave1D, packetTransmission, potential, type PotentialKind, type PotentialSpec } from '../../sci/quantum';
import { download, fmt, h, notes, prov, readouts, segmented, slider, toCSV } from '../dom';
import { PhasePlot } from './phasePlot';

export function packetLab(root: HTMLElement): void {
  const spec: PotentialSpec = { kind: 'barrier', V0: 1, width: 1.5 };
  let k0 = 1.2, sigma = 4, wave: Wave1D | null = null;
  let running = false;
  const plot = new PhasePlot('Wave packet |ψ(x, t)|², coloured by phase', { xLabel: 'Position x (a₀)', height: 300 });
  const ro = readouts([
    ['t', 'Time t'],
    ['norm', 'Norm ∫|ψ|²dx'],
    ['E', '⟨E⟩'],
    ['T', 'Transmitted (x > barrier)'],
    ['Ta', 'Analytic prediction'],
  ]);
  const kindSeg = segmented<PotentialKind>(
    'Potential',
    [['barrier', 'Barrier'], ['double', 'Double barrier'], ['step', 'Step'], ['well', 'Well'], ['free', 'Free'], ['harmonic', 'Harmonic']],
    spec.kind,
    (v) => ((spec.kind = v), init()),
  );
  const v0 = slider({ id: 'pk-v0', label: 'Height V₀', min: 0, max: 3, step: 0.05, value: spec.V0, format: (v) => `${v.toFixed(2)} Eₕ`, onInput: (v) => ((spec.V0 = v), init()) });
  const wid = slider({ id: 'pk-w', label: 'Width a', min: 0.25, max: 6, step: 0.25, value: spec.width, format: (v) => `${v.toFixed(2)} a₀`, onInput: (v) => ((spec.width = v), init()) });
  const kS = slider({ id: 'pk-k', label: 'Momentum k₀', min: 0.3, max: 3, step: 0.05, value: k0, format: (v) => `${v.toFixed(2)} ħ/a₀  (E ≈ ${((v * v) / 2).toFixed(2)} Eₕ)`, onInput: (v) => ((k0 = v), init()) });
  const sS = slider({ id: 'pk-s', label: 'Width σ', min: 1, max: 12, step: 0.5, value: sigma, format: (v) => `${v.toFixed(1)} a₀`, hint: 'A wider packet has a sharper momentum, so it behaves more like a plane wave.', onInput: (v) => ((sigma = v), init()) });
  const run = h('button', { class: 'btn btn--primary', type: 'button' }, 'Run');
  const resetB = h('button', { class: 'btn', type: 'button' }, 'Reset');
  const parts = h('input', { type: 'checkbox' }) as HTMLInputElement;
  plot.showParts = false;
  const carrier = h('input', { type: 'checkbox', checked: true }) as HTMLInputElement;
  carrier.addEventListener('change', () => show());
  parts.addEventListener('change', () => ((plot.showParts = parts.checked), show()));

  const init = () => {
    wave = new Wave1D(4000, -150, 150, 0.025, (x) => potential(spec, x));
    wave.setGaussian(-45, sigma, k0);
    show();
  };
  const rightEdge = () => (spec.kind === 'double' ? 5 * spec.width : spec.kind === 'step' ? 0 : spec.width);
  const show = () => {
    if (!wave) return;
    const meanE = wave.energy();
    // Optionally remove the carrier e^{ik₀x} so colour shows the slowly varying envelope phase.
    let re: ArrayLike<number> = wave.re, im: ArrayLike<number> = wave.im;
    if (carrier.checked) {
      const r2 = new Float64Array(wave.n), i2 = new Float64Array(wave.n);
      for (let i = 0; i < wave.n; i++) {
        const c = Math.cos(k0 * wave.x[i]), s = Math.sin(k0 * wave.x[i]);
        r2[i] = wave.re[i] * c + wave.im[i] * s;
        i2[i] = wave.im[i] * c - wave.re[i] * s;
      }
      re = r2;
      im = i2;
    }
    plot.set({ x: wave.x, re, im, V: wave.V, E: meanE, marks: spec.kind === 'free' || spec.kind === 'harmonic' ? [] : [0, rightEdge()] });
    ro.set('t', `${fmt(wave.t, 4)} ħ/Eₕ`);
    ro.set('norm', fmt(wave.norm(), 10));
    ro.set('E', `${fmt(meanE, 4)} Eₕ`);
    const scatter = spec.kind === 'barrier' || spec.kind === 'double' || spec.kind === 'step' || spec.kind === 'well';
    ro.set('T', scatter ? fmt(wave.probabilityBeyond(rightEdge()), 4) : 'not applicable');
    ro.set('Ta', spec.kind === 'barrier' ? `${fmt(packetTransmission(k0, sigma, spec.V0, spec.width), 4)} (after scattering)` : 'single barrier only');
  };
  const loop = () => {
    if (!running || !wave) return;
    for (let i = 0; i < 12; i++) wave.step();
    show();
    // Stop before the fastest part of the packet reaches the hard wall and reflects back.
    if (wave.t > Math.min(600, 170 / (k0 + 2 / sigma))) {
      running = false;
      run.textContent = 'Run';
    }
    requestAnimationFrame(loop);
  };
  run.addEventListener('click', () => {
    running = !running;
    run.textContent = running ? 'Pause' : 'Run';
    if (running) requestAnimationFrame(loop);
  });
  resetB.addEventListener('click', init);
  const exportB = h('button', { class: 'btn', type: 'button' }, 'Export ψ (CSV)');
  exportB.addEventListener('click', () => wave && download('materia-wavepacket.csv', toCSV(['x', 'Re', 'Im', 'density', 'V'], Array.from(wave.x, (x, i) => [x, wave!.re[i], wave!.im[i], wave!.re[i] ** 2 + wave!.im[i] ** 2, wave!.V[i]])), 'text/csv'));

  root.append(
    h(
      'div',
      { class: 'lab' },
      h('div', { class: 'lab__controls' }, h('div', { class: 'btns' }, run, resetB), kindSeg.el, v0.el, wid.el, kS.el, sS.el, h('label', { class: 'check' }, carrier, 'Phase relative to the carrier e^{ik₀x}'), h('label', { class: 'check' }, parts, 'Show Re ψ and Im ψ'), h('p', { class: 'ctl__hint' }, 'With the carrier removed, colour shows how the phase varies across the envelope (dispersion makes it chirp). The reflected part travels the other way, so its phase still winds. Turn this off to see the full phase, which winds once per wavelength.'), exportB),
      h('div', { class: 'lab__stage' }, h('div', { class: 'btns' }, prov('simulation', 'Numerical solution of the time-dependent Schrödinger equation')), plot.el, ro.el),
    ),
    notes({
      equations: [
        'i\\hbar\\,\\partial_t\\psi = -\\frac{\\hbar^2}{2m}\\partial_x^2\\psi + V(x)\\psi',
        '\\left(1+\\tfrac{i\\Delta t}{2\\hbar}\\hat H\\right)\\psi^{n+1} = \\left(1-\\tfrac{i\\Delta t}{2\\hbar}\\hat H\\right)\\psi^{n}',
        'T(E) = \\left[1+\\frac{V_0^2\\sinh^2(\\kappa a)}{4E(V_0-E)}\\right]^{-1},\\quad \\kappa = \\sqrt{2m(V_0-E)}/\\hbar',
      ],
      variables: [
        ['\\psi(x,0)', 'Gaussian packet $\\propto e^{-(x-x_0)^2/4\\sigma^2}e^{ik_0x}$ starting at $x_0 = -45\\,a_0$.'],
        ['V_0,\\ a', 'Barrier height (hartree) and width (bohr). An electron is assumed ($m = m_e$).'],
        ['T', 'Probability found beyond the barrier once the packet has scattered.'],
      ],
      assumptions: ['One particle in one dimension, electron mass, atomic units.', 'Hard walls at x = ±150 a₀ (ψ = 0); run time is limited so reflections from them do not reach the region of interest.'],
      method: [
        'Crank–Nicolson: implicit, unitary and second order in Δt; the tridiagonal system is solved with the Thomas algorithm.',
        'Grid: 4000 points, Δx = 0.075 a₀; Δt = 0.025 ħ/Eₕ.',
        'Tested: the norm is conserved to 10 digits, a free packet spreads as $\\sigma_0\\sqrt{1+(t/2\\sigma_0^2)^2}$, and barrier transmission agrees with the analytic result to within 0.01.',
      ],
      limitations: [
        'Finite differences slow short waves slightly (group velocity sin(kΔx)/Δx instead of k): about 0.2% at k₀ = 1.',
        'The analytic T(E) is for plane waves; a packet contains a spread of energies, so it is averaged over the packet’s momentum distribution.',
        'Real tunnelling junctions have smooth, three-dimensional barriers and many electrons.',
      ],
      references: [
        { text: 'Crank, J. & Nicolson, P. (1947). A practical method for numerical evaluation of solutions of partial differential equations of the heat-conduction type. Proc. Camb. Phil. Soc. 43, 50.', doi: '10.1017/S0305004100023197' },
        { text: 'Goldberg, A., Schey, H. M. & Schwartz, J. L. (1967). Computer-generated motion pictures of one-dimensional quantum-mechanical transmission and reflection phenomena. Am. J. Phys. 35, 177.', doi: '10.1119/1.1973991' },
      ],
    }),
  );
  init();
}
