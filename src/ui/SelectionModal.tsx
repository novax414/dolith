import { PluginModal } from './PluginModal';
import { App } from 'obsidian';
import { createRoot } from 'react-dom/client';
import type { Root } from 'react-dom/client';
import type { TaskStore } from '../domain/task';
import { SelectionPicker } from './SelectionPicker';
import type { SelectionRequest } from './SelectionPicker';
import { selectionPaths } from './selectionPaths';

export class SelectionModal extends PluginModal {
 private root?: Root;
 private stopTracking?: () => void;
 private pending = false;

 constructor(app: App, private request: SelectionRequest, private store: Pick<TaskStore, 'watchRenames'>) { super(app); }

 onOpen(): void {
  this.modalEl.addClass('todo-selection-modal');
  this.containerEl.addClass('todo-selection-overlay');
  this.setTitle(this.request.title);
  this.contentEl.addClass('obsidian-todo-ui');
  this.root = createRoot(this.contentEl);
  const keys = [...this.request.choices.map(choice => choice.path), ...this.request.selected];
  const tracker = selectionPaths(keys);
  const request = { ...this.request, apply: async (paths: string[]) => {
   if (this.pending) return false;
   this.pending = true;
   try { return await this.request.apply(paths.map(path => tracker.resolve(path))) !== false; }
   finally { this.pending = false; }
  } };
  const render = (paths?: ReadonlyMap<string, string>) => this.root?.render(
   <SelectionPicker request={request} paths={paths} onApplied={() => this.close()} />,
  );
  this.stopTracking = this.store.watchRenames((oldPath, newPath) => {
   if (tracker.rename(oldPath, newPath)) render(new Map(keys.map(key => [key, tracker.resolve(key)])));
  });
  render();
 }

 close(): void { if (!this.pending) super.close(); }

 onClose(): void {
  this.stopTracking?.();
  this.stopTracking = undefined;
  this.root?.unmount();
  this.root = undefined;
  this.contentEl.empty();
 }
}
