/**
 * Workbench: a Python notebook cell (Pyodide) running in a Web Worker in the reader's browser.
 * Code is never sent to or executed on a server. Stop terminates the worker immediately.
 */
import { download, h } from '../dom';
import { hero, mountShell, section } from '../shell';
import { TEMPLATES } from './templates';

const STORE = 'materia.workbench.code.v1';
const MAX_DATA = 2 * 1024 * 1024;

const main = mountShell('workbench');
main.append(hero('Workbench', 'Python in your browser', 'A scientific Python environment (numpy, scipy, pandas, matplotlib, scikit-learn) that runs entirely on your device. Start from a template, attach your own data, and export the code and results. Nothing you write is sent to a server.'));
const sec = section('python', '01', 'Python', 'Run with the button or Ctrl/⌘ + Enter. Stop ends a run at once. The first run downloads Python (about 10 MB) and then it is cached by your browser.');
main.append(sec);

// ------------------------------------------------------------------ worker lifecycle
let worker: Worker | null = null;
let ready = false;
let runId = 0;
let running = false;
const files: { name: string; text: string }[] = [];

const status = h('p', { class: 'status', role: 'status', 'aria-live': 'polite' }, 'Python is not loaded yet. It loads when you first run code.');
const out = h('pre', { class: 'wb-out', tabindex: 0, 'aria-label': 'Output', 'aria-live': 'polite' });
const figs = h('div', { class: 'wb-figs' });
let transcript = '';

function spawn(): Worker {
  const w = new Worker(new URL('./py.worker.ts', import.meta.url), { type: 'module' });
  w.onmessage = (e) => {
    const m = e.data;
    if (m.type === 'status') status.textContent = m.text;
    else if (m.type === 'ready') {
      ready = true;
      status.textContent = `Python ${m.version} (Pyodide) ready.`;
    } else if ((m.type === 'stdout' || m.type === 'stderr') && m.id === runId) {
      append(m.text + '\n', m.type === 'stderr');
    } else if (m.type === 'figure' && m.id === runId) {
      const img = h('img', { src: `data:image/png;base64,${m.png}`, alt: `Figure ${figs.children.length + 1} produced by the code` });
      const save = h('a', { class: 'btn', href: img.src, download: `figure-${figs.children.length + 1}.png` }, 'Download PNG');
      figs.append(h('figure', { class: 'plot' }, img, save));
    } else if (m.type === 'done' && m.id === runId) {
      if (m.error) append(m.error + '\n', true);
      finish(m.error ? `Error after ${(m.ms / 1000).toFixed(2)} s.` : `Finished in ${(m.ms / 1000).toFixed(2)} s.`);
    }
  };
  w.onerror = (e) => {
    append(`Worker error: ${e.message}\n`, true);
    finish('The Python worker stopped unexpectedly.');
  };
  return w;
}

function append(text: string, err = false): void {
  transcript += text;
  const span = h('span', err ? { class: 'wb-err' } : {}, text);
  out.append(span);
  out.scrollTop = out.scrollHeight;
}

function finish(msg: string): void {
  running = false;
  runBtn.disabled = false;
  stopBtn.disabled = true;
  status.textContent = msg;
}

function run(): void {
  if (running) return;
  worker ??= spawn();
  running = true;
  runBtn.disabled = true;
  stopBtn.disabled = false;
  out.replaceChildren();
  figs.replaceChildren();
  transcript = '';
  status.textContent = ready ? 'Running…' : 'Loading Python…';
  worker.postMessage({ type: 'run', id: ++runId, code: editor.value, files });
}

function stop(): void {
  if (!worker) return;
  worker.terminate();
  worker = null;
  ready = false;
  runId++;
  append('\n[Stopped. Python will restart on the next run.]\n', true);
  finish('Stopped.');
}

// ------------------------------------------------------------------ editor
const editor = h('textarea', { class: 'wb-code', id: 'wb-code', spellcheck: 'false', autocapitalize: 'off', autocomplete: 'off', wrap: 'off', 'aria-label': 'Python code' });
const fromHash = (() => {
  const m = /^#code=(.+)$/.exec(location.hash);
  if (!m) return null;
  try {
    return new TextDecoder().decode(Uint8Array.from(atob(decodeURIComponent(m[1])), (c) => c.charCodeAt(0)));
  } catch {
    return null;
  }
})();
editor.value = fromHash ?? localStorage.getItem(STORE) ?? TEMPLATES[0].code;
editor.addEventListener('input', () => {
  try {
    localStorage.setItem(STORE, editor.value);
  } catch {
    /* storage unavailable */
  }
});
editor.addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
    e.preventDefault();
    run();
  } else if (e.key === 'Tab' && !e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey) {
    // Indent with four spaces; Escape then Tab leaves the editor (see the hint).
    if (escaped) return;
    e.preventDefault();
    editor.setRangeText('    ', editor.selectionStart, editor.selectionEnd, 'end');
  }
  escaped = e.key === 'Escape';
});
let escaped = false;

const tplSel = h('select', { id: 'wb-tpl' }, ...TEMPLATES.map((t) => h('option', { value: t.id }, `${t.title} (${t.summary})`)));
const loadTpl = btn('Load template', () => {
  const t = TEMPLATES.find((x) => x.id === tplSel.value)!;
  editor.value = t.code;
  editor.dispatchEvent(new Event('input'));
});

const runBtn = btn('Run', run, true);
const stopBtn = btn('Stop', stop);
stopBtn.disabled = true;

const fileIn = h('input', { type: 'file', id: 'wb-file', accept: '.csv,.txt,.dat,.tsv,.json,.xyz,.cif', multiple: true });
const fileList = h('p', { class: 'ctl__hint' }, 'No files attached.');
fileIn.addEventListener('change', async () => {
  for (const f of fileIn.files ?? []) {
    if (f.size > MAX_DATA) {
      status.textContent = `${f.name} is larger than 2 MB and was not attached.`;
      continue;
    }
    const i = files.findIndex((x) => x.name === f.name);
    const entry = { name: f.name, text: await f.text() };
    if (i >= 0) files[i] = entry;
    else files.push(entry);
  }
  fileList.textContent = files.length ? `In /data: ${files.map((f) => f.name).join(', ')}` : 'No files attached.';
  fileIn.value = '';
});

function btn(label: string, on: () => void, primary = false): HTMLButtonElement {
  const b = h('button', { class: `btn${primary ? ' btn--primary' : ''}`, type: 'button' }, label);
  b.addEventListener('click', on);
  return b;
}

const share = btn('Copy share link', async () => {
  const bytes = new TextEncoder().encode(editor.value);
  if (bytes.length > 6000) {
    status.textContent = 'The code is too long for a link (6 KB limit). Download the .py file instead.';
    return;
  }
  const b64 = btoa(String.fromCharCode(...bytes));
  const url = `${location.origin}${location.pathname}#code=${encodeURIComponent(b64)}`;
  await navigator.clipboard?.writeText(url).catch(() => {});
  status.textContent = 'Link copied. It contains the code itself, not your attached data.';
});

sec.append(
  h(
    'div',
    { class: 'wb' },
    h(
      'div',
      { class: 'panel' },
      h('div', { class: 'ctl' }, h('label', { for: 'wb-tpl' }, 'Templates'), h('div', { class: 'inline-form' }, tplSel, loadTpl)),
      h('div', { class: 'ctl' }, h('label', { for: 'wb-file' }, 'Attach data (CSV, text, up to 2 MB each)'), fileIn, fileList),
      h('label', { for: 'wb-code', class: 'wb-label' }, 'Code'),
      editor,
      h('p', { class: 'ctl__hint' }, 'Tab indents. Press Escape, then Tab, to move focus out of the editor. Your code is saved on this device as you type.'),
      h('div', { class: 'btns' }, runBtn, stopBtn, btn('Download .py', () => download('materia-workbench.py', editor.value, 'text/x-python')), btn('Download output', () => download('output.txt', transcript)), share),
    ),
    h('div', { class: 'lab__stage' }, status, out, figs),
  ),
);

sec.append(
  h(
    'aside',
    { class: 'callout' },
    h('p', {}, h('strong', {}, 'How this runs. '), 'Python is compiled to WebAssembly (Pyodide) and runs in a background thread of this tab. It can read only the files you attach, and this site has no server that executes code: your code and data stay in your browser. WebAssembly is usually slower than native Python, so keep long simulations small.'),
  ),
);
