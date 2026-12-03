import { useId, useLayoutEffect, useRef, useState } from 'react';
import type { DateMoveResult } from '../application/rescheduleTasks';
import type { Task, TaskGroup, TaskList } from '../domain/task';
import type { DateActions } from './DateField';
import { Icon } from './Icon';
import { NamedButton } from './NamedButton';
import { Platform } from 'obsidian';
import { SelectableTaskRow } from './TaskRow';

export const rescheduleTaskKey = (task: Task) => JSON.stringify([task.id, task.path]);

export function RescheduleTasks({ includesHiddenOverdue, groups, today, saving, lists, bodies, dateActions, apply, exit }: {
 includesHiddenOverdue?: boolean; groups: TaskGroup[]; today: string; saving: boolean; lists: ReadonlyMap<string, TaskList>;
 bodies?: ReadonlyMap<string, string>;
 dateActions: DateActions; apply: (tasks: Task[], due: string) => Promise<DateMoveResult | undefined>; exit: () => void;
}) {
 const sectionId = useId();
 const container = useRef<HTMLElement>(null);
 const [selection, setSelection] = useState(new Set<string>());
 const [failures, setFailures] = useState<DateMoveResult['failures']>([]);
 const feedback = useRef<HTMLDivElement>(null);
 const tasks = groups.flatMap(group => group.tasks);
 const selected = tasks.filter(task => selection.has(rescheduleTaskKey(task)));
 const allSelected = tasks.length > 0 && selected.length === tasks.length;
 useLayoutEffect(() => {
  const element = container.current;
  (element?.querySelector<HTMLInputElement>('input[type=checkbox]') ?? element?.querySelector('button'))?.focus({ preventScroll: true });
 }, []);
 useLayoutEffect(() => {
  if (failures.length) {
   feedback.current?.focus({ preventScroll: true });
   feedback.current?.scrollIntoView({ block: 'nearest' });
  }
 }, [failures]);

 function select(items: Task[], checked: boolean): void {
  setSelection(previous => {
   const next = new Set(previous);
   for (const task of items) {
    const key = rescheduleTaskKey(task);
    if (checked) next.add(key);
    else next.delete(key);
   }
   return next;
  });
 }

 async function move(due: string): Promise<void> {
  const result = await apply(selected, due);
  if (!result) return;
  if (!result.failures.length) { exit(); return; }
  setFailures(result.failures);
  setSelection(new Set(result.failures.map(failure => rescheduleTaskKey(failure.task))));
 }

 const mobile = Platform.isMobile;
 const actions = <div className="todo-reschedule-actions">
  <button type="button" className="todo-quiet-button" disabled={saving} onClick={exit}>Cancel</button>
  <button type="button" className="mod-cta" aria-haspopup="menu" disabled={saving || !selected.length}
   onClick={event => dateActions(event.nativeEvent, undefined, due => { void move(due); })}>
   <Icon name="calendar" size={16}/>{saving ? 'Moving…' : 'Move to…'}
  </button>
 </div>;

 return <section ref={container} aria-labelledby={sectionId} className="todo-reschedule"
  onKeyDown={event => {
   if (event.key !== 'Escape' || saving || event.defaultPrevented) return;
   event.preventDefault();
   event.stopPropagation();
   exit();
  }}>
  <span id={sectionId} className="todo-visually-hidden">Reschedule tasks</span>
  <div className="todo-reschedule-toolbar">
   <div className="todo-reschedule-selection">
    <strong role="status">{selected.length ? selected.length + ' selected' : 'Select tasks to move'}</strong>
    {tasks.length > 0 && <button type="button" className="todo-quiet-button" disabled={saving}
     onClick={() => select(tasks, !allSelected)}>{allSelected ? 'Clear selection' : 'Select all'}</button>}
   </div>
   {!mobile && actions}
  </div>
  {includesHiddenOverdue && <p className="todo-muted">Includes older overdue tasks.</p>}
  {failures.length > 0 && <div ref={feedback} className="todo-reschedule-result todo-error" role="alert" tabIndex={-1}>
   <strong>{failures.length === 1 ? '1 task could not be moved' : failures.length + ' tasks could not be moved'}</strong>
   <ul>{failures.map(({task, message}) => <li key={rescheduleTaskKey(task)}>{task.title} · {message}</li>)}</ul>
  </div>}
  {!tasks.length && <p className="todo-empty">Nothing left to reschedule</p>}
  {groups.map(group => {
   const checked = group.tasks.every(task => selection.has(rescheduleTaskKey(task)));
   const action = checked ? 'Clear' : 'Select';
   const label = action + ' ' + group.key.toLowerCase();
   return <section key={group.key} className="todo-task-group" aria-labelledby={sectionId + group.key}>
    <header className="todo-group-heading">
     <h2><span id={sectionId + group.key} className="todo-group-label">{group.key}</span><span className="todo-muted">{group.tasks.length}</span></h2>
     {groups.length > 1 && <NamedButton type="button" className="todo-quiet-button" label={label} disabled={saving}
      onClick={() => select(group.tasks, !checked)}>{mobile ? action : label}</NamedButton>}
    </header>
    {group.tasks.map(task => <SelectableTaskRow key={rescheduleTaskKey(task)} task={task} today={today}
     listsByPath={lists} body={bodies?.get(task.path)} disabled={saving} checked={selection.has(rescheduleTaskKey(task))}
     change={value => select([task], value)}/>)}
   </section>;
  })}
  {mobile && actions}
 </section>;
}
