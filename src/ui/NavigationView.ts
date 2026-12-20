import { ListFormModal } from './SmartListModal';
import { archivedSmartLists, savedAppearances, savedFilters } from '../storage/savedSmartLists';
import { DEFAULT_LIST_ICON } from './ListAppearancePicker';
import { parseSmartList, smartCount } from '../domain/smartList';
import { LIST_ORDER_KEY, noteListKey, smartListKey } from '../domain/listNavigation';
import type { ManagedList } from '../domain/listNavigation';
import { SMART_VIEWS, VIEW_TITLES, localDate, nextDate, smartViewCounts, listTaskCounts } from '../domain/task';
import { appendMissing, moveWithinOrder, orderByKeys, readOrder } from '../domain/manualOrder';
import { SIDEBAR_MARKERS } from './sidebarViews';
import { watchLocalDay } from './watchLocalDay';
import { ListActions } from './ListActions';
import type { SmartListChanged } from './ListActions';
import { registerRowReorder } from './registerRowReorder';
import { nameControl } from './nameControl';
import { ItemView, WorkspaceLeaf, setIcon } from 'obsidian';
import type { Snapshot, SmartView, TaskStore } from '../domain/task';
import type { ListAppearance } from '../domain/listAppearance';
import { PLUGIN_NAME } from '../branding';

export const NAV_TYPE = 'obsidian-todo-navigation';
export class NavigationView extends ItemView {
 private stop?: () => void; private stopDay?: () => void;
 private actions = new ListActions(this.app, this.store, (source, next) => this.onSmartChanged(source, next));
 private stopReorder?: () => void;
 private archivedOpen = false; private revision = 0;
 private loadError?: HTMLElement;
 private nav?: HTMLElement; private smart?: HTMLElement; private lists?: HTMLElement;
 private snapshot?: Snapshot;
 private archiveSection?: HTMLElement; private archiveLists?: HTMLElement; private archiveToggle?: HTMLButtonElement;
 private readonly headingId = 'todo-nav-' + crypto.randomUUID();
 constructor(leaf: WorkspaceLeaf, private store: TaskStore, private selected: () => string, private navigate: (scope: string, win: Window) => Promise<void>, private hidden: () => readonly SmartView[] = () => [], private onSharedSmartChanged?: SmartListChanged) { super(leaf); }
 getViewType(): string { return NAV_TYPE; }
 getDisplayText(): string { return PLUGIN_NAME + ' navigation'; }
 getIcon(): string { return 'list-checks'; }
 onOpen(): Promise<void> {
  if (!this.nav) this.build();
  this.contentEl.addClass('todo-native-navigation');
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
  const add = custom.createEl('button', { cls: 'todo-navigation-action', attr: { type: 'button', 'aria-haspopup': 'dialog' } });
  setIcon(add.createSpan({ cls: 'todo-list-marker', attr: { 'aria-hidden': 'true' } }), 'plus');
  add.createSpan({ text: 'New list' });
  add.onclick = () => this.openListForm();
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
 private openListForm(): void {
  new ListFormModal(this.app, this.store, this.snapshot, source => {
   void this.refresh();
   if (source) void this.navigate(smartListKey(source), this.contentEl.win);
  }).open();
 }
 private onSmartChanged(source: string, next?: string): void {
  if (this.onSharedSmartChanged) {
   this.onSharedSmartChanged(source, next);
  } else {
   void this.refresh();
   if (source !== next && this.selected() === smartListKey(source)) {
    void this.navigate(next ? smartListKey(next) : 'all', this.contentEl.win);
   }
  }
 }
 async refresh(): Promise<void> {
  const revision = ++this.revision;
  try {
   const snapshot = await this.store.snapshot(); if (revision !== this.revision) return;
   this.snapshot = snapshot;
   const focused = this.contentEl.doc.activeElement;
   const old = focused?.getAttribute('data-route');
   if (!this.nav) this.build();
   this.loadError!.hidden = true;
   const scroll = this.contentEl.scrollTop;
   this.smart!.replaceChildren(); this.lists!.replaceChildren(); this.archiveLists!.replaceChildren();
   const today = localDate();
   const counts = smartViewCounts(snapshot.tasks, today); const listCounts = listTaskCounts(snapshot.tasks);
   const row = (parent: HTMLElement, scope: string, title: string, count?: number, appearance: ListAppearance = {}, managed?: ManagedList, orderKey?: string) => {
    const target = managed && orderKey ? parent.createDiv('todo-navigation-list-row') : parent;
    if (managed && orderKey) {
     target.dataset.orderKey = orderKey;
     target.dataset.listReorder = 'true';
     target.oncontextmenu = event => {
      const keys = this.keys(parent);
      const index = keys.indexOf(orderKey);
      const up = keys[index - 1], down = keys[index + 1];
      this.actions.show(event, managed, [
       ...(up ? [{ title: 'Move up', icon: 'arrow-up', action: () => this.reorder(parent, orderKey, up, false) }] : []),
       ...(down ? [{ title: 'Move down', icon: 'arrow-down', action: () => this.reorder(parent, orderKey, down, true) }] : []),
      ]);
     };
    }
    const button = target.createEl('button', { attr: { 'data-route': scope, 'aria-current': this.selected() === scope ? 'page' : 'false' } });
    const icon = appearance.icon ?? (managed ? DEFAULT_LIST_ICON : undefined);
    if (icon) {
     const marker = button.createSpan({ cls: 'todo-list-marker', attr: { 'aria-hidden': 'true' } });
     if (appearance.color) marker.dataset.color = appearance.color;
     setIcon(marker, icon);
    }
    button.createSpan({ text: title, cls: 'todo-navigation-name' });
    if (count !== undefined) button.createSpan({ text: String(count), cls: 'todo-navigation-count' });
    nameControl(button, count === undefined ? title : title + ' · ' + count);
    button.onclick = () => { void this.navigate(scope, this.contentEl.win); };
    if (managed) button.onkeydown = event => {
     if (event.key !== 'ContextMenu' && !(event.shiftKey && event.key === 'F10')) return;
     event.preventDefault();
     const box = button.getBoundingClientRect();
     button.dispatchEvent(new button.ownerDocument.defaultView!.MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: box.left, clientY: box.bottom }));
    };
    if (old === scope) {
     if (parent === this.archiveLists && !this.archivedOpen) this.archiveToggle!.focus({ preventScroll: true });
     else button.focus({ preventScroll: true });
    }
   };
   row(this.smart!, 'search', 'Search', undefined, SIDEBAR_MARKERS.search);
   const hidden = this.hidden();
   for (const scope of SMART_VIEWS) if (!hidden.includes(scope)) {
    row(this.smart!, scope, VIEW_TITLES[scope], scope === 'done' ? undefined : counts[scope], SIDEBAR_MARKERS[scope]);
   }
   const appearances = savedAppearances(this.app);
   const archive = archivedSmartLists(this.app);
   const custom = [...snapshot.lists].sort((a, b) => a.title.localeCompare(b.title) || a.path.localeCompare(b.path))
    .map(list => ({ key: noteListKey(list), scope: list.path, title: list.title, count: listCounts.get(list.path) ?? 0,
     appearance: list, archived: !!list.archived, managed: { kind: 'note', list } satisfies ManagedList }));
   const tomorrow = nextDate(today);
   const smartRows = savedFilters(this.app).flatMap(source => {
    const scope = smartListKey(source);
    const filter = parseSmartList(source);
    if (!filter) return [];
    const archived = archive.has(source);
    return [{ key: scope, scope, title: filter.name, count: smartCount(snapshot.tasks, filter, today, tomorrow),
     appearance: appearances.get(source), archived, managed: { kind: 'smart', source, title: filter.name, archived } satisfies ManagedList }];
   });
   const rows = [...custom, ...smartRows];
   const previous = readOrder(this.app.loadLocalStorage(LIST_ORDER_KEY));
   const order = appendMissing(previous, rows.map(item => item.key));
   if (order.length !== previous.length) this.app.saveLocalStorage(LIST_ORDER_KEY, order);
   const sorted = orderByKeys(rows, order, item => item.key);
   this.archiveSection!.hidden = !sorted.some(item => item.archived);
   for (const item of sorted) row(item.archived ? this.archiveLists! : this.lists!, item.scope, item.title, item.count, item.appearance, item.managed, item.key);
   this.contentEl.scrollTop = scroll;
  } catch (error) {
   if (revision !== this.revision) return;
   if (!this.nav) this.build();
   this.loadError!.setText(String(error));
   this.loadError!.hidden = false;
  }
 }
 onClose(): Promise<void> { ++this.revision; this.stop?.(); this.stopDay?.(); this.stopReorder?.(); return Promise.resolve(); }
}
