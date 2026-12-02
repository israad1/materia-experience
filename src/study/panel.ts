/**
 * Study mode: a notes panel that follows the reader through the chapters.
 * Each chapter gets Predict → Observe → Explain, the real science, interactive
 * tools and an honest account of where the visuals take liberties. A quiz checks
 * understanding. Progress is kept in localStorage only; nothing leaves the device.
 *
 * Open state can be shared: ?study in the URL opens the panel, so a teacher can
 * link straight to e.g. /?study#crystallization.
 */
import type { ChapterId } from '../app/director';
import type { Store } from '../app/store';
import type { MaterialId } from '../lab/params';
import { QUIZ, STUDY, type Tool } from './content';
import { h, heatingTool, massEnergyTool, materialsTool, phaseTool, reynoldsTool, unitCellTool } from './widgets';

const KEY = 'materia:study:v1';
const LABELS: Record<ChapterId, string> = {
  genesis: 'Genesis',
  crystallization: 'Crystallization',
  dissolution: 'Dissolution',
  liquid: 'Liquid state',
  laboratory: 'The laboratory',
  singularity: 'Singularity',
};

export interface StudyProgress {
  open: boolean;
  /** Chosen option per chapter's prediction. */
  predictions: Partial<Record<ChapterId, number>>;
  /** Best quiz score so far. */
  quizBest: number | null;
}

export function parseProgress(raw: string | null): StudyProgress {
  const empty: StudyProgress = { open: false, predictions: {}, quizBest: null };
  if (!raw) return empty;
  try {
    const v = JSON.parse(raw) as Record<string, unknown>;
    const predictions: StudyProgress['predictions'] = {};
    if (v.predictions && typeof v.predictions === 'object') {
      for (const [k, n] of Object.entries(v.predictions as Record<string, unknown>)) {
        if (k in STUDY && Number.isInteger(n) && (n as number) >= 0 && (n as number) < STUDY[k as ChapterId].predict.options.length) predictions[k as ChapterId] = n as number;
      }
    }
    const best = Number.isInteger(v.quizBest) && (v.quizBest as number) >= 0 && (v.quizBest as number) <= QUIZ.length ? (v.quizBest as number) : null;
    return { open: v.open === true, predictions, quizBest: best };
  } catch {
    return empty;
  }
}

function load(): StudyProgress {
  try {
    return parseProgress(localStorage.getItem(KEY));
  } catch {
    return parseProgress(null);
  }
}
function save(p: StudyProgress): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(p));
  } catch {
    /* private mode or storage full: progress just isn't kept */
  }
}

export interface StudyPanel {
  setChapter(id: ChapterId): void;
  readonly isOpen: boolean;
}

export interface StudyOptions {
  loadMaterial: (id: MaterialId) => void;
  /** Chapter on screen when the panel mounts. */
  chapter?: ChapterId;
  /** Open immediately (the reader just pressed the button) and take focus. */
  openOnMount?: boolean;
}

export function mountStudy(store: Store, opts: StudyOptions): StudyPanel {
  const panel = document.getElementById('study') as HTMLElement;
  const toggle = document.getElementById('study-toggle') as HTMLButtonElement;
  const body = panel.querySelector<HTMLElement>('[data-study-body]')!;
  const eyebrow = panel.querySelector<HTMLElement>('[data-study-chapter]')!;
  const heading = panel.querySelector<HTMLElement>('#study-title')!;
  const viewBtns = Array.from(panel.querySelectorAll<HTMLButtonElement>('[data-study-view]'));
  const progress = load();
  let chapter: ChapterId = opts.chapter ?? 'genesis';
  let view: 'chapter' | 'quiz' = 'chapter';
  let rendered = '';
  let materials: ReturnType<typeof materialsTool> | null = null;

  const params = new URLSearchParams(location.search);
  const startOpen = params.has('study') || progress.open;

  const tool = (t: Tool): HTMLElement => {
    switch (t) {
      case 'phase':
        return phaseTool();
      case 'unit-cell':
        return unitCellTool();
      case 'heating':
        return heatingTool();
      case 'reynolds':
        return reynoldsTool();
      case 'mass-energy':
        return massEnergyTool();
      case 'materials':
        // The lab only runs with live graphics; without them, show the facts alone.
        materials = materialsTool(() => store.get().lab.material, store.get().gfx === 'static' ? null : opts.loadMaterial);
        return materials.el;
    }
  };

  const renderPredict = (id: ChapterId): HTMLElement => {
    const pr = STUDY[id].predict;
    const name = `predict-${id}`;
    const chosen = progress.predictions[id];
    const form = h('form', { class: 'study-predict' });
    const fs = h('fieldset', {}, h('legend', {}, h('span', { class: 'study-step' }, 'Predict'), pr.question));
    pr.options.forEach((o, i) => {
      const oid = `${name}-${i}`;
      fs.append(h('div', { class: 'study-option' }, h('input', { type: 'radio', name, id: oid, value: i, checked: chosen === i, required: true }), h('label', { for: oid }, o)));
    });
    const result = h('div', { class: 'study-result', 'aria-live': 'polite' });
    const showResult = (i: number) => {
      const right = i === pr.answer;
      result.replaceChildren(
        h('p', { class: `study-verdict study-verdict--${right ? 'right' : 'wrong'}` }, right ? 'Your prediction was right.' : `Not quite. The answer is: ${pr.options[pr.answer]}.`),
        h('p', {}, h('span', { class: 'study-step' }, 'Observe'), STUDY[id].observe),
        h('p', {}, h('span', { class: 'study-step' }, 'Explain'), pr.explain),
      );
      fs.querySelectorAll<HTMLElement>('.study-option').forEach((opt, j) => {
        opt.dataset.state = j === pr.answer ? 'answer' : j === i ? 'chosen' : '';
      });
    };
    const submit = h('button', { type: 'submit', class: 'study-chip study-chip--primary' }, 'Check my prediction');
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const picked = form.querySelector<HTMLInputElement>(`input[name="${name}"]:checked`);
      if (!picked) return;
      const i = Number(picked.value);
      progress.predictions[id] = i;
      save(progress);
      showResult(i);
    });
    form.append(fs, submit, result);
    if (chosen !== undefined) showResult(chosen);
    return form;
  };

  const renderChapter = (id: ChapterId) => {
    const c = STUDY[id];
    materials = null;
    eyebrow.textContent = LABELS[id];
    heading.textContent = c.topic;
    body.replaceChildren(
      h('section', { class: 'study-section', 'aria-label': 'Key idea' }, ...c.idea.map((t) => h('p', { class: 'study-idea' }, t))),
      renderPredict(id),
      ...c.tools.map(tool),
      h('details', { class: 'study-details' }, h('summary', {}, 'Where the visuals take liberties'), h('p', {}, c.liberties)),
      h('section', { class: 'study-section', 'aria-label': 'Key terms' }, h('h3', {}, 'Key terms'), h('dl', { class: 'study-terms' }, ...c.terms.flatMap(([t, d]) => [h('dt', {}, t), h('dd', {}, d)]))),
    );
  };

  const renderQuiz = () => {
    eyebrow.textContent = 'All chapters';
    heading.textContent = 'Check yourself';
    const form = h('form', { class: 'study-quiz' });
    const score = h('p', { class: 'study-readout', 'aria-live': 'polite' });
    if (progress.quizBest !== null) score.textContent = `Your best so far: ${progress.quizBest} of ${QUIZ.length}.`;
    QUIZ.forEach((item, qi) => {
      const fs = h('fieldset', { class: 'study-q' }, h('legend', {}, h('span', { class: 'study-step' }, `${qi + 1} of ${QUIZ.length}`), item.q));
      item.options.forEach((o, i) => {
        const oid = `quiz-${qi}-${i}`;
        fs.append(h('div', { class: 'study-option' }, h('input', { type: 'radio', name: `quiz-${qi}`, id: oid, value: i }), h('label', { for: oid }, o)));
      });
      fs.append(h('p', { class: 'study-why', hidden: true }));
      form.append(fs);
    });
    const check = h('button', { type: 'submit', class: 'study-chip study-chip--primary' }, 'Check answers');
    const again = h('button', { type: 'reset', class: 'study-chip' }, 'Start again');
    form.append(h('div', { class: 'study-actions' }, check, again), score);
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      let right = 0;
      let answered = 0;
      QUIZ.forEach((item, qi) => {
        const fs = form.querySelectorAll<HTMLFieldSetElement>('.study-q')[qi];
        const picked = form.querySelector<HTMLInputElement>(`input[name="quiz-${qi}"]:checked`);
        const why = fs.querySelector<HTMLElement>('.study-why')!;
        fs.querySelectorAll<HTMLElement>('.study-option').forEach((opt, j) => (opt.dataset.state = picked && j === item.answer ? 'answer' : picked && j === Number(picked.value) ? 'chosen' : ''));
        if (!picked) {
          why.hidden = true;
          return;
        }
        answered++;
        const ok = Number(picked.value) === item.answer;
        if (ok) right++;
        why.hidden = false;
        why.textContent = `${ok ? 'Right.' : 'Not quite.'} ${item.why}`;
      });
      if (answered === QUIZ.length) {
        progress.quizBest = Math.max(progress.quizBest ?? 0, right);
        save(progress);
      }
      score.textContent =
        answered < QUIZ.length
          ? `${right} right so far. Answer all ${QUIZ.length} questions to record a score.`
          : `You scored ${right} of ${QUIZ.length}.${progress.quizBest !== null ? ` Your best: ${progress.quizBest}.` : ''}`;
    });
    form.addEventListener('reset', () => {
      form.querySelectorAll<HTMLElement>('.study-why').forEach((w) => (w.hidden = true));
      form.querySelectorAll<HTMLElement>('.study-option').forEach((o) => (o.dataset.state = ''));
      score.textContent = progress.quizBest !== null ? `Your best so far: ${progress.quizBest} of ${QUIZ.length}.` : '';
    });
    body.replaceChildren(h('p', { class: 'study-hint' }, `${QUIZ.length} questions across the six chapters. Your best score is saved on this device only.`), form);
  };

  const render = () => {
    const sig = `${view}:${view === 'chapter' ? chapter : ''}`;
    if (sig === rendered) return;
    rendered = sig;
    if (view === 'quiz') renderQuiz();
    else renderChapter(chapter);
    body.scrollTop = 0;
    for (const b of viewBtns) b.setAttribute('aria-pressed', String(b.dataset.studyView === view));
  };

  const setOpen = (open: boolean, focus = true) => {
    panel.hidden = !open;
    toggle.setAttribute('aria-expanded', String(open));
    document.documentElement.toggleAttribute('data-study', open);
    progress.open = open;
    save(progress);
    if (open) {
      render();
      if (focus) heading.focus({ preventScroll: true });
    } else if (focus && panel.contains(document.activeElement)) {
      toggle.focus({ preventScroll: true });
    }
  };

  toggle.addEventListener('click', () => setOpen(panel.hasAttribute('hidden')));
  panel.querySelector('[data-study-close]')!.addEventListener('click', () => setOpen(false));
  panel.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      setOpen(false);
    }
  });
  for (const b of viewBtns) {
    b.addEventListener('click', () => {
      view = b.dataset.studyView === 'quiz' ? 'quiz' : 'chapter';
      render();
    });
  }
  // Keep the materials card in step with the lab.
  store.subscribe((s, prev) => {
    if (s.lab.material !== prev.lab.material) materials?.sync();
  });

  setOpen(startOpen || opts.openOnMount === true, opts.openOnMount === true);

  return {
    setChapter(id) {
      if (id === chapter) return;
      chapter = id;
      if (!panel.hidden && view === 'chapter') render();
    },
    get isOpen() {
      return !panel.hidden;
    },
  };
}
