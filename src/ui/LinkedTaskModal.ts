import { App, Notice, TFile } from 'obsidian';
import type { TaskStore } from '../domain/task';
import { PluginModal } from './PluginModal';

export class LinkedTaskModal extends PluginModal {
 private pending = false;

 constructor(app: App, private store: TaskStore, private note: TFile, private initialTaskName: string | undefined, private afterCreate?: (path: string) => boolean) { super(app); }

 onOpen(): void {
  this.setTitle(this.afterCreate ? 'Convert checkbox to task' : 'Create linked task');
  this.contentEl.addClass('obsidian-todo-ui');
  const form = this.contentEl.createEl('form', { cls: 'todo-linked-task-form' });
  const label = form.createEl('label', { cls: 'todo-linked-task-name' });
  label.createSpan({ text: 'Task name' });
  const input = label.createEl('input', { attr: { type: 'text', 'aria-required': 'true', maxlength: '180' } });
  input.value = (typeof this.initialTaskName === 'string' ? this.initialTaskName : '').replace(/\s+/g, ' ').trim().slice(0, 180);
  form.createDiv({ text: this.note.basename, cls: 'todo-linked-source todo-muted', attr: { 'aria-label': 'Related note: ' + this.note.basename } });
  let replace: HTMLInputElement | undefined;
  if (this.afterCreate) {
   const option = form.createEl('label', { cls: 'todo-convert-checkbox' });
   replace = option.createEl('input', { attr: { type: 'checkbox' } });
   replace.checked = true;
   option.createSpan({ text: 'Replace the checkbox with a link' });
  }
  const error = form.createEl('p', { attr: { role: 'alert' } });
  const actions = form.createDiv('modal-button-container');
  const cancel = actions.createEl('button', { text: 'Cancel', attr: { type: 'button' } });
  cancel.onclick = () => this.close();
  const create = actions.createEl('button', { text: 'Create task', cls: 'mod-cta', attr: { type: 'submit' } });
  const updateCreate = () => { create.disabled = this.pending || !input.value.trim(); };
  input.addEventListener('input', updateCreate);
  updateCreate();
  input.focus();
  form.onsubmit = event => {
   event.preventDefault();
   if (this.pending || !input.value.trim()) return;
   const note = this.note;
   if (this.app.vault.getAbstractFileByPath(note.path) !== note) { error.setText('The related note no longer exists.'); return; }
   const replaceCheckbox = replace?.checked === true;
   this.pending = input.disabled = create.disabled = cancel.disabled = true;
   if (replace) replace.disabled = true;
   void this.store.createTask({ title: input.value, lists: [], related: [note.path] }).then(path => {
    this.pending = false;
    let message = 'Linked task created.';
    if (replaceCheckbox) {
     try {
      message = this.afterCreate?.(path) ? 'Task created and linked from the note.' : 'Task created. The source note changed before the link could be inserted.';
     } catch {
      message = 'Task created. The source link could not be inserted.';
     }
    }
    new Notice(message);
    this.close();
   }, (reason: unknown) => {
    this.pending = input.disabled = cancel.disabled = false;
    updateCreate();
    if (replace) replace.disabled = false;
    error.setText(String(reason));
   });
  };
 }

 close(): void { if (!this.pending) super.close(); }

 onClose(): void { this.contentEl.empty(); }
}
