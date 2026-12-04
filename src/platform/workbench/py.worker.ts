/**
 * Python (Pyodide) in a dedicated worker. Code runs in the user's own browser sandbox, never on a
 * server. Cancellation terminates the worker from the page; a fresh one is started on demand.
 */
const PYODIDE = 'https://cdn.jsdelivr.net/pyodide/v314.0.8/full/';

type In =
  | { type: 'run'; id: number; code: string; files: { name: string; text: string }[] }
  | { type: 'init' };
type Out =
  | { type: 'status'; text: string }
  | { type: 'ready'; version: string }
  | { type: 'stdout' | 'stderr'; id: number; text: string }
  | { type: 'figure'; id: number; png: string }
  | { type: 'done'; id: number; ms: number; error?: string };

const post = (m: Out) => (self as unknown as Worker).postMessage(m);

interface Py {
  version: string;
  runPythonAsync(code: string): Promise<unknown>;
  loadPackagesFromImports(code: string, opts?: { messageCallback?: (m: string) => void }): Promise<void>;
  setStdout(o: { batched: (s: string) => void }): void;
  setStderr(o: { batched: (s: string) => void }): void;
  FS: { mkdirTree(p: string): void; writeFile(p: string, d: string): void };
  globals: { set(k: string, v: unknown): void };
}

let py: Promise<Py> | null = null;
let current = 0;

function boot(): Promise<Py> {
  if (py) return py;
  py = (async () => {
    post({ type: 'status', text: 'Downloading Python (about 10 MB, cached after the first visit)…' });
    const mod = (await import(/* @vite-ignore */ `${PYODIDE}pyodide.mjs`)) as { loadPyodide: (o: { indexURL: string }) => Promise<Py> };
    const p = await mod.loadPyodide({ indexURL: PYODIDE });
    p.setStdout({ batched: (s) => post({ type: 'stdout', id: current, text: s }) });
    p.setStderr({ batched: (s) => post({ type: 'stderr', id: current, text: s }) });
    p.FS.mkdirTree('/data');
    // Figures: matplotlib's Agg backend, collected after each run as PNG.
    p.globals.set('__emit_png', (png: string) => post({ type: 'figure', id: current, png }));
    await p.runPythonAsync(`
import os, sys, warnings
os.environ['MPLBACKEND'] = 'Agg'
# Pyodide's matplotlib build emits an internal deprecation warning on every draw; it is not about user code.
warnings.filterwarnings('ignore', message=r'The [xy] parameter as float')
def __materia_figures():
    if 'matplotlib.pyplot' not in sys.modules:
        return
    import io, base64
    import matplotlib.pyplot as plt
    for n in plt.get_fignums():
        buf = io.BytesIO()
        plt.figure(n).savefig(buf, format='png', dpi=110, bbox_inches='tight')
        __emit_png(base64.b64encode(buf.getvalue()).decode())
    plt.close('all')
`);
    post({ type: 'ready', version: p.version });
    return p;
  })();
  return py;
}

self.onmessage = async (e: MessageEvent<In>) => {
  const m = e.data;
  if (m.type === 'init') {
    try {
      await boot();
    } catch (err) {
      py = null;
      post({ type: 'status', text: `Python could not be loaded: ${(err as Error).message}` });
    }
    return;
  }
  const t0 = performance.now();
  current = m.id;
  try {
    const p = await boot();
    for (const f of m.files) p.FS.writeFile(`/data/${f.name.replace(/[^\w.-]/g, '_')}`, f.text);
    await p.loadPackagesFromImports(m.code, { messageCallback: (s) => post({ type: 'status', text: s }) });
    await p.runPythonAsync(m.code);
    await p.runPythonAsync('__materia_figures()');
    post({ type: 'done', id: m.id, ms: performance.now() - t0 });
  } catch (err) {
    // Python tracebacks: keep the user-relevant tail.
    const msg = String((err as Error).message ?? err);
    const tail = msg.split('\n').filter((l) => !/_pyodide|pyodide\.asm|File "\/lib/.test(l)).join('\n').trim();
    post({ type: 'done', id: m.id, ms: performance.now() - t0, error: tail });
  }
};
