import { PLUGIN_NAME } from '../branding';
import { AbstractInputSuggest, Notice, PluginSettingTab } from 'obsidian';
import type { App, Plugin, Setting, TFolder } from 'obsidian';
import { OPTIONAL_SIDEBAR_VIEWS } from './sidebarViews';
import type { OptionalSidebarView } from './sidebarViews';
import { VIEW_TITLES } from '../domain/task';
import logo from '../../assets/logo.svg';
import type { WeekStart } from '../domain/calendarWeek';
import { readWeekStart } from './calendarPreferences';
import type { DataFolderStatus } from '../storage/dataFolder';
import type { ObsidianTaskStore } from '../storage/obsidianTaskStore';
import { KEEP_ADDING_KEY } from './taskFormControls';
import { TASK_TRASH_CONFIRMATION_KEY } from './NativeActions';

export const START_VIEWS = { last: 'Last used', 'my-day': 'My Day', today: 'Today', inbox: 'Inbox', all: 'All tasks' } as const;
export type StartView = keyof typeof START_VIEWS;
interface GeneralSettings {
 start: () => StartView;
 setStart: (value: StartView) => void;
 suggestions: () => boolean;
 setSuggestions: (value: boolean) => void;
 setWeekStart: (value: WeekStart) => void;
 canWrite: () => boolean;
}

const graphFilters = [
 { name: 'Show lists and open tasks', query: '[type:todo-list] OR ([type:todo-task] -[status:done])', target: 'Filters → Search files' },
 { name: 'Hide completed tasks', query: '-([type:todo-task] [status:done])', target: 'Filters → Search files' },
 { name: 'Color list nodes', query: '[type:todo-list]', target: 'Groups → New group' },
 { name: 'Color open task nodes', query: '[type:todo-task] -[status:done]', target: 'Groups → New group' },
];

const folderWarning: Partial<Record<DataFolderStatus, string>> = {
 missing: 'Folder missing. Select its current location before creating tasks or lists.',
 blocked: 'A file blocks this path. Choose a different folder.',
};

class DataFolderSuggest extends AbstractInputSuggest<TFolder> {
 protected getSuggestions(query: string): TFolder[] {
  const search = query.trim().replace(/\\/g, '/').toLowerCase();
  return this.app.vault.getAllFolders().filter(folder => folder.path.toLowerCase().includes(search))
   .sort((a, b) => Number(!a.path.toLowerCase().startsWith(search)) - Number(!b.path.toLowerCase().startsWith(search)) ||
    a.path.localeCompare(b.path));
 }
 renderSuggestion(folder: TFolder, element: HTMLElement): void {
  element.setText(folder.path);
 }
 selectSuggestion(folder: TFolder): void {
  this.setValue(folder.path);
  this.close();
 }
}

export class TodoSettings extends PluginSettingTab {
 constructor(app: App, plugin: Plugin, private isVisible: (view: OptionalSidebarView) => boolean,
  private setVisible: (view: OptionalSidebarView, visible: boolean) => void,
  private store: ObsidianTaskStore, private general: GeneralSettings) { super(app, plugin); }
 // Obsidian 1.13+ calls this method for rendering and settings search.
 getSettingDefinitions() {
  return [
   { name: PLUGIN_NAME, render: (setting: Setting) => this.addLogo(setting) },
   { type: 'group' as const, heading: 'General', items: [
    { name: 'Start page', desc: 'Used when opening a new task pane.', render: (setting: Setting) => {
     setting.addDropdown(dropdown => dropdown.addOptions(START_VIEWS).setValue(this.general.start()).onChange(value => {
      if (Object.prototype.hasOwnProperty.call(START_VIEWS, value)) this.general.setStart(value as StartView);
     }));
    }},
    { name: 'Suggest dates and repeats', desc: 'Offer suggestions when typing task names in English or Czech.', render: (setting: Setting) => {
     setting.addToggle(toggle => toggle.setValue(this.general.suggestions()).onChange(value => this.general.setSuggestions(value)));
    }},
    { name: 'Keep Quick Add open', desc: 'After Add, clear the title so you can enter another task.', render: (setting: Setting) => {
     setting.addToggle(toggle => toggle.setValue(this.app.loadLocalStorage(KEEP_ADDING_KEY) === true).onChange(value => {
      if (this.general.canWrite()) this.app.saveLocalStorage(KEEP_ADDING_KEY, value);
     }));
    }},
   ]},
   { type: 'group' as const, heading: 'Sidebar', items: [
    ...OPTIONAL_SIDEBAR_VIEWS.map(view => ({ name: 'Show ' + VIEW_TITLES[view], render: (setting: Setting) => this.addVisibilityToggle(setting, view) })),
   ]},
   { type: 'group' as const, heading: 'Calendar', items: [
    { name: 'Week starts on', desc: 'Applies to the calendar and date picker on this device.', render: (setting: Setting) => {
     setting.addDropdown(dropdown => dropdown.addOptions({ monday: 'Monday', sunday: 'Sunday' })
      .setValue(readWeekStart(this.app) === 0 ? 'sunday' : 'monday')
      .onChange(value => this.general.setWeekStart(value === 'sunday' ? 0 : 1)));
    }},
   ]},
   { type: 'group' as const, heading: 'Storage', items: [
    { name: 'Data folder', desc: 'Choose where new task, list and recovery notes are stored.', render: (setting: Setting) => this.addDataFolder(setting) },
    { name: 'Confirm before moving tasks to trash', render: (setting: Setting) => {
     setting.addToggle(toggle => toggle.setValue(this.app.loadLocalStorage(TASK_TRASH_CONFIRMATION_KEY) !== true).onChange(value => {
      if (this.general.canWrite()) this.app.saveLocalStorage(TASK_TRASH_CONFIRMATION_KEY, !value);
     }));
    }},
   ]},
   { type: 'group' as const, heading: 'Graph view', items: [
    ...graphFilters.map(({ name, query, target }) => ({
     name, desc: 'In Graph view, paste into ' + target + '.',
     render: (setting: Setting) => this.addCopyButton(setting, query),
    })),
   ]},
  ];
 }

 // The SDK still declares display as abstract; supported hosts render getSettingDefinitions.
 display(): void {}

 private addLogo(setting: Setting): void {
  setting.settingEl.addClass('todo-brand-setting');
  setting.nameEl.prepend(createEl('img', { cls: 'todo-brand-logo', attr: { src: logo, alt: '', width: '48', height: '48' } }));
 }

 private addVisibilityToggle(setting: Setting, view: OptionalSidebarView): void {
  setting.addToggle(toggle => toggle.setValue(this.isVisible(view)).onChange(visible => this.setVisible(view, visible)));
 }

 private addDataFolder(setting: Setting): void {
  const folder = this.store.dataFolder;
  setting.settingEl.addClass('todo-data-folder-setting');
  setting.setDesc('New task, list and recovery notes use this location on this device. Existing notes stay where they are.');
  const status = setting.descEl.createDiv({ cls: 'todo-data-folder-status', attr: { role: 'status' } });
  const refreshStatus = () => status.setText(folderWarning[folder.status] ?? '');
  refreshStatus();
  setting.addText(input => {
   input.setValue(folder.path).setPlaceholder('Plugins/ToDo');
   input.inputEl.setAttribute('aria-label', 'Data folder path');
   const suggest = new DataFolderSuggest(this.app, input.inputEl);
   suggest.limit = 30;
   setting.addButton(button => button.setButtonText('Save folder').onClick(() => {
    if (!this.general.canWrite()) return;
    try {
     const entered = input.getValue();
     if (folder.status === 'missing' && entered.trim().replace(/\\/g, '/').replace(/\/+$/, '') === folder.path) {
      status.setText('Folder missing. Select its current location or enter a new path.');
      return;
     }
     folder.choose(entered);
     input.setValue(folder.path);
     refreshStatus();
     new Notice('Data folder saved.');
    } catch (reason) {
     status.setText(reason instanceof Error ? reason.message : String(reason));
    }
   }));
  });
  setting.addButton(button => button.setButtonText('Copy path').onClick(async () => {
   try {
    await setting.settingEl.ownerDocument.defaultView!.navigator.clipboard.writeText(folder.path);
    new Notice('Data folder path copied.');
   } catch { new Notice('Could not copy the data folder path.'); }
  }));
 }

 private addCopyButton(setting: Setting, query: string): void {
  setting.addButton(button => button.setButtonText('Copy query').onClick(async () => {
   try {
    await setting.settingEl.ownerDocument.defaultView!.navigator.clipboard.writeText(query);
    new Notice('Graph query copied.');
   } catch { new Notice('Could not copy the graph query.'); }
  }));
 }
}
