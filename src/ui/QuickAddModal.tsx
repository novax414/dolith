import { Platform } from 'obsidian';
import type { App, TFile } from 'obsidian';
import { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import type { Root } from 'react-dom/client';
import type { NewTask, Snapshot, TaskStore } from '../domain/task';
import { PluginModal } from './PluginModal';
import { TaskForm } from './TaskForm';
import { taskFormControls } from './taskFormControls';

export interface LinkedQuickAddContext { note: TFile; selection?: string; }

export class QuickAddModal extends PluginModal {
 private root?: Root;
 private saving = false;
 constructor(private host: App, private store: TaskStore, private suggestDates: () => boolean,
  private dismissed?: () => void, private linked?: LinkedQuickAddContext) { super(host); }
 onOpen(): void {
  this.setTitle(this.linked ? 'Create linked task' : 'Quick add task');
  this.modalEl.addClass('todo-quick-add-modal');
  this.contentEl.addClass('obsidian-todo-view', 'obsidian-todo-ui');
  const root = this.root = createRoot(this.contentEl);
  this.root.render(<Composer app={this.host} store={this.store} suggestDates={this.suggestDates}
   linked={this.linked} isCurrent={() => this.root === root}
   setPending={pending => { this.saving = pending; }} close={() => this.close()}/>);
 }
 close(): void { if (!this.saving) super.close(); }
 shutdown(): void { super.close(); }
 onClose(): void {
  const root = this.root;
  this.root = undefined;
  this.saving = false;
  root?.unmount();
  this.dismissed?.();
 }
}

const empty: Snapshot = { tasks: [], lists: [], notes: [], issues: [] };
function Composer({ app, store, suggestDates, linked, isCurrent, setPending, close }: {
 app: App; store: TaskStore; suggestDates: () => boolean; linked?: LinkedQuickAddContext; isCurrent: () => boolean; setPending: (value: boolean) => void; close: () => void;
}) {
 const [snapshot, setSnapshot] = useState(empty);
 const [error, setError] = useState('');
 const [saving, setSaving] = useState(false);
 const inFlight = useRef(false);
 const input = useRef<HTMLInputElement>(null);
 const sourcePath = useRef(linked?.note.path);
 const initialTitle = linked?.selection?.replace(/\s+/gu, ' ').trim().slice(0, 180);
 useEffect(() => {
  let generation = 0;
  const refresh = () => {
   const current = ++generation;
   void store.snapshot().then(value => { if (current === generation) setSnapshot(value); })
    .catch((reason: unknown) => { if (current === generation) setError(reason instanceof Error ? reason.message : String(reason)); });
  };
  const stop = store.watch(refresh);
  refresh();
  if (!Platform.isMobile) input.current?.focus();
  return () => { generation++; stop(); };
 }, [store]);
 async function save(task: NewTask, keepOpen: boolean): Promise<boolean> {
  if (!isCurrent() || inFlight.current) return false;
  inFlight.current = true; setPending(true); setSaving(true); setError('');
  try {
   if (linked && task.related.some(path => path === sourcePath.current || path === linked.note.path) &&
       app.vault.getAbstractFileByPath(linked.note.path) !== linked.note) {
    throw Error('The related note no longer exists. Choose another note or remove the link.');
   }
   await store.createTask(task);
  } catch (reason) {
   if (isCurrent()) setError(reason instanceof Error ? reason.message : String(reason));
   return false;
  } finally {
   inFlight.current = false;
   if (isCurrent()) { setPending(false); setSaving(false); }
  }
  if (!isCurrent()) return false;
  if (!keepOpen) close();
  return true;
 }
 return <>
  {error && <p role="alert" className="todo-error">{error}</p>}
  <TaskForm {...taskFormControls(app, store, suggestDates, false)} store={store} snapshot={snapshot}
   initial={{ lists: [], ...(linked && { related: [linked.note.path], title: initialTitle }) }} titleInput={input} saving={saving} save={save} cancel={close} showCancelButton={false}/>
 </>;
}
