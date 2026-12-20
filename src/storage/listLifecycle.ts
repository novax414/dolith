import { listAppearance } from '../domain/listAppearance';
import { trashRecoverably } from './trashRecoverably';
import { App, TFile } from 'obsidian';
import type { DataFolder } from './dataFolder';
import type { ListDocument, ListEdit, ListRemoval, MembershipChange } from '../domain/listDocument';
import { cleanTitle, readTask } from '../domain/task';
import type { TaskList } from '../domain/task';
import { editDocument } from './editDocument';
import { renameForTitle } from './notePaths';
import { bodyOf, noteProperties, resolveNoteLink } from './markdown';

/** List deletion is staged; backups precede changes and the List is removed last. */
export class ListLifecycle {
 constructor(private app: App, private dataFolder: DataFolder) {}
 private file(path: string): TFile {
  const file = this.app.vault.getAbstractFileByPath(path);
  if (!(file instanceof TFile) || file.extension !== 'md') throw new Error('The note no longer exists. Reopen this action.');
  return file;
 }
 async read(list: TaskList): Promise<ListDocument> {
  const source = await this.app.vault.read(this.file(list.path));
  const data = noteProperties(source);
  if (data.type !== 'todo-list' || (data.archived !== undefined && typeof data.archived !== 'boolean')) throw new Error('This note is no longer a valid List.');
  const id = typeof data.id === 'string' ? data.id : undefined;
  if (list.id !== undefined && id !== list.id) throw new Error('The List was replaced. Reopen this action.');
  return { list: { path: list.path, title: typeof data.title === 'string' ? data.title : list.title, archived: data.archived === true, id, ...listAppearance(data.todoColor, data.todoIcon) }, source, body: bodyOf(source) };
 }
 async save(original: ListDocument, edit: ListEdit): Promise<string | void> {
  const title = cleanTitle(edit.title);
  const file = this.file(original.list.path);
  const saved = await this.app.vault.process(file, current => {
   if (current !== original.source) throw new Error('This List changed outside the editor. Your text is kept. Reopen it to compare.');
   const data = noteProperties(current);
   if (data.type !== 'todo-list') throw new Error('This note is no longer a List.');
   const changes: Record<string, unknown> = {};
   if (title !== data.title) changes.title = title;
   if (edit.archived !== (data.archived === true)) changes.archived = edit.archived ? true : undefined;
   if (edit.appearance) {
    const appearance = listAppearance(edit.appearance.color, edit.appearance.icon);
    const before = listAppearance(data.todoColor, data.todoIcon);
    if (appearance.color !== before.color) changes.todoColor = appearance.color;
    if (appearance.icon !== before.icon) changes.todoIcon = appearance.icon;
   }
   return editDocument(current, changes, edit.body);
  });
  if (title === original.list.title) return;
  try {
   if (this.app.vault.getAbstractFileByPath(original.list.path) !== file || await this.app.vault.read(file) !== saved) {
    throw new Error('The list moved or changed while saving.');
   }
   await renameForTitle(this.app, file, title, original.list.id);
  } catch (error) {
   return 'List changes saved. The filename could not be updated. Use Match filename to title to retry. ' + String(error);
  }
 }
 private references(source: string, path: string, target: string): boolean {
  // Detection only, never rewrite prose with a regex. Conservative false positives are safe.
  const links = [...source.matchAll(/\[\[([^\]]+)\]\]/g)].map(match => '[[' + match[1] + ']]');
  // Match inline suffixes conservatively rather than miss nested or multiline labels.
  // Definitions allow indentation; either destination can follow on the next line.
  for (const match of source.matchAll(/(?:\]\(|^ {0,3}\[(?:\\[^\r\n]|[^\]\\\r\n])+\]:)[ \t]*(?:\r?\n[ \t]*)?/gm)) {
   const target = markdownDestination(source, match.index + match[0].length);
   if (target) links.push(target);
  }
  return links.some(link => resolveNoteLink(this.app, link, path) === target);
 }
 async prepareRemoval(list: TaskList, ignoreRecovery?: string): Promise<ListRemoval> {
  const document = await this.read(list);
  const members: MembershipChange[] = []; const blockers: string[] = [];
  for (const file of this.app.vault.getMarkdownFiles()) {
   if (file.path === list.path) continue;
   const before = await this.app.vault.read(file);
   let data: Record<string, unknown> = {};
   try { data = noteProperties(before); } catch { /* Ordinary Markdown may lack Properties. Link detection below still applies. */ }
   if (data.type === 'todo-recovery' && (typeof data.targetId === 'string' || file.basename.startsWith('List-removal-') && typeof data.target === 'string')) {
    const targetsList = typeof data.targetId === 'string' ? data.targetId === document.list.id :
     data.target === list.path || typeof data.target === 'string' && !this.app.vault.getAbstractFileByPath(data.target);
    if (targetsList && data.state !== 'complete' && data.state !== 'rolled-back' && file.path !== ignoreRecovery) blockers.push(file.path + ' (unfinished recovery)');
    continue;
   }
   let after = before;
   if (data.type === 'todo-task') {
    try {
     const task = readTask(file.path, data);
     if (task.related.some(link => resolveNoteLink(this.app, link, file.path) === list.path)) blockers.push(file.path);
     const remaining = task.lists.filter(link => resolveNoteLink(this.app, link, file.path) !== list.path);
     if (remaining.length !== task.lists.length) {
      after = editDocument(before, { lists: remaining }, bodyOf(before));
      members.push({ path: file.path, before, after });
     }
    } catch { if (this.references(before, file.path, list.path)) blockers.push(file.path + ' (invalid or protected task Properties)'); }
   }
   if (this.references(after, file.path, list.path)) blockers.push(file.path);
  }
  return { document, members: members.sort((a,b) => a.path.localeCompare(b.path)), blockers: [...new Set(blockers)].sort() };
 }
 private async backup(plan: ListRemoval): Promise<TFile> {
  const folder = await this.dataFolder.prepare('Recovery');
  const path = folder + '/List-removal-' + crypto.randomUUID() + '.md';
  const payload = { version: 1, list: { path: plan.document.list.path, source: plan.document.source }, members: plan.members, created: new Date().toISOString() };
  // JSON inside an indented Markdown block: even a body containing backticks stays inert.
  const body = JSON.stringify(payload, null, 2).split('\n').map(line => '    ' + line).join('\n');
  const identity = plan.document.list.id ? 'targetId: ' + JSON.stringify(plan.document.list.id) + '\n' : '';
  return this.app.vault.create(path, '---\ntype: todo-recovery\nstate: pending\ntarget: ' + JSON.stringify(plan.document.list.path) + '\n' + identity + '---\n# List removal recovery\n\nOriginal notes and membership changes, saved before removal. Never blindly restore over newer files. Compare each current note to its before/after text.\n\n' + body + '\n');
 }
 private async finish(file: TFile, state: 'complete' | 'rolled-back' | 'needs-review'): Promise<void> {
  if (this.file(file.path) !== file) throw new Error('The recovery note was replaced.');
  await this.app.vault.process(file, source => {
   if (noteProperties(source).type !== 'todo-recovery') throw new Error('The recovery note was replaced.');
   return editDocument(source, { state }, bodyOf(source));
  });
 }
 private async trashUnchangedList(plan: ListRemoval, listFile: TFile, recovery: TFile): Promise<void> {
  const { vault } = this.app;
  let changed = false;
  const invalidate = () => { changed = true; };
  const refs = [vault.on('create', invalidate), vault.on('modify', invalidate),
   vault.on('delete', invalidate), vault.on('rename', invalidate)];
  try {
   const final = await this.prepareRemoval(plan.document.list, recovery.path);
   const listPath = plan.document.list.path;
   const matches = !final.members.length && !final.blockers.length &&
    final.document.source === plan.document.source && this.file(listPath) === listFile &&
    await vault.read(listFile) === plan.document.source && this.file(listPath) === listFile;
   if (changed || !matches) throw new Error('New links or concurrent changes appeared. The List was kept.');
   // Obsidian has no compare-and-trash API; make the call immediately after our checks.
   await trashRecoverably(this.app, listFile);
  } finally {
   refs.forEach(ref => vault.offref(ref));
  }
 }
 async remove(plan: ListRemoval): Promise<string> {
  const fresh = await this.prepareRemoval(plan.document.list);
  if (fresh.blockers.length) throw new Error('Other links or protected Properties still refer to this List: ' + fresh.blockers.join(', ') + '. Archive it to preserve these links.');
  if (JSON.stringify(fresh) !== JSON.stringify(plan)) throw new Error('The List or its members changed. Review removal again; nothing was changed.');
  const listFile = this.file(plan.document.list.path);
  const recovery = await this.backup(plan);
  const attempted: (MembershipChange & { file: TFile })[] = [];
  try {
   for (const member of plan.members) {
    const file = this.file(member.path);
    await this.app.vault.process(file, current => {
     if (current !== member.before) throw new Error('A task changed during List removal: ' + member.path);
     attempted.push({ ...member, file });
     return member.after;
    });
   }
   await this.trashUnchangedList(plan, listFile, recovery);
   await this.finish(recovery, 'complete');
   return recovery.path;
  } catch (error) {
   const failed: string[] = [];
   // A trash implementation can report an error after moving the file. Do not recreate broken links.
   if (this.app.vault.getAbstractFileByPath(listFile.path) === listFile) {
    for (const member of [...attempted].reverse()) {
     try {
      const file = member.file;
      if (this.file(file.path) !== file) throw new Error('The task was replaced.');
      if (await this.app.vault.read(file) === member.before) continue;
      await this.app.vault.process(file, current => {
       if (current === member.before) return current;
       if (current !== member.after) throw new Error('Concurrent edit');
       return member.before;
      });
     } catch { failed.push(member.path); }
    }
   } else failed.push('List already absent; inspect recovery before restoring memberships');
   try { await this.finish(recovery, failed.length ? 'needs-review' : 'rolled-back'); } catch { /* The durable pending record remains visible after restart. */ }
   throw new Error(String(error) + (failed.length ? ' Automatic recovery could not overwrite newer data: ' + failed.join(', ') + '.' : ' Applied membership changes were rolled back; all tasks remain.') + ' Recovery copy: ' + recovery.path);
  }
 }
}

function markdownDestination(source: string, start: number): string | undefined {
 const angled = source[start] === '<';
 let depth = 0;
 let value = '';
 for (let i = start + Number(angled); i < source.length; i++) {
  const ch = source[i]!;
  const next = source[i + 1];
  if (ch === '\n' || ch === '\r') break;
  if (ch === '\\' && next && /[()<>\\]/.test(next)) {
   value += next;
   i++;
   continue;
  }
  if (angled ? ch === '>' : ch === ')' && depth === 0) break;
  if (!angled && /\s/.test(ch)) break;
  if (!angled && ch === '(') depth++;
  if (!angled && ch === ')') depth--;
  value += ch;
 }
 return value || undefined;
}
