import { monthDays, shiftCalendarDay, weekDays } from '../domain/calendarWeek';
import type { CalendarPeriod } from './viewPreferences';
import type { WeekStart } from '../domain/calendarWeek';
import { DATE_LOCALE } from './dateLocale';
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent, ReactNode } from 'react';
import type { Task, TaskStatus } from '../domain/task';
import { localDate } from '../domain/task';
import { boardGroups } from '../domain/planningViews';
import { NamedButton } from './NamedButton';
import { Icon } from './Icon';
import { beginPointerDrag } from './showTaskDragPreview';
import type { DragHandlers, DragPoint } from './showTaskDragPreview';
import { registerTouchDrag } from './registerTouchDrag';

type RenderTask = (task: Task) => ReactNode;

export function PlannerBoard({ tasks, completed, render, move, reorder, disabled }: {
 tasks: Task[]; completed: boolean; render: RenderTask;
 move: (task: Task, status: TaskStatus) => void | Promise<void>;
 reorder?: (tasks: Task[], from: Task, to: Task, after: boolean) => void; disabled: boolean;
}) {
 const headingId = useId();
 const root = useRef<HTMLDivElement>(null);
 const drag = useRef<(() => void) | undefined>(undefined);
 const [target, setTarget] = useState<TaskStatus>();
 const [insertion, setInsertion] = useState<{ path: string; after: boolean }>();
 const groups = boardGroups(tasks).filter(group => completed || group.status !== 'done');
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
   const hit = element.closest<HTMLElement>('[data-card-path]');
   const cards = column.querySelectorAll<HTMLElement>('[data-card-path]');
   const card = hit ?? Array.from(cards).find(item => y < midpoint(item)) ?? cards[cards.length - 1];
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
   if (!win || !(target instanceof win.Element)) return undefined;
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
 return <div className="todo-board" ref={root}>
  {groups.map(group =>
   <section key={group.status} aria-labelledby={headingId + group.status} className="todo-board-column" data-status={group.status}
    data-drop-target={target === group.status}>
    <h2><span className="todo-status-dot" aria-hidden="true"/><span id={headingId + group.status}>{group.title}</span><span className="todo-board-count">{group.tasks.length}</span></h2>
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
   </section>)}
 </div>;
}

const monthLabel = new Intl.DateTimeFormat(DATE_LOCALE, { month: 'long', year: 'numeric', calendar: 'gregory' });
const dayLabel = new Intl.DateTimeFormat(DATE_LOCALE, { dateStyle: 'full', calendar: 'gregory' });
const weekRange = new Intl.DateTimeFormat(DATE_LOCALE, { day: 'numeric', month: 'short', calendar: 'gregory' });
const weekLabel = new Intl.DateTimeFormat(DATE_LOCALE, { weekday: 'short' });
const dayOffsets: Readonly<Record<string, number>> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };
function shiftMonth(date: string, offset: number): Date {
 const result = new Date(date + 'T12:00:00');
 result.setDate(1);
 result.setMonth(result.getMonth() + offset);
 return result;
}
export interface CalendarSelection { day: string; undated: boolean }

export function PlannerCalendar({ tasks, today, showCompleted, render, open, selection, select, undatedLabel, toggleUndated, reschedule, actions, disabled, period = 'week', togglePeriod, weekStart = 1 }: {
 tasks: Task[]; today: string; showCompleted: boolean; render: RenderTask; weekStart?: WeekStart; period?: CalendarPeriod; togglePeriod: () => void;
 open: (task: Task) => void; selection: CalendarSelection; select: (value: CalendarSelection) => void; undatedLabel?: string; toggleUndated: () => void;
 reschedule: (task: Task, date: string) => Promise<boolean>; actions: (event: MouseEvent, task: Task) => void; disabled: boolean;
}) {
 const { day: selected, undated } = selection;
 const expanded = period === 'month';
 const gridId = useId();
 const agenda = useRef<HTMLElement>(null);
 const grid = useRef<HTMLDivElement>(null);
 const drag = useRef<(() => void) | undefined>(undefined);
 const [dropDay, setDropDay] = useState<string>();
 useEffect(() => () => drag.current?.(), [selected, period]);
 const activeDay = new Date(selected + 'T12:00:00');
 const first = shiftMonth(selected, 0);
 const days = expanded ? monthDays(first, weekStart) : weekDays(activeDay, weekStart);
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
 function pick(date: string): void {
  select({ day: date, undated: false });
 }
 function moveDay(event: KeyboardEvent<HTMLButtonElement>, day: Date): void {
  const offset = dayOffsets[event.key];
  if (typeof offset !== 'number' || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
  event.preventDefault();
  const date = localDate(shiftCalendarDay(day, offset));
  pick(date);
  event.currentTarget.ownerDocument.defaultView?.requestAnimationFrame(() => {
   grid.current?.querySelector<HTMLButtonElement>('button[data-date="' + date + '"]')?.focus();
  });
 }
 const revealAgenda = useCallback(() => {
  const win = agenda.current?.ownerDocument.defaultView;
  if (!win) return;
  const frame = win.requestAnimationFrame(() => agenda.current?.scrollIntoView({ block: 'nearest' }));
  return () => win.cancelAnimationFrame(frame);
 }, []);
 useEffect(() => undated ? revealAgenda() : undefined, [undated, revealAgenda]);
 const visible = scheduled.get(undated ? '' : selected) ?? [];
 const past = undated ? [] : history.get(selected) ?? [];
 const navigate = (offset: number) => pick(localDate(expanded ? shiftMonth(selected, offset) : shiftCalendarDay(activeDay, offset * 7)));
 return <section className="todo-calendar-planning" data-period={period}>
  <div className="todo-planner-monthbar">
   <NamedButton className="todo-quiet-button todo-planner-period" type="button"
    label={(expanded ? 'Show week' : 'Show month') + ', ' + periodLabel}
    aria-expanded={expanded} aria-controls={gridId} onClick={togglePeriod}>
    <span className="todo-planner-period-label" aria-live="polite">{periodLabel}</span>
    <Icon name="back" size={16}/>
   </NamedButton>
   <div className="todo-planner-month-actions">
    <button className="todo-quiet-button" type="button" onClick={() => pick(today)}>Today</button>
    <div className="todo-planner-month-arrows">
     <NamedButton className="todo-icon-button" type="button" label={'Previous ' + period} onClick={() => navigate(-1)}><Icon name="back"/></NamedButton>
     <NamedButton className="todo-icon-button todo-calendar-next" type="button" label={'Next ' + period} onClick={() => navigate(1)}><Icon name="back"/></NamedButton>
    </div>
    {undatedLabel && <button type="button" className="todo-quiet-button todo-planner-undated" aria-pressed={undated} onClick={toggleUndated}>{undatedLabel}</button>}
   </div>
  </div>
  <div className="todo-planner-weekdays" aria-hidden="true">{days.slice(0, 7).map(day => <span key={day.getDay()}>{weekLabel.format(day)}</span>)}</div>
  <div className="todo-planner-grid" id={gridId} ref={grid}>
   {days.map(day => {
    const date = localDate(day);
    const entries = [
     ...(scheduled.get(date) ?? []).map(task => ({ task, completed: task.status === 'done', historic: false })),
     ...(history.get(date) ?? []).map(task => ({ task, completed: true, historic: true })),
    ];
    return <div key={date} className="todo-planner-cell" data-outside={expanded && day.getMonth() !== first.getMonth()}
     data-selected={!undated && selected === date} data-drop-target={dropDay === date} data-drop-date={date}>
     <NamedButton className="todo-planner-day" type="button" aria-current={date === today ? 'date' : undefined}
      aria-pressed={!undated && selected === date} data-date={date} tabIndex={selected === date ? 0 : -1}
      onKeyDown={event => moveDay(event, day)} label={dayLabel.format(day) + (entries.length ? ', ' + entries.length + (entries.length === 1 ? ' task' : ' tasks') : '')} onClick={() => pick(date)}>
      <span className="todo-planner-day-number">{day.getDate()}</span>
      {expanded ? <span className="todo-planner-day-preview" aria-hidden="true" data-completed={entries[0]?.completed}>
       {entries[0]?.task.title}
      </span> : entries.length > 0 && <span className="todo-planner-day-count" aria-hidden="true">{entries.length}</span>}
     </NamedButton>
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
      {entries.length > 2 && <button type="button" className="todo-planner-more" onClick={() => { pick(date); revealAgenda(); }}>+{entries.length - 2} more</button>}
     </div>
    </div>;
   })}
  </div>
  <section ref={agenda} className="todo-planner-agenda">
   <h2 aria-live="polite">{undated ? 'No date' : dayLabel.format(new Date(selected + 'T12:00:00'))}</h2>
   {!!(visible.length || past.length) && <div className="todo-task-list">
    {visible.map(render)}
    {past.map((task, index) => <button key={task.path + ':' + index} className="todo-quiet-button todo-occurrence-marker" type="button"
     onClick={() => open(task)}>Completed · {task.title}</button>)}
   </div>}
   {!visible.length && !past.length && <p className="todo-muted">No tasks</p>}
  </section>
 </section>;
}
