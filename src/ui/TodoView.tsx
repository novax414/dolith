import type { RenderMarkdown } from './MarkdownPreview';
import { NOTE_SCOPE } from '../domain/task';
import { MarkdownView } from 'obsidian';
import { PLUGIN_NAME } from '../branding';
import { allowsVault } from '../vaultAccess';
import { taskFormControls } from './taskFormControls';
import { registerTouchMenus } from './touchMenus';
import { DetailEditor } from '../application/DetailEditor';
import { DraftRecovery, isEditorId } from '../application/DraftRecovery';
import { isDetailDirty } from '../application/detailSession';
import { NativeActions } from './NativeActions';
import { ListActions } from './ListActions';
import type { SmartListChanged } from './ListActions';
import { smartListKey } from '../domain/listNavigation';
import { savedSmartListForScope, VIEW_PREFERENCES_KEY } from '../storage/savedSmartLists';
import { EMPTY_SESSION, readDetailSession } from '../application/detailSession';
import { confirmDiscard } from './confirmDiscard';
import { Component, MarkdownRenderer } from 'obsidian';
import { App, ItemView, Notice, TFile, ViewStateResult, WorkspaceLeaf } from 'obsidian';
import { createRoot, Root } from 'react-dom/client';
import type { Task, TaskStore } from '../domain/task';
import type { TaskDocument } from '../domain/taskDocument';
import { flushSync } from 'react-dom';
import { readWeekStart } from './calendarPreferences';
import { flattenMarkdownPreview } from './inlineMarkdown';
import { TodoApp } from './TodoApp';
import { readViewPreferences, taskViewPreference } from './viewPreferences';
const DETAIL_WIDTH_KEY = 'obsidian-todo.detail-width.v1';
function selectedTask({ details, selectedDetail }: ReturnType<DetailEditor['snapshot']>['session']) {
 return details[selectedDetail]?.document.task;
}
// Preserve workspace leaves created before the Dolith rename.
export const VIEW_TYPE = 'obsidian-todo';
export class TodoView extends ItemView {
 private watchNote = (change: (scope: string) => void) => {
  const workspace = this.app.workspace;
  const follow = () => {
   const view = workspace.getActiveViewOfType(MarkdownView);
   if (view?.file && view.containerEl.win === this.contentEl.win) change(NOTE_SCOPE + view.file.path);
  };
  const file = workspace.on('file-open', follow);
  const leaf = workspace.on('active-leaf-change', follow);
  follow();
  return () => { workspace.offref(file); workspace.offref(leaf); };
 };
 private followRoute = (scope: string) => {
  if (scope !== this.route && this.route.startsWith(NOTE_SCOPE)) this.navigate(scope);
 };
 private stopMenus?: () => void;
	private root?: Root;
 private actions = new NativeActions(this.app, this.store);
 private listActions = new ListActions(this.app, this.store, (source, next) => {
  if (this.onSharedSmartChanged) this.onSharedSmartChanged(source, next);
  else if (source !== next && this.route === smartListKey(source)) this.retargetRoute(next ? smartListKey(next) : 'all');
  else this.render();
 });
 private session = EMPTY_SESSION;
 private sessionEpoch = 0;
 private editor?: DetailEditor; private editorId:string=crypto.randomUUID(); private releaseEditor?:()=>void;
 private navigationRevision = 0;
		route: string;
	constructor(leaf: WorkspaceLeaf, app: App, private store: TaskStore, private recovery: DraftRecovery,
		private showNavigation: (win: Window) => Promise<void>, private changed: (scope: string) => void,
  initialRoute = 'all', private suggestDates: () => boolean = () => true, private onSharedSmartChanged?: SmartListChanged) { super(leaf); this.route = initialRoute; }
	getState(): Record<string, unknown> {
  const task = selectedTask(this.editor?.snapshot().session ?? this.session);
  return { scope: this.route, selectedTask: task && { id: task.id, path: task.path }, editorId: this.editorId };
 }
 private startEditor():void {
  this.releaseEditor?.();
  if(this.recovery.isActive(this.editorId))this.editorId=crypto.randomUUID();
  try{this.session=this.recovery.recover(this.editorId,this.session);}catch(error){new Notice('Local recovery could not be loaded: '+String(error));}
  this.releaseEditor=this.recovery.register(this.editorId);
  const win=this.contentEl.win;
  this.editor=new DetailEditor(this.store,this.session,{set:(callback,delay)=>win.setTimeout(callback,delay),clear:timer=>win.clearTimeout(timer)},session=>{
   const before = selectedTask(this.session);
   const after = selectedTask(session);
   this.session=session;
   this.recovery.save(this.editorId,session);
   if (before?.id !== after?.id || before?.path !== after?.path) void this.app.workspace.requestSaveLayout();
  });
 }
 async setState(state:unknown,result:ViewStateResult):Promise<void> {
  if(state&&typeof state==='object'&&'scope'in state&&typeof state.scope==='string')this.route=state.scope;
  if(state&&typeof state==='object'&&('detailSession'in state || 'editorId'in state)){
   this.editor?.cancelSelectionWork(); await this.editor?.flushAll();const pending=Object.fromEntries(Object.entries(this.editor?.snapshot().session.details||{}).filter(([,draft])=>isDetailDirty(draft)));
   this.editor?.dispose();this.releaseEditor?.();this.releaseEditor=undefined;
   this.session='detailSession'in state ? readDetailSession(state.detailSession) : EMPTY_SESSION;
   this.session={...this.session,details:{...this.session.details,...pending}};
   if('editorId'in state&&isEditorId(state.editorId))this.editorId=state.editorId;
   this.startEditor();this.sessionEpoch++;
   if (!this.session.selectedDetail && 'selectedTask' in state) await this.restoreSelectedTask(state.selectedTask);
  }
  this.render();await super.setState(state,result);
 }
 private async restoreSelectedTask(value: unknown): Promise<void> {
  if (!value || typeof value !== 'object' || !('id' in value) || !('path' in value) ||
      typeof value.id !== 'string' || typeof value.path !== 'string') return;
  try {
   await this.editor?.restoreSelection(async () => {
    const { tasks } = await this.store.snapshot();
    const matches = tasks.filter(task => task.id === value.id);
    return matches.find(task => task.path === value.path) ?? (matches.length === 1 ? matches[0] : undefined);
   });
  } catch { /* A deleted or conflicting note must not prevent the task manager opening. */ }
 }
 async recoverLocalEdits():Promise<void>{this.editor?.cancelSelectionWork();await this.editor?.flushAll();this.session=this.editor?.snapshot().session||this.session;this.editor?.dispose();this.startEditor();this.sessionEpoch++;this.render();}

 async openEmbeddedTask(scope: string, task: Task): Promise<void> {
  if (!this.editor) throw Error('Could not open the task editor.');
  if (this.route !== scope) flushSync(() => this.navigate(scope));
  await this.editor.open(task);
 }

 prepareTask(task: Task): Promise<boolean> { return this.editor?.prepare(task) ?? Promise.resolve(true); }
 acceptTask(document: TaskDocument): void { this.editor?.accept(document); }
 removeTask(task: Task): void { this.editor?.remove(task); }

	navigate(scope: string): void { this.navigationRevision++; this.updateRoute(scope); }
 retargetRoute(scope: string): void { if (scope !== this.route) this.updateRoute(scope); }
 private updateRoute(scope: string): void {
  this.route = scope;
  this.render();
  this.changed(scope);
  void this.app.workspace.requestSaveLayout();
 }
	refreshCalendarPreferences(): void { this.render(); }
 refreshManagedLists(): void { this.render(); }
	private readonly renderMarkdown: RenderMarkdown = (text, element, path, mode) => {
 const component = new Component(); component.load(); let active = true;
 const target = element.ownerDocument.adoptNode(createDiv());
 void MarkdownRenderer.render(this.app, text, target, path, component).then(() => {
 if (!active) return;
 if (mode === 'inline') {
  const preview = flattenMarkdownPreview(target);
  if (preview.textContent?.trim()) element.replaceChildren(preview);
  return;
 }
 for (const input of Array.from(target.querySelectorAll<HTMLInputElement>('input[type=checkbox]'))) { input.disabled = true; input.tabIndex = -1; }
 for (const link of Array.from(target.querySelectorAll<HTMLAnchorElement>('a.internal-link'))) {
  component.registerDomEvent(link, 'click', event => {
   const href = link.dataset.href;
   if (!href) return;
   event.preventDefault(); event.stopPropagation();
   void this.app.workspace.openLinkText(href, path, 'tab');
  });
 }
 element.replaceChildren(target);
 }).catch(() => { if (active && mode !== 'inline') element.textContent = text; });
 return () => { active = false; component.unload(); element.replaceChildren(); };
 };

	private render(): void {
		if (!this.root || !this.editor) return;
		const canUseVault = allowsVault(this.app.vault.getName());
        const initialDetailWidth: unknown = canUseVault ? this.app.loadLocalStorage(DETAIL_WIDTH_KEY) : undefined;
        const initialViewPreferences: unknown = canUseVault ? this.app.loadLocalStorage(VIEW_PREFERENCES_KEY) : undefined;
		this.root.render(<TodoApp watchNote={canUseVault ? this.watchNote : undefined} followRoute={this.followRoute} weekStart={readWeekStart(this.app)} initialDetailWidth={initialDetailWidth} initialViewPreferences={initialViewPreferences}
         saveViewPreference={canUseVault ? (key, scope, change) => {
          const stored = readViewPreferences(this.app.loadLocalStorage(VIEW_PREFERENCES_KEY));
          const next = { ...taskViewPreference(stored, key, scope), ...change };
          stored.set(key, next);
          this.app.saveLocalStorage(VIEW_PREFERENCES_KEY, Object.fromEntries(stored));
          return next;
         } : undefined}
         saveDetailWidth={width => { if (canUseVault) this.app.saveLocalStorage(DETAIL_WIDTH_KEY, width); }}
         {...taskFormControls(this.app, this.store, this.suggestDates)} showDrafts={(event, drafts) => this.actions.drafts(event, drafts)} showTaskMenu={(event, task, handlers) => this.actions.task(event, task, handlers)} managedSmartList={canUseVault ? savedSmartListForScope(this.app, this.route) : undefined} showListMenu={(event, target) => this.listActions.show(event, target)} navigationRevision={this.navigationRevision} key={this.sessionEpoch} editor={this.editor} confirmDiscard={callback => confirmDiscard(this.app, callback)} renderMarkdown={this.renderMarkdown} scope={this.route} showNavigation={() => { void this.showNavigation(this.contentEl.win); }} store={this.store} openNote={path => {
			const file = this.app.vault.getAbstractFileByPath(path);
			if (!(file instanceof TFile)) { new Notice('The note no longer exists.'); return; }
			void this.app.workspace.getLeaf('tab').openFile(file).catch((error: unknown) => { new Notice(String(error)); });
		}} />);
	}
	getViewType(): string { return VIEW_TYPE; }
	getDisplayText(): string { return PLUGIN_NAME; }
	getIcon(): string { return 'list-checks'; }
	onOpen(): Promise<void> {
  this.stopMenus?.(); this.stopMenus = registerTouchMenus(this.contentEl);
		this.contentEl.addClass('obsidian-todo-view', 'obsidian-todo-ui');
		this.startEditor();
		this.root = createRoot(this.contentEl);
		this.render();
		return Promise.resolve();
	}
	async onClose(): Promise<void> { this.editor?.cancelSelectionWork();try{await this.editor?.flushAll();}finally{this.stopMenus?.();this.root?.unmount();this.editor?.dispose();this.releaseEditor?.();} }
}
