/** Tiny DOM helpers shared by platform pages. */
import katex from 'katex';

type Attrs = Record<string, string | number | boolean | null | undefined | EventListener>;
type Child = Node | string | null | undefined | false;

export function h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Attrs = {}, ...children: Child[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === null || v === undefined || v === false) continue;
    if (typeof v === 'function') el.addEventListener(k.replace(/^on/, ''), v);
    else if (k === 'class') el.className = String(v);
    else if (k === 'html') el.innerHTML = String(v);
    else if (v === true) el.setAttribute(k, '');
    else el.setAttribute(k, String(v));
  }
  for (const c of children) if (c !== null && c !== undefined && c !== false) el.append(c);
  return el;
}

/** Render TeX to an element. Display mode for block equations. */
export function tex(src: string, display = false): HTMLElement {
  // Display equations may scroll sideways on small screens, so they must be reachable by keyboard.
  const el = h(display ? 'div' : 'span', display ? { class: 'eq', tabindex: 0, role: 'group', 'aria-label': 'Equation' } : { class: 'eq-inline' });
  el.innerHTML = katex.renderToString(src, { displayMode: display, throwOnError: false, output: 'htmlAndMathml' });
  return el;
}

/** Replace $…$ and $$…$$ in a text string with typeset maths. Text is escaped. */
export function rich(text: string): DocumentFragment {
  const frag = document.createDocumentFragment();
  const re = /\$\$([^$]+)\$\$|\$([^$]+)\$/g;
  let last = 0;
  for (let m = re.exec(text); m; m = re.exec(text)) {
    if (m.index > last) frag.append(text.slice(last, m.index));
    frag.append(tex(m[1] ?? m[2], m[1] !== undefined));
    last = m.index + m[0].length;
  }
  if (last < text.length) frag.append(text.slice(last));
  return frag;
}

export type Provenance = 'experimental' | 'dft' | 'simulation' | 'analytical' | 'synthetic' | 'artistic' | 'ml';

export const PROVENANCE: Record<Provenance, string> = {
  experimental: 'Experimental data',
  dft: 'DFT-calculated',
  simulation: 'Simulation output',
  analytical: 'Analytical solution',
  synthetic: 'Synthetic teaching data',
  artistic: 'Artistic representation',
  ml: 'Machine-learning prediction',
};

export function prov(kind: Provenance, title?: string): HTMLElement {
  return h('span', { class: 'prov', 'data-kind': kind, title: title ?? null }, PROVENANCE[kind]);
}

/** Number with significant figures and an optional unit. Non-finite values read as unavailable. */
export function fmt(x: number | null | undefined, digits = 4, unit = ''): string {
  if (x === null || x === undefined || !Number.isFinite(x)) return 'not available';
  const a = Math.abs(x);
  let s: string;
  if (a !== 0 && (a < 1e-3 || a >= 1e6)) {
    const e = Math.floor(Math.log10(a));
    const sup = String(e).replace(/[-0-9]/g, (c) => '⁻⁰¹²³⁴⁵⁶⁷⁸⁹'['-0123456789'.indexOf(c)]);
    s = `${(x / 10 ** e).toFixed(digits - 1)} × 10${sup}`;
  } else s = Number(x.toPrecision(digits)).toString();
  s = s.replace('-', '−');
  return unit ? `${s} ${unit}` : s;
}

/** Trigger a client-side download of text content. */
export function download(name: string, content: string, type = 'text/plain'): void {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = h('a', { href: url, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function toCSV(header: string[], rows: (number | string)[][]): string {
  const q = (v: number | string) => (typeof v === 'number' ? String(v) : /[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  return [header.map(q).join(','), ...rows.map((r) => r.map(q).join(','))].join('\n') + '\n';
}

/** A labelled slider with a live value. */
export function slider(o: {
  id: string;
  label: string;
  min: number;
  max: number;
  step: number;
  value: number;
  format?: (v: number) => string;
  hint?: string;
  onInput?: (v: number) => void;
}): { el: HTMLElement; input: HTMLInputElement; set: (v: number) => void; get: () => number } {
  const fmtv = o.format ?? ((v: number) => String(v));
  const input = h('input', { type: 'range', id: o.id, min: o.min, max: o.max, step: o.step, value: o.value }) as HTMLInputElement;
  const out = h('output', { for: o.id }, fmtv(o.value));
  const sync = () => {
    const v = Number(input.value);
    out.textContent = fmtv(v);
    input.setAttribute('aria-valuetext', fmtv(v));
  };
  input.addEventListener('input', () => {
    sync();
    o.onInput?.(Number(input.value));
  });
  sync();
  const el = h('div', { class: 'ctl' }, h('div', { class: 'ctl__row' }, h('label', { for: o.id }, o.label), out), input, o.hint ? h('p', { class: 'ctl__hint' }, o.hint) : null);
  return {
    el,
    input,
    set: (v) => {
      input.value = String(v);
      sync();
    },
    get: () => Number(input.value),
  };
}

let segN = 0;
/** Radio-pill group. */
export function segmented<T extends string>(legend: string, options: [T, string][], value: T, onChange: (v: T) => void): { el: HTMLFieldSetElement; set: (v: T) => void; get: () => T } {
  const name = `seg${++segN}`;
  const fs = h('fieldset', { class: 'seg' }, h('legend', {}, legend));
  for (const [v, label] of options) {
    const input = h('input', { type: 'radio', name, value: v, checked: v === value }) as HTMLInputElement;
    input.addEventListener('change', () => input.checked && onChange(v));
    fs.append(h('label', {}, input, label));
  }
  return {
    el: fs,
    set: (v) => fs.querySelectorAll<HTMLInputElement>('input').forEach((i) => (i.checked = i.value === v)),
    get: () => (fs.querySelector<HTMLInputElement>('input:checked')?.value ?? value) as T,
  };
}

/** Readout grid: returns setters keyed by id. */
export function readouts(items: [string, string][]): { el: HTMLDListElement; set: (key: string, text: string) => void } {
  const dl = h('dl', { class: 'readouts' });
  const map = new Map<string, HTMLElement>();
  for (const [key, label] of items) {
    const dd = h('dd', { 'data-key': key }, '—');
    map.set(key, dd);
    dl.append(h('div', {}, h('dt', {}, label), dd));
  }
  return {
    el: dl,
    set: (k, t) => {
      const d = map.get(k);
      if (d && d.textContent !== t) d.textContent = t;
    },
  };
}

/** Science notes block: equations, variables, assumptions, method, limitations, references. */
export interface Notes {
  equations?: string[];
  variables?: [string, string][];
  assumptions?: string[];
  method?: string[];
  limitations?: string[];
  references?: { text: string; doi?: string; url?: string }[];
}

export function notes(n: Notes): HTMLElement {
  const wrap = h('div', { class: 'notes' });
  if (n.equations?.length) wrap.append(h('section', {}, h('h3', {}, 'Governing equations'), ...n.equations.map((e) => tex(e, true))));
  if (n.variables?.length)
    wrap.append(h('section', {}, h('h3', {}, 'Variables and units'), h('dl', {}, ...n.variables.flatMap(([s, d]) => [h('dt', {}, tex(s)), h('dd', {}, rich(d))]))));
  const list = (title: string, items?: string[]) => items?.length && wrap.append(h('section', {}, h('h3', {}, title), h('ul', {}, ...items.map((t) => h('li', {}, rich(t))))));
  list('Assumptions', n.assumptions);
  list('Numerical method', n.method);
  list('Known limitations', n.limitations);
  if (n.references?.length)
    wrap.append(
      h(
        'section',
        {},
        h('h3', {}, 'References'),
        h(
          'ol',
          {},
          ...n.references.map((r) =>
            h('li', {}, r.text, r.doi ? h('span', {}, ' ', h('a', { href: `https://doi.org/${r.doi}`, rel: 'noopener' }, `doi:${r.doi}`)) : null, r.url ? h('span', {}, ' ', h('a', { href: r.url, rel: 'noopener' }, 'link')) : null),
          ),
        ),
      ),
    );
  return wrap;
}
