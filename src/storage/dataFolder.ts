import { TFolder } from 'obsidian';
import type { App } from 'obsidian';

export const DEFAULT_DATA_FOLDER = 'ToDo';
const KEY = 'obsidian-todo.data-folder.v1';

function folderPath(input: string): string {
 const path = input.trim().replace(/\\/g, '/').replace(/\/+$/, '');
 if (!path || path.split('/').some(part => !part || part !== part.trim() || part.startsWith('.') ||
     /\.$|[:*?"<>|#[\]]|\p{Cc}/u.test(part) || /^(?:CON|PRN|AUX|NUL|(?:COM|LPT)[1-9¹²³])(?:\.|$)/i.test(part))) {
  throw new Error('Enter a folder path inside the vault, for example Plugins/ToDo.');
 }
 return path;
}

export type DataFolderStatus = 'available' | 'new' | 'missing' | 'blocked';

export class DataFolder {
 private state = { path: DEFAULT_DATA_FOLDER, expected: false };
 constructor(private app: App, private persist: boolean) {
  if (!persist) return;
  const saved: unknown = app.loadLocalStorage(KEY);
  if (saved && typeof saved === 'object' && 'path' in saved && typeof saved.path === 'string') {
   try { this.state = { path: folderPath(saved.path), expected: 'expected' in saved && saved.expected === true }; }
   catch { /* Fall back to the standard location if stored settings are invalid. */ }
  }
  this.markExisting();
 }
 get path(): string { return this.state.path; }
 get status(): DataFolderStatus {
  const parts = this.path.split('/');
  for (let index = 1; index <= parts.length; index++) {
   const file = this.app.vault.getAbstractFileByPath(parts.slice(0, index).join('/'));
   if (!file) return this.state.expected ? 'missing' : 'new';
   if (!(file instanceof TFolder)) return 'blocked';
  }
  return 'available';
 }
 private set(path: string, expected: boolean): void {
  if (path === this.path && expected === this.state.expected) return;
  const state = { path, expected };
  if (this.persist) this.app.saveLocalStorage(KEY, state);
  this.state = state;
 }
 choose(input: string): void {
  const path = folderPath(input);
  const parts = path.split('/');
  for (let index = 1; index <= parts.length; index++) {
   const existing = this.app.vault.getAbstractFileByPath(parts.slice(0, index).join('/'));
   if (existing && !(existing instanceof TFolder)) throw new Error('A file blocks the selected data folder.');
  }
  this.set(path, this.app.vault.getAbstractFileByPath(path) instanceof TFolder);
 }
 follow(oldPath: string, newPath: string): void {
  if (this.path === oldPath || this.path.startsWith(oldPath + '/')) {
   this.set(newPath + this.path.slice(oldPath.length), true);
  }
 }
 markExisting(): void {
  if (this.app.vault.getAbstractFileByPath(this.path) instanceof TFolder) this.set(this.path, true);
 }
 async prepare(child: 'Tasks' | 'Lists' | 'Recovery'): Promise<string> {
  const root = this.path;
  if (this.state.expected && !(this.app.vault.getAbstractFileByPath(root) instanceof TFolder)) {
   throw new Error('The data folder is missing. Choose its current location in plugin settings.');
  }
  const parts = root.split('/');
  for (let index = 1; index <= parts.length + 1; index++) {
   if (this.path !== root) throw new Error('The data folder moved during the operation. Try again.');
   const path = index <= parts.length ? parts.slice(0, index).join('/') : root + '/' + child;
   const file = this.app.vault.getAbstractFileByPath(path);
   if (file instanceof TFolder) continue;
   if (file) throw new Error('A file blocks the data folder: ' + path);
   try { await this.app.vault.createFolder(path); }
   catch (error) { if (!(this.app.vault.getAbstractFileByPath(path) instanceof TFolder)) throw error; }
  }
  if (this.path !== root || !(this.app.vault.getAbstractFileByPath(root + '/' + child) instanceof TFolder)) {
   throw new Error('The data folder moved during the operation. Try again.');
  }
  this.markExisting();
  return root + '/' + child;
 }
}
