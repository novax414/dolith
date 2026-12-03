import { listAppearancePicker, listNameField } from './ListAppearancePicker';
import { PluginModal } from './PluginModal';
import { App, Notice, Platform } from 'obsidian';
import type { ListDocument } from '../domain/listDocument';
import type { TaskStore } from '../domain/task';
export class EditListModal extends PluginModal {
 private pending = false;
 constructor(app: App, private store: TaskStore, private document: ListDocument) { super(app); }
 onOpen(): void {
  this.modalEl.addClass('todo-plugin-modal'); this.contentEl.addClass('obsidian-todo-ui');
  this.setTitle('Edit list');
  const form = this.contentEl.createEl('form', { cls: 'todo-list-editor' });
  const { input: title, glyph } = listNameField(form, this.document.list.title);
  const appearance = listAppearancePicker(form, glyph, this.document.list);
  const body = form.createEl('label', { text: 'Description' }).createEl('textarea', { attr: { rows: '4' } });
  body.value = this.document.body;
  const error = form.createEl('p', { attr: { role: 'alert' } });
  const buttons = form.createDiv('modal-button-container');
  const cancel = buttons.createEl('button', { text: 'Cancel', attr: { type: 'button' } }); cancel.onclick = () => this.close();
  const save = buttons.createEl('button', { text: 'Save', cls: 'mod-cta', attr: { type: 'submit' } });
  const updateSave = () => { save.disabled = this.pending || !title.value.trim(); };
  title.addEventListener('input', updateSave);
  updateSave();
  form.onsubmit = event => {
   event.preventDefault(); if (this.pending) return; if (!title.value.trim()) { title.focus(); return; }
   this.pending = true; title.disabled = true; body.disabled = true; appearance.disable(true); save.disabled = true; cancel.disabled = true;
   void this.store.saveList(this.document, { title: title.value, body: body.value, archived: !!this.document.list.archived, appearance: appearance.read() }).then(warning => {
    if (warning) new Notice(warning, 10000);
    this.pending = false;
    this.close();
   }).catch((reason: unknown) => error.setText(String(reason))).finally(() => { this.pending = false; title.disabled = false; body.disabled = false; appearance.disable(false); updateSave(); cancel.disabled = false; });
  };
  if (!Platform.isMobile) title.focus();
 }
 close(): void { if (!this.pending) super.close(); }
 onClose(): void { this.contentEl.empty(); }
}
