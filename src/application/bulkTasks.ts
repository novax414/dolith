import { matchesNoteScope, NOTE_SCOPE } from '../domain/task.ts';
import type { Task, TaskStore } from '../domain/task';
import type { TaskEditor } from './completeNoteTask';
import { completeNoteTask } from './completeNoteTask.ts';

export type BulkChange = 'open' | 'in-progress' | 'done' | { plan: string; projectScope?: string } | { lists: string[] };
type Failure = { task: Task; message: string };
export interface BulkTaskReceipt { message: string; undo: () => Promise<void>; }

export async function bulkTasks(store: Pick<TaskStore, 'readDocument' | 'saveDocument' | 'setTaskStatus'>, editor: TaskEditor, tasks: Task[], change: BulkChange) {
 const failures: Failure[] = [];
 let completed = 0;
 const undo: { task: Task; restore: () => Promise<void> }[] = [];
 async function read(task: Task) {
  if (!await editor.prepareTask(task)) throw Error('Resolve pending edits first.');
  const document = await store.readDocument(task);
  const current = document.task;
  if (current.id !== task.id || current.status !== task.status || current.due !== task.due ||
      JSON.stringify(current.occurrences) !== JSON.stringify(task.occurrences)) throw Error('Task changed. Review it first.');
  return document;
 }
 for (const task of tasks) {
  try {
   if (task.status === 'done' || change === task.status) continue;
   if (typeof change !== 'string' && 'plan' in change && change.projectScope && task.todoPlanned) continue;
   if (change === 'done') {
    await completeNoteTask(store, task, () => [editor]);
    completed++;
    continue;
   }
   const doc = await read(task);
   const current = doc.task;
   if (typeof change === 'string') {
    const saved = await store.setTaskStatus(current, change);
    editor.acceptTask(saved);
    undo.push({ task, restore: async () => {
     const latest = await read(saved.task);
     editor.acceptTask(await store.setTaskStatus(latest.task, current.status));
    } });
    continue;
   }
   const patch = 'plan' in change ? { todoPlanned: change.plan } :
    { lists: [...current.lists, ...new Set(change.lists.filter(path => !current.lists.includes(path)))] };
   if ('plan' in change && current.todoPlanned !== task.todoPlanned) throw Error('Plan changed. Review it first.');
   if ('plan' in change && change.projectScope && (!change.projectScope.startsWith(NOTE_SCOPE) ||
       !matchesNoteScope(current, change.projectScope))) throw Error('Task is no longer linked to this note.');
   if ('plan' in change ? current.todoPlanned === change.plan : change.lists.every(path => current.lists.includes(path))) continue;
   const saved = await store.saveDocument(doc, { ...current, body: doc.body, ...patch });
   editor.acceptTask(saved);
   undo.push({ task, restore: async () => {
    const latest = await read(saved.task);
    if ('plan' in change ? latest.task.todoPlanned !== saved.task.todoPlanned :
     JSON.stringify(latest.task.lists) !== JSON.stringify(saved.task.lists)) throw Error('Task changed since this action.');
    const previous = 'plan' in change ? { todoPlanned: current.todoPlanned } : { lists: current.lists };
    editor.acceptTask(await store.saveDocument(latest, { ...latest.task, body: latest.body, ...previous }));
   } });
  } catch (error) { failures.push({ task, message: error instanceof Error ? error.message : String(error) }); }
 }
 const receipt: BulkTaskReceipt | undefined = undo.length ? {
  message: undo.length + (undo.length === 1 ? ' task updated' : ' tasks updated'),
  undo: async () => {
   const errors: string[] = [];
   for (const entry of [...undo]) {
    try { await entry.restore(); undo.splice(undo.indexOf(entry), 1); }
    catch (error) { errors.push(entry.task.title + ' · ' + String(error)); }
   }
   if (errors.length) throw Error(errors.join('\n'));
  },
 } : undefined;
 return { failures, receipt, changed: completed + undo.length };
}
