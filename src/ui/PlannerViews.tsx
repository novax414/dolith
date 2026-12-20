import { isWindowElement } from './windowElement';
import { monthDays, shiftCalendarDay, weekDays } from '../domain/calendarWeek';
import type { CalendarPeriod } from './viewPreferences';
import type { WeekStart } from '../domain/calendarWeek';
import { DATE_LOCALE } from './dateLocale';
import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent, ReactNode } from 'react';
import type { Task, TaskStatus } from '../domain/task';
import { isDate, localDate } from '../domain/task';
import { boardGroups } from '../domain/planningViews';
import { NamedButton } from './NamedButton';
import { OptionMenu } from './OptionMenu';
import { Icon } from './Icon';
import { beginPointerDrag } from './showTaskDragPreview';
import type { DragHandlers, DragPoint } from './showTaskDragPreview';
import { registerTouchDrag } from './registerTouchDrag';

type RenderTask = (task: Task) => ReactNode;

export function PlannerBoard({ tasks, completed, render, move, reorder, disabled, add, editing, emptyMessage }: {
 add?: (status: Exclude<TaskStatus, 'done'>, trigger: HTMLButtonElement) => void; editing: boolean;
 tasks: Task[]; completed: boolean; render: RenderTask; emptyMessage?: string;
 move: (task: Task, status: TaskStatus) => void | Promise<void>;
 reorder?: (tasks: Task[], from: Task, to: Task, after: boolean) => void; disabled: boolean;
}) {
 const headingId = useId();
 const root = useRef<HTMLDivElement>(null);
 const drag = useRef<(() => void) | undefined>(undefined);
 const [target, setTarget] = useState<TaskStatus>();
 const [insertion, setInsertion] = useState<{ path: string; after: boolean }>();
 const groups = useMemo(() => boardGroups(tasks).filter(group => completed || group.status !== 'done'), [tasks, completed]);
 const dragHandlers = (source: HTMLElement, task: Task, siblings: Task[]): DragHandlers => {
  const board = root.current;
  const destination = (element: Element | null) => {
   const column = element?.closest<HTMLElement>('.todo-board-column');
   const status = column?.dataset.status as TaskStatus | undefined;
   return column && column.closest('.todo-board') === board && status !== task.status ? status : undefined;
  };
  const column = source.closest<HTMLElement>('.todo-board-column');
  const insert = (element: Element | null, point: DragPoint) => {
   if (!reorder || !board || !column || !element) return undefined;
   const { x, y } = point;
   if (!column.contains(element)) {
    if (element !== board && !element.contains(board)) return undefined;
    if (element.closest('.obsidian-todo-view') !== board.closest('.obsidian-todo-view')) return undefined;
    const lane = column.getBoundingClientRect();
    const left = board.getBoundingClientRect().left + board.clientLeft;
    if (y < lane.bottom || x < Math.max(lane.left, left) || x >= Math.min(lane.right, left + board.clientWidth)) return undefined;
   }
   const midpoint = (card: HTMLElement) => {
    const box = card.getBoundingClientRect();
    return box.top + box.height / 2;
   };
   let card = element.closest<HTMLElement>('[data-card-path]') ?? undefined;
   if (!card) {
    // Run the full-column lookup only when the pointer is over a gap, not over a target card.
    const cards = column.querySelectorAll<HTMLElement>('[data-card-path]');
    for (let index = 0; index < cards.length; index++) {
     const candidate = cards.item(index);
     card = candidate;
     if (y < midpoint(candidate)) break;
    }
   }
   if (!card || card === source) return undefined;
   return { path: card.dataset.cardPath!, after: y >= midpoint(card) };
  };
  const clear = () => { setTarget(undefined); setInsertion(undefined); };
  return {
   hover: (element, point) => {
    setTarget(destination(element));
    const next = insert(element, point);
    setInsertion(previous => previous?.path === next?.path && previous?.after === next?.after ? previous : next);
   },
   cancel: clear,
   drop: (element, point) => {
    clear();
    const status = destination(element);
    if (status) return move(task, status);
    const next = insert(element, point);
    const sibling = siblings.find(item => item.path === next?.path);
    if (next && sibling) reorder?.(siblings, task, sibling, next.after);
   },
  };
 };
 type PrepareTouch = Parameters<typeof registerTouchDrag>[1];
 const prepareTouch = useRef<PrepareTouch>(undefined);
 useEffect(() => {
  prepareTouch.current = target => {
   const win = root.current?.ownerDocument.defaultView;
   if (!win || !(isWindowElement(target, win))) return undefined;
   const row = target.closest<HTMLElement>('[data-card-path]');
   if (!row || row.closest('.todo-board') !== root.current) return undefined;
   const group = groups.find(item => item.status === row.closest<HTMLElement>('.todo-board-column')?.dataset.status);
   const task = group?.tasks.find(item => item.path === row.dataset.cardPath);
   return task && group ? { row, handlers: dragHandlers(row, task, group.tasks) } : undefined;
  };
 });
 useEffect(() => () => drag.current?.(), []);
 useEffect(() => {
  if (root.current && !disabled) return registerTouchDrag(root.current, target => prepareTouch.current?.(target), 'board');
  return undefined;
 }, [disabled]);
 return <>
  {emptyMessage && groups.every(group => !group.tasks.length) && <p className="todo-board-empty-message">{emptyMessage}</p>}
  <div className="todo-board" ref={root} data-board-creation={!!add || undefined}>
  {groups.map(group => {
   const status = group.status;
   return <section key={group.status} aria-labelledby={headingId + group.status} className="todo-board-column" data-status={group.status}
    data-drop-target={target === group.status}>
    <div className="todo-board-heading">
     <h2><span className="todo-status-dot" aria-hidden="true"/><span id={headingId + status}>{group.title}</span><span className="todo-board-count">{group.tasks.length}</span></h2>
     {add && status !== 'done' && <NamedButton type="button" className="todo-icon-button"
      label={'Add task to ' + group.title} disabled={disabled || editing} onClick={event => add(status, event.currentTarget)}>
      <Icon name="plus" size={16}/>
     </NamedButton>}
    </div>
    <div className="todo-board-cards">
     {group.tasks.map(task => <div className="todo-board-card" key={task.path} data-card-path={task.path} data-task-reorder={!disabled || undefined}
       data-drop={insertion?.path === task.path ? insertion.after ? 'after' : 'before' : undefined}
       onPointerDown={event => {
        if (disabled || event.pointerType === 'touch' || event.button !== 0) return;
        const source = event.currentTarget;
        drag.current?.();
        drag.current = beginPointerDrag(event.nativeEvent, source, dragHandlers(source, task, group.tasks));
       }}>
      {render(task)}
     </div>)}
    </div>
   </section>;
  })}
  </div>
 </>;
}

const monthLabel = new Intl.DateTimeFormat(DATE_LOCALE, { month: 'long', year: 'numeric', calendar: 'gregory' });
const dayLabel = new Intl.DateTimeFormat(DATE_LOCALE, { dateStyle: 'full', calendar: 'gregory' });
const weekRange = new Intl.DateTimeFormat(DATE_LOCALE, { day: 'numeric', month: 'short', calendar: 'gregory' });
const weekLabel = new Intl.DateTimeFormat(DATE_LOCALE, { weekday: 'short' });
const periodChoices = [{ value: 'week', label: 'Week' }, { value: 'month', label: 'Month' }] as const;
const agendaPageSize = 100;
const dayOffsets: Readonly<Record<string, number>> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };
function shiftMonth(date: string, offset: number): Date {
 const result = new Date(date + 'T12:00:00');
 result.setDate(1);
 result.setMonth(result.getMonth() + offset);
 return result;
}
export interface CalendarSelection { day: string; undated: boolean }

export function PlannerCalendar({ tasks, today, showCompleted, render, open, selection, select, undatedLabel, toggleUndated, reschedule, actions, disabled, period, choosePeriod, weekStart = 1 }: {
 tasks: Task[]; today: string; showCompleted: boolean; render: RenderTask; weekStart?: WeekStart; period: CalendarPeriod; choosePeriod: (period: CalendarPeriod) => void;
 open: (task: Task) => void; selection: CalendarSelection; select: (value: CalendarSelection) => void; undatedLabel?: string; toggleUndated: () => void;
 reschedule: (task: Task, date: string) => Promise<boolean>; actions: (event: MouseEvent, task: Task) => void; disabled: boolean;
}) {
 const { day: selected, undated } = selection;
 const expanded = period === 'month';
 const gridId = useId();
 const periodId = useId();
 const agenda = useRef<HTMLElement>(null);
 const grid = useRef<HTMLDivElement>(null);
 const todayButton = useRef<HTMLButtonElement>(null);
 const drag = useRef<(() => void) | undefined>(undefined);
 const [dropDay, setDropDay] = useState<string>();
 useEffect(() => () => drag.current?.(), [selected, period]);
 const activeDay = new Date(selected + 'T12:00:00');
 const first = shiftMonth(selected, 0);
 const days = expanded ? monthDays(first, weekStart, true) : weekDays(activeDay, weekStart);
 const periodLabel = expanded ? monthLabel.format(first) : weekRange.formatRange(days[0]!, days[6]!);
 const { scheduled, history } = useMemo(() => {
  const scheduled = new Map<string, Task[]>();
  const history = new Map<string, Task[]>();
  const append = (map: Map<string, Task[]>, date: string, task: Task) => {
   const rows = map.get(date) ?? [];
   rows.push(task);
   map.set(date, rows);
  };
  for (const task of tasks) {
   append(scheduled, task.due ?? '', task);
   if (showCompleted) for (const entry of task.occurrences ?? []) append(history, entry.plannedFor, task);
  }
  return { scheduled, history };
 }, [tasks, showCompleted]);
 function pick(date: string): boolean {
  if (!isDate(date)) return false;
  select({ day: date, undated: false });
  return true;
 }
 function moveDay(event: KeyboardEvent<HTMLButtonElement>, day: Date): void {
  const offset = dayOffsets[event.key];
  if (typeof offset !== 'number' || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
  event.preventDefault();
  const date = localDate(shiftCalendarDay(day, offset));
  if (!pick(date)) return;
  event.currentTarget.ownerDocument.defaultView?.requestAnimationFrame(() => {
   grid.current?.querySelector<HTMLButtonElement>('button[data-date="' + date + '"]')?.focus();
  });
 }
 const revealAgenda = useCallback((focusHeading = false) => {
  const win = agenda.current?.ownerDocument.defaultView;
  if (!win) return;
  const frame = win.requestAnimationFrame(() => {
   if (focusHeading) agenda.current?.querySelector('h2')?.focus({ preventScroll: true });
   agenda.current?.scrollIntoView({ block: 'nearest' });
  });
  return () => win.cancelAnimationFrame(frame);
 }, []);
 useEffect(() => undated ? revealAgenda() : undefined, [undated, revealAgenda]);
 const visible = scheduled.get(undated ? '' : selected) ?? [];
 const past = undated ? [] : history.get(selected) ?? [];
 const agendaKey = undated ? 'undated' : selected;
 const fullCount = visible.length + past.length;
 const [agendaPage, setAgendaPage] = useState<{ key: string; limit: number }>();
 const agendaFocus = useRef<{ key: string; index: number }>(null);
 const agendaLimit = agendaPage?.key === agendaKey ? agendaPage.limit : agendaPageSize;
 const moreCount = Math.min(agendaPageSize, fullCount - agendaLimit);
 useLayoutEffect(() => {
  if (agendaPage && agendaPage.key !== agendaKey) {
   agendaFocus.current = null;
   setAgendaPage(undefined);
   return;
  }
  const request = agendaFocus.current;
  if (!request || request.key !== agendaKey) return;
  agendaFocus.current = null;
  const row = agenda.current?.querySelector('.todo-task-list')?.children[request.index];
  const win = row?.ownerDocument.defaultView;
  const target = win && row instanceof win.HTMLButtonElement ? row : row?.querySelector<HTMLButtonElement>('button.todo-task-content');
  (target ?? agenda.current?.querySelector('h2'))?.focus({ preventScroll: true });
  target?.scrollIntoView({ block: 'nearest' });
 }, [agendaKey, agendaPage]);
 const destination = (offset: number) => localDate(expanded ? shiftMonth(selected, offset) : shiftCalendarDay(activeDay, offset * 7));
 const previous = destination(-1), next = destination(1);
 return <section className="todo-calendar-planning" data-period={period}>
  <div className="todo-planner-monthbar">
   <div className="todo-planner-period-nav">
    <h2 id={periodId} className="todo-planner-period-label" aria-live="polite">{periodLabel}</h2>
    <div className="todo-planner-month-arrows">
     <NamedButton className="todo-icon-button" type="button" label={'Previous ' + period} disabled={!isDate(previous)} onClick={() => pick(previous)}><Icon name="back"/></NamedButton>
     <NamedButton className="todo-icon-button todo-calendar-next" type="button" label={'Next ' + period} disabled={!isDate(next)} onClick={() => pick(next)}><Icon name="back"/></NamedButton>
    </div>
    <button ref={todayButton} className="todo-quiet-button todo-planner-today" type="button" onClick={() => pick(today)}>Today</button>
   </div>
   <div className="todo-planner-month-actions">
    <OptionMenu name="Calendar view" value={period} options={periodChoices} change={choosePeriod}/>
    {undatedLabel && <button type="button" className="todo-quiet-button todo-planner-undated" aria-pressed={undated} onClick={() => {
     if (undated && !visible.length) todayButton.current?.focus({ preventScroll: true });
     toggleUndated();
    }}>{undatedLabel}</button>}
   </div>
  </div>
  <div className="todo-planner-frame">
  {expanded && <div className="todo-planner-weekdays" aria-hidden="true">{days.slice(0, 7).map(day => <span key={day.getDay()}>{weekLabel.format(day)}</span>)}</div>}
  <div className="todo-planner-grid" id={gridId} ref={grid} role="group" aria-labelledby={periodId}>
   {days.map(day => {
    const date = localDate(day);
    const supportedDay = isDate(date);
    const entries = [
     ...(scheduled.get(date) ?? []).map(task => ({ task, completed: task.status === 'done', historic: false })),
     ...(history.get(date) ?? []).map(task => ({ task, completed: true, historic: true })),
    ];
    return <div key={date} className="todo-planner-cell" data-outside={expanded && day.getMonth() !== first.getMonth()}
     data-selected={!undated && selected === date} data-drop-target={dropDay === date} data-drop-date={supportedDay ? date : undefined}>
     <div className="todo-planner-cell-head">
     <NamedButton className="todo-planner-day" type="button" disabled={!supportedDay} aria-current={date === today ? 'date' : undefined}
      aria-pressed={!undated && selected === date} data-date={date} tabIndex={selected === date ? 0 : -1}
      onKeyDown={event => moveDay(event, day)} label={dayLabel.format(day) + (entries.length ? ', ' + entries.length + (entries.length === 1 ? ' task' : ' tasks') : '')} onClick={() => pick(date)}>
      {!expanded && <span className="todo-planner-weekday" aria-hidden="true">{weekLabel.format(day)}</span>}
      <span className="todo-planner-day-number">{day.getDate()}</span>
      {entries.length > 0 && <span className="todo-planner-day-count" aria-hidden="true">
       {entries.length > 1 ? entries.length : <span className="todo-planner-count-dot"/>}
      </span>}
     </NamedButton>
     {entries.length > 2 && <NamedButton type="button" className="todo-planner-more"
      label={entries.length - 2 + ' more tasks, ' + dayLabel.format(day)} onClick={event => { pick(date); revealAgenda(event.detail === 0); }}>+{entries.length - 2}</NamedButton>}
     </div>
     <div className="todo-planner-cell-tasks">
      {entries.slice(0, 2).map(({ task, completed, historic }) => <button type="button" key={task.path + ':' + historic}
       className="todo-planner-task" data-todo-touch-menu={!historic && !disabled || undefined} data-completed={completed} onClick={() => open(task)}
       onContextMenu={event => {
        if (!historic && !disabled) { event.preventDefault(); event.stopPropagation(); actions(event.nativeEvent, task); }
       }}
       onKeyDown={event => {
        if (historic || disabled || !(event.key === 'ContextMenu' || event.shiftKey && event.key === 'F10')) return;
        event.preventDefault();
        const button = event.currentTarget;
        const box = button.getBoundingClientRect();
        button.dispatchEvent(new button.ownerDocument.defaultView!.MouseEvent('contextmenu', {
         bubbles: true, cancelable: true, clientX: box.left + 8, clientY: box.bottom,
        }));
       }}
       onPointerDown={event => {
        if (completed || disabled) return;
        const source = event.currentTarget;
        const destination = (element: Element | null) => {
         const cell = element?.closest<HTMLElement>('[data-drop-date]');
         const date = cell?.dataset.dropDate;
         return cell && grid.current?.contains(cell) && date !== task.due ? date : undefined;
        };
        drag.current?.();
        drag.current = beginPointerDrag(event.nativeEvent, source, {
         hover: element => setDropDay(destination(element)),
         cancel: () => setDropDay(undefined),
         drop: element => { setDropDay(undefined); const date = destination(element); return date ? reschedule(task, date) : undefined; },
        });
       }}>
       {historic ? <Icon name="check" size={12}/> : task.repeatRule ? <Icon name="repeat" size={12}/> : null}
       <span>{task.title}</span>
      </button>)}
     </div>
    </div>;
   })}
  </div>
  </div>
  <section ref={agenda} className="todo-planner-agenda">
   <div className="todo-planner-agenda-heading">
    <h2 tabIndex={-1} aria-live="polite">{undated ? 'No date' : dayLabel.format(new Date(selected + 'T12:00:00'))}</h2>
    {!!fullCount && <span className="todo-muted">{fullCount} {fullCount === 1 ? 'task' : 'tasks'}</span>}
   </div>
   {!!fullCount && <div className="todo-task-list">
    {visible.slice(0, agendaLimit).map(render)}
    {past.slice(0, Math.max(0, agendaLimit - visible.length)).map((task, index) => <button key={task.path + ':' + index} className="todo-quiet-button todo-occurrence-marker" type="button"
     onClick={() => open(task)}>Completed · {task.title}</button>)}
   </div>}
   {moreCount > 0 && <button type="button" className="todo-quiet-button todo-planner-agenda-more" onClick={() => {
    agendaFocus.current = { key: agendaKey, index: agendaLimit };
    setAgendaPage({ key: agendaKey, limit: agendaLimit + moreCount });
   }}>Show {moreCount} more</button>}
   {!fullCount && <p className="todo-muted">{undated ? 'No tasks without a due date' : tasks.length ? 'No tasks scheduled for this day' : 'No tasks in this view'}</p>}
  </section>
 </section>;
}
