import { listAppearancePicker, listNameField } from './ListAppearancePicker';
import { PluginModal } from './PluginModal';
import { App } from 'obsidian';
import type { TaskStore } from '../domain/task';
export class CreateListModal extends PluginModal {
 private pending = false;
 constructor(app: App, private store: TaskStore) { super(app); }
 onOpen(): void {
  this.modalEl.addClass('todo-plugin-modal'); this.contentEl.addClass('obsidian-todo-ui');
  this.setTitle('New list');
  const form = this.contentEl.createEl('form', { cls: 'todo-list-editor' });
  const { input, glyph } = listNameField(form);
  const appearance = listAppearancePicker(form, glyph);
  const error = form.createEl('p', { attr: { role: 'alert' } });
  const actions = form.createDiv('modal-button-container');
  const cancel = actions.createEl('button', { text: 'Cancel', attr: { type: 'button' } }); cancel.onclick = () => this.close();
  const save = actions.createEl('button', { text: 'Create', cls: 'mod-cta', attr: { type: 'submit' } });
  const updateSave = () => { save.disabled = this.pending || !input.value.trim(); };
  input.addEventListener('input', updateSave);
  updateSave();
  form.onsubmit = event => {
   event.preventDefault(); if (this.pending) return; if (!input.value.trim()) { input.focus(); return; }
   this.pending = true; appearance.disable(true); input.disabled = true; save.disabled = true; cancel.disabled = true;
   void this.store.createList(input.value, appearance.read()).then(() => { this.pending = false; this.close(); }).catch((reason: unknown) => { error.setText(String(reason)); this.pending = false; appearance.disable(false); input.disabled = false; updateSave(); cancel.disabled = false; });
  };
  input.focus();
 }
 close(): void { if (!this.pending) super.close(); }
 onClose(): void { this.contentEl.empty(); }
}
