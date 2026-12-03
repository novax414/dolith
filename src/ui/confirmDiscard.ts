import { PluginModal } from './PluginModal';
import { App } from 'obsidian';
export function confirmDiscard(app: App, discard: () => void): void {
 class DiscardModal extends PluginModal {
  onOpen(): void {
  this.modalEl.addClass('todo-plugin-modal'); this.contentEl.addClass('obsidian-todo-ui');
   this.setTitle('Discard unsaved edits?');
   this.contentEl.createEl('p', { text: 'The note will stay unchanged.' });
   const actions = this.contentEl.createDiv({ cls: 'todo-dialog-actions' });
   actions.createEl('button', { text: 'Keep editing' }).onclick = () => this.close();
   actions.createEl('button', { text: 'Discard edits', cls: 'mod-warning' }).onclick = () => { this.close(); discard(); };
  }
 }
 new DiscardModal(app).open();
}
