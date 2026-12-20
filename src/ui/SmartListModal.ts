import { listAppearancePicker, listNameField } from './ListAppearancePicker';
import { savedAppearances, savedFilters, saveSmartList } from '../storage/savedSmartLists';
import { isDate } from '../domain/taskDates';
import { DATE_LOCALE } from './dateLocale';
import { openDatePicker } from './DatePickerModal';
import { SelectionModal } from './SelectionModal';
import type { TaskStore } from '../domain/task';
import { Menu } from 'obsidian';
import type { App } from 'obsidian';
import { PluginModal } from './PluginModal';
import { filters, parseSmartList, smartCount } from '../domain/smartList';
import { localDate, nextDate } from '../domain/task';
import type { Snapshot } from '../domain/task';

const exactDateOption = 'choose-date';
const dateLabel = new Intl.DateTimeFormat(DATE_LOCALE, { dateStyle: 'medium' });

const labels = {
 text: 'Title contains', list: 'List', status: 'Status',
 due: 'Due date', planned: 'Planned for', important: 'Important', recurring: 'Recurring',
};
const choices = new Map(Object.entries({
 open: 'To do', 'in-progress': 'In progress', today: 'Today', tomorrow: 'Tomorrow',
 past: 'Before today', future: 'After today', none: 'No date', yes: 'Yes', no: 'No',
}));

export class ListFormModal extends PluginModal {
 private pending = false;
 private filterMenu?: Menu;
 constructor(app: App, private store: TaskStore, private snapshot?: Snapshot, private changed?: (source?: string) => void,
  private original?: string) { super(app); }

 onOpen(): void {
  this.setTitle(this.original ? 'Edit smart list' : 'New list');
  const current = parseSmartList(this.original ?? '');
  let snapshot = this.snapshot;
  this.modalEl.addClass('todo-list-form-modal');
  const form = this.contentEl.createEl('form', { cls: 'todo-list-form' });
  const body = form.createDiv('todo-list-form-body');
  const fields = new Map<string, HTMLInputElement | HTMLSelectElement>();
  const { input: title, glyph } = listNameField(body, current?.name);
  const titleLimit = title.maxLength;
  const modeRow = !this.original && snapshot ? body.createDiv('todo-list-mode') : undefined;
  const modeId = 'todo-list-mode-' + crypto.randomUUID();
  modeRow?.createEl('label', { text: 'Smart list', attr: { for: modeId } });
  const mode = modeRow?.createEl('input', { type: 'checkbox', attr: { id: modeId, role: 'switch' } });
  const staged = form.createDiv();
  staged.remove();
  const addRow = body.createDiv('todo-add-filter-row');
  const add = addRow.createEl('button', { cls: 'todo-add-filter', text: 'Add filter',
   attr: { type: 'button', 'aria-haspopup': 'menu', 'aria-expanded': 'false' } });
  const rows = new Map<string, HTMLDivElement>();
  const updateChoices = () => {
   addRow.hidden = Array.from(rows.values()).every(row => !row.hidden);
  };
  add.onclick = () => {
   this.filterMenu?.hide();
   const menu = new Menu().setUseNativeMenu(false);
   this.filterMenu = menu;
   add.setAttribute('aria-expanded', 'true');
   menu.onHide(() => {
    if (this.filterMenu !== menu) return;
    this.filterMenu = undefined;
    add.setAttribute('aria-expanded', 'false');
   });
   for (const key of Object.keys(labels) as (keyof typeof labels)[]) {
    const row = rows.get(key);
    if (!row?.hidden) continue;
    menu.addItem(item => item.setTitle(labels[key]).onClick(() => {
     if (!row.isConnected || !row.hidden) return;
     row.hidden = false;
     updateChoices();
     row.querySelector<HTMLElement>('input:not([type=hidden]), select, label button')?.focus();
    }));
   }
   const box = add.getBoundingClientRect();
   menu.showAtPosition({ x: box.left, y: box.bottom }, add.ownerDocument);
  };
  fields.set('name', title);
  if (snapshot) for (const key of Object.keys(labels) as (keyof typeof labels)[]) {
   const row = staged.createDiv('todo-filter-row');
   rows.set(key, row);
   row.hidden = !current?.[key];
   const label = row.createEl('label');
   const clear = row.createEl('button', { cls: 'todo-icon-button', attr: { type: 'button', 'aria-label': 'Remove filter: ' + labels[key] } });
   clear.setText('×');
   let reset = () => {
    const field = fields.get(key)!;
    field.value = '';
    field.dispatchEvent(new field.ownerDocument.defaultView!.Event('change'));
   };
   clear.onclick = () => {
    reset();
    row.hidden = true;
    updateChoices();
    add.focus();
    preview();
   };
   const fieldLabel = label.createSpan({ text: labels[key], attr: { id: modeId + '-label-' + key } });
   if (key !== 'text') label.addClass('todo-choice-filter');
   if (key === 'list') {
    const field = label.createEl('input', { type: 'hidden' });
    field.value = current?.list ?? '';
    fields.set(key, field);
    const picker = label.createEl('button', { attr: { type: 'button', 'aria-haspopup': 'dialog' } });
    const caption = picker.createSpan();
    caption.id = modeId + '-list-value';
    picker.setAttribute('aria-labelledby', fieldLabel.id + ' ' + caption.id);
    const describe = () => {
     const list = snapshot?.lists.find(item => item.path === field.value);
     const ambiguous = list && snapshot?.lists.some(item => item.path !== list.path && item.title === list.title);
     caption.setText(list && !ambiguous ? list.title : field.value || 'Any list');
    };
    reset = () => { field.value = ''; describe(); };
    describe();
    picker.onclick = () => new SelectionModal(this.app, {
     title: 'Filter by list', single: true, listIcons: true,
     choices: [{ path: '', title: 'Any list' }, ...(snapshot?.lists ?? [])],
     selected: field.value ? [field.value] : [],
     apply: ([path]) => {
      field.value = path ?? '';
      describe();
      preview();
     },
    }, this.store).openNear(picker);
    continue;
   }
   const options = filters[key];
   if (!options.length) {
    const input = label.createEl('input', { type: 'text' });
    input.value = current?.[key] ?? '';
    fields.set(key, input);
    continue;
   }
   const input = label.createEl('select', { cls: 'dropdown', attr: { 'aria-labelledby': fieldLabel.id } });
   input.createEl('option', { text: 'Any', value: '' });
   for (const value of options) input.createEl('option', { text: choices.get(value), value });
   if (key === 'due' || key === 'planned') {
    const picker = input.createEl('option', { text: 'Choose a date…', value: exactDateOption });
    let selected = current?.[key] ?? '';
    let exact: HTMLOptionElement | undefined;
    const selectDate = (date: string) => {
     if (!isDate(date)) return false;
     exact?.remove();
     exact = input.createEl('option', { text: dateLabel.format(new Date(date + 'T12:00:00')), value: date });
     picker.before(exact);
     selected = date;
     input.value = date;
     return true;
    };
    if (isDate(selected)) selectDate(selected);
    input.value = selected;
    input.onchange = () => {
     const next = input.value;
     if (next === exactDateOption) {
      input.value = selected;
      openDatePicker(this.app, isDate(selected) ? selected : undefined, date => {
       if (!input.isConnected || !selectDate(date)) return false;
       preview();
       return true;
      }, input, true);
     } else {
      selected = next;
     }
     preview();
    };
   } else {
    input.value = current?.[key] ?? '';
   }
   fields.set(key, input);
  }
  const appearance = listAppearancePicker(body, glyph,
   this.original ? savedAppearances(this.app).get(this.original) : undefined);
  const feedback = body.createEl('p', { attr: { role: 'status' } });
  const error = body.createEl('p', { attr: { role: 'alert' } });
  const buttons = form.createDiv('modal-button-container');
  const cancel = buttons.createEl('button', { text: 'Cancel', attr: { type: 'button' } });
  cancel.onclick = () => this.close();
  const submit = buttons.createEl('button', { text: this.original ? 'Save' : 'Create', cls: 'mod-cta', attr: { type: 'submit' } });
  const commit = (source: string) => {
   try {
    saveSmartList(this.app, source, appearance.read(), this.original);
   } catch (reason) {
    error.setText(String(reason));
    return;
   }
   this.close();
   this.changed?.(source);
  };
  function source() {
   return [...fields].filter(([, input]) => input.value.trim())
    .map(([key, input]) => key + ': ' + input.value.trim()).join('\n');
  }
  const isSmart = () => !!(this.original || mode?.checked);
  const preview = () => {
   const today = localDate();
   const smart = isSmart();
   const name = title.value.trim();
   const definition = smart ? source() : '';
   const filter = smart ? parseSmartList(definition) : undefined;
   const duplicate = filter && savedFilters(this.app).some(item => item !== this.original &&
    parseSmartList(item)?.name.toLocaleLowerCase() === filter.name.toLocaleLowerCase());
   const missing = filter?.list && !snapshot?.lists.some(item => item.path === filter.list);
   const validation = !smart ? '' : name.length > 80 ? 'Use up to 80 characters for a smart list name.' :
    duplicate ? 'Choose a different name.' : missing ? 'Choose an existing list.' :
    definition.length > 2048 ? 'The filter is too long. Shorten it before saving.' : '';
   feedback.toggleAttribute('data-error', !!validation);
   submit.disabled = this.pending || (smart ? !filter || !!validation : !name);
   feedback.setText(validation || (filter && snapshot ?
    'Matching tasks · ' + smartCount(snapshot.tasks, filter, today, nextDate(today)) :
    smart && name && !filter ? 'Choose at least one filter to create a smart list.' : ''));
   feedback.hidden = !feedback.textContent;
  };
  const filterRows = Array.from(staged.children);
  const setMode = () => {
   const smart = isSmart();
   form.classList.toggle('todo-list-editor', !smart);
   form.classList.toggle('todo-smart-form', smart);
   this.modalEl.classList.toggle('todo-smart-list-modal', smart);
   title.maxLength = smart ? 80 : titleLimit;
   if (smart) {
    appearance.element.before(...filterRows, addRow, feedback);
    updateChoices();
   } else {
    staged.append(...filterRows, addRow);
    appearance.element.after(feedback);
   }
   error.setText('');
   preview();
  };
  if (mode) mode.onchange = setMode;
  form.oninput = preview;
  form.onsubmit = event => {
   event.preventDefault();
   preview();
   if (submit.disabled) return;
   const definition = isSmart() ? source() : undefined;
   const setPending = (pending: boolean) => {
    this.pending = pending;
    appearance.disable(pending); title.disabled = pending; cancel.disabled = pending;
    if (mode) mode.disabled = pending;
    add.disabled = pending;
    body.querySelectorAll<HTMLInputElement | HTMLButtonElement | HTMLSelectElement>('.todo-filter-row :is(input,button,select)').forEach(control => { control.disabled = pending; });
    preview();
   };
   error.setText('');
   if (definition) {
    const path = parseSmartList(definition)?.list;
    if (!path) { commit(definition); return; }
    setPending(true);
    void this.store.snapshot().then(latest => {
     snapshot = latest;
     setPending(false);
     if (!latest.lists.some(list => list.path === path)) {
      error.setText('That list was moved or removed. Choose an existing list before saving.');
      rows.get('list')?.querySelector<HTMLButtonElement>('label button')?.focus();
      return;
     }
     if (!submit.disabled) commit(definition);
    }).catch((reason: unknown) => { error.setText(String(reason)); setPending(false); });
    return;
   }
   setPending(true);
   void this.store.createList(title.value, appearance.read())
    .then(() => { this.pending = false; this.close(); })
    .catch((reason: unknown) => { error.setText(String(reason)); setPending(false); });
  };
  setMode();
  title.focus();
 }
 close(): void { if (!this.pending) super.close(); }
 onClose(): void { this.filterMenu?.hide(); this.contentEl.empty(); }
}
