import { App, FuzzySuggestModal } from 'obsidian';
import type { TaskStore } from '../domain/task';
import { labelChoices } from './choiceLabels';
import { selectionPaths } from './selectionPaths';

export interface NoteChoice { path: string; title: string; context?: string }

export class NotePicker extends FuzzySuggestModal<NoteChoice> {
 private readonly labels: Map<NoteChoice, string>;
 private readonly paths;
 private stopTracking?: () => void;

 constructor(app: App, title: string, choices: NoteChoice[], private choose: (path: string, item: NoteChoice) => void, private store: Pick<TaskStore, 'watchRenames'>) {
  super(app);
  this.modalEl.addClass('todo-note-picker');
  this.setPlaceholder(title);
  this.labels = new Map(labelChoices(choices).map(({ choice, ambiguous }) => [choice, [choice.title, choice.context, ambiguous ? choice.path : undefined].filter(Boolean).join(' — ')]));
  this.paths = selectionPaths(choices.map(choice => choice.path));
 }

 async onOpen(): Promise<void> {
  this.stopTracking = this.store.watchRenames((oldPath, newPath) => this.paths.rename(oldPath, newPath));
  await super.onOpen();
 }

 onClose(): void {
  this.stopTracking?.();
  this.stopTracking = undefined;
  super.onClose();
 }

 getItems(): NoteChoice[] { return [...this.labels.keys()]; }
 getItemText(item: NoteChoice): string { return this.labels.get(item) ?? item.title; }
 onChooseItem(item: NoteChoice): void { this.choose(this.paths.resolve(item.path), item); }
}
