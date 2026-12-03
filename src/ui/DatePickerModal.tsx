import { PluginModal } from './PluginModal';
import { App, Menu, Platform } from 'obsidian';
import { createRoot } from 'react-dom/client';
import type { Root } from 'react-dom/client';
import { localDate, nextDate } from '../domain/task';
import { readWeekStart } from './calendarPreferences';
import { DatePicker } from './DatePicker';
import { showMenu } from './showMenu';
export function dateActions(app: App, event: MouseEvent, value: string | undefined, change: (date: string) => void): void {
 const target = event.target as Node | null;
 const button = target?.ownerDocument && target.instanceOf(target.ownerDocument.defaultView!.Element)
  ? target.closest<HTMLElement>('button')
  : undefined;
 const menu = new Menu(); if (!Platform.isMobile) menu.setUseNativeMenu(false);
 const title = (text: string): string | DocumentFragment => {
  if (Platform.isMobile) return text;
  const doc = (event.target as Node | null)?.ownerDocument || app.workspace.containerEl.ownerDocument;
  const fragment = doc.createDocumentFragment(); const label = doc.createElement('span'); label.className = 'todo-date-menu-label'; label.textContent = text; fragment.append(label); return fragment;
 };
 menu.addItem(item => item.setTitle(title('Today')).setIcon('calendar-check').onClick(() => change(localDate())));
 menu.addItem(item => item.setTitle(title('Tomorrow')).setIcon('calendar-plus').onClick(() => change(nextDate(localDate()))));
 menu.addItem(item => item.setTitle(title('Pick a date...')).setIcon('calendar').onClick(activation => openDatePicker(app, value, date => { change(date); return true; }, button ?? undefined, activation?.detail === 0)));
 if (value) { menu.addSeparator(); menu.addItem(item => item.setTitle(title('Remove date')).setIcon('calendar-x').onClick(() => change(''))); }
 showMenu(menu, event);
}
export function openDatePicker(app: App, value: string | undefined, choose: (date: string) => boolean | Promise<boolean>, anchor?: HTMLElement, keyboardFocus = false): void {
 new DatePickerModal(app, value || '', choose, keyboardFocus).openNear(anchor);
}

class DatePickerModal extends PluginModal {
 private root?: Root;
 private pending = false;
 private error = '';

 constructor(app: App, private value: string, private choose: (date: string) => boolean | Promise<boolean>, private keyboardFocus: boolean) { super(app); }

 onOpen(): void {
  this.setTitle('Choose date');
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
