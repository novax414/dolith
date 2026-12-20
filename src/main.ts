import { PLUGIN_NAME } from './branding';
import { allowsVault } from './vaultAccess';
import { readHiddenSidebarViews } from './ui/sidebarViews';
import { WEEK_START_KEY } from './ui/calendarPreferences';
import { START_VIEWS, TodoSettings } from './ui/TodoSettings';
import type { StartView } from './ui/TodoSettings';
import { LinkedTaskModal } from './ui/LinkedTaskModal';
import { NotePicker } from './ui/NotePicker';
import { InsertTaskListModal, NoteTaskBlock, scopeForNote } from './ui/NoteTaskBlock';
import { TASK_LIST_BLOCK, taskListKind } from './domain/noteTaskBlock';
import { isMarkdownBody, plainCheckbox } from './domain/noteTaskContext';
import type { Task } from './domain/task';
import { isSmartView } from './domain/task';
import { QuickAddModal } from './ui/QuickAddModal';
import type { LinkedQuickAddContext } from './ui/QuickAddModal';
import { DraftRecovery } from './application/DraftRecovery';
import { renamedRoute } from './ui/renamedRoute';
import { retargetSavedSmartLists } from './storage/savedSmartLists';
import { smartListKey } from './domain/listNavigation';
import { navigationTarget } from './ui/navigationTarget';
import { Notice, Platform, Plugin, TFile, WorkspaceLeaf } from 'obsidian';
import { ObsidianTaskStore } from './storage/obsidianTaskStore';
import { NavigationView, NAV_TYPE } from './ui/NavigationView';
import { TodoView, VIEW_TYPE } from './ui/TodoView';
import { registerMobileFieldVisibility } from './ui/mobileFieldVisibility';
export default class DolithPlugin extends Plugin {
	private last = new WeakMap<Window, WorkspaceLeaf>();
	onload() {
        if (Platform.isMobile) this.register(registerMobileFieldVisibility(activeDocument));
        const canUseVault = allowsVault(this.app.vault.getName());
		const store = new ObsidianTaskStore(this.app, canUseVault);
		this.register(() => store.dispose());
        const startKey = 'obsidian-todo.start-view.v1';
        const lastRouteKey = 'obsidian-todo.last-view.v1';
        const suggestionsKey = 'obsidian-todo.date-suggestions.v1';
        const readStart = (): StartView => {
            const value: unknown = canUseVault ? this.app.loadLocalStorage(startKey) : undefined;
            return typeof value === 'string' && Object.prototype.hasOwnProperty.call(START_VIEWS, value) ? value as StartView : 'all';
        };
        const suggestDates = (): boolean => !canUseVault || this.app.loadLocalStorage(suggestionsKey) !== false;
        const initialRoute = (): string => {
            const start = readStart();
            if (start !== 'last') return start;
            const last: unknown = this.app.loadLocalStorage(lastRouteKey);
            return typeof last === 'string' && (isSmartView(last) || this.app.vault.getAbstractFileByPath(last) instanceof TFile) ? last : 'all';
        };
        const remember = (scope: string): void => {
            if (canUseVault && (isSmartView(scope) || this.app.vault.getAbstractFileByPath(scope) instanceof TFile)) {
                this.app.saveLocalStorage(lastRouteKey, scope);
            }
        };
        const sidebarKey = 'obsidian-todo.hidden-sidebar-views.v1';
        let hiddenSidebar = readHiddenSidebarViews(canUseVault ? this.app.loadLocalStorage(sidebarKey) : undefined);
        const recoveryKey='obsidian-todo.pending-editors.v1';
        const local:unknown=canUseVault?this.app.loadLocalStorage(recoveryKey):undefined;
        const recovery=new DraftRecovery(local,data=>{
            if(!canUseVault)throw Error('Recovery is restricted to ToDo Dev.');
            this.app.saveLocalStorage(recoveryKey,data);
            const readBack:unknown=this.app.loadLocalStorage(recoveryKey);
            if(JSON.stringify(readBack)!==JSON.stringify(data))throw Error('Local recovery storage did not confirm the write.');
        });
        this.addCommand({ id: 'recover-local-edits', name: 'Recover local edits', checkCallback: checking => {
            if (!canUseVault || !recovery.hasOrphanedEdits()) return false;
            if (!checking) void this.openTasks().then(async () => {
                const view = this.target(activeWindow)?.view;
                if (view instanceof TodoView) await view.recoverLocalEdits();
            }).catch((reason: unknown) => new Notice(String(reason)));
            return true;
        }});
        const smartListChanged = (source: string, next?: string) => {
            const previous = smartListKey(source);
            const replacement = next ? smartListKey(next) : 'all';
            for (const leaf of this.app.workspace.getLeavesOfType(VIEW_TYPE)) {
                if (!(leaf.view instanceof TodoView) || leaf.view.route !== previous) continue;
                if (previous === replacement) leaf.view.refreshManagedLists();
                else leaf.view.retargetRoute(replacement);
            }
            this.refreshNavigation();
        };
		this.registerView(VIEW_TYPE, leaf => new TodoView(leaf, this.app, store, recovery,
			win => this.toggleNavigation(win), scope => { remember(scope); this.refreshNavigation(); }, initialRoute(), suggestDates, smartListChanged));
		this.registerView(NAV_TYPE, leaf => new NavigationView(leaf, store,
			() => { const target = this.target(leaf.view.containerEl.win); return target?.view instanceof TodoView ? target.view.route : 'all'; },
			(scope, win) => this.openTasks(scope, win), () => hiddenSidebar, smartListChanged));
		this.registerEvent(this.app.workspace.on('active-leaf-change', leaf => {
			if (leaf?.view instanceof TodoView) { this.last.set(leaf.view.containerEl.win, leaf); remember(leaf.view.route); this.refreshNavigation(); }
		}));
		this.registerEvent(this.app.vault.on('rename', (file, oldPath) => {
			if (!canUseVault) return;
			const smartListsChanged = retargetSavedSmartLists(this.app, oldPath, file.path);
			for (const leaf of this.app.workspace.getLeavesOfType(VIEW_TYPE)) {
				if (!(leaf.view instanceof TodoView)) continue;
				const route = renamedRoute(leaf.view.route, oldPath, file.path);
				leaf.view.retargetRoute(route);
			}
			if (smartListsChanged) this.refreshNavigation();
		}));
		this.addRibbonIcon('list-checks', 'Open ' + PLUGIN_NAME, () => {
			void this.openTasks().then(() => this.showNavigation(activeWindow));
		});
        this.addSettingTab(new TodoSettings(this.app, this, view => !hiddenSidebar.includes(view), (view, visible) => {
            if (!this.allowed()) return;
            const updated = visible ? hiddenSidebar.filter(item => item !== view) : [...new Set([...hiddenSidebar, view])];
            this.app.saveLocalStorage(sidebarKey, updated);
            hiddenSidebar = updated;
            this.refreshNavigation();
        }, store, {
            start: readStart,
            setStart: value => { if (this.allowed()) this.app.saveLocalStorage(startKey, value); },
            suggestions: suggestDates,
            setSuggestions: value => { if (this.allowed()) this.app.saveLocalStorage(suggestionsKey, value); },
            setWeekStart: value => {
                if (!this.allowed()) return;
                this.app.saveLocalStorage(WEEK_START_KEY, value);
                for (const leaf of this.app.workspace.getLeavesOfType(VIEW_TYPE)) {
                    if (leaf.view instanceof TodoView) leaf.view.refreshCalendarPreferences();
                }
            },
            canWrite: () => this.allowed(),
        }));
        let quickAdd: QuickAddModal | undefined;
        this.register(() => quickAdd?.shutdown());
        const openQuickAdd = (context?: LinkedQuickAddContext) => {
            if (!this.allowed() || quickAdd) return;
            quickAdd = new QuickAddModal(this.app, store, suggestDates, () => { quickAdd = undefined; }, context);
            quickAdd.open();
        };
        this.addCommand({ id: 'quick-add-task', name: 'Quick add task', callback: () => openQuickAdd() });
        this.addCommand({
            id: 'create-linked-task', name: 'Create linked task',
            editorCheckCallback: (checking, editor, view) => {
                const note = view.file;
                if (!note || !canUseVault || this.app.vault.getAbstractFileByPath(note.path) !== note) return false;
                if (!checking) openQuickAdd({ note, selection: editor.getSelection() });
                return true;
            },
        });
        for (const [kind, name] of [['related', 'Show tasks for current note'], ['day', 'Show tasks for this date']] as const) {
            this.addCommand({
                id: kind === 'day' ? 'open-daily-note-tasks' : 'open-related-tasks', name,
                editorCheckCallback: (checking, _editor, view) => {
                    if (!view.file || !canUseVault) return false;
                    const scope = scopeForNote(this.app, kind, view.file);
                    if (!scope) return false;
                    if (!checking) void this.openTasks(scope);
                    return true;
                },
            });
        }
        this.addCommand({
            id: 'insert-task-list', name: 'Insert task list',
            editorCheckCallback: (checking, editor, view) => {
                const file = view.file;
                if (!file || !canUseVault) return false;
                if (!checking) new InsertTaskListModal(this.app, file, editor, () => view.file === file && view.editor === editor, store).open();
                return true;
            },
        });
        const activeBlocks = new Set<NoteTaskBlock>();
        this.register(() => { for (const block of activeBlocks) block.unload(); });
        this.registerMarkdownCodeBlockProcessor(TASK_LIST_BLOCK, (source, element, context) => {
            if (!canUseVault) return;
            const kind = taskListKind(source);
            const file = this.app.vault.getAbstractFileByPath(context.sourcePath);
            if (!kind || !(file instanceof TFile)) {
                element.createDiv({ text: 'Task list unavailable. Insert a task list from the command palette.' });
                return;
            }
            const win = element.ownerDocument.defaultView;
            if (!win) return;
            const block = new NoteTaskBlock(element, kind, file, this.app, store,
                (scope, task) => this.revealTasks(scope, win, task),
                () => this.app.workspace.getLeavesOfType(VIEW_TYPE)
                    .map(leaf => leaf.view).filter((view): view is TodoView => view instanceof TodoView), suggestDates);
            activeBlocks.add(block);
            block.register(() => { activeBlocks.delete(block); });
            context.addChild(block);
        });
        this.addCommand({
            id: 'convert-checkbox', name: 'Convert checkbox on this line to task',
            editorCheckCallback: (checking, editor, view) => {
                const source = view.file;
                if (!source || !canUseVault || editor.somethingSelected()) return false;
                const line = editor.getCursor().line;
                const original = editor.getLine(line);
                const prefix = editor.getRange({ line: 0, ch: 0 }, { line, ch: 0 });
                const code = this.app.metadataCache.getFileCache(source)?.sections?.some(section =>
                    section.type === 'code' && section.position.start.line <= line && section.position.end.line >= line);
                const checkbox = !code && isMarkdownBody(prefix) && plainCheckbox(original);
                if (!checkbox) return false;
                if (!checking) {
                    const before = editor.getValue();
                    new LinkedTaskModal(this.app, store, source, checkbox.title, path => {
                        const task = this.app.vault.getAbstractFileByPath(path);
                        if (!(task instanceof TFile) || view.file !== source || editor.getValue() !== before ||
                            this.app.vault.getAbstractFileByPath(source.path) !== source) return false;
                        const link = this.app.fileManager.generateMarkdownLink(task, source.path, undefined, checkbox.title);
                        editor.replaceRange(checkbox.prefix + link, { line, ch: 0 }, { line, ch: original.length });
                        return true;
                    }).open();
                }
                return true;
            },
        });
        this.addCommand({
            id: 'insert-task-link', name: 'Insert link to task',
            editorCallback: async (editor, view) => {
                if (!this.allowed() || !view.file) return;
                const source = view.file;
                const before = editor.getValue();
                const cursor = editor.getCursor('head');
                try {
                    const snapshot = await store.snapshot();
                    if (!snapshot.tasks.length) { new Notice('There are no tasks to link.'); return; }
                    const lists = new Map(snapshot.lists.map(list => [list.path, list.title]));
                    const files = new Map(snapshot.tasks.map(task => [task.path, this.app.vault.getAbstractFileByPath(task.path)]));
                    const choices = snapshot.tasks.map(task => ({
                        path: task.path, title: task.title,
                        context: task.lists.map(path => lists.get(path)).filter(Boolean).join(', '),
                    }));
                    new NotePicker(this.app, 'Find a task', choices, (path, item) => {
                        const task = this.app.vault.getAbstractFileByPath(path);
                        if (!(task instanceof TFile) || task !== files.get(item.path) || view.file !== source || editor.getValue() !== before) {
                            new Notice('The task or source note changed. Run the command again.'); return;
                        }
                        editor.replaceRange(this.app.fileManager.generateMarkdownLink(task, source.path, undefined, item.title), cursor);
                    }, store).open();
                } catch (error) { new Notice(String(error)); }
            },
        });
		this.addCommand({ id: 'open-tasks', name: 'Open task manager', callback: () => this.openTasks() });
		this.addCommand({ id: 'search-tasks', name: 'Search tasks', callback: () => this.openTasks('search') });
		for (const [view, name] of [['today', 'Open Today'], ['my-day', 'Open My Day']] as const) {
			this.addCommand({ id: 'open-' + view, name, callback: () => this.openTasks(view) });
		}
		this.registerObsidianProtocolHandler('dolith', params => {
			if (params.vault !== this.app.vault.getName() || !canUseVault) return;
			if (params.view === 'today' || params.view === 'my-day') void this.openTasks(params.view);
		});
		this.addCommand({ id: 'open-navigation', name: 'Open task navigation', callback: () => this.showNavigation(activeWindow) });
	}
	private allowed(): boolean {
		if (allowsVault(this.app.vault.getName())) return true;
		new Notice('This development build is available only in the designated test vault.'); return false;
	}
	private target(win: Window): WorkspaceLeaf | undefined {
		const leaves = this.app.workspace.getLeavesOfType(VIEW_TYPE).filter(leaf => leaf.view.containerEl.win === win);
		return navigationTarget(leaves, this.app.workspace.getMostRecentLeaf(), this.last.get(win));
	}
	private refreshNavigation(): void {
		for (const leaf of this.app.workspace.getLeavesOfType(NAV_TYPE)) {
			if (leaf.view instanceof NavigationView) void leaf.view.refresh();
		}
	}
	private async toggleNavigation(win: Window): Promise<void> {
  if (!this.allowed()) return;
  const workspace = this.app.workspace;
  if (win === workspace.containerEl.win && !workspace.leftSplit.collapsed && workspace.getLeavesOfType(NAV_TYPE).some(leaf => leaf.view.containerEl.isShown())) { workspace.leftSplit.collapse(); return; }
  await this.showNavigation(win);
 }
 private async showNavigation(win: Window): Promise<void> {
		if (!this.allowed()) return;
		if (win !== this.app.workspace.containerEl.win) {
			new Notice('Native task navigation is available in the main window.'); return;
		}
		try {
			const leaf = this.app.workspace.getLeavesOfType(NAV_TYPE)[0] || this.app.workspace.getLeftLeaf(false);
			if (!leaf) return;
			if (leaf.view.getViewType() !== NAV_TYPE) await leaf.setViewState({ type: NAV_TYPE, active: true });
			await this.app.workspace.revealLeaf(leaf);
		} catch (error) { new Notice(`Could not open navigation: ${String(error)}`); }
	}
    private async revealTasks(scope: string | undefined, win: Window, task?: Task): Promise<void> {
        let leaf = this.target(win);
        if (!leaf) {
            leaf = this.app.workspace.getLeaf('tab');
            await leaf.setViewState({ type: VIEW_TYPE, active: true });
        }
        await leaf.loadIfDeferred();
        if (scope !== undefined && leaf.view instanceof TodoView) {
            if (task) await leaf.view.openEmbeddedTask(scope, task);
            else leaf.view.navigate(scope);
        }
        await this.app.workspace.revealLeaf(leaf);
        this.app.workspace.setActiveLeaf(leaf, { focus: true });
        this.last.set(win, leaf);
        if (Platform.isMobile) this.app.workspace.leftSplit.collapse();
        this.refreshNavigation();
    }

	private async openTasks(scope?: string, win = activeWindow): Promise<void> {
		if (!this.allowed()) return;
		try { await this.revealTasks(scope, win); }
		catch (error) { new Notice('Could not open tasks: ' + String(error)); }
	}
}
