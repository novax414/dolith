import { useId } from 'react';
import { Icon } from './Icon';
import { DATE_LOCALE } from './dateLocale';
import { isDate, localDate, nextDate } from '../domain/task';
const dateLabel = new Intl.DateTimeFormat(DATE_LOCALE, { day: 'numeric', month: 'short', year: 'numeric' });
export interface PlanningDate { value?: string; change: (date: string) => void }
export interface DateActionOptions { allowRemoveDue?: boolean; plannedOnly?: boolean }
export type DateActions = (event: MouseEvent, value: string | undefined, change: (date: string) => void, planning?: PlanningDate, options?: DateActionOptions) => void;
function dateText(value: string, today: string): string {
 if (value === today) return 'Today';
 if (value === nextDate(today)) return 'Tomorrow';
 return dateLabel.format(new Date(value + 'T12:00:00'));
}
export function DateField({ field = 'Due date', value, change, disabled = false, actions, planning }: { field?: 'Due date' | 'Planned for'; value?: string; change: (date: string) => void; disabled?: boolean; actions: DateActions; planning?: PlanningDate }) {
 const id = useId();
 const valid = isDate(value);
 const today = localDate();
 const plannedLabel = isDate(planning?.value) ? dateText(planning.value, today) : undefined;
 const label = valid ? dateText(value, today) : plannedLabel ? 'Plan: ' + plannedLabel : 'Add date';
 return <div className="todo-date-field"><span id={id + '-label'} className="todo-visually-hidden">{field}</span><button type="button" className="todo-property-action todo-date-action" data-empty={!valid && !plannedLabel} aria-describedby={valid && plannedLabel ? id + '-plan' : undefined} aria-labelledby={id + '-label ' + id + '-value'} aria-haspopup="menu" aria-invalid={!!value && !valid} disabled={disabled} onClick={event => actions(event.nativeEvent, value, change, planning, field === 'Planned for' ? { plannedOnly: true } : undefined)}><Icon name="calendar"/><span className="todo-date-values"><span id={id + '-value'}>{label}</span>{valid && plannedLabel && <span id={id + '-plan'} className="todo-date-planned">Plan: {plannedLabel}</span>}</span></button></div>;
}
