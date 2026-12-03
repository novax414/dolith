import { Icon } from './Icon';
import { NamedButton } from './NamedButton';
import { DATE_LOCALE } from './dateLocale';
import type { PickReminder, ReminderRequest } from './ReminderModal';

const reminderLabel = new Intl.DateTimeFormat(DATE_LOCALE, { dateStyle: 'medium', timeStyle: 'short' });

export function ReminderField({ request, pick, disabled, compact }: {
 request: ReminderRequest; pick: PickReminder; disabled: boolean; compact?: boolean;
}) {
 const value = request.reminderAt;
 const scheduled = value ? reminderLabel.format(new Date(value)) : undefined;
 return <NamedButton type="button" className="todo-property-action todo-reminder-trigger" data-empty={!scheduled}
  label={scheduled ? 'Reminder: ' + scheduled : 'Remind me'} aria-haspopup="dialog" disabled={disabled}
  onClick={event => pick(request, event.currentTarget)}>
  <Icon name="bell" size={16}/>{scheduled && <span>{scheduled}</span>}{!compact && !scheduled && 'Remind me'}
 </NamedButton>;
}

export function TaskTimeField({ request, pick, disabled }: {
 request: ReminderRequest; pick: PickReminder; disabled: boolean;
}) {
 const time = request.taskTime?.value;
 return <NamedButton type="button" className="todo-property-action" data-empty={!time}
  label={time ? 'Task time: ' + time : 'Add time'} aria-haspopup="dialog" disabled={disabled}
  onClick={event => pick({ ...request, timeOnly: true }, event.currentTarget)}>{time ?? 'Add time'}</NamedButton>;
}
