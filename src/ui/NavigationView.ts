import { SMART_VIEWS, VIEW_TITLES, localDate, smartViewCounts, listTaskCounts } from '../domain/task';
import { appendMissing, moveWithinOrder, orderByKeys, readOrder } from '../domain/manualOrder';
import { SIDEBAR_MARKERS } from './sidebarViews';
import { watchLocalDay } from './watchLocalDay';
import { NativeActions } from './NativeActions';
import { registerRowReorder } from './registerRowReorder';
import { registerTouchMenus } from './touchMenus';
import { nameControl } from './nameControl';
import { ItemView, WorkspaceLeaf, setIcon } from 'obsidian';
import { CreateListModal } from './CreateListModal';
import type { SmartView, TaskList, TaskStore } from '../domain/task';
import type { ListAppearance } from '../domain/listAppearance';
import { PLUGIN_NAME } from '../branding';

const LIST_ORDER_KEY = 'obsidian-todo-sidebar-list-order';
export const NAV_TYPE = 'obsidian-todo-navigation';
export class NavigationView extends ItemView {
 private stop?: () => void; private stopDay?: () => void; private stopMenus?: () => void;
 private actions = new NativeActions(this.app, this.store);
 private stopReorder?: () => void;
 private archivedOpen = false; private revision = 0;
 private loadError?: HTMLElement;
 private nav?: HTMLElement; private smart?: HTMLElement; private lists?: HTMLElement;
 private archiveSection?: HTMLElement; private archiveLists?: HTMLElement; private archiveToggle?: HTMLButtonElement;
 private readonly headingId = 'todo-nav-' + crypto.randomUUID();
 constructor(leaf: WorkspaceLeaf, private store: TaskStore, private selected: () => string, private navigate: (scope: string, win: Window) => Promise<void>, private hidden: () => readonly SmartView[] = () => []) { super(leaf); }
 getViewType(): string { return NAV_TYPE; }
 getDisplayText(): string { return PLUGIN_NAME + ' navigation'; }
 getIcon(): string { return 'list-checks'; }
 onOpen(): Promise<void> {
  if (!this.nav) this.build();
  this.contentEl.addClass('todo-native-navigation'); this.stopMenus?.(); this.stopMenus = registerTouchMenus(this.contentEl);
  this.stopReorder?.();
  const active = registerRowReorder(this.lists!, (from, to, after) => this.reorder(this.lists!, from, to, after));
  const archive = registerRowReorder(this.archiveLists!, (from, to, after) => this.reorder(this.archiveLists!, from, to, after));
  this.stopReorder = () => { active(); archive(); };
  this.stopDay = watchLocalDay(this.contentEl.win, () => { void this.refresh(); }); this.stop = this.store.watch(() => { void this.refresh(); }); return this.refresh();
 }
 private keys(container: HTMLElement): string[] {
  return Array.from(container.children, child => child.getAttribute('data-order-key')).filter((key): key is string => !!key);
 }
 private reorder(container: HTMLElement, from: string, to: string, after: boolean): void {
  const rows = Array.from(container.children) as HTMLElement[];
  const source = rows.find(row => row.dataset.orderKey === from);
  const target = rows.find(row => row.dataset.orderKey === to);
  if (!source || !target || source === target) return;
  const order = readOrder(this.app.loadLocalStorage(LIST_ORDER_KEY));
  this.app.saveLocalStorage(LIST_ORDER_KEY, moveWithinOrder(order, this.keys(container), from, to, after));
  const focused = source.contains(container.ownerDocument.activeElement);
  if (after) target.after(source);
  else target.before(source);
  if (focused) source.querySelector('button')?.focus({ preventScroll: true });
 }
 private build(): void {
  this.contentEl.empty(); this.contentEl.createEl('h3', { text: PLUGIN_NAME, attr: { id: this.headingId } });
  this.loadError = this.contentEl.createEl('p', { cls: 'todo-error', attr: { role: 'alert' } });
  this.loadError.hidden = true;
  this.nav = this.contentEl.createEl('nav', { cls: 'todo-navigation', attr: { 'aria-labelledby': this.headingId } }); this.smart = this.nav.createDiv('todo-navigation-smart');
  const custom = this.nav.createDiv('todo-navigation-custom');
  custom.setAttribute('role', 'group');
  nameControl(custom, 'Lists');
  const add = custom.createEl('button', { cls: 'todo-navigation-action', attr: { type: 'button' } });
  setIcon(add.createSpan({ cls: 'todo-list-marker', attr: { 'aria-hidden': 'true' } }), 'plus');
  add.createSpan({ text: 'New list' });
  add.onclick = () => new CreateListModal(this.app, this.store).open();
  this.lists = custom.createDiv('todo-navigation-lists');
  this.archiveSection = custom.createDiv('todo-archive-section');
  const archived = this.archiveSection.createDiv('todo-archive-heading');
  this.archiveToggle = archived.createEl('button', { cls: 'todo-navigation-action', attr: { type: 'button', 'data-route': '@archive', 'aria-expanded': 'false' } });
  const icon = this.archiveToggle.createSpan({ cls: 'todo-list-marker', attr: { 'aria-hidden': 'true' } });
  this.archiveToggle.createSpan({ text: 'Archived lists' });
  const body = this.archiveSection.createDiv('todo-archive-body'); body.id = this.headingId + '-archive'; this.archiveToggle.setAttribute('aria-controls', body.id);
  this.archiveLists = body.createDiv('todo-navigation-lists');
  const expand = () => { body.hidden = !this.archivedOpen; this.archiveToggle!.setAttribute('aria-expanded', String(this.archivedOpen)); setIcon(icon, this.archivedOpen ? 'chevron-down' : 'chevron-right'); };
  this.archiveToggle.onclick = () => { const scroll = this.contentEl.scrollTop; this.archivedOpen = !this.archivedOpen; expand(); this.contentEl.scrollTop = scroll; };
  expand();
 }
 async refresh(): Promise<void> {
  const revision = ++this.revision;
  try {
   const snapshot = await this.store.snapshot(); if (revision !== this.revision) return;
   const old = this.contentEl.doc.activeElement?.getAttribute('data-route');
   if (!this.nav) this.build();
   this.loadError!.hidden = true;
   const scroll = this.contentEl.scrollTop;
   this.smart!.replaceChildren(); this.lists!.replaceChildren(); this.archiveLists!.replaceChildren();
   const counts = smartViewCounts(snapshot.tasks, localDate()); const listCounts = listTaskCounts(snapshot.tasks);
   const listKey = (list: TaskList) => list.id ? 'id:' + list.id : 'path:' + list.path;
   const row = (parent: HTMLElement, scope: string, title: string, count?: number, list?: TaskList, appearance: ListAppearance = list ?? {}) => {
    const target = list ? parent.createDiv('todo-navigation-list-row') : parent;
    if (list) {
     const key = listKey(list);
     target.setAttribute('data-order-key', key);
     target.dataset.listReorder = 'true';
     target.oncontextmenu = event => {
      const keys = this.keys(parent);
      const index = keys.indexOf(key);
      const up = keys[index - 1], down = keys[index + 1];
      this.actions.list(event, list, [
       ...(up ? [{ title: 'Move up', icon: 'arrow-up', action: () => this.reorder(parent, key, up, false) }] : []),
       ...(down ? [{ title: 'Move down', icon: 'arrow-down', action: () => this.reorder(parent, key, down, true) }] : []),
      ]);
     };
    }
    const button = target.createEl('button', { attr: { 'data-route': scope, 'aria-current': this.selected() === scope ? 'page' : 'false' } });
    const icon = appearance.icon || (list ? 'list' : undefined);
    if (icon) {
     const marker = button.createSpan({ cls: 'todo-list-marker', attr: { 'aria-hidden': 'true' } });
     if (appearance.color) marker.dataset.color = appearance.color;
     setIcon(marker, icon);
    }
    button.createSpan({ text: title, cls: 'todo-navigation-name' });
    if (count !== undefined) button.createSpan({ text: String(count), cls: 'todo-navigation-count' });
    nameControl(button, count === undefined ? title : title + ' · ' + count);
    button.onclick = () => { void this.navigate(scope, this.contentEl.win); };
    if (list) button.onkeydown = event => {
     if (event.key !== 'ContextMenu' && !(event.shiftKey && event.key === 'F10')) return;
     event.preventDefault();
     const box = button.getBoundingClientRect();
     button.dispatchEvent(new button.ownerDocument.defaultView!.MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: box.left, clientY: box.bottom }));
    };
    if (old === scope) button.focus({ preventScroll: true });
   };
   row(this.smart!, 'search', 'Search', undefined, undefined, SIDEBAR_MARKERS.search);
   const hidden = this.hidden();
   for (const scope of SMART_VIEWS) if (!hidden.includes(scope)) {
    row(this.smart!, scope, VIEW_TITLES[scope], scope === 'done' ? undefined : counts[scope], undefined, SIDEBAR_MARKERS[scope]);
   }
   const alphabetical = [...snapshot.lists].sort((a, b) => a.title.localeCompare(b.title) || a.path.localeCompare(b.path));
   const previous = readOrder(this.app.loadLocalStorage(LIST_ORDER_KEY));
   const order = appendMissing(previous, alphabetical.map(listKey));
   if (order.length !== previous.length) this.app.saveLocalStorage(LIST_ORDER_KEY, order);
   const sorted = orderByKeys(alphabetical, order, listKey);
   for (const list of sorted) row(list.archived ? this.archiveLists! : this.lists!, list.path, list.title, listCounts.get(list.path) || 0, list);
   this.archiveSection!.hidden = !sorted.some(list => list.archived); this.contentEl.scrollTop = scroll;
  } catch (error) {
   if (revision !== this.revision) return;
   if (!this.nav) this.build();
   this.loadError!.setText(String(error));
   this.loadError!.hidden = false;
  }
 }
 onClose(): Promise<void> { ++this.revision; this.stop?.(); this.stopDay?.(); this.stopMenus?.(); this.stopReorder?.(); return Promise.resolve(); }
}
