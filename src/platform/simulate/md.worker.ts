/// <reference lib="webworker" />
/** Runs the LJ system off the main thread and streams snapshots and observables. */
import { LJSystem, RDF, tailCorrections, type MDParams } from '../../sci/md';
import { linearFit } from '../../sci/linalg';

export type MDIn =
  | { type: 'init'; params: Partial<MDParams> }
  | { type: 'run'; running: boolean }
  | { type: 'step'; n: number }
  | { type: 'speed'; stepsPerTick: number };

export interface MDStats {
  t: number;
  steps: number;
  ke: number;
  pe: number;
  et: number;
  T: number;
  P: number;
  Ptail: number;
  msd: number;
  msdT: number;
  D: number | null;
  Dse: number | null;
  drift: number;
  equilibrating: boolean;
}

export type MDOut =
  | { type: 'ready'; N: number; L: number; rc: number; params: MDParams }
  | { type: 'frame'; pos: Float32Array; stats: MDStats }
  | { type: 'rdf'; r: number[]; g: number[]; cn: { n: number; rmin: number } | null; samples: number };

const ctx = self as unknown as DedicatedWorkerGlobalScope;
let sys: LJSystem | null = null;
let rdf: RDF | null = null;
let running = false;
let stepsPerTick = 10;
let timer: ReturnType<typeof setTimeout> | null = null;
let e0 = 0;
const EQUIL = 2; // τ of equilibration before RDF and MSD sampling start
let msdT: number[] = [];
let msdY: number[] = [];
let originT = 0;
let sampled = false;

function stats(): MDStats {
  const s = sys!;
  const ke = s.kinetic();
  const et = ke + s.potential;
  const tail = s.p.shift ? 0 : tailCorrections(s.N / s.volume(), s.rc).pressure;
  let D: number | null = null;
  let Dse: number | null = null;
  if (msdT.length >= 10) {
    const half = Math.floor(msdT.length / 2);
    const f = linearFit(msdT.slice(half), msdY.slice(half));
    D = f.b / 6;
    Dse = f.seB / 6;
  }
  return {
    t: s.time,
    steps: s.steps,
    ke: ke / s.N,
    pe: s.potential / s.N,
    et: et / s.N,
    T: s.temperature(),
    P: s.pressure(),
    Ptail: tail,
    msd: sampled ? s.msd() : 0,
    msdT: sampled ? s.time - originT : 0,
    D,
    Dse,
    drift: (et - e0) / s.N,
    equilibrating: !sampled,
  };
}

function post() {
  const s = sys!;
  const pos = new Float32Array(s.x);
  ctx.postMessage({ type: 'frame', pos, stats: stats() } satisfies MDOut, [pos.buffer]);
}

function postRdf() {
  if (!rdf || !rdf.samples) return;
  const { r, g } = rdf.result();
  ctx.postMessage({ type: 'rdf', r, g, cn: rdf.coordination(), samples: rdf.samples } satisfies MDOut);
}

function advance(n: number) {
  const s = sys!;
  for (let k = 0; k < n; k++) {
    s.step();
    if (!sampled && s.time >= EQUIL) {
      sampled = true;
      s.markOrigin();
      originT = s.time;
      if (s.p.ensemble === 'nve') e0 = s.total();
    }
    if (sampled && s.steps % 10 === 0) {
      rdf!.sample(s);
      msdT.push(s.time - originT);
      msdY.push(s.msd());
      if (msdT.length > 4000) {
        // Keep memory bounded: thin to every other sample.
        msdT = msdT.filter((_, i) => i % 2 === 0);
        msdY = msdY.filter((_, i) => i % 2 === 0);
      }
    }
  }
}

let ticks = 0;
function loop() {
  if (!running || !sys) return;
  const t0 = performance.now();
  advance(stepsPerTick);
  const cost = performance.now() - t0;
  post();
  if (++ticks % 15 === 0) postRdf();
  timer = setTimeout(loop, Math.max(0, 30 - cost));
}

ctx.onmessage = (e: MessageEvent<MDIn>) => {
  const m = e.data;
  if (m.type === 'init') {
    if (timer) clearTimeout(timer);
    sys = new LJSystem(m.params);
    rdf = new RDF(sys.L / 2, 80);
    e0 = sys.total();
    msdT = [];
    msdY = [];
    sampled = false;
    ctx.postMessage({ type: 'ready', N: sys.N, L: sys.L, rc: sys.rc, params: sys.p } satisfies MDOut);
    post();
    if (running) loop();
  } else if (m.type === 'run') {
    running = m.running;
    if (timer) clearTimeout(timer);
    if (running) loop();
  } else if (m.type === 'step') {
    if (!sys) return;
    advance(m.n);
    post();
    postRdf();
  } else if (m.type === 'speed') {
    stepsPerTick = Math.max(1, Math.min(200, Math.round(m.stepsPerTick)));
  }
};
