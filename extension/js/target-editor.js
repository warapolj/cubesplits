import { h } from './dom.js';
import { formatShort, parseTime } from './format.js';
import { t } from './i18n.js';
import { DEFAULT_ID, MAX_PHASES, defaultSet, totalOf } from './targets.js';

// Works on a copy; onsave receives the edited sets and the id left open.
export function openTargetEditor({ sets, currentId, onsave }) {
  // Times stay as typed text until saving, so a half-typed value is not lost.
  const toDraft = (set) => ({
    id: set.id,
    name: set.name,
    phases: set.phases.map((p) => ({ name: p.name, avg: formatShort(p.avg), best: formatShort(p.best) })),
    total: { avg: formatShort(totalOf(set).avg), best: formatShort(totalOf(set).best) },
  });
  let drafts = sets.map(toDraft);
  let id = drafts.some((d) => d.id === currentId) ? currentId : drafts[0].id;
  let showErrors = false;
  const current = () => drafts.find((d) => d.id === id);

  const dialog = h('dialog', { class: 'editor', 'aria-labelledby': 'editor-title' });
  const body = h('div', { class: 'editor-body' });
  const error = h('p', { class: 'form-error', role: 'alert' });

  const input = (obj, key, label, isTime) => {
    const check = () => (isTime ? parseTime(obj[key]) !== null : obj[key].trim() !== '');
    const el = h('input', { type: 'text', value: obj[key], 'aria-label': label, class: isTime ? 'time' : 'name', maxlength: 60 });
    const mark = () => el.setAttribute('aria-invalid', String(showErrors && !check()));
    el.addEventListener('input', () => {
      obj[key] = el.value;
      mark();
      updateTotal();
    });
    mark();
    return el;
  };

  let totalCells = null;
  const updateTotal = () => {
    if (!totalCells) return;
    for (const key of ['avg', 'best']) {
      const parts = current().phases.map((p) => parseTime(p[key]));
      totalCells[key].textContent = parts.includes(null) ? '-' : formatShort(parts.reduce((a, b) => a + b, 0));
    }
  };

  function render() {
    const d = current();
    totalCells = d.phases.length ? { avg: h('td', {}), best: h('td', {}) } : null;
    const rows = d.phases.map((p, i) => h('tr', {},
      h('td', { class: 'num' }, String(i + 1)),
      h('td', {}, input(p, 'name', t('editorPhaseName', { n: i + 1 }))),
      h('td', {}, input(p, 'avg', `${t('editorAvg')} ${i + 1}`, true)),
      h('td', {}, input(p, 'best', `${t('editorBest')} ${i + 1}`, true)),
      h('td', {}, h('button', { type: 'button', class: 'icon', 'aria-label': t('editorRemove', { n: i + 1 }), title: t('editorRemove', { n: i + 1 }), onclick: () => { d.phases.splice(i, 1); render(); } }, '×'))));
    const totalRow = h('tr', { class: 'total' },
      h('td', {}),
      h('td', {}, t('total')),
      totalCells ? totalCells.avg : h('td', {}, input(d.total, 'avg', t('editorAvg'), true)),
      totalCells ? totalCells.best : h('td', {}, input(d.total, 'best', t('editorBest'), true)),
      h('td', {}));

    body.replaceChildren(
      h('div', { class: 'editor-sets' },
        h('label', {}, h('span', {}, t('editorSet')),
          h('select', { onchange: (e) => { id = e.target.value; render(); } },
            drafts.map((s) => h('option', { value: s.id, selected: s.id === id }, s.name || t('editorNewName'))))),
        h('button', { type: 'button', onclick: () => {
          id = `set${Date.now()}`;
          drafts.push({ id, name: t('editorNewName'), phases: [], total: { avg: '', best: '' } });
          render();
        } }, t('editorNew')),
        id === DEFAULT_ID
          ? h('button', { type: 'button', onclick: () => { drafts = drafts.map((s) => (s.id === id ? toDraft(defaultSet()) : s)); render(); } }, t('editorReset'))
          : h('button', { type: 'button', onclick: () => { drafts = drafts.filter((s) => s.id !== id); id = drafts[0].id; render(); } }, t('editorDelete'))),
      h('label', { class: 'editor-name' }, h('span', {}, t('editorName')), input(d, 'name', t('editorName'))),
      h('p', { class: 'note' }, t('editorHint')),
      h('table', {},
        h('thead', {}, h('tr', {}, h('th', {}), h('th', {}, t('phase')), h('th', {}, t('editorAvg')), h('th', {}, t('editorBest')), h('th', {}))),
        h('tbody', {}, rows, totalRow)),
      !d.phases.length && h('p', { class: 'note' }, t('editorNoPhases')),
      h('button', { type: 'button', disabled: d.phases.length >= MAX_PHASES, onclick: () => { d.phases.push({ name: t('phaseN', { n: d.phases.length + 1 }), avg: '', best: '' }); render(); } }, t('editorAdd')));
    // replaceChildren turns `false` into text, so drop it.
    for (const n of [...body.childNodes]) if (n.nodeType === Node.TEXT_NODE) n.remove();
    updateTotal();
  }

  const valid = (d) => d.name.trim() && (d.phases.length
    ? d.phases.every((p) => p.name.trim() && parseTime(p.avg) && parseTime(p.best))
    : parseTime(d.total.avg) && parseTime(d.total.best));

  function save() {
    const bad = drafts.find((d) => !valid(d));
    if (bad) {
      id = bad.id;
      showErrors = true;
      render();
      error.textContent = t('editorInvalid');
      body.querySelector('[aria-invalid="true"]')?.focus();
      return;
    }
    const result = drafts.map((d) => {
      const phases = d.phases.map((p) => ({ name: p.name.trim(), avg: parseTime(p.avg), best: parseTime(p.best) }));
      const set = { id: d.id, name: d.name.trim(), phases, total: { avg: parseTime(d.total.avg), best: parseTime(d.total.best) } };
      return { ...set, total: totalOf(set) };
    });
    dialog.close();
    onsave(result, id);
  }

  render();
  dialog.append(
    h('h2', { id: 'editor-title' }, t('editorTitle')),
    body,
    error,
    h('div', { class: 'editor-actions' },
      h('button', { type: 'button', onclick: () => dialog.close() }, t('cancel')),
      h('button', { type: 'button', class: 'primary', onclick: save }, t('save'))));
  dialog.addEventListener('close', () => dialog.remove());
  document.body.append(dialog);
  dialog.showModal();
}
