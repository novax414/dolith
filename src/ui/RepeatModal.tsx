import type { App } from 'obsidian';
import { createRoot } from 'react-dom/client';
import type { Root } from 'react-dom/client';
import { PluginModal } from './PluginModal';
import { RepeatPicker } from './RepeatField';
import type { RepeatRequest } from './RepeatField';

export class RepeatModal extends PluginModal {
 private root?: Root;

 constructor(app: App, private request: RepeatRequest) { super(app); }

 onOpen(): void {
  this.setTitle('Repeat');
  this.modalEl.addClass('todo-repeat-modal');
  this.contentEl.addClass('obsidian-todo-ui');
  this.root = createRoot(this.contentEl);
  this.root.render(<RepeatPicker rule={this.request.rule} due={this.request.due} disabled={false}
   apply={(rule, date) => {
    this.request.apply(rule, date);
    this.close();
   }}/>);
 }

 onClose(): void { this.root?.unmount(); this.root = undefined; this.contentEl.empty(); }
}
