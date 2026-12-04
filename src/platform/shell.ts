/** Shared chrome for platform pages: masthead navigation, global search and footer. */
import './platform.css';
import { h } from './dom';
import { SEARCH_INDEX, type SearchEntry } from './searchIndex';

export const SECTIONS = [
  { id: 'explore', label: 'Explore', href: '/explore/' },
  { id: 'simulate', label: 'Simulate', href: '/simulate/' },
  { id: 'quantum', label: 'Quantum', href: '/quantum/' },
  { id: 'academy', label: 'Academy', href: '/academy/' },
  { id: 'research', label: 'Research', href: '/research/' },
  { id: 'workbench', label: 'Workbench', href: '/workbench/' },
] as const;

export type SectionId = (typeof SECTIONS)[number]['id'];

/** Case- and accent-insensitive ranked search over the static index. */
export function search(q: string, index: SearchEntry[] = SEARCH_INDEX, limit = 12): SearchEntry[] {
  const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const terms = norm(q).split(/\s+/).filter(Boolean);
  if (!terms.length) return [];
  const scored: [number, SearchEntry][] = [];
  for (const e of index) {
    const title = norm(e.title);
    const hay = `${title} ${norm(e.section)} ${norm(e.keywords ?? '')} ${norm(e.summary ?? '')}`;
    let score = 0;
    let all = true;
    for (const t of terms) {
      if (!hay.includes(t)) {
        all = false;
        break;
      }
      score += title.startsWith(t) ? 6 : title.includes(t) ? 4 : 1;
    }
    if (all) scored.push([score, e]);
  }
  return scored.sort((a, b) => b[0] - a[0]).slice(0, limit).map(([, e]) => e);
}

function searchDialog(): { dialog: HTMLDialogElement; open: () => void } {
  const input = h('input', { class: 'p-search__input', type: 'search', placeholder: 'Search lessons, labs, equations, materials', 'aria-label': 'Search MATERIA', autocomplete: 'off', role: 'combobox', 'aria-expanded': 'true', 'aria-controls': 'p-search-results' }) as HTMLInputElement;
  const list = h('ol', { id: 'p-search-results', role: 'listbox', 'aria-label': 'Results' });
  const status = h('p', { class: 'sr-only', 'aria-live': 'polite' });
  const dialog = h('dialog', { class: 'p-search', 'aria-label': 'Search' }, input, list, status) as HTMLDialogElement;
  let sel = 0;
  const render = () => {
    const res = search(input.value);
    sel = Math.min(sel, Math.max(0, res.length - 1));
    list.replaceChildren(
      ...res.map((e, i) =>
        h('li', {}, h('a', { href: e.url, role: 'option', id: `p-sr-${i}`, 'aria-selected': String(i === sel) }, h('strong', {}, e.title), h('small', {}, `${e.section}${e.summary ? `: ${e.summary}` : ''}`))),
      ),
    );
    if (res.length) input.setAttribute('aria-activedescendant', `p-sr-${sel}`);
    else input.removeAttribute('aria-activedescendant');
    status.textContent = input.value ? `${res.length} result${res.length === 1 ? '' : 's'}` : '';
  };
  input.addEventListener('input', () => {
    sel = 0;
    render();
  });
  input.addEventListener('keydown', (e) => {
    const n = list.children.length;
    if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && n) {
      sel = (sel + (e.key === 'ArrowDown' ? 1 : n - 1)) % n;
      render();
      e.preventDefault();
    } else if (e.key === 'Enter' && n) (list.querySelectorAll('a')[sel] as HTMLAnchorElement).click();
  });
  dialog.addEventListener('click', (e) => e.target === dialog && dialog.close());
  return {
    dialog,
    open: () => {
      dialog.showModal();
      input.select();
      render();
    },
  };
}

export function mountShell(current: SectionId | null): HTMLElement {
  document.documentElement.classList.add('js');
  const s = searchDialog();
  const searchBtn = h('button', { class: 'p-search-btn', type: 'button', 'aria-haspopup': 'dialog' }, 'Search', h('kbd', {}, '/'));
  searchBtn.addEventListener('click', s.open);
  const head = h(
    'header',
    { class: 'p-head' },
    h('a', { class: 'p-brand', href: '/', 'aria-label': 'MATERIA, the experience' }, 'MATERIA', h('sup', {}, '®')),
    h(
      'nav',
      { class: 'p-nav', 'aria-label': 'Sections' },
      h('ol', {}, ...SECTIONS.map((x) => h('li', {}, h('a', { href: x.href, 'aria-current': x.id === current ? 'page' : null }, x.label)))),
    ),
    searchBtn,
  );
  document.addEventListener('keydown', (e) => {
    const t = e.target as HTMLElement;
    if (e.key === '/' && !e.metaKey && !e.ctrlKey && !/INPUT|TEXTAREA|SELECT/.test(t.tagName) && !t.isContentEditable) {
      e.preventDefault();
      s.open();
    }
  });
  const main = h('main', { id: 'main' });
  const foot = h(
    'footer',
    { class: 'p-foot' },
    h('p', {}, 'MATERIA is an educational project. Every number says where it comes from: experiment, calculation, simulation, or teaching data.'),
    h('p', {}, h('a', { href: '/validation/' }, 'Scientific validation'), ' · ', h('a', { href: '/' }, 'Back to the experience')),
  );
  document.body.replaceChildren(h('a', { class: 'skip', href: '#main' }, 'Skip to content'), head, main, foot, s.dialog);
  return main;
}

export function hero(eyebrow: string, title: string, lede: string): HTMLElement {
  return h('section', { class: 'p-hero' }, h('p', { class: 'p-eyebrow' }, eyebrow), h('h1', {}, title), h('p', { class: 'p-lede' }, lede));
}

export function section(id: string, num: string, title: string, intro?: string | Node): HTMLElement {
  return h(
    'section',
    { class: 'p-section', id, 'aria-labelledby': `${id}-title` },
    h('header', {}, h('span', { class: 'p-num' }, num), h('h2', { id: `${id}-title` }, title), intro ? (typeof intro === 'string' ? h('p', {}, intro) : intro) : null),
  );
}
