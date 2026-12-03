import { Platform } from 'obsidian';
import type { App } from 'obsidian';
import { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import type { Root } from 'react-dom/client';
import type { NewTask, Snapshot, TaskStore } from '../domain/task';
import { PluginModal } from './PluginModal';
import { TaskForm } from './TaskForm';
import { taskFormControls } from './taskFormControls';

export class QuickAddModal extends PluginModal {
 private root?: Root;
 private saving = false;
 constructor(private host: App, private store: TaskStore, private suggestDates: () => boolean,
  private dismissed?: () => void) { super(host); }
 onOpen(): void {
  this.setTitle('Quick add task');
  this.modalEl.addClass('todo-quick-add-modal');
  this.contentEl.addClass('obsidian-todo-view', 'obsidian-todo-ui');
  this.root = createRoot(this.contentEl);
  this.root.render(<Composer app={this.host} store={this.store} suggestDates={this.suggestDates}
   setPending={pending => { this.saving = pending; }} close={() => this.close()}/>);
 }
 close(): void { if (!this.saving) super.close(); }
 onClose(): void { this.root?.unmount(); this.root = undefined; this.dismissed?.(); }
}

const empty: Snapshot = { tasks: [], lists: [], notes: [], issues: [] };
function Composer({ app, store, suggestDates, setPending, close }: {
 app: App; store: TaskStore; suggestDates: () => boolean; setPending: (value: boolean) => void; close: () => void;
}) {
 const [snapshot, setSnapshot] = useState(empty);
 const [error, setError] = useState('');
 const [saving, setSaving] = useState(false);
 const inFlight = useRef(false);
 const input = useRef<HTMLInputElement>(null);
 useEffect(() => {
  let generation = 0;
  const refresh = () => {
   const current = ++generation;
   void store.snapshot().then(value => { if (current === generation) setSnapshot(value); })
    .catch((reason: unknown) => { if (current === generation) setError(String(reason)); });
  };
  const stop = store.watch(refresh);
  refresh();
  if (!Platform.isMobile) input.current?.focus();
  return () => { generation++; stop(); };
 }, [store]);
 async function save(task: NewTask): Promise<void> {
  if (inFlight.current) return;
  inFlight.current = true; setPending(true); setSaving(true); setError('');
  try {
   await store.createTask(task);
   setPending(false);
   close();
  } catch (reason) {
   inFlight.current = false; setPending(false); setSaving(false); setError(String(reason));
  }
 }
 return <>
  {error && <p role="alert" className="todo-error">{error}</p>}
  <TaskForm {...taskFormControls(app, store, suggestDates)} store={store} snapshot={snapshot}
   initial={{ lists: [] }} titleInput={input} saving={saving} save={save} cancel={close} showCancelButton={false}/>
 </>;
}
