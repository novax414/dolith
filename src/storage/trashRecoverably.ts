import { App, TFile } from 'obsidian';
/** An explicit recoverable action must never follow a permanent-deletion preference. */
export function trashRecoverably(app: App, file: TFile): Promise<void> {
 return app.vault.trash(file, false);
}
