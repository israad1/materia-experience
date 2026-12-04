/** Equation-of-state fitting laboratory. */
import { EOS_NAMES, energy, fitEos, parseXY, pressure, type DataKind, type EosFit, type EosKind } from '../../sci/eos';
import { gaussian, rng } from '../../sci/rng';
import { download, fmt, h, notes, prov, segmented, toCSV } from '../dom';
import { Plot } from '../plot';

export interface Dataset {
  name: string;
  V: number[];
  Y: number[];
}

/** Split text into named datasets. Lines starting with "##" begin a new dataset. */
export function parseDatasets(text: string): { sets: Dataset[]; skipped: number } {
  const sets: Dataset[] = [];
  let skipped = 0;
  const blocks = text.split(/^##\s*/m);
  blocks.forEach((b, i) => {
    if (!b.trim()) return;
    const hasName = i > 0 || text.trimStart().startsWith('##');
    const nl = b.indexOf('\n');
    const name = hasName ? (nl < 0 ? b : b.slice(0, nl)).trim() || `Dataset ${sets.length + 1}` : `Dataset ${sets.length + 1}`;
    const body = hasName ? (nl < 0 ? '' : b.slice(nl + 1)) : b;
    const r = parseXY(body);
    skipped += r.skipped;
    if (r.x.length) sets.push({ name, V: r.x, Y: r.y });
  });
  return { sets, skipped };
}

/** Synthetic teaching data: generated from stated parameters plus seeded Gaussian noise. */
export function syntheticPV(): string {
  const g = gaussian(rng(2026));
  const make = (name: string, V0: number, B0: number, B1: number, noise: number, n: number, minRatio: number) => {
    const lines = [`## ${name}`, '# V (Å³)  P (GPa)'];
    for (let i = 0; i < n; i++) {
      const V = V0 * (1 - ((1 - minRatio) * i) / (n - 1));
      lines.push(`${V.toFixed(4)}  ${(pressure('vinet', V, V0, B0, B1) + noise * g()).toFixed(3)}`);
    }
    return lines.join('\n');
  };
  return [
    '# SYNTHETIC TEACHING DATA. Not measurements of any real material.',
    '# Set A: Vinet, V0 = 74.7 Å³, B0 = 160 GPa, B0′ = 4.0, noise σ = 0.6 GPa, seed 2026.',
    '# Set B: Vinet, V0 = 74.7 Å³, B0 = 160 GPa, B0′ = 4.8, noise σ = 0.6 GPa.',
    make('Set A (B0′ = 4.0)', 74.7, 160, 4.0, 0.6, 16, 0.78),
    make('Set B (B0′ = 4.8)', 74.7, 160, 4.8, 0.6, 16, 0.78),
  ].join('\n');
}

export function syntheticEV(): string {
  const g = gaussian(rng(7));
  const lines = ['# SYNTHETIC TEACHING DATA. Generated from BM3 with E0 = −5.40 eV, V0 = 16.4 Å³, B0 = 95 GPa, B0′ = 4.3,', '# plus Gaussian noise σ = 0.5 meV (seed 7). Not a DFT calculation.', '## Synthetic E–V', '# V (Å³/atom)  E (eV/atom)'];
  for (let i = 0; i < 13; i++) {
    const V = 16.4 * (0.88 + 0.02 * i);
    lines.push(`${V.toFixed(4)}  ${(energy('bm3', V, -5.4, 16.4, 95, 4.3) + 0.0005 * g()).toFixed(6)}`);
  }
  return lines.join('\n');
}

const MAX_BYTES = 512 * 1024;

export function eosLab(root: HTMLElement): void {
  let kind: DataKind = 'pv';
  const chosen = new Set<EosKind>(['bm3', 'vinet', 'murnaghan']);
  const text = h('textarea', { class: 'field', id: 'eos-data', spellcheck: 'false', rows: 14, 'aria-describedby': 'eos-data-hint' }) as HTMLTextAreaElement;
  text.value = syntheticPV();
  const file = h('input', { type: 'file', id: 'eos-file', accept: '.csv,.tsv,.txt,.dat', class: 'sr-only' }) as HTMLInputElement;
  const status = h('p', { class: 'status', role: 'status' });
  const dataKind = segmented<DataKind>('Data', [['pv', 'P–V (GPa, Å³)'], ['ev', 'E–V (eV, Å³)']], kind, (v) => {
    kind = v;
    text.value = v === 'pv' ? syntheticPV() : syntheticEV();
    run();
  });
  const forms = h(
    'fieldset',
    { class: 'seg' },
    h('legend', {}, 'Equations of state'),
    ...(Object.keys(EOS_NAMES) as EosKind[]).map((k) => {
      const i = h('input', { type: 'checkbox', value: k, checked: true }) as HTMLInputElement;
      i.addEventListener('change', () => {
        if (i.checked) chosen.add(k);
        else chosen.delete(k);
        run();
      });
      return h('label', {}, i, EOS_NAMES[k]);
    }),
  );

  const plotFit = new Plot({ title: 'Data and fitted curves', xLabel: 'Volume (Å³)', yLabel: 'Pressure (GPa)' });
  const plotRes = new Plot({ title: 'Residuals (data − fit)', xLabel: 'Volume (Å³)', yLabel: 'Residual (GPa)', yRef: 0 });
  const results = h('div', { class: 'table-wrap' });
  const corr = h('div');
  let fits: { set: Dataset; fit: EosFit }[] = [];

  const run = () => {
    const { sets, skipped } = parseDatasets(text.value);
    fits = [];
    const problems: string[] = [];
    for (const set of sets) {
      if (set.V.some((v) => !(v > 0))) {
        problems.push(`${set.name}: volumes must be positive.`);
        continue;
      }
      const need = kind === 'ev' ? 5 : 4;
      if (set.V.length < need) {
        problems.push(`${set.name}: needs at least ${need} points (has ${set.V.length}).`);
        continue;
      }
      for (const k of chosen) {
        try {
          fits.push({ set, fit: fitEos(k, kind, set.V, set.Y) });
        } catch {
          problems.push(`${set.name}, ${EOS_NAMES[k]}: the fit failed.`);
        }
      }
    }
    status.dataset.tone = problems.length ? 'error' : '';
    status.textContent = [`${sets.length} dataset${sets.length === 1 ? '' : 's'}, ${sets.reduce((a, s) => a + s.V.length, 0)} points.`, skipped ? `${skipped} non-numeric line${skipped === 1 ? '' : 's'} ignored.` : '', ...problems].filter(Boolean).join(' ');

    const yl = kind === 'pv' ? 'Pressure (GPa)' : 'Energy (eV)';
    plotFit.setOptions({ yLabel: yl });
    plotRes.setOptions({ yLabel: kind === 'pv' ? 'Residual (GPa)' : 'Residual (eV)' });
    // Colour identifies the dataset; line style identifies the equation of state.
    const COL = ['#338ced', '#00a888', '#d28e05', '#9887ef', '#e0607e'];
    const DASH: Record<EosKind, number[] | undefined> = { bm3: undefined, vinet: [7, 4], murnaghan: [2, 3] };
    const colOf = (s: Dataset) => COL[sets.indexOf(s) % COL.length];
    const series = sets.map((s) => ({ name: `${s.name} (data)`, x: s.V, y: s.Y, mode: 'points' as const, color: colOf(s) }));
    const curves = fits.map(({ set, fit }) => {
      const lo = Math.min(...set.V) * 0.98, hi = Math.max(...set.V) * 1.02;
      const x = Array.from({ length: 120 }, (_, i) => lo + ((hi - lo) * i) / 119);
      const y = x.map((v) => (kind === 'pv' ? pressure(fit.kind, v, fit.V0, fit.B0, fit.B1) : energy(fit.kind, v, fit.E0!, fit.V0, fit.B0, fit.B1)));
      return { name: `${set.name}, ${EOS_NAMES[fit.kind]}`, x, y, color: colOf(set), dash: DASH[fit.kind] };
    });
    const legend = [
      ...sets.map((s) => ({ name: s.name, color: colOf(s), points: true })),
      ...[...chosen].map((k) => ({ name: EOS_NAMES[k], color: '#d3d6db', dash: DASH[k] })),
    ];
    plotFit.setOptions({ legend });
    plotRes.setOptions({ legend });
    plotFit.set([...curves, ...series]);
    const sortedV = (s: Dataset) => [...s.V].sort((a, b) => a - b);
    plotRes.set(fits.map(({ set, fit }) => ({ name: `${set.name}, ${EOS_NAMES[fit.kind]}`, x: sortedV(set), y: fit.residuals, color: colOf(set), dash: DASH[fit.kind], mode: 'both' as const })));

    const pm = (v: number, se: number, d = 4) => `${fmt(v, d)} ± ${fmt(se, 2)}`;
    results.replaceChildren(
      h(
        'table',
        { class: 'data' },
        h('caption', {}, 'Fitted parameters (± one standard error from the covariance matrix)'),
        h('thead', {}, h('tr', {}, ...['Dataset', 'Equation of state', ...(kind === 'ev' ? ['E₀ (eV)'] : []), 'V₀ (Å³)', 'B₀ (GPa)', 'B₀′', 'RMS residual', 'R²', 'Converged'].map((t) => h('th', { scope: 'col' }, t)))),
        h(
          'tbody',
          {},
          ...fits.map(({ set, fit }) => {
            const o = kind === 'ev' ? 1 : 0;
            return h(
              'tr',
              {},
              h('td', {}, set.name),
              h('td', {}, EOS_NAMES[fit.kind]),
              ...(kind === 'ev' ? [h('td', { class: 'num' }, pm(fit.E0!, fit.stderr[0], 6))] : []),
              h('td', { class: 'num' }, pm(fit.V0, fit.stderr[o])),
              h('td', { class: 'num' }, pm(fit.B0, fit.stderr[o + 1])),
              h('td', { class: 'num' }, pm(fit.B1, fit.stderr[o + 2], 3)),
              h('td', { class: 'num' }, fmt(Math.sqrt(fit.rss / fit.residuals.length), 3, kind === 'pv' ? 'GPa' : 'eV')),
              h('td', { class: 'num' }, fmt(fit.r2, 6)),
              h('td', {}, fit.converged ? 'Yes' : `No (${fit.iterations} iterations)`),
            );
          }),
        ),
      ),
    );
    // Correlation matrix for the first fit: shows why B₀ and B₀′ trade off.
    const f0 = fits[0];
    if (f0) {
      const names = kind === 'ev' ? ['E₀', 'V₀', 'B₀', 'B₀′'] : ['V₀', 'B₀', 'B₀′'];
      const c = f0.fit.covariance;
      corr.replaceChildren(
        h('h4', {}, `Parameter correlations: ${f0.set.name}, ${EOS_NAMES[f0.fit.kind]}`),
        h('p', { class: 'ctl__hint' }, 'Values near ±1 mean the data cannot separate the two parameters. B₀ and B₀′ are usually strongly anti-correlated, so quote them together.'),
        h(
          'div',
          { class: 'table-wrap' },
          h(
            'table',
            { class: 'data' },
            h('thead', {}, h('tr', {}, h('th', {}, ''), ...names.map((n) => h('th', { scope: 'col' }, n)))),
            h('tbody', {}, ...names.map((n, i) => h('tr', {}, h('th', { scope: 'row' }, n), ...names.map((_, j) => h('td', { class: 'num' }, fmt(c[i][j] / Math.sqrt(c[i][i] * c[j][j]), 3)))))),
          ),
        ),
      );
    } else corr.replaceChildren();
  };

  let debounce = 0;
  text.addEventListener('input', () => {
    clearTimeout(debounce);
    debounce = window.setTimeout(run, 350);
  });
  file.addEventListener('change', async () => {
    const f = file.files?.[0];
    if (!f) return;
    if (f.size > MAX_BYTES) {
      status.dataset.tone = 'error';
      status.textContent = `That file is ${fmt(f.size / 1024, 3)} KB; the limit is 512 KB.`;
      return;
    }
    text.value = `## ${f.name.replace(/[^\w .()-]/g, '')}\n${await f.text()}`;
    run();
  });

  const exportBtns = h(
    'div',
    { class: 'btns' },
    h(
      'button',
      {
        class: 'btn',
        type: 'button',
        onclick: () =>
          download(
            'materia-eos-fits.csv',
            toCSV(
              ['dataset', 'eos', 'data', 'E0_eV', 'E0_se', 'V0_A3', 'V0_se', 'B0_GPa', 'B0_se', 'B0prime', 'B0prime_se', 'rss', 'r2', 'n'],
              fits.map(({ set, fit }) => {
                const o = kind === 'ev' ? 1 : 0;
                return [set.name, fit.kind, kind, fit.E0 ?? '', kind === 'ev' ? fit.stderr[0] : '', fit.V0, fit.stderr[o], fit.B0, fit.stderr[o + 1], fit.B1, fit.stderr[o + 2], fit.rss, fit.r2, fit.residuals.length];
              }),
            ),
            'text/csv',
          ),
      },
      'Fit results (CSV)',
    ),
    h('button', { class: 'btn', type: 'button', onclick: () => download('materia-eos-curves.csv', plotFit.csv(), 'text/csv') }, 'Curves and data (CSV)'),
    h('button', { class: 'btn', type: 'button', onclick: () => download('materia-eos-fits.json', JSON.stringify(fits.map(({ set, fit }) => ({ dataset: set.name, ...fit })), null, 2), 'application/json') }, 'Full fits with covariance (JSON)'),
  );

  const controls = h(
    'div',
    { class: 'lab__controls' },
    dataKind.el,
    forms,
    h(
      'div',
      { class: 'ctl' },
      h('label', { class: 'ctl__label', for: 'eos-data' }, 'Data (two columns: volume, then pressure or energy)'),
      text,
      h('p', { class: 'ctl__hint', id: 'eos-data-hint' }, 'Comma, tab or space separated. Start a line with ## to begin another dataset for comparison. Lines starting with # are comments.'),
    ),
    h(
      'div',
      { class: 'btns' },
      h('label', { class: 'btn', for: 'eos-file' }, 'Upload CSV'),
      file,
      h('button', { class: 'btn', type: 'button', onclick: () => ((text.value = kind === 'pv' ? syntheticPV() : syntheticEV()), run()) }, 'Restore example'),
    ),
    status,
  );
  root.append(
    h(
      'div',
      { class: 'lab' },
      controls,
      h(
        'div',
        { class: 'lab__stage' },
        h('div', { class: 'btns' }, prov('synthetic', 'The example datasets are generated, not measured'), h('span', { class: 'ctl__hint' }, 'The built-in examples are generated from stated parameters with seeded noise. Paste your own data to fit real measurements or calculations.')),
        h('div', { class: 'lab__plots' }, plotFit.el, plotRes.el),
        results,
        corr,
        h('div', {}, h('h3', {}, 'Export'), exportBtns),
      ),
    ),
  );
  root.append(
    notes({
      equations: [
        'P_{\\mathrm{BM3}}(V) = \\tfrac{3B_0}{2}\\left[\\eta^{7}-\\eta^{5}\\right]\\left\\{1+\\tfrac34 (B_0^{\\prime}-4)(\\eta^2-1)\\right\\},\\quad \\eta = (V_0/V)^{1/3}',
        'P_{\\mathrm{Vinet}}(V) = 3B_0\\,\\frac{1-x}{x^2}\\exp\\!\\left[\\tfrac32 (B_0^{\\prime}-1)(1-x)\\right],\\quad x=(V/V_0)^{1/3}',
        'P_{\\mathrm{M}}(V) = \\frac{B_0}{B_0^{\\prime}}\\left[\\left(\\frac{V_0}{V}\\right)^{B_0^{\\prime}}-1\\right]',
        'P = -\\frac{\\partial E}{\\partial V},\\qquad B = -V\\frac{\\partial P}{\\partial V}',
      ],
      variables: [
        ['V_0', 'Volume at zero pressure (Å³ per atom or per cell, as supplied).'],
        ['B_0', 'Isothermal bulk modulus at $V_0$ (GPa). 1 eV/Å³ = 160.218 GPa.'],
        ["B_0'", 'Pressure derivative of the bulk modulus, dimensionless. Typically 4 to 6.'],
        ['E_0', 'Energy at $V_0$ (eV), for E–V fits only.'],
      ],
      assumptions: [
        'Data are isothermal (or static, 0 K, for DFT energies); thermal pressure is not modelled.',
        'Residuals are independent with equal variance. If your points have different uncertainties, the quoted errors are only indicative.',
        'Birch–Murnaghan is a finite-strain expansion truncated at third order; Murnaghan assumes B varies linearly with P and is reliable only to roughly V/V₀ > 0.9.',
      ],
      method: [
        'Levenberg–Marquardt nonlinear least squares with a central-difference Jacobian.',
        'Starting values: a parabola through the minimum for E–V; the lowest-pressure volume for P–V.',
        'Parameter covariance $s^2(J^\\top J)^{-1}$ with $s^2 = \\mathrm{RSS}/(n-p)$; standard errors are its square-rooted diagonal.',
        'Parameters are constrained to $V_0>0$, $B_0>0$ and $1<B_0^{\\prime}<30$.',
      ],
      limitations: [
        'Standard errors assume the model is correct. When the forms disagree beyond their error bars, the model choice is the larger uncertainty.',
        'Extrapolating far beyond the data range (especially to high compression) is unreliable for all three forms.',
        'Phase transitions inside the dataset break every single-phase EOS. Fit each phase separately.',
      ],
      references: [
        { text: 'Birch, F. (1947). Finite elastic strain of cubic crystals. Phys. Rev. 71, 809.', doi: '10.1103/PhysRev.71.809' },
        { text: 'Vinet, P., Ferrante, J., Smith, J. R. & Rose, J. H. (1986). A universal equation of state for solids. J. Phys. C 19, L467.', doi: '10.1088/0022-3719/19/20/001' },
        { text: 'Murnaghan, F. D. (1944). The compressibility of media under extreme pressures. PNAS 30, 244.', doi: '10.1073/pnas.30.9.244' },
        { text: 'Angel, R. J. (2000). Equations of state. Rev. Mineral. Geochem. 41, 35.', doi: '10.2138/rmg.2000.41.2' },
      ],
    }),
  );
  run();
}
