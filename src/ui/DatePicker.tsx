import { monthDays, weekdayColumn } from '../domain/calendarWeek';
import type { WeekStart } from '../domain/calendarWeek';
import { DATE_LOCALE } from './dateLocale';
import { useLayoutEffect, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { isDate, localDate } from '../domain/task';
import { Icon } from './Icon';
import { NamedButton } from './NamedButton';

function shiftDay(value: Date, amount: number): Date {
 const day = new Date(value);
 day.setDate(day.getDate() + amount);
 return day;
}

function shiftMonth(value: Date, amount: number): Date {
 const month = new Date(value);
 month.setDate(1);
 month.setMonth(month.getMonth() + amount);
 const last = new Date(month);
 last.setMonth(last.getMonth() + 1, 0);
 month.setDate(Math.min(value.getDate(), last.getDate()));
 return month;
}

function calendarDate(day: Date): string {
 const value = localDate(day);
 return day.getFullYear() > 0 ? value.padStart(10, '0') : value;
}

const monthLabel = new Intl.DateTimeFormat(DATE_LOCALE, { month: 'long', year: 'numeric', calendar: 'gregory' });
const fullDate = new Intl.DateTimeFormat(DATE_LOCALE, { dateStyle: 'full', calendar: 'gregory' });
const weekday = new Intl.DateTimeFormat(DATE_LOCALE, { weekday: 'short' });
const number = new Intl.NumberFormat(DATE_LOCALE);

function centerDayNumbers(calendar: HTMLElement, context: CanvasRenderingContext2D): void {
 const labels = Array.from(calendar.querySelectorAll<HTMLElement>('.todo-calendar-day-number'));
 const view = calendar.ownerDocument.defaultView;
 if (!view) return;
 for (const label of labels) label.style.removeProperty('transform');

 // A centered line box can still put the visible digits above or beside its center.
 const positions = labels.map(label => {
  const style = view.getComputedStyle(label);
  context.font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
  const ink = context.measureText(label.textContent ?? '');
  const line = label.getBoundingClientRect();
  const baseline = label.firstElementChild!.getBoundingClientRect().top;
  const square = label.parentElement!.getBoundingClientRect();
  const x = square.left + square.width / 2 - line.left - (ink.actualBoundingBoxRight - ink.actualBoundingBoxLeft) / 2;
  const y = square.top + square.height / 2 - baseline - (ink.actualBoundingBoxDescent - ink.actualBoundingBoxAscent) / 2;
  return { label, x, y };
 });
 for (const { label, x, y } of positions) {
  if (Number.isFinite(x) && Number.isFinite(y)) label.style.transform = `translate(${x}px, ${y}px)`;
 }
}

export function DatePicker({ value, choose, pending, initialKeyboardFocus = false, weekStart = 1 }: { value: string; choose: (date: string) => void; pending: boolean; initialKeyboardFocus?: boolean; weekStart?: WeekStart }) {
 const today = localDate();
 const [keyboardFocus, setKeyboardFocus] = useState(initialKeyboardFocus);
 const [active, setActive] = useState(() => new Date((isDate(value) ? value : today) + 'T12:00:00'));
 const month = shiftDay(active, 1 - active.getDate());
 const monthKey = calendarDate(month).slice(0, 7);
 const calendar = useRef<HTMLDivElement>(null);
 const dayButton = useRef<HTMLButtonElement>(null);
 const shouldFocus = useRef(true);
 const activeDate = calendarDate(active);
 useLayoutEffect(() => {
  const element = calendar.current;
  const context = element?.ownerDocument.adoptNode(createEl('canvas')).getContext('2d');
  if (!element || !context) return;
  context.textAlign = 'left';
  context.textBaseline = 'alphabetic';
  centerDayNumbers(element, context);
  const fonts = element.ownerDocument.fonts;
  const update = () => centerDayNumbers(element, context);
  fonts?.addEventListener('loadingdone', update);
  return () => fonts?.removeEventListener('loadingdone', update);
 }, [monthKey, today, value, weekStart]);
 useLayoutEffect(() => {
  if (shouldFocus.current) dayButton.current?.focus({ preventScroll: true });
  shouldFocus.current = false;
 }, [activeDate]);

 function move(day: Date, focus: boolean): void {
  if (!isDate(calendarDate(day))) return;
  shouldFocus.current = focus;
  setActive(day);
 }

 function key(event: KeyboardEvent<HTMLDivElement>): void {
  if (!(event.target instanceof event.currentTarget.ownerDocument.defaultView!.HTMLButtonElement) || !event.target.dataset.date) return;
  const offsets: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };
  const offset = offsets[event.key];
  const weekdayIndex = weekdayColumn(active, weekStart);
  let next: Date;
  if (offset !== undefined) next = shiftDay(active, offset);
  else if (event.key === 'Home' || event.key === 'End') next = shiftDay(active, (event.key === 'Home' ? 0 : 6) - weekdayIndex);
  else if (event.key === 'PageUp' || event.key === 'PageDown') next = shiftMonth(active, (event.key === 'PageUp' ? -1 : 1) * (event.shiftKey ? 12 : 1));
  else return;
  event.preventDefault();
  move(next, true);
 }

 const days = monthDays(month, weekStart);
 const weekdays = days.slice(0, 7).map(day => weekday.format(day));
 return <div ref={calendar} className="todo-calendar" data-month={monthKey} data-keyboard-focus={keyboardFocus}
  onKeyDownCapture={() => setKeyboardFocus(true)} onPointerDownCapture={() => setKeyboardFocus(false)} onKeyDown={key}>
  <div className="todo-calendar-header">
   <NamedButton type="button" className="todo-icon-button" label="Previous month" disabled={pending} onClick={() => move(shiftMonth(active, -1), false)}><Icon name="back"/></NamedButton>
   <strong aria-live="polite">{monthLabel.format(month)}</strong>
   <NamedButton type="button" className="todo-icon-button todo-calendar-next" label="Next month" disabled={pending} onClick={() => move(shiftMonth(active, 1), false)}><Icon name="back"/></NamedButton>
  </div>
  <div className="todo-calendar-weekdays" aria-hidden="true">
   {weekdays.map((label, index) => <span className="todo-calendar-weekday" key={index}>{label}</span>)}
  </div>
  <div className="todo-calendar-grid">
   {days.map(day => {
    const date = calendarDate(day);
    return <NamedButton key={date} type="button" ref={date === activeDate ? dayButton : undefined}
     label={fullDate.format(day)} data-date={date} data-outside={day.getMonth() !== month.getMonth()}
     aria-current={date === today ? 'date' : undefined} aria-pressed={date === value}
     tabIndex={date === activeDate ? 0 : -1} disabled={pending || !isDate(date)} onClick={() => choose(date)}>
     <span className="todo-calendar-day"><span className="todo-calendar-day-number">{number.format(day.getDate())}<span className="todo-calendar-baseline" aria-hidden="true"/></span></span>
    </NamedButton>;
   })}
  </div>

 </div>;
}
