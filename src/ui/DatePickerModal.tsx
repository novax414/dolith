import { hostFragment } from './hostFragment.ts';
import { PluginModal } from './PluginModal';
import { App, Menu, Platform } from 'obsidian';
import { createRoot } from 'react-dom/client';
import type { Root } from 'react-dom/client';
import { localDate, nextDate } from '../domain/task';
import { readWeekStart } from './calendarPreferences';
import { DatePicker } from './DatePicker';
import type { DateActionOptions, PlanningDate } from './DateField';
import { menuTarget, showMenu } from './showMenu';
export function dateActions(app: App, event: MouseEvent, value: string | undefined, change: (date: string) => void, planning?: PlanningDate, options?: DateActionOptions): void {
 const button = menuTarget(event)?.closest<HTMLElement>('button');
 const menu = new Menu(); if (!Platform.isMobile) menu.setUseNativeMenu(false);
 const title = (text: string): string | DocumentFragment => {
  if (Platform.isMobile) return text;
  const doc = (event.target as Node | null)?.ownerDocument || app.workspace.containerEl.ownerDocument;
  const fragment = hostFragment(doc); fragment.createSpan({ cls: 'todo-date-menu-label', text }); return fragment;
 };
 const plannedOnly = options?.plannedOnly;
 menu.addItem(item => item.setTitle(title(plannedOnly ? 'Plan for today' : planning ? 'Due today' : 'Today')).setIcon('calendar-check').onClick(() => change(localDate())));
 menu.addItem(item => item.setTitle(title(plannedOnly ? 'Plan for tomorrow' : planning ? 'Due tomorrow' : 'Tomorrow')).setIcon('calendar-plus').onClick(() => change(nextDate(localDate()))));
 menu.addItem(item => item.setTitle(title(plannedOnly ? 'Choose planned date…' : planning ? 'Choose due date…' : 'Pick a date...')).setIcon('calendar').onClick(activation => openDatePicker(app, value, date => { change(date); return true; }, button ?? undefined, activation?.detail === 0, plannedOnly ? 'Choose planned date' : planning ? 'Choose due date' : undefined)));
 if (value || options?.allowRemoveDue) { menu.addSeparator(); menu.addItem(item => item.setTitle(title(plannedOnly ? 'Clear planned date' : planning || options?.allowRemoveDue ? 'Remove due date' : 'Remove date')).setIcon('calendar-x').onClick(() => change(''))); }
 if (planning) {
  menu.addSeparator();
  menu.addItem(item => item.setTitle(title('Plan for today')).setIcon('sun').onClick(() => planning.change(localDate())));
  menu.addItem(item => item.setTitle(title('Choose planned date…')).setIcon('calendar').onClick(activation =>
   openDatePicker(app, planning.value, date => { planning.change(date); return true; }, button ?? undefined, activation?.detail === 0, 'Choose planned date')));
  if (planning.value) menu.addItem(item => item.setTitle(title('Clear planned date')).setIcon('calendar-x').onClick(() => planning.change('')));
 }
 showMenu(menu, event);
}
export function openDatePicker(app: App, value: string | undefined, choose: (date: string) => boolean | Promise<boolean>, anchor?: HTMLElement, keyboardFocus = false, title = 'Choose date'): void {
 new DatePickerModal(app, value || '', choose, keyboardFocus, title).openNear(anchor);
}

class DatePickerModal extends PluginModal {
 private root?: Root;
 private pending = false;
 private error = '';

 constructor(app: App, private value: string, private choose: (date: string) => boolean | Promise<boolean>, private keyboardFocus: boolean, private pickerTitle: string) { super(app); }

 onOpen(): void {
  this.setTitle(this.pickerTitle);
  this.modalEl.addClass('todo-calendar-modal');
  this.contentEl.addClass('obsidian-todo-ui');
  this.root = createRoot(this.contentEl);
  this.renderCalendar();
 }

 private async select(date: string): Promise<void> {
  if (this.pending) return;
  this.pending = true;
  this.error = '';
  this.renderCalendar();
  try {
   const applied = await this.choose(date);
   this.pending = false;
   if (applied) { this.close(); return; }
   this.error = 'Date could not be saved. Review the task and try again.';
  } catch (error) {
   this.error = String(error);
  }
  this.pending = false;
  this.renderCalendar();
 }

 private renderCalendar(): void {
  this.root?.render(<>
   <DatePicker weekStart={readWeekStart(this.app)} value={this.value} pending={this.pending} initialKeyboardFocus={this.keyboardFocus} choose={date => { void this.select(date); }} />
   {this.error && <p role="alert">{this.error}</p>}
  </>);
 }

 close(): void { if (!this.pending) super.close(); }
 onClose(): void { this.root?.unmount(); this.root = undefined; this.contentEl.empty(); }
}
