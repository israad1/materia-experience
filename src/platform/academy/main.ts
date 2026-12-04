/** Academy: lessons with objectives, derivations, checked problems, a glossary and progress saved on this device. */
import { h, rich, tex } from '../dom';
import { hero, mountShell, section } from '../shell';
import { GLOSSARY, LESSONS, type Lesson, type Problem } from './lessons';

const KEY = 'materia.academy.v1';
interface Progress {
  done: string[];
  solved: string[];
}
const load = (): Progress => {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    return { done: Array.isArray(v.done) ? v.done : [], solved: Array.isArray(v.solved) ? v.solved : [] };
  } catch {
    return { done: [], solved: [] };
  }
};
const progress = load();
const save = () => {
  try {
    localStorage.setItem(KEY, JSON.stringify(progress));
  } catch {
    /* unavailable */
  }
  renderProgress();
};

/** Accept "3.14", "3,14", "−0.5", "8.7e5", "8.7×10^5". */
export function parseNumber(s: string): number {
  const t = s.trim().replace(/−/g, '-').replace(/,(?=\d{1,2}(\D|$))/, '.').replace(/\s|,/g, '').replace(/[×x]10\^?/i, 'e').replace(/[^\d.eE+-].*$/, '');
  return t ? Number(t) : NaN;
}
export const isCorrect = (p: Problem, typed: number) => Number.isFinite(typed) && Math.abs(typed - p.answer) <= Math.max(p.tol * Math.abs(p.answer), 1e-12);

const main = mountShell('academy');
main.append(hero('Academy', 'Learn the science behind the labs', 'Short lessons with derivations and worked problems, each tied to a laboratory where you can test the idea yourself. Your progress is saved on this device only.'));

const progressEl = h('p', { class: 'ctl__hint', 'aria-live': 'polite' });
function renderProgress(): void {
  const total = LESSONS.reduce((n, l) => n + l.problems.length, 0);
  progressEl.textContent = `${progress.done.length} of ${LESSONS.length} lessons completed, ${progress.solved.length} of ${total} problems solved.`;
  for (const l of LESSONS) {
    const tick = document.querySelector(`[data-tick="${l.id}"]`);
    if (tick) tick.textContent = progress.done.includes(l.id) ? 'Completed' : `${l.minutes} min`;
  }
}

const idx = section('lessons', '00', 'Lessons');
idx.append(
  h(
    'ul',
    { class: 'p-index' },
    ...LESSONS.map((l) => h('li', {}, h('a', { href: `#${l.id}` }, h('strong', {}, l.title), h('span', {}, `${l.level}. `, h('span', { 'data-tick': l.id }))))),
  ),
  progressEl,
);
main.append(idx);

function problemEl(l: Lesson, p: Problem, i: number): HTMLElement {
  const id = `${l.id}-p${i + 1}`;
  const input = h('input', { type: 'text', id, inputmode: 'decimal', autocomplete: 'off', 'aria-describedby': `${id}-fb` });
  const fb = h('p', { id: `${id}-fb`, class: 'ctl__hint', 'aria-live': 'polite' });
  const check = h('button', { class: 'btn', type: 'submit' }, 'Check');
  const form = h('form', { class: 'inline-form' }, input, p.unit ? h('span', { class: 'unit' }, p.unit) : null, check);
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const v = parseNumber(input.value);
    if (!Number.isFinite(v)) {
      fb.textContent = 'Enter a number, for example 3.14 or 8.7e5.';
      return;
    }
    if (isCorrect(p, v)) {
      fb.textContent = 'Correct.';
      fb.dataset.tone = 'good';
      if (!progress.solved.includes(id)) progress.solved.push(id);
      save();
    } else {
      fb.textContent = `Not quite. Check your units and working, or open the worked solution.`;
      fb.dataset.tone = 'error';
    }
  });
  return h(
    'li',
    { class: 'problem' },
    h('label', { for: id }, rich(p.q)),
    form,
    fb,
    h('details', {}, h('summary', {}, 'Worked solution'), ...p.solution.map((s) => h('p', {}, rich(s))), h('p', { class: 'ans' }, `Answer: ${Number(p.answer.toPrecision(5))} ${p.unit}`.trim())),
  );
}

LESSONS.forEach((l, n) => {
  const s = section(l.id, String(n + 1).padStart(2, '0'), l.title, `${l.level}, about ${l.minutes} minutes.`);
  const done = h('input', { type: 'checkbox', checked: progress.done.includes(l.id) });
  done.addEventListener('change', () => {
    progress.done = done.checked ? [...new Set([...progress.done, l.id])] : progress.done.filter((x) => x !== l.id);
    save();
  });
  s.append(
    h(
      'div',
      { class: 'lesson' },
      h('aside', { class: 'panel' }, h('h3', {}, 'You will be able to'), h('ul', {}, ...l.objectives.map((o) => h('li', {}, rich(o)))), h('h3', {}, 'Try it'), h('ul', {}, ...l.labs.map((x) => h('li', {}, h('a', { href: x.href }, x.label))))),
      h(
        'div',
        { class: 'lesson__body' },
        ...l.body.map((b) => (typeof b === 'string' ? h('p', {}, rich(b)) : h('div', { class: 'eq' }, tex(b.eq, true)))),
        h('h3', {}, 'Problems'),
        h('ol', { class: 'problems' }, ...l.problems.map((p, i) => problemEl(l, p, i))),
        h('h3', {}, 'Further reading'),
        h('ul', { class: 'refs' }, ...l.further.map((f) => h('li', {}, f))),
        h('label', { class: 'check' }, done, 'Mark this lesson as completed'),
      ),
    ),
  );
  main.append(s);
});

const gl = section('glossary', String(LESSONS.length + 1).padStart(2, '0'), 'Glossary');
gl.append(h('dl', { class: 'glossary' }, ...GLOSSARY.flatMap(([t, d]) => [h('dt', { id: `g-${t.toLowerCase().replace(/[^a-z]+/g, '-')}` }, t), h('dd', {}, d)])));
main.append(gl);
renderProgress();
