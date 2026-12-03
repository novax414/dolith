import { useId } from 'react';
import { Icon } from './Icon';
import { DATE_LOCALE } from './dateLocale';
import { isDate, localDate, nextDate } from '../domain/task';
const dateLabel = new Intl.DateTimeFormat(DATE_LOCALE, { day: 'numeric', month: 'short', year: 'numeric' });
export type DateActions = (event: MouseEvent, value: string | undefined, change: (date: string) => void) => void;
export function DateField({ value, change, disabled = false, actions }: { value?: string; change: (date: string) => void; disabled?: boolean; actions: DateActions }) {
 const id = useId();
 const valid = isDate(value);
 const today = localDate();
 let label = 'Add date';
 if (valid) {
  if (value === today) label = 'Today';
  else if (value === nextDate(today)) label = 'Tomorrow';
  else label = dateLabel.format(new Date(value + 'T12:00:00'));
 }
 return <div className="todo-date-field"><span id={id + '-label'} className="todo-visually-hidden">Due date</span><button type="button" className="todo-property-action todo-date-action" data-empty={!valid} aria-labelledby={id + '-label ' + id + '-value'} aria-haspopup="menu" aria-invalid={!!value && !valid} disabled={disabled} onClick={event => actions(event.nativeEvent, value, change)}><Icon name="calendar"/><span id={id + '-value'}>{label}</span></button></div>;
}
