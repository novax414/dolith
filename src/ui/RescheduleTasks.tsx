import type { BulkChange } from '../application/bulkTasks';
import type { PickSelection } from './SelectionPicker';
import { showMenu } from './showMenu';
import { useId, useLayoutEffect, useRef, useState } from 'react';
import type { DateMoveResult } from '../application/rescheduleTasks';
import { localDate, VIEW_TITLES } from '../domain/task';
import type { Task, TaskGroup, TaskList } from '../domain/task';
import type { DateActions } from './DateField';
import { Icon } from './Icon';
import { NamedButton } from './NamedButton';
import { Menu, Platform } from 'obsidian';
import { SelectableTaskRow } from './TaskRow';

export const rescheduleTaskKey = (task: Task) => JSON.stringify([task.id, task.path]);

export function RescheduleTasks({ bulk, fromProjectNote, pickSelection, paged, includesHiddenOverdue, groups, today, saving, lists, bodies, dateActions, apply, exit }: {
 bulk: (tasks: Task[], change: BulkChange) => Promise<Pick<DateMoveResult, 'failures'> | undefined>;
 fromProjectNote?: string;
 pickSelection: PickSelection;
 paged?: boolean;
 includesHiddenOverdue?: ReadonlySet<string>; groups: TaskGroup[]; today: string; saving: boolean; lists: ReadonlyMap<string, TaskList>;
 bodies?: ReadonlyMap<string, string>;
 dateActions: DateActions; apply: (tasks: Task[], due?: string) => Promise<DateMoveResult | undefined>; exit: () => void;
}) {
 const sectionId = useId();
 const container = useRef<HTMLElement>(null);
 const [selection, setSelection] = useState(new Set<string>());
 const [editingTasks, setEditingTasks] = useState(false);
 const [failures, setFailures] = useState<DateMoveResult['failures']>([]);
 const feedback = useRef<HTMLDivElement>(null);
 const tasks = groups.flatMap(group => group.tasks);
 const selected = tasks.filter(task => selection.has(rescheduleTaskKey(task)));
 const allSelected = tasks.length > 0 && selected.length === tasks.length;
 const olderSelected = includesHiddenOverdue ? selected.filter(task => includesHiddenOverdue.has(task.path)).length : 0;
 useLayoutEffect(() => {
  const element = container.current;
  element?.focus({ preventScroll: true });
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

 function finish(result?: Pick<DateMoveResult, 'failures'>) {
  if (!result) return;
  if (!result.failures.length) { exit(); return; }
  setFailures(result.failures);
  setSelection(new Set(result.failures.map(failure => rescheduleTaskKey(failure.task))));
 }

 function more(event: MouseEvent, anchor: HTMLElement) {
  const menu = new Menu();
  if (!Platform.isMobile) menu.setUseNativeMenu(false);
  const applyChange = async (change: BulkChange, items = selected) => {
   setEditingTasks(true);
   const result = await bulk(items, change);
   finish(result);
   return !!result;
  };
  const eligible = fromProjectNote ? selected.filter(task => task.status !== 'done' && !task.todoPlanned) : selected;
  const planLabel = fromProjectNote && eligible.length && eligible.length < selected.length ? 'Add ' + eligible.length + ' to ' : 'Add to ';
  menu.addItem(item => item.setTitle(planLabel + VIEW_TITLES['my-day']).setIcon('sun').setDisabled(!!fromProjectNote && !eligible.length).onClick(() => {
   if (eligible.length) void applyChange({ plan: localDate(), ...(fromProjectNote ? { projectScope: fromProjectNote } : {}) }, eligible);
  }));
  const choices = [...lists.values()].filter(list => !list.archived);
  if (choices.length) menu.addItem(item => item.setTitle('Add to lists…').setIcon('list').onClick(() =>
   pickSelection({ title: 'Add to lists', choices, selected: [], listIcons: true, requireSelection: true,
    apply: paths => applyChange({ lists: paths }) }, anchor)));
  menu.addSeparator();
  for (const [status, title] of [['open', 'To do'], ['in-progress', 'In progress'], ['done', 'Complete']] as const) {
   menu.addItem(item => item.setTitle(title).onClick(() => { void applyChange(status); }));
  }
  showMenu(menu, event);
 }
 const mobile = Platform.isMobile;
 const actions = <div className="todo-reschedule-actions">
  <NamedButton type="button" className="todo-quiet-button" label="More task actions" aria-haspopup="menu" disabled={saving || !selected.length}
   onClick={event => more(event.nativeEvent, event.currentTarget)}>Actions <Icon name="more" size={14}/></NamedButton>
  <button type="button" className="mod-cta" aria-haspopup="menu" disabled={saving || !selected.length}
   onClick={event => dateActions(event.nativeEvent, undefined, due => { setEditingTasks(false); void apply(selected, due || undefined).then(finish); }, undefined, { allowRemoveDue: selected.some(task => task.due && !task.repeatRule) })}>
   <Icon name="calendar" size={16}/>{saving ? 'Saving…' : 'Move to…'}
  </button>
 </div>;

 return <section ref={container} aria-labelledby={sectionId} className="todo-reschedule" tabIndex={-1}
  onFocusCapture={event => {
   if (!mobile || !event.target.matches(':focus-visible')) return;
   const row = event.target.closest('.todo-reschedule-row');
   const footer = event.currentTarget.querySelector(':scope > .todo-reschedule-actions');
   if (!row || !footer) return;
   const overlap = row.getBoundingClientRect().bottom + 8 - footer.getBoundingClientRect().top;
   const view = row.closest('.view-content');
   if (overlap > 0 && view) view.scrollTop += overlap;
  }}
  onKeyDown={event => {
   if (event.key !== 'Escape' || saving || event.defaultPrevented) return;
   event.preventDefault();
   event.stopPropagation();
   exit();
  }}>
  <span id={sectionId} className="todo-visually-hidden">Reschedule tasks</span>
  <div className="todo-reschedule-toolbar">
   <div className="todo-reschedule-selection">
    <strong role="status">{selected.length ? selected.length + ' selected' : 'Select tasks'}</strong>
    {tasks.length > 0 && <button type="button" className="todo-quiet-button todo-reschedule-select-all" disabled={saving || allSelected}
     onClick={() => select(tasks, true)}>{paged ? 'Select page' : 'Select all'}</button>}
    {tasks.length > 0 && <button type="button" className="todo-quiet-button todo-reschedule-clear" aria-label="Clear selection" disabled={saving || !selected.length}
     onClick={() => setSelection(new Set())}>{mobile ? 'Clear' : 'Clear selection'}</button>}
    <NamedButton type="button" className="todo-icon-button todo-reschedule-close todo-glyph-close-button" label="Close selection" onClick={exit} disabled={saving}><Icon name="close"/></NamedButton>
   </div>
   {!mobile && actions}
  </div>
  {!!includesHiddenOverdue?.size && <p className="todo-muted">{olderSelected ? olderSelected + ' older overdue selected' :
   'Includes ' + includesHiddenOverdue.size + ' older overdue ' + (includesHiddenOverdue.size === 1 ? 'task' : 'tasks')}</p>}
  {failures.length > 0 && <div ref={feedback} className="todo-reschedule-result todo-error" role="alert" tabIndex={-1}>
   <strong>{failures.length === 1 ? '1 task could not be ' + (editingTasks ? 'updated' : 'moved') : failures.length + ' tasks could not be ' + (editingTasks ? 'updated' : 'moved')}</strong>
   <ul>{failures.map(({task, message}) => <li key={rescheduleTaskKey(task)}>{task.title} · {message}</li>)}</ul>
  </div>}
  {!tasks.length && <p className="todo-empty">Nothing left to reschedule</p>}
  {groups.map(group => {
   const checked = group.tasks.every(task => selection.has(rescheduleTaskKey(task)));
   const action = checked ? 'Clear' : 'Select';
   const label = action + ' ' + group.key.toLowerCase();
   return <section key={group.key} className="todo-task-group" aria-labelledby={group.key === 'tasks' ? sectionId : sectionId + group.key}>
    {group.key !== 'tasks' && <header className="todo-group-heading">
     <h2><span id={sectionId + group.key} className="todo-group-label">{group.key}</span><span className="todo-muted">{group.tasks.length}</span></h2>
     {groups.length > 1 && <NamedButton type="button" className="todo-quiet-button" label={label} disabled={saving}
      onClick={() => select(group.tasks, !checked)}>{mobile ? action : label}</NamedButton>}
    </header>}
    {group.tasks.map(task => <SelectableTaskRow key={rescheduleTaskKey(task)} task={task} today={today}
     listsByPath={lists} body={bodies?.get(task.path)} disabled={saving} checked={selection.has(rescheduleTaskKey(task))}
     change={value => select([task], value)}/>)}
   </section>;
  })}
  {mobile && actions}
 </section>;
}
