import type { App, TFile } from 'obsidian';
import { filenameMatchesTitle, noteFilename, noteIdentitySuffix } from '../domain/noteFilename';

function portableKey(path: string): string {
 return path.normalize('NFC').toLowerCase();
}

export function availableNotePath(app: App, folder: string, title: string, current?: TFile, identitySuffix = ''): string {
 const used = new Set(app.vault.getAllLoadedFiles().filter(file => file !== current).map(file => portableKey(file.path)));
 for (let number = 1; ; number++) {
  const name = noteFilename(title, number, identitySuffix);
  const path = folder ? folder + '/' + name : name;
  if (!used.has(portableKey(path))) return path;
 }
}

export async function renameForTitle(app: App, file: TFile, title: string, id?: string): Promise<void> {
 if (filenameMatchesTitle(file.path, title, id)) return;
 const separator = file.path.lastIndexOf('/');
 const folder = separator < 0 ? '' : file.path.slice(0, separator);
 const path = availableNotePath(app, folder, title, file, noteIdentitySuffix(id));
 // The native operation applies Obsidian's link-update preference.
 await app.fileManager.renameFile(file, path);
 if (file.path.normalize('NFC') !== path) throw new Error('The filename change did not finish.');
}
