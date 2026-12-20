import { dueState, nextDate } from '../domain/task';
import { DATE_LOCALE } from './dateLocale';
import { Icon } from './Icon';

const shortDate = new Intl.DateTimeFormat(DATE_LOCALE, { day: 'numeric', month: 'short' });
const shortDateWithYear = new Intl.DateTimeFormat(DATE_LOCALE, { day: 'numeric', month: 'short', year: 'numeric' });

export function relativeDayLabel(day: string, today: string) {
 const relative = day === today ? 'Today' : day === nextDate(today) ? 'Tomorrow' : undefined;
 return relative ?? (day.slice(0, 4) === today.slice(0, 4) ? shortDate : shortDateWithYear)
  .format(new Date(day + 'T12:00:00'));
}
export function TaskDueLabel({ day, today, completed = false }: { day: string; today: string; completed?: boolean }) {
 const state = dueState(day, today);
 const date = relativeDayLabel(day, today);
 return <span className={day === today || !completed ? 'todo-date-' + state : undefined}>
  <Icon name="calendar" size={13}/>
  <span>{!completed && state === 'overdue' ? 'Overdue · ' : ''}{date}</span>
 </span>;
}
