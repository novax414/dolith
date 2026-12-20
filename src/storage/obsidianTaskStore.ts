import { noteIdentitySuffix } from '../domain/noteFilename';
import { copyBody, copyTitle } from '../domain/taskCopy';
import { reminderProperties } from '../domain/managedReminder';
import { NATIVE_REMINDER_PROPERTY } from '../domain/reminderTime';
import { allowsVault } from '../vaultAccess';
import { dueChangeError, occurrenceUndoState } from '../domain/task';
import { listAppearance } from '../domain/listAppearance';
import type { ListAppearance } from '../domain/listAppearance';
import { nextOccurrence, readRepeat, storedRepeat } from '../domain/recurrence';
import { localDate } from '../domain/task';
import { trashRecoverably } from './trashRecoverably';
import { bodyOf, noteProperties, resolveNoteLink, wikiLink } from './markdown';
export { noteProperties, wikiLink } from './markdown';
import { ListLifecycle } from './listLifecycle';
import type { ListDocument, ListEdit, ListRemoval } from '../domain/listDocument';
import type { TaskList } from '../domain/task';
import { editDocument } from './editDocument';
import { availableNotePath, renameForTitle } from './notePaths';
import { DataFolder } from './dataFolder';
import type { TaskDocument, TaskEdit } from '../domain/taskDocument';

import { App, stringifyYaml, TFile, TFolder } from 'obsidian';
import type { TaskStatus } from '../domain/task';
import { applyTaskStatus, cleanTitle, isDate, NewTask, readTask, Snapshot, Task } from '../domain/task';

// Documented conflict filenames from Syncthing and Obsidian Sync.
const syncConflictSuffix = /(?:\.sync-conflict-\d{8}-\d{6}-[a-z2-7]{7}(?:-\d+)?| \(Conflicted copy [^/]+ \d{12}\))(?=\.md$)/i;

function comparableTaskSource(source: string): string {
 const data = noteProperties(source);
 if (!Array.isArray(data.todoOccurrences)) return source;
 // Preserve all other properties and Markdown, including fields owned by other plugins.
 const history: unknown[] = data.todoOccurrences;
 const comparable = history.map(entry => entry && typeof entry === 'object'
  ? { ...entry, completedAt: '1970-01-01T00:00:00.000Z' }
  : entry);
 return editDocument(source, { todoOccurrences: comparable }, bodyOf(source));
}

type SnapshotLoad = { snapshot: Snapshot; retryNeeded: boolean };

type IndexedNote =
 | { kind: 'task'; task: Task; body: string }
 | { kind: 'list'; title?: string; archived: boolean; id?: string; appearance: ListAppearance }
 | { kind: 'recovery'; pending: boolean }
 | { kind: 'note' | 'unreadable' | 'invalid' };

function indexNote(path: string, source: string): IndexedNote {
 let data: Record<string, unknown>;
 try { data = noteProperties(source); }
 catch { return { kind: 'unreadable' }; }
 if (data.type === 'todo-task') {
  try { return { kind: 'task', task: readTask(path, data), body: bodyOf(source) }; }
  catch { return { kind: 'invalid' }; }
 }
 if (data.type === 'todo-list') {
  if (data.archived !== undefined && typeof data.archived !== 'boolean') return { kind: 'invalid' };
  return { kind: 'list', title: typeof data.title === 'string' ? data.title : undefined, archived: data.archived === true, id: typeof data.id === 'string' ? data.id : undefined, appearance: listAppearance(data.todoColor, data.todoIcon) };
 }
 if (data.type === 'todo-recovery') return { kind: 'recovery', pending: data.state !== 'complete' && data.state !== 'rolled-back' };
 return { kind: 'note' };
}
export class ObsidianTaskStore {
	private readonly lifecycle: ListLifecycle;
 private mutation: Promise<unknown> = Promise.resolve();
 private readonly readers = new WeakMap<TFile, Promise<IndexedNote>>();
 private readonly fresh = new WeakSet<TFile>();
 readonly dataFolder: DataFolder;
 private readonly listeners = new Set<() => void>();
 private stopWatching?: () => void;
 private revision = 0;
 private loading?: { revision: number; result: Promise<SnapshotLoad | undefined> };
 private cachedSnapshot?: { revision: number; expiresAt: number; snapshot: Snapshot };
 private snapshotWriteInProgress = false;

 constructor(private readonly app: App, persistFolder = false) {
  this.dataFolder = new DataFolder(app, persistFolder);
  this.lifecycle = new ListLifecycle(app, this.dataFolder);
  if (!allowsVault(app.vault.getName())) return;
  const { vault, metadataCache } = app;
  const win = app.workspace.containerEl.win;
  let timer: number | undefined;
  const invalidate = (file?: unknown) => {
   if (file instanceof TFile) { this.readers.delete(file); this.fresh.add(file); }
   this.invalidateSnapshot();
   // A fixed window coalesces bursts without starving subscribers during continuous sync.
   if (timer === undefined && this.listeners.size) timer = win.setTimeout(() => {
    timer = undefined;
    this.listeners.forEach(listener => listener());
   }, 100);
  };
  const vaultRefs = [
   vault.on('create', invalidate), vault.on('modify', invalidate),
   vault.on('delete', invalidate), vault.on('rename', (file, oldPath) => {
    if (file instanceof TFolder) {
     try { this.dataFolder.follow(oldPath, file.path); }
     catch (error) { console.error('Could not save the relocated task data folder.', error); }
    }
    invalidate(file);
   }),
  ];
  // A link can resolve differently after the metadata cache finishes updating.
  const metadataRefs = [metadataCache.on('changed', file => {
   invalidate(file);
   this.fresh.delete(file);
  }), metadataCache.on('resolved', () => invalidate())];
  this.stopWatching = () => {
   win.clearTimeout(timer);
   vaultRefs.forEach(ref => vault.offref(ref));
   metadataRefs.forEach(ref => metadataCache.offref(ref));
  };
 }

 dispose(): void {
  this.stopWatching?.();
  this.stopWatching = undefined;
  this.invalidateSnapshot();
  this.listeners.clear();
 }
 private invalidateSnapshot(): void { this.revision++; this.cachedSnapshot = undefined; }
 private write<T>(operation: () => Promise<T>): Promise<T> {
  const next = this.mutation.then(async () => {
   this.snapshotWriteInProgress = true;
   this.invalidateSnapshot();
   try { return await operation(); }
   finally { this.snapshotWriteInProgress = false; this.invalidateSnapshot(); }
  });
  this.mutation = next.catch(() => undefined);
  return next;
 }
 readList(list: TaskList): Promise<ListDocument> { this.assertAvailable(); return this.lifecycle.read(list); }
 saveList(original: ListDocument, edit: ListEdit): Promise<string | void> { this.assertAvailable(); return this.write(() => this.lifecycle.save(original, edit)); }
 renameNoteToTitle(note: Task | TaskList, expectedTitle?: string): Promise<void> {
  this.assertAvailable();
  return this.write(async () => {
   const file = this.app.vault.getAbstractFileByPath(note.path);
   if (!(file instanceof TFile)) throw new Error('The note has moved. Reopen the action.');
   const document = 'status' in note ? await this.readDocument(note) : await this.lifecycle.read(note);
   if (this.app.vault.getAbstractFileByPath(note.path) !== file) throw new Error('The note has moved. Reopen the action.');
   const current = 'task' in document ? document.task : document.list;
   if (expectedTitle === undefined || expectedTitle === current.title) await renameForTitle(this.app, file, current.title, current.id);
  });
 }
 prepareListRemoval(list: TaskList): Promise<ListRemoval> { this.assertAvailable(); return this.lifecycle.prepareRemoval(list); }
 removeList(plan: ListRemoval): Promise<string> { this.assertAvailable(); return this.write(() => this.lifecycle.remove(plan)); }
 trashTask(document: TaskDocument): Promise<void> {
  this.assertAvailable(); return this.write(async () => {
   const file = this.app.vault.getAbstractFileByPath(document.task.path);
   if (!(file instanceof TFile) || await this.app.vault.read(file) !== document.source) throw new Error('The task changed. Reopen the action; your draft is kept.');
   readTask(file.path, noteProperties(document.source));
   // Force recoverable vault trash even if the host preference is permanent deletion.
   await trashRecoverably(this.app, file);
  });
 }
 watch(callback: () => void): () => void {
  this.listeners.add(callback);
  return () => { this.listeners.delete(callback); };
 }
	watchRenames(callback: (oldPath: string, newPath: string) => void): () => void {
		const ref = this.app.vault.on('rename', (file, oldPath) => callback(oldPath, file.path));
		return () => this.app.vault.offref(ref);
	}
	private assertAvailable(): void {
		if (!allowsVault(this.app.vault.getName())) throw new Error('This development build writes only in ToDo Dev.');
	}
 /** One active projection per vault revision. Per-file metadata is retained across refreshes. */
 async snapshot(): Promise<Snapshot> {
  this.assertAvailable();
  for (;;) {
   const revision = this.revision;
   const cached = this.cachedSnapshot;
   if (cached?.revision === revision && Date.now() < cached.expiresAt) return cached.snapshot;
   if (this.loading?.revision !== revision) {
    this.loading = { revision, result: this.buildSnapshot(() => revision === this.revision) };
   }
   const loading = this.loading;
   let result: Awaited<typeof loading.result>;
   try { result = await loading.result; }
   catch (error) {
    if (revision !== this.revision) continue;
    throw error;
   }
   finally { if (this.loading === loading) this.loading = undefined; }
   if (result && revision === this.revision) {
    if (!result.retryNeeded && !this.snapshotWriteInProgress) {
     this.cachedSnapshot = { revision, expiresAt: Date.now() + 300, snapshot: result.snapshot };
    }
    return result.snapshot;
   }
  }
 }

 private readIndexed(file: TFile): Promise<IndexedNote> {
  const existing = this.readers.get(file);
  if (existing) return existing;
  const metadata = this.app.metadataCache.getFileCache(file);
  const type: unknown = metadata?.frontmatter?.type;
  // Obsidian locates a merged YAML block even when it cannot parse its keys.
  const unparsedProperties = !metadata?.frontmatter && metadata?.sections?.[0]?.type === 'yaml';
  if (!file.path.startsWith(this.dataFolder.path + '/') && !this.fresh.has(file) && metadata && !unparsedProperties &&
      type !== 'todo-task' && type !== 'todo-list' && type !== 'todo-recovery') {
   return Promise.resolve({ kind: 'note' });
  }
  const pending = this.app.vault.read(file).then(source => indexNote(file.path, source), (): IndexedNote => {
   // A transient read failure must be retried on the next refresh.
   if (this.readers.get(file) === pending) this.readers.delete(file);
   return { kind: 'unreadable' };
  });
  this.readers.set(file, pending);
  return pending;
 }

 private async buildSnapshot(isCurrent: () => boolean): Promise<SnapshotLoad | undefined> {
  let retryNeeded = false;
  const searchBodies = new Map<string, string>();
  const result: Snapshot = { tasks: [], lists: [], notes: [], issues: [], recoveries: [], searchBodies };
  const files = this.app.vault.getMarkdownFiles();
  const batchSize = 32;
  for (let offset = 0; offset < files.length; offset += batchSize) {
   const batch = files.slice(offset, offset + batchSize);
   const entries = await Promise.all(batch.map(file => this.readIndexed(file)));
    if (!isCurrent()) return undefined;
   for (const [index, file] of batch.entries()) {
    const entry = entries[index]!;
    const { path, basename } = file;
    switch (entry.kind) {
     case 'task':
      searchBodies.set(path, entry.body);
      result.tasks.push({ ...entry.task, path, lists: entry.task.lists.map(link => this.resolveLink(link, path)), related: entry.task.related.map(link => this.resolveLink(link, path)) });
      break;
     case 'list':
      result.lists.push({ path, title: entry.title ?? basename, archived: entry.archived, id: entry.id, ...entry.appearance });
      break;
     case 'recovery':
      if (entry.pending) result.recoveries?.push({ path, title: 'List operation recovery' });
      break;
     case 'invalid':
      result.issues.push(path);
      break;
     case 'unreadable':
      retryNeeded = true;
      if (path.startsWith(this.dataFolder.path + '/')) { result.issues.push(path); break; }
      // Ordinary notes without readable Properties are still valid link targets.
      result.notes.push({ path, title: basename });
      break;
     case 'note':
      result.notes.push({ path, title: basename });
      break;
    }
   }
  }
  if (!await this.projectSyncConflicts(result, searchBodies, isCurrent)) return undefined;
  return { snapshot: result, retryNeeded };
 }

 private async projectSyncConflicts(snapshot: Snapshot, searchBodies: Map<string, string>, isCurrent: () => boolean): Promise<boolean> {
  const hidden = new Set<string>();
  const conflicts: TaskList[] = [];
  for (const group of [snapshot.tasks, snapshot.lists]) {
   const copies = group.filter(note => syncConflictSuffix.test(note.path));
   if (!copies.length) continue;
   const byPath = new Map(group.map(note => [note.path, note]));
   for (const copy of copies) {
    const original = byPath.get(copy.path.replace(syncConflictSuffix, ''));
    if (!original?.id || original.id !== copy.id || syncConflictSuffix.test(original.path)) continue;
    hidden.add(copy.path);
    searchBodies.delete(copy.path);
    const equivalent = await this.equivalentSyncCopies(original, copy);
     if (!isCurrent()) return false;
     if (!equivalent) {
     conflicts.push({ path: copy.path, title: copy.title });
    }
   }
  }
  if (hidden.size) {
   snapshot.tasks = snapshot.tasks.filter(note => !hidden.has(note.path));
   snapshot.lists = snapshot.lists.filter(note => !hidden.has(note.path));
  }
  if (conflicts.length) snapshot.syncConflicts = conflicts;
   return true;
 }

 private async equivalentSyncCopies(original: Task | TaskList, copy: Task | TaskList): Promise<boolean> {
  try {
   if (!('status' in original) || !('status' in copy)) {
    const [first, second] = await Promise.all([this.readList(original), this.readList(copy)]);
    return first.source === second.source;
   }
   const [first, second] = await Promise.all([this.readDocument(original), this.readDocument(copy)]);
   return first.source === second.source || (first.task.occurrences?.length !== undefined &&
    second.task.occurrences?.length === first.task.occurrences.length &&
    comparableTaskSource(first.source) === comparableTaskSource(second.source));
  } catch {
   return false;
  }
 }

 private async create(kind: 'Tasks' | 'Lists', title: string, data: Record<string, unknown>, identitySuffix = ''): Promise<TFile> {
		this.assertAvailable();
		const folder = await this.dataFolder.prepare(kind);
		const source = `---\n${stringifyYaml(data)}---\n\n`;
		return this.createSource(folder, title, source, identitySuffix);
 }

 private async createSource(folder: string, title: string, source: string, identitySuffix: string): Promise<TFile> {
		for (let attempt = 0; ; attempt++) {
			const path = availableNotePath(this.app, folder, title, undefined, identitySuffix);
			try { return await this.app.vault.create(path, source); }
			catch (error) {
				const existing = this.app.vault.getAbstractFileByPath(path);
				if (existing instanceof TFile && (await this.app.vault.read(existing).catch(() => undefined)) === source) return existing;
				if (!existing || attempt >= 4) throw error;
			}
		}
	}
    duplicateTask(task: Task): Promise<Task> {
        return this.write(async () => {
            const original = await this.readDocument(task);
            const title = copyTitle(original.task.title);
            const id = crypto.randomUUID();
            const source = editDocument(original.source, {
                id, title, status: 'open', createdAt: new Date().toISOString(),
                completedAt: undefined, todoOccurrences: undefined, todoClock: undefined,
                ...reminderProperties(undefined, ''), todoReminderOffset: undefined,
                [NATIVE_REMINDER_PROPERTY + '-done']: undefined,
            }, copyBody(original.body));
            // Validate before writing. A sibling keeps relative links in Markdown and YAML valid.
            const copy = readTask(task.path, noteProperties(source));
            if (copy.id !== id || copy.status !== 'open') throw new Error('Could not prepare an independent task copy.');
            const folder = task.path.substring(0, task.path.lastIndexOf('/'));
            const file = await this.createSource(folder, title, source, noteIdentitySuffix(id));
            return { ...copy, path: file.path, lists: original.task.lists, related: original.task.related };
        });
    }
	async createList(title: string, appearance?: ListAppearance): Promise<void> {
        const name = cleanTitle(title);
        const { color, icon } = listAppearance(appearance?.color, appearance?.icon);
        const id = crypto.randomUUID();
        await this.write(() => this.create('Lists', name, { type: 'todo-list', id, title: name,
            ...(color ? { todoColor: color } : {}), ...(icon ? { todoIcon: icon } : {}) }, noteIdentitySuffix(id)));
	}
	async createTask(input: NewTask): Promise<string> { return this.write(() => this.createTaskNow(input)); }
    private async createTaskNow(input: NewTask): Promise<string> {
		this.assertAvailable();
		const title = cleanTitle(input.title);
        if (input.status !== undefined && input.status !== 'open' && input.status !== 'in-progress') {
            throw new Error('Choose an active status for a new task.');
        }
        if (input.important !== undefined && typeof input.important !== 'boolean') throw new Error('Invalid Important value.');
		if (input.todoPlanned !== undefined && !isDate(input.todoPlanned)) throw Error('Invalid planned date.');
  if (input.due && !isDate(input.due)) throw new Error('Choose a valid due date.');
        const repeat = input.repeatRule === undefined ? undefined : readRepeat(input.repeatRule);
        if (repeat && !input.due) throw new Error('Repeating tasks need a due date.');
		const targets = async (paths: string[], type?: string): Promise<string[]> => Promise.all([...new Set(paths)].map(async path => {
			const file = this.app.vault.getAbstractFileByPath(path);
			if (!(file instanceof TFile) || file.extension !== 'md') throw new Error('A selected note no longer exists.');
			if (type) { const data = noteProperties(await this.app.vault.read(file)); if (data.type !== type || data.archived === true) throw new Error('A selected List changed or was archived.'); }
			return wikiLink(path);
		}));
		const lists = await targets(input.lists, 'todo-list');
		const related = await targets(input.related);
		const id = crypto.randomUUID();
		// Two disconnected devices can both have an empty destination directory.

		const file = await this.create('Tasks', title, { type: 'todo-task', id, title,
			status: input.status ?? 'open', createdAt: new Date().toISOString(), ...(input.important ? { important: true } : {}), ...(input.todoPlanned && { todoPlanned: input.todoPlanned }), ...(input.due ? { due: input.due } : {}), ...(repeat ? { todoRepeat: storedRepeat(repeat) } : {}),
            lists, related }, noteIdentitySuffix(id));
		return file.path;
	}
    private resolveLink(link: string, path: string): string { return resolveNoteLink(this.app, link, path); }
    async readDocument(task: Task): Promise<TaskDocument> {
        this.assertAvailable();
        const file = this.app.vault.getAbstractFileByPath(task.path);
        if (!(file instanceof TFile)) throw new Error('The task no longer exists.');
        const source = await this.app.vault.read(file);
        const document = this.documentFromSource(file, source);
        if (document.task.id !== task.id) throw new Error('The task was replaced. Reopen it.');
        return document;
    }
    private documentFromSource(file: TFile, source: string): TaskDocument {
        const current = readTask(file.path, noteProperties(source));
        current.lists = current.lists.map(link => this.resolveLink(link, current.path));
        current.related = current.related.map(link => this.resolveLink(link, current.path));
        return { task: current, source, body: bodyOf(source) };
    }
    private async processTask(file: TFile, update: (source: string) => string): Promise<TaskDocument> {
        const path = file.path;
        let projection: TaskDocument | undefined;
        try {
            const saved = await this.app.vault.process(file, source => {
                projection = this.documentFromSource(file, update(source));
                return projection.source;
            });
            if (!projection) throw new Error('The write callback did not provide an acknowledgement.');
            return { ...projection, source: saved };
        } catch (error) {
            // The host may report an error after writing. Only exact persisted bytes can acknowledge it.
            if (projection && this.app.vault.getAbstractFileByPath(path) === file) {
                const current = await this.app.vault.read(file).catch(() => undefined);
                if (current === projection.source && this.app.vault.getAbstractFileByPath(path) === file) return projection;
            }
            throw error;
        }
    }
    async saveDocument(original: TaskDocument, edit: TaskEdit): Promise<TaskDocument> { return this.write(() => this.saveDocumentNow(original, edit)); }
    private async saveDocumentNow(original: TaskDocument, edit: TaskEdit): Promise<TaskDocument> {
        this.assertAvailable();
        const title = cleanTitle(edit.title);
        if (edit.important !== undefined && typeof edit.important !== 'boolean') throw new Error('Invalid Important value.');
        if (edit.todoPlanned !== undefined && !isDate(edit.todoPlanned)) throw Error('Invalid planned date.');
        const due=edit.due || undefined;
        if (due && !isDate(due)) throw new Error('Choose a valid due date.');
        let file = this.app.vault.getAbstractFileByPath(original.task.path);
        if (!file) {
            // Some external renames arrive as delete/create. Retarget only an unambiguous identity.
            const candidates = (await this.snapshot()).tasks.filter(task => task.id === original.task.id);
            if (candidates.length === 1) file = this.app.vault.getAbstractFileByPath(candidates[0]!.path);
        }
        if (!(file instanceof TFile)) throw new Error('The task no longer exists. Your draft is kept.');
        const data = noteProperties(original.source);
        const raw = readTask(file.path, data);
        const repeat = edit.repeatRule === undefined ? raw.repeatRule : edit.repeatRule === null ? undefined : readRepeat(edit.repeatRule);
        const dateError = dueChangeError({ ...raw, repeatRule: repeat }, due);
        if (dateError) throw new Error(dateError);
        const links = async (values: string[], before: string[], rawLinks: string[], type?: string) => {
            const used = new Set<number>();
            return Promise.all(values.map(async path => {
            const index = before.findIndex((value, i) => value === path && !used.has(i));
            if (index >= 0) used.add(index);
            if (index >= 0) return rawLinks[index]!; // Keep aliases and unresolved links verbatim.
            const target = this.app.vault.getAbstractFileByPath(path);
            if (!(target instanceof TFile) || target.extension !== 'md') throw new Error('A selected note no longer exists.');
            if (type) { const data = noteProperties(await this.app.vault.read(target)); if (data.type !== type || data.archived === true) throw new Error('A selected List changed or was archived.'); }
            return wikiLink(path);
        }));
        };
        const lists = await links(edit.lists, original.task.lists, raw.lists, 'todo-list');
        const related = await links(edit.related, original.task.related, raw.related);
        const target = file;
        return this.processTask(target, current => {
            if (this.app.vault.getAbstractFileByPath(target.path) !== target || current !== original.source) throw new Error('This note changed outside the editor. Your draft is kept. Open as Markdown to compare. To load the latest version, discard this draft and reopen the task.');
            if (raw.id !== original.task.id) throw new Error('The task was replaced.');
            const changes: Record<string, unknown> = {};
            if (title !== raw.title) changes.title = title;
            if (edit.important !== undefined && edit.important !== raw.important) changes.important = edit.important;
            if ('todoPlanned' in edit && edit.todoPlanned !== raw.todoPlanned) changes.todoPlanned = edit.todoPlanned;
            if (due !== raw.due) changes.due = due;
            if (JSON.stringify(repeat) !== JSON.stringify(raw.repeatRule)) changes.todoRepeat = storedRepeat(repeat);
            if (JSON.stringify(lists) !== JSON.stringify(raw.lists)) changes.lists = lists;
            if (JSON.stringify(related) !== JSON.stringify(raw.related)) changes.related = related;
            return editDocument(current, changes, edit.body);
        });
    }
    setCompleted(task: Task, completed: boolean): Promise<TaskDocument> {
        return this.writeStatus(task, completed ? 'done' : 'open', false);
    }

    setTaskStatus(task: Task, status: TaskStatus): Promise<TaskDocument> {
        return this.writeStatus(task, status, true);
    }

    private async writeStatus(task: Task, status: TaskStatus, checkPrevious: boolean): Promise<TaskDocument> {
        this.assertAvailable();
        return this.write(async () => {
            const file = this.app.vault.getAbstractFileByPath(task.path);
            if (!(file instanceof TFile)) throw new Error('The task no longer exists.');
            return this.processTask(file, source => {
                const data = noteProperties(source);
                const current = readTask(file.path, data);
                const now = new Date();
                const changes: Record<string, unknown> = {};
                if (task.id !== current.id || (checkPrevious && task.status !== current.status)) {
                    throw new Error('The task status changed. Refresh before trying again.');
                }
                if (checkPrevious && task.status === 'done' && current.status === 'done' &&
                    task.completedAt !== current.completedAt) {
                    throw new Error('This completion changed. Refresh before trying again.');
                }
                if (current.repeatRule && current.status !== 'done' && status === 'done') {
                    if (data.recurrence || data.repeat || task.id !== current.id || task.due !== current.due ||
                        task.todoPlanned !== current.todoPlanned ||
                        JSON.stringify(task.repeatRule) !== JSON.stringify(current.repeatRule)) {
                         throw new Error('This occurrence changed. Refresh before completing it.');
                    }
                    if (!current.due) throw new Error('This recurring task has no occurrence to restore.');
                    const completedDates = new Set(current.occurrences?.map(entry => entry.plannedFor));
                    if (completedDates.has(current.due)) {
                         throw new Error('This date already has a completion. Choose a later date or undo the last completion.');
                    }
                    const nextDue = nextOccurrence(current.repeatRule, current.due, localDate(now), completedDates);
                    const history: unknown[] = Array.isArray(data.todoOccurrences) ? data.todoOccurrences : [];
                    if (current.todoPlanned) changes.todoPlanned = undefined;
                    changes.todoOccurrences = [...history, { ...(current.todoPlanned && { previousPlan: current.todoPlanned }), plannedFor: current.due, completedAt: now.toISOString(), nextDue,
                        undoState: occurrenceUndoState({ ...current, status: 'open', due: nextDue, todoPlanned: undefined }),
                        ...(current.status === 'in-progress' ? { previousStatus: current.status } : {}) }];
                    changes.due = nextDue;
                    if (current.status === 'in-progress') changes.status = 'open';
                } else {
                    const beforeStatus = data.status;
                    const beforeCompletedAt = data.completedAt;
                    if (task.repeatRule && status === 'done' && current.status !== 'done') throw new Error('This occurrence changed. Refresh before completing it.');
                    applyTaskStatus(data, task.id, status, now.toISOString());
                    if (data.status !== beforeStatus) changes.status = data.status;
                    if (data.completedAt !== beforeCompletedAt) changes.completedAt = data.completedAt;
                }
                return editDocument(source, changes, bodyOf(source));
            });
        });
    }
    async undoOccurrence(document: TaskDocument): Promise<TaskDocument> {
        this.assertAvailable();
        return this.write(async () => {
            const file = this.app.vault.getAbstractFileByPath(document.task.path);
            if (!(file instanceof TFile)) throw new Error('The task no longer exists.');
            return this.processTask(file, source => {
                if (source !== document.source) throw new Error('The task changed after completion. Undo was canceled.');
                const data = noteProperties(source);
                const task = readTask(file.path, data);
                const history = data.todoOccurrences;
                const last = task.occurrences?.at(-1);
                if (!task.repeatRule || !last || !Array.isArray(history) || task.status !== 'open' || task.due !== last.nextDue) {
                    throw new Error('There is no matching occurrence to undo.');
                }
                return editDocument(source, {
                    due: last.plannedFor, ...(last.previousPlan && !task.todoPlanned && { todoPlanned: last.previousPlan }), ...(last.previousStatus ? { status: last.previousStatus } : {}), todoOccurrences: history.length === 1 ? undefined : history.slice(0, -1),
                }, bodyOf(source));
            });
        });
    }

}
