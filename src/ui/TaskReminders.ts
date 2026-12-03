import { Notice, Platform, TFile } from 'obsidian';
import type { App } from 'obsidian';
import type { Task, TaskStore } from '../domain/task';
import { activeReminders, matchesReminder, reminderKey } from '../domain/reminderQueue';

import { PLUGIN_NAME } from '../branding';

const READ_KEY = 'obsidian-todo.delivered-reminders.v1';
const MINUTE = 60_000;

function readDelivered(value: unknown): Set<string> {
 return new Set(Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : []);
}

export class TaskReminders {
 private delivered: Set<string>;
 private scheduled: Task[] = [];
 private stopWatching?: () => void;
 private revision = 0;
 private ready = false;
 private reconciling = new Set<string>();
 private clock?: number;
 private notifications = new Map<string, { notice?: Notice; system?: Notification }>();

 constructor(private app: App, private store: TaskStore, private enabled: () => boolean) {
  this.delivered = readDelivered(app.loadLocalStorage(READ_KEY));
 }

 start(): void {
  if (this.stopWatching) return;
  const doc = this.app.workspace.containerEl.ownerDocument;
  const win = doc.defaultView!;
  this.stopWatching = this.store.watch(this.refresh);
  doc.addEventListener('visibilitychange', this.wake);
  win.addEventListener('focus', this.wake);
  this.clock = win.setInterval(() => { if (this.ready) this.tick(); else this.refresh(); }, 15_000);
  this.refresh();
 }

 stop(): void {
  this.revision++;
  this.ready = false;
  this.stopWatching?.();
  this.stopWatching = undefined;
  const doc = this.app.workspace.containerEl.ownerDocument;
  const win = doc.defaultView!;
  doc.removeEventListener('visibilitychange', this.wake);
  win.removeEventListener('focus', this.wake);
  if (this.clock !== undefined) win.clearInterval(this.clock);
  this.clock = undefined;
  this.clearNotifications();
 }

 refresh = (): void => {
  this.ready = false;
  const revision = ++this.revision;
  void this.store.snapshot().then(snapshot => {
   if (revision !== this.revision) return;
   this.scheduled = activeReminders(snapshot.tasks);
   const keys = new Set(this.scheduled.map(reminderKey));
   for (const key of this.notifications.keys()) {
    if (!keys.has(key)) this.hide(key);
   }
   const previous = this.delivered.size;
   this.delivered = new Set([...this.delivered].filter(key => keys.has(key)));
   if (previous !== this.delivered.size) this.persist();
   this.ready = true;
   this.tick();
   if (!this.store.syncReminderProperties) return;
   for (const task of snapshot.tasks) {
    if (!task.reminderNeedsSync || this.reconciling.has(task.path)) continue;
    this.reconciling.add(task.path);
    void this.store.syncReminderProperties(task).catch(() => {
     // Preserve the user's edit if it raced a sync or owns unsupported YAML.
    }).finally(() => this.reconciling.delete(task.path));
   }
  }).catch(() => {
   // A later change, focus or timer will retry the snapshot without alerting from stale data.
  });
 };

 private wake = (): void => {
  if (!this.app.workspace.containerEl.ownerDocument.hidden) this.refresh();
 };

 private tick = (): void => {
  if (!this.enabled()) { this.clearNotifications(); return; }
  if (!this.ready) return;
  const doc = this.app.workspace.containerEl.ownerDocument;
  if (Platform.isMobile && doc.hidden) return;
  const now = Date.now();
  const next = this.scheduled.find(task => Date.parse(task.reminderAt!) <= now && !this.delivered.has(reminderKey(task)));
  if (!next) return;
  this.present(next);
 };

 private present(task: Task): void {
  const key = reminderKey(task);
  const doc = this.app.workspace.containerEl.ownerDocument;
  const win = doc.defaultView!;
  const open = async () => {
   const document = await this.store.readDocument(task);
   if (!matchesReminder(document.task, task)) throw new Error('This reminder changed; reopen the task.');
   const file = this.app.vault.getAbstractFileByPath(task.path);
   if (file instanceof TFile) await this.app.workspace.getLeaf('tab').openFile(file);
  };
  const content = doc.createDocumentFragment();
  const panel = doc.createElement('div');
  panel.onclick = event => event.stopPropagation();
  const title = doc.createElement('div');
  title.className = 'todo-reminder-notice-title';
  title.textContent = task.title;
  const actions = doc.createElement('div');
  actions.className = 'todo-reminder-notice-actions';
  panel.append(title, actions);
  content.append(panel);
  const button = (label: string) => {
   const element = doc.createElement('button');
   element.type = 'button';
   element.textContent = label;
   actions.append(element);
   return element;
  };
  const openButton = button('Open task');
  openButton.onclick = () => { this.hide(key); void open().catch(error => new Notice(String(error))); };
  const snoozeButton = button('In 10 minutes');
  snoozeButton.onclick = () => {
   snoozeButton.disabled = true;
   void this.snooze(task).then(() => this.hide(key), (error: unknown) => {
    snoozeButton.disabled = false;
    new Notice(String(error));
   });
  };
  const dismiss = button('Dismiss');
  dismiss.onclick = () => this.hide(key);
  let system: Notification | undefined;
  if (!Platform.isMobile && !doc.hasFocus() && win.Notification?.permission === 'granted') {
   try {
    system = new win.Notification(PLUGIN_NAME, { body: task.title, tag: key });
    system.onclick = () => { win.focus(); void open().catch(error => new Notice(String(error))); };
   } catch { /* The in-app notice remains available. */ }
  }
  const notice = new Notice(content, 0);
  // Obsidian dismisses notices on click, including clicks on its outer padding.
  notice.containerEl.addEventListener('click', event => {
   if (!event.composedPath().includes(panel)) event.stopImmediatePropagation();
  }, { capture: true });
  this.notifications.set(key, { notice, system });
  this.delivered.add(key);
  this.persist();
 }

 private async snooze(scheduled: Task): Promise<void> {
  const document = await this.store.readDocument(scheduled);
  if (!matchesReminder(document.task, scheduled)) throw new Error('This reminder changed; reopen the task.');
  await this.store.saveDocument(document, {
   ...document.task, body: document.body, reminderAt: new Date(Date.now() + 10 * MINUTE).toISOString(),
  });
 }

 private hide(key: string): void {
  const notification = this.notifications.get(key);
  notification?.notice?.hide();
  notification?.system?.close();
  this.notifications.delete(key);
 }

 private clearNotifications(): void {
  for (const key of this.notifications.keys()) this.hide(key);
 }

 private persist(): void {
  try { this.app.saveLocalStorage(READ_KEY, [...this.delivered]); }
  catch { /* Delivery is still deduplicated for this session. */ }
 }
}
