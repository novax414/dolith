import { PluginModal } from './PluginModal';
import { App } from 'obsidian';
export class ActionConfirmModal extends PluginModal {
 private pending = false;
 constructor(app: App, private titleText: string, private message: string, private actionTitle: string, private action: () => Promise<boolean>, private blocked = false, private remember?: () => void) { super(app); }
 onOpen(): void {
  this.modalEl.addClass('todo-plugin-modal'); this.contentEl.addClass('obsidian-todo-ui');
  this.setTitle(this.titleText);
  this.contentEl.createEl('p', { text: this.message, cls: 'todo-confirm-message' });
  const error = this.contentEl.createEl('p', { attr: { role: 'alert' } });
  const remember = this.remember ? this.contentEl.createEl('label', { cls: 'todo-confirm-preference' }) : undefined;
  const checkbox = remember?.createEl('input', { attr: { type: 'checkbox' } });
  remember?.createSpan({ text: 'Don’t ask again for tasks' });
  const buttons = this.contentEl.createDiv('modal-button-container');
  const cancel = buttons.createEl('button', { text: 'Cancel' }); cancel.onclick = () => this.close();
  const confirm = buttons.createEl('button', { text: this.actionTitle, cls: 'mod-warning' }); confirm.disabled = this.blocked;
  confirm.onclick = () => {
   if (this.pending || this.blocked) return;
   this.pending = true; confirm.disabled = true; cancel.disabled = true;
   void this.action().then(applied => { if (applied) {
    this.pending = false;
    this.close();
    if (checkbox?.checked) this.remember?.();
   } else error.setText('Not applied. Close this dialog to review the task error, then reopen the action.'); }).catch((reason: unknown) => error.setText(String(reason))).finally(() => { this.pending = false; confirm.disabled = this.blocked; cancel.disabled = false; });
  };
  cancel.focus();
 }
 close(): void { if (!this.pending) super.close(); }
 onClose(): void { this.contentEl.empty(); }
}
