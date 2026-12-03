import { TaskRow } from './TaskRow';
import { TaskForm } from './TaskForm';
import type { TaskFormControls } from './TaskForm';
import type { ShowTaskMenu, TaskActionHandlers } from './NativeActions';
import type { TaskDocument } from '../domain/taskDocument';
import { DATE_LOCALE } from './dateLocale';
import { watchLocalDay } from './watchLocalDay';
import type { CompletionReceipt } from '../application/completeNoteTask';
import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { DAY_SCOPE, localDate, matchesNoteScope, selectTasks } from '../domain/task';
import type { NewTask, Snapshot, Task, TaskStatus, TaskStore } from '../domain/task';
import { noteTaskDefaults } from '../domain/noteTaskBlock';
import { Icon } from './Icon';
import { NamedButton } from './NamedButton';

interface Props {
 store: TaskStore;
 kind: 'day' | 'related';
 getScope: () => string | undefined;
 open: (scope: string, task?: Task) => Promise<void>;
 controls: TaskFormControls;
 showTaskMenu: ShowTaskMenu;
 prepareTask: (task: Task) => Promise<boolean>;
 acceptTask: (document: TaskDocument) => void;
 removeTask: (task: Task) => void;
 complete: (task: Task) => Promise<CompletionReceipt>;
}

const LIMIT = 8;
const noteDate = new Intl.DateTimeFormat(DATE_LOCALE, { day: 'numeric', month: 'short', year: 'numeric' });
const formatDate = (day: string) => noteDate.format(new Date(day + 'T12:00:00'));

export function EmbeddedTaskList({ store, kind, getScope, open, controls, showTaskMenu, prepareTask, acceptTask, removeTask, complete }: Props) {
 const headingId = useId();
 const [data, setData] = useState<{ scope: string | undefined; snapshot: Snapshot }>();
 const [loadError, setLoadError] = useState('');
 const [actionError, setActionError] = useState('');
 const [busy, setBusy] = useState(false);
 const [receipt, setReceipt] = useState<CompletionReceipt>();
 const [draftScope, setDraftScope] = useState<string>();
 const [created, setCreated] = useState<{ path: string; scope: string; outside: boolean }>();
 const [today, setToday] = useState(localDate);
 const section = useRef<HTMLElement>(null);
 const input = useRef<HTMLInputElement>(null);
 const add = useRef<HTMLButtonElement>(null);
 const openCreated = useRef<HTMLButtonElement>(null);
 const list = useRef<HTMLUListElement>(null);
 const alive = useRef(false);
 const writing = useRef(false);
 const revision = useRef(0);
 const focusCreated = useRef<string>(undefined);
 const restoreFocus = useRef<number | 'add' | undefined>(undefined);

 const refresh = useCallback(async () => {
  const request = ++revision.current;
  try {
   const snapshot = await store.snapshot();
   if (!alive.current || request !== revision.current) return;
   setData({ scope: getScope(), snapshot });
   setLoadError('');
  } catch {
   if (alive.current && request === revision.current) setLoadError('Could not load tasks.');
  }
 }, [getScope, store]);

 useEffect(() => {
  alive.current = true;
  const unwatch = store.watch(() => { void refresh(); });
  void refresh();
  return () => { alive.current = false; revision.current++; unwatch(); };
 }, [refresh, store]);

 useEffect(() => {
  const win = section.current?.ownerDocument.defaultView;
  return win ? watchLocalDay(win, setToday) : undefined;
 }, []);

 const scope = data?.scope;
 const rows = scope ? selectTasks(data.snapshot.tasks, scope) : [];
 const listsByPath = useMemo(() => new Map(data?.snapshot.lists.map(item => [item.path, item])), [data?.snapshot.lists]);
 const createdPath = created?.scope === scope ? created?.path : undefined;
 const createdIndex = rows.findIndex(task => task.path === createdPath);
 // Keep the preview bounded while making the newly saved task visible.
 const visibleRows = createdIndex >= LIMIT ? [...rows.slice(0, LIMIT - 1), rows[createdIndex]!] : rows.slice(0, LIMIT);
 const createdElsewhere = created?.outside && createdPath && createdIndex === -1
  ? data?.snapshot.tasks.find(task => task.path === createdPath) : undefined;
 const day = scope?.startsWith(DAY_SCOPE) ? scope.slice(DAY_SCOPE.length) : undefined;

 useLayoutEffect(() => {
  const target = restoreFocus.current;
  if (target === undefined || busy) return;
  restoreFocus.current = undefined;
  const checks = list.current?.querySelectorAll<HTMLInputElement>('input[type=checkbox]');
  const next = typeof target === 'number' && checks?.length ? checks[Math.min(target, checks.length - 1)] : add.current;
  const doc = next?.ownerDocument;
  if (next && doc && doc.activeElement === doc.body) next.focus({ preventScroll: true });
 }, [busy, receipt, data]);

 useLayoutEffect(() => {
  const path = focusCreated.current;
  if (!path || busy || createdPath !== path || draftScope) return;
  const buttons = list.current?.querySelectorAll<HTMLButtonElement>('.todo-task-content');
  const target = Array.from(buttons ?? []).find(button => button.closest('article')?.dataset.taskPath === path)
   ?? openCreated.current;
  if (!target) return;
  focusCreated.current = undefined;
  const doc = target.ownerDocument;
  if (doc.activeElement === doc.body || doc.activeElement === add.current) target.focus();
 }, [busy, createdPath, data, draftScope]);

 async function run(operation: () => Promise<unknown>, update: boolean): Promise<boolean> {
  if (writing.current || !alive.current) return false;
  writing.current = true;
  setBusy(true);
  setActionError('');
  try {
   if (getScope() !== scope) throw Error('The note changed. Review this list before continuing.');
   await operation();
   if (update && alive.current) await refresh();
   return true;
  } catch (error) {
   if (alive.current) {
    setActionError(error instanceof Error ? error.message : String(error));
    if (update) await refresh();
   }
   return false;
  } finally {
   writing.current = false;
   if (alive.current) setBusy(false);
  }
 }

 async function saveDraft(input: NewTask): Promise<void> {
  if (!scope || !input.title.trim()) return;
  await run(async () => {
   if (scope !== draftScope) throw Error('The note changed. Reopen Add task to use the new context.');
   const path = await store.createTask(input);
   if (alive.current) {
    focusCreated.current = path;
    setCreated({ path, scope, outside: !matchesNoteScope(input, scope) });
    setDraftScope(undefined);
   }
  }, true);
 }

 function cancelDraft(): void {
  flushSync(() => setDraftScope(undefined));
  add.current?.focus({ preventScroll: true });
 }

 async function changeStatus(task: Task, status: TaskStatus): Promise<void> {
  await run(async () => {
   if (status === 'done') {
    const result = await complete(task);
    if (alive.current) setReceipt(result);
    return;
   }
   if (!await prepareTask(task)) throw Error('Resolve the pending task edit before continuing.');
   acceptTask(await store.setTaskStatus(task, status));
  }, true);
 }

 async function changeImportant(task: Task, value: boolean): Promise<void> {
  await run(async () => {
   if (!await prepareTask(task)) throw Error('Resolve the pending task edit before continuing.');
   const document = await store.readDocument(task);
   acceptTask(await store.saveDocument(document, { ...document.task, body: document.body, important: value }));
  }, true);
 }

 function taskActions(task: Task): TaskActionHandlers {
  return {
   prepare: async () => !writing.current && getScope() === scope && await prepareTask(task),
   accept: acceptTask,
   edit: () => { if (scope) void run(() => open(scope, task), false); },
   important: value => changeImportant(task, value),
   status: value => changeStatus(task, value),
   complete: () => changeStatus(task, 'done'),
   run: operation => run(operation, true),
   changed: async deleted => { if (deleted) removeTask(task); },
  };
 }

 return <section ref={section} className="obsidian-todo-ui todo-embedded" aria-labelledby={headingId}
  onMouseDown={event => { if ((event.target as Element).closest('button, input, label')) event.stopPropagation(); }}
  onContextMenu={event => {
   event.stopPropagation();
   if (!(event.target as Element).closest('input')) event.preventDefault();
  }}>
  <header className="todo-embed-heading">
   <h3 id={headingId}>{day ? 'Tasks for ' + formatDate(day) : kind === 'day' ? 'Scheduled tasks' : 'Linked tasks'}</h3>
   {rows.length > LIMIT && scope && <button type="button" className="todo-embed-action" disabled={busy} onClick={() => { void run(() => open(scope), false); }}>Show all ({rows.length})</button>}
  </header>
  {loadError && <div className="todo-embed-error" role="alert">{loadError} <button type="button" className="todo-embed-action" onClick={() => { void refresh(); }}>Retry</button></div>}
  {!data && !loadError && <p className="todo-embed-empty" role="status">Loading tasks…</p>}
  {data && !scope && <p className="todo-embed-empty">{kind === 'day' ? <>Give this note a date in its name or add a Date property called <code>todoDay</code>.</> : 'This note is no longer available.'}</p>}
  {scope && <>
   {rows.length === 0 && <p className="todo-embed-empty">No open tasks</p>}
   {rows.length > 0 && <ul className="todo-embed-list" ref={list}>
    {visibleRows.map((task, index) => <li key={JSON.stringify([task.id, task.path])} className="todo-embed-item">
     <TaskRow task={task} today={today} boardCard={false} disabled={busy}
      listsByPath={listsByPath} body={data.snapshot.searchBodies?.get(task.path)} importantValue={!!task.important}
      important={() => { void changeImportant(task, !task.important); }}
      actions={event => { if (!writing.current) showTaskMenu(event, task, taskActions(task)); }}
      openTask={() => { void run(() => open(scope, task), false); }}
      complete={(_, check) => {
       if (check.ownerDocument.activeElement === check) restoreFocus.current = index;
       void changeStatus(task, 'done');
      }} />
    </li>)}
   </ul>}
   {draftScope === undefined ? <button ref={add} type="button" className="todo-embed-action todo-embed-add" disabled={busy} onClick={() => {
    setActionError('');
    flushSync(() => setDraftScope(scope));
    input.current?.focus();
   }}><Icon name="plus" size={16}/>Add task</button> :
    <TaskForm {...controls} store={store} snapshot={data.snapshot} initial={noteTaskDefaults(draftScope, data.snapshot.lists)}
     saving={busy} save={saveDraft} cancel={cancelDraft} titleInput={input} />}
   {createdElsewhere && <div className="todo-embed-receipt">
    <span role="status"><Icon name="check" size={14}/>Task added outside this list</span>
    <button ref={openCreated} type="button" className="todo-embed-action" disabled={busy}
     onClick={() => { void run(() => open('all', createdElsewhere), false); }}>Open task</button>
    <NamedButton type="button" className="todo-icon-button" label="Dismiss added task confirmation"
     onClick={() => { flushSync(() => setCreated(undefined)); add.current?.focus({ preventScroll: true }); }}><Icon name="close" size={14}/></NamedButton>
   </div>}
  </>}
  {receipt && <div className="todo-embed-receipt">
   <span role="status"><Icon name="check" size={14}/>{receipt.message}</span>
   <button type="button" className="todo-embed-action" disabled={busy}
    onClick={() => { restoreFocus.current = 'add'; void run(async () => {
     await receipt.undo();
     if (alive.current) setReceipt(undefined);
    }, true); }}>Undo</button>
   <NamedButton type="button" className="todo-icon-button" label="Dismiss confirmation"
    onClick={event => {
     const wasFocused = event.currentTarget === event.currentTarget.ownerDocument.activeElement;
     flushSync(() => setReceipt(undefined));
     if (wasFocused) (input.current ?? add.current)?.focus({ preventScroll: true });
    }}><Icon name="close" size={14}/></NamedButton>
  </div>}
  {actionError && <p className="todo-embed-error" role="alert">{actionError}</p>}
 </section>;
}
