import { bulkTasks } from '../application/bulkTasks';
import type { BulkChange, BulkTaskReceipt } from '../application/bulkTasks';
import { resolveEmbeddedSmartScope } from '../domain/noteTaskBlock';
import { RescheduleTasks } from './RescheduleTasks';
import { applyDateMoves } from '../application/rescheduleTasks';
import type { DateMove, DateMoveResult } from '../application/rescheduleTasks';
import { noteTaskDefaults } from '../domain/noteTaskBlock';
import type { PickRepeat } from './RepeatField';
import type { WeekStart } from '../domain/calendarWeek';
import { DATE_LOCALE } from './dateLocale';
import { Menu, Notice, Platform } from 'obsidian';
import { addMenuHeading, showMenu } from './showMenu';
import { STATUS_LABELS, TASK_STATUSES } from '../domain/task';
import { OptionMenu } from './OptionMenu';
import type { TaskStatus } from '../domain/task';
import { olderOverdueCutoff, PLANNER_LAYOUTS } from '../domain/planningViews';
import { PlannerBoard, PlannerCalendar } from './PlannerViews';
import type { CalendarSelection } from './PlannerViews';
import { defaultViewPreference, OVERDUE_RANGES, readViewPreferences, taskViewPreference } from './viewPreferences';
import type { ViewPreference } from './viewPreferences';
import { completeNoteTask } from '../application/completeNoteTask';
import { indexSearch, TASK_ORDERS } from '../domain/taskSearch';
import type { SortDirection, TaskOrder } from '../domain/taskSearch';
import { flushSync } from 'react-dom';
import { NamedButton } from './NamedButton';
import type { DetailEditor } from '../application/DetailEditor';
import { isDetailDirty } from '../application/detailSession';
import { Icon } from './Icon';
import { UndoToast } from './UndoToast';
import type { DateActions } from './DateField';
import type { PickSelection } from './SelectionPicker';
import { watchLocalDay } from './watchLocalDay';
import { useTaskSnapshot } from './useTaskSnapshot';
import { DAY_SCOPE, NOTE_SCOPE, isDate, isSmartView, taskDefaults, VIEW_TITLES } from '../domain/task';
import type { ShowTaskMenu, TaskActionHandlers } from './NativeActions';
import { usePaneLayout } from './usePaneLayout';
import { DetailSplitter } from './DetailSplitter';
import { clampDetailWidth, detailWidthLimit, readDetailWidth } from './detailPaneWidth';
import { renamedRoute } from './renamedRoute';
import type { RenderMarkdown } from './MarkdownPreview';
import { TaskDetail } from './TaskDetail';
import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { localDate } from '../domain/task';
import type { NewTask, Task, TaskStore } from '../domain/task';
import { performChange } from './performChange';
import { recoveryDraftText } from '../application/draftRecoveryExport';
import { DraftStorageWarning } from './DraftStorageWarning';
import { TaskForm } from './TaskForm';
import type { TaskFormControls } from './TaskForm';
import { TaskEmptyState, taskEmptyMessages } from './TaskEmptyState';
import { TaskRow } from './TaskRow';
import { navigateTaskRows } from './taskListKeys';
import type { ManagedList } from '../domain/listNavigation';
import { ManualTaskGroup } from './ManualTaskGroup';
import { moveWithinOrder } from '../domain/manualOrder';
import { pageTaskGroups, projectPlannerTasks, projectTaskGroups } from '../application/taskViewProjection';

const sortLabels: Record<TaskOrder | 'manual', string> = { manual: 'Manual order', date: 'Due date', title: 'Title', important: 'Importance', created: 'Date created', completed: 'Date completed' };
const directionLabels: Record<TaskOrder, Record<SortDirection, string>> = {
 date: { asc: 'Earliest first', desc: 'Latest first' },
 title: { asc: 'A to Z', desc: 'Z to A' },
 important: { asc: 'Important first', desc: 'Unstarred first' },
 created: { asc: 'Oldest first', desc: 'Newest first' },
 completed: { asc: 'Oldest first', desc: 'Newest first' },
};
const TASKS_PER_PAGE = 100;
const taskCountLabel = new Intl.NumberFormat(DATE_LOCALE);
const moveDate = new Intl.DateTimeFormat(DATE_LOCALE, { day: 'numeric', month: 'short', year: 'numeric' });
const groupDate = new Intl.DateTimeFormat(DATE_LOCALE, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
export function TodoApp({ managedSmartList, watchNote, followRoute, weekStart, store, openNote, scope, showNavigation, renderMarkdown, confirmDiscard, editor, navigationRevision, showTaskMenu, showListMenu, dateActions, pickSelection, pickRepeat, suggestDates, keepAdding, bindAddShortcut, showDrafts, initialDetailWidth, saveDetailWidth, initialViewPreferences, saveViewPreference }: { watchNote?: (change: (scope: string) => void) => () => void; followRoute?: (scope: string) => void; weekStart?: WeekStart; initialViewPreferences?: unknown; saveViewPreference?: (key: string, scope: string, change: Partial<ViewPreference>) => ViewPreference; initialDetailWidth?: unknown; saveDetailWidth?: (width: number) => void; dateActions: DateActions; pickSelection: PickSelection; pickRepeat: PickRepeat; suggestDates?: () => boolean; keepAdding?: () => boolean; bindAddShortcut?: TaskFormControls['bindAddShortcut']; showDrafts: (event: MouseEvent, drafts: { title: string; open: () => void }[]) => void; showTaskMenu: ShowTaskMenu; managedSmartList?: Extract<ManagedList, { kind: 'smart' }>; showListMenu: (event: MouseEvent, target: ManagedList) => void; navigationRevision: number; editor: DetailEditor; renderMarkdown: RenderMarkdown; confirmDiscard: (callback: () => void) => void; store: TaskStore; openNote: (path: string) => void; scope: string; showNavigation: () => void }) {
	const { root, width, wide, density } = usePaneLayout();
    const headingId = useId();
    const detailPaneId = useId();
    const [preferredDetailWidth, setPreferredDetailWidth] = useState(() => readDetailWidth(initialDetailWidth));
    const [dragWidth, setDragWidth] = useState<number>();
    const maxDetailWidth = detailWidthLimit(width);
    const detailWidth = clampDetailWidth(dragWidth ?? preferredDetailWidth, maxDetailWidth);
    const searchId = useId();
    const [calendarSelection, setCalendarSelection] = useState<CalendarSelection>();
    const [query, setQuery] = useState('');
    const [taskPage, setTaskPage] = useState<{ key: string; index: number }>();
    const taskPages = useRef<HTMLElement>(null);
    const [rescheduling, setRescheduling] = useState(false);
    const [dateUndo, setDateUndo] = useState<{ moves: DateMove[]; message: string }>();
    const rescheduleButton = useRef<HTMLButtonElement>(null);
    const viewOptionsButton = useRef<HTMLButtonElement>(null);
    const displayOptionsButton = useRef<HTMLButtonElement>(null);
    const heading = useRef<HTMLHeadingElement>(null);
    const restoreRescheduleFocus = useRef(false);
    const storedViewPreferences = useMemo(() => readViewPreferences(initialViewPreferences), [initialViewPreferences]);
    const [viewOverrides, setViewOverrides] = useState<{ base: unknown; values: typeof storedViewPreferences }>();
    const viewPreferences = viewOverrides && viewOverrides.base === initialViewPreferences ? viewOverrides.values : storedViewPreferences;
    const [searchStatus, setSearchStatus] = useState<'any' | Task['status']>('any');
    const searching = scope === 'search';
    const returnScroll = useRef<number | undefined>(undefined);
	const { snapshot, loaded, loadError, refresh } = useTaskSnapshot(store, editor);
    const [bulkUndo, setBulkUndo] = useState<BulkTaskReceipt>();

	const [editing, setEditing] = useState<(ReturnType<typeof taskDefaults> & Pick<NewTask, 'related' | 'status'>) | undefined>();
    const composerInput = useRef<HTMLInputElement>(null);
    const globalAddButton = useRef<HTMLButtonElement>(null);
    const searchInput = useRef<HTMLInputElement>(null);
    const captureOrigin = useRef<{ trigger?: HTMLElement; scope: string; label: string }>(null);
    const detailOrigin = useRef<{ trigger: HTMLElement; scope: string; path: string; entered?: boolean; returnFocus?: boolean }>(null);
    const detailBackButton = useRef<HTMLButtonElement>(null);
    function startTask(date?: string | null, status?: NewTask['status'], trigger?: HTMLElement): void {
        captureOrigin.current = { trigger, scope, label: title };
        // WKWebView needs focus in the original tap, while user activation is still available.
        const defaults = taskDefaults(contextDay || contextNote ? 'all' : scope, today, date === undefined ? contextDay : date);
        const membership = contextNote ? noteTaskDefaults(scope, snapshot.lists) : { related: [] };
        flushSync(() => setEditing({ ...defaults, ...membership, status }));
        composerInput.current?.focus();
    }
    function dismissCapture(): void {
        const origin = captureOrigin.current;
        captureOrigin.current = null;
        const doc = composerInput.current?.ownerDocument;
        const focused = doc?.activeElement;
        const restore = origin?.scope === scope && (focused === doc?.body || composerInput.current?.closest('form')?.contains(focused ?? null));
        flushSync(() => setEditing(undefined));
        if (restore) {
            const trigger = origin?.trigger;
            const returnKey = trigger?.dataset.captureReturn;
            const remounted = returnKey ? root.current?.querySelector<HTMLButtonElement>(`button[data-capture-return="${CSS.escape(returnKey)}"]`) : undefined;
            const target = [trigger, remounted, globalAddButton.current].find(button =>
                button?.isConnected && !button.matches(':disabled') && button.getClientRects().length);
            target?.focus({ preventScroll: true });
        }
    }
    const editorState = useSyncExternalStore(editor.subscribe, editor.snapshot);
    const { details, selectedDetail } = editorState.session;
    const detail = details[selectedDetail];
    const compactDetail = !!detail && !wide;
    const splitDetail = !!detail && wide;
    useEffect(() => { if (!splitDetail) setDragWidth(undefined); }, [splitDetail]);
    const previousNavigation = useRef(navigationRevision);
    useLayoutEffect(() => {
        if (previousNavigation.current !== navigationRevision) { previousNavigation.current = navigationRevision; editor.close(); void editor.flushAll(); setUndoImportant(undefined); setBulkUndo(undefined); setDateUndo(undefined); }
    }, [navigationRevision, editor]);
    useEffect(() => store.watchRenames((oldPath,newPath) => editor.retarget(path => renamedRoute(path,oldPath,newPath))), [store,editor]);
    useEffect(() => {
        const doc = root.current?.ownerDocument; const flush = () => { void editor.flushAll(); };
        doc?.addEventListener('visibilitychange',flush);doc?.defaultView?.addEventListener('pagehide',flush);
        return () => { doc?.removeEventListener('visibilitychange',flush);doc?.defaultView?.removeEventListener('pagehide',flush); };
    },[editor,root]);
    async function openTask(task: Task, trigger?: HTMLElement): Promise<void> {
        detailOrigin.current = trigger ? { trigger, scope, path: task.path } : null;
        if (!detail && !wide) returnScroll.current = root.current?.closest<HTMLElement>('.obsidian-todo-view')?.scrollTop;
        try { await editor.open(task); } catch (reason) { setError(String(reason)); }
    }
    useLayoutEffect(() => {
        const container = root.current?.closest<HTMLElement>('.obsidian-todo-view');
        if (!container) return;
        if (compactDetail) {
          returnScroll.current ??= container.scrollTop;
          container.scrollTop = 0;
        } else if (returnScroll.current !== undefined) {
          container.scrollTop = returnScroll.current;
          returnScroll.current = undefined;
        }
    }, [compactDetail, root]);
    useLayoutEffect(() => {
        const origin = detailOrigin.current;
        if (!origin) return;
        if (compactDetail && origin.scope === scope && origin.path === detail?.document.task.path && !origin.entered) {
            origin.entered = true;
            const doc = root.current?.ownerDocument;
            if (doc && (doc.activeElement === doc.body || doc.activeElement === origin.trigger)) detailBackButton.current?.focus({ preventScroll: true });
        } else if (!detail && origin.returnFocus) {
            detailOrigin.current = null;
            if (origin.scope !== scope) return;
            const trigger = origin.trigger;
            const target = trigger.isConnected && !trigger.matches(':disabled') && trigger.getClientRects().length ? trigger : heading.current;
            target?.focus({ preventScroll: true });
        }
    }, [compactDetail, detail, root, scope]);
	const [saving, setSaving] = useState(false);
	const savingRef = useRef(false);
	const [error, setError] = useState('');

	const [today, setToday] = useState(localDate());
	useEffect(() => watchLocalDay(root.current?.ownerDocument.defaultView || window, setToday, { emitInitial: true }), [root]);
	const listsByPath = useMemo(() => new Map(snapshot.lists.map(list => [list.path, list])), [snapshot.lists]);
 const selectedList = listsByPath.get(scope);
 const managedList: ManagedList | undefined = selectedList ? { kind: 'note', list: selectedList } : managedSmartList;
 const contextNote = scope.startsWith(NOTE_SCOPE) ? scope.slice(NOTE_SCOPE.length) : undefined;
 const [following, setFollowing] = useState(false);
 const [activeNote, setActiveNote] = useState<string>();
 const followPaused = !!editing || !!detail || saving || rescheduling;
 useEffect(() => {
  if (!contextNote || !following) {
   setFollowing(false);
   setActiveNote(undefined);
   return;
  }
  return watchNote?.(setActiveNote);
 }, [!!contextNote, following, watchNote]);
 useEffect(() => {
  if (!following || !contextNote || !activeNote || followPaused) return;
  // Consume each event once so explicit navigation cannot snap back to an old note.
  setActiveNote(undefined);
  if (activeNote !== scope) followRoute?.(activeNote);
 }, [following, contextNote, activeNote, followPaused, scope, followRoute]);
 const routeDay = scope.startsWith(DAY_SCOPE) ? scope.slice(DAY_SCOPE.length) : undefined;
 const contextDay = isDate(routeDay) ? routeDay : undefined;
 const contextTitle = contextNote ? listsByPath.get(contextNote)?.title ?? contextNote.slice(contextNote.lastIndexOf('/') + 1).replace(/\.md$/, '') : undefined;
 const resolvedSmart = useMemo(() => resolveEmbeddedSmartScope(scope, snapshot.lists), [scope, snapshot.lists]);
 const smart = resolvedSmart.filter;
 const missingFilterList = loaded && resolvedSmart.missing;
 const missingList = !smart && loaded && !searching && !contextNote && !contextDay && !isSmartView(scope) && !selectedList;
	const title = smart ? smart.name : searching ? 'Search' : isSmartView(scope) ? VIEW_TITLES[scope] :
  contextDay ? groupDate.format(new Date(contextDay + 'T12:00:00')) :
  contextNote ? 'Tasks for ' + contextTitle : selectedList?.title || 'List unavailable';
	const listPath = selectedList?.path;
 const preferenceKey = contextDay ? 'scope:daily-note' : selectedList?.id ? 'list:' + selectedList.id : 'scope:' + scope;
 const preference = taskViewPreference(viewPreferences, preferenceKey, scope);
 const defaultPeriod = Platform.isMobile ? 'week' : 'month';
 const { direction, showCompleted, manualOrder, descriptionPreview, hideMetadata, calendarPeriod = defaultPeriod, overdueRange = 0 } = preference;
 const [revealedOverdueRange, setRevealedOverdueRange] = useState<number>();
 useEffect(() => { setRevealedOverdueRange(undefined); }, [scope, overdueRange]);
 const cutoff = scope === 'today' && overdueRange ? olderOverdueCutoff(today, overdueRange) : undefined;
 const olderOverdue = useMemo(() => new Set(cutoff ? snapshot.tasks.filter(task =>
  task.status !== 'done' && task.due && task.due < cutoff).map(task => task.path) : []), [cutoff, snapshot.tasks]);
 const showOlder = revealedOverdueRange === overdueRange;
 const hideOlder = olderOverdue.size > 0 && !showOlder;
 const manualAvailable = !searching && !contextDay && !contextNote && scope !== 'done' && !selectedList?.archived;
 const order = preference.order === 'manual' && (!manualAvailable || preference.layout === 'calendar') ? 'date' : preference.order;
 const taskKeys = useMemo(() => {
  const counts = new Map<string, number>();
  for (const task of snapshot.tasks) counts.set(task.id, (counts.get(task.id) ?? 0) + 1);
  return new Map(snapshot.tasks.map(task => [task.path, counts.get(task.id) === 1 ? 'id:' + task.id : 'path:' + task.path]));
 }, [snapshot.tasks]);
 const manualKey = useCallback((task: Task) => taskKeys.get(task.path) ?? 'path:' + task.path, [taskKeys]);
 const search = useMemo(() => {
  if (!searching) return undefined;
  let index: ReturnType<typeof indexSearch> | undefined;
  return (...args: Parameters<ReturnType<typeof indexSearch>>) => (index ??= indexSearch(snapshot))(...args);
 }, [searching, snapshot]);
 const layout = searching ? 'list' : preference.layout;
 function updateViewPreference(change: Partial<ViewPreference>): void {
  const next = saveViewPreference?.(preferenceKey, scope, change) ?? { ...preference, ...change };
  setViewOverrides(current => ({
   base: initialViewPreferences,
   values: new Map(current && current.base === initialViewPreferences ? current.values : storedViewPreferences).set(preferenceKey, next),
  }));
 }
 const selectedCalendarDay = calendarSelection ?? { day: contextDay ?? today, undated: false };
 useEffect(() => { setCalendarSelection(undefined); setRescheduling(false); restoreRescheduleFocus.current = false; }, [scope, layout]);
 const calendarAllowsUndated = scope !== 'today' && scope !== 'upcoming' && scope !== 'recurring' && !contextDay;
 const projection = useMemo(() => ({
  scope, filterScope: resolvedSmart.scope, listPath, missing: resolvedSmart.missing, today, layout,
  order, direction, manualOrder, manualKey,
 }), [scope, resolvedSmart, listPath, today, layout, order, direction, manualOrder, manualKey]);
 const planning = useMemo(() => projectPlannerTasks(snapshot.tasks, projection, showCompleted),
  [snapshot.tasks, projection, showCompleted]);
 const groups = useMemo(() => projectTaskGroups(snapshot, projection, rescheduling, search, query, searchStatus),
  [snapshot, projection, rescheduling, search, query, searchStatus]);
 const visibleGroups = useMemo(() => hideOlder ? groups.map(group => ({
  ...group, tasks: group.tasks.filter(task => !olderOverdue.has(task.path)),
 })).filter(group => group.tasks.length) : groups, [hideOlder, groups, olderOverdue]);
 const visiblePlanning = useMemo(() => hideOlder ? planning.filter(task => !olderOverdue.has(task.path)) : planning,
  [hideOlder, planning, olderOverdue]);
 const taskPageKey = JSON.stringify([scope, layout, order, direction, hideOlder, overdueRange,
  searching ? query.trim() : '', searching ? searchStatus : 'any']);
 useEffect(() => setTaskPage(undefined), [taskPageKey]);
 const requestedPage = taskPage?.key === taskPageKey ? taskPage.index : 0;
 const { taskCount, paged, lastPage, pageIndex, pageStart, pageEnd, displayedGroups } =
  useMemo(() => pageTaskGroups(visibleGroups, requestedPage, layout === 'list' && order !== 'manual', TASKS_PER_PAGE),
   [visibleGroups, requestedPage, layout, order]);
 function changeTaskPage(index: number): void {
  flushSync(() => setTaskPage({ key: taskPageKey, index }));
  taskPages.current?.focus({ preventScroll: true });
  taskPages.current?.scrollIntoView({ block: 'nearest' });
 }
 function renderTaskPages(top: boolean) {
  return <nav className="todo-task-pages" aria-label={top ? 'Task pages' : 'Task pages at end'}
    ref={top ? taskPages : undefined} tabIndex={top ? -1 : undefined}>
   <NamedButton type="button" className="todo-icon-button" label="Previous page"
    disabled={pageIndex === 0} onClick={() => changeTaskPage(pageIndex - 1)}><Icon name="back"/></NamedButton>
   <span role={top ? 'status' : undefined}>{taskCountLabel.format(pageStart + 1)}–{taskCountLabel.format(pageEnd)} of {taskCountLabel.format(taskCount)}</span>
   <NamedButton type="button" className="todo-icon-button" label="Next page"
    disabled={pageIndex === lastPage} onClick={() => changeTaskPage(pageIndex + 1)}><Icon name="back"/></NamedButton>
  </nav>;
 }
	async function run(action: () => Promise<unknown>): Promise<boolean> {
		if (savingRef.current) return false;
		savingRef.current = true; setSaving(true); setError('');
		try {
			const result = await performChange(action, () => refresh(true));
			if (!result.applied) { setError(result.error instanceof Error ? result.error.message : String(result.error)); return false; }
			if ('refreshError' in result) setError('The change was saved, but the task list could not be refreshed. Reopen the view to refresh it.');
			return true;
		} finally { savingRef.current = false; setSaving(false); }
	}
	async function saveTask(input: NewTask, keepOpen: boolean): Promise<boolean> {
        const saved = await run(() => store.createTask(input));
        if (saved && !keepOpen) dismissCapture();
        return saved;
    }

    useLayoutEffect(() => {
        if (!rescheduling && restoreRescheduleFocus.current) {
            restoreRescheduleFocus.current = false;
            const trigger = [rescheduleButton.current, viewOptionsButton.current, displayOptionsButton.current].find(button => button?.getClientRects().length);
            (trigger ?? heading.current)?.focus({ preventScroll: true });
        }
    }, [rescheduling]);
    function exitRescheduling(): void {
        restoreRescheduleFocus.current = true;
        setRescheduling(false);
    }
    const dismissDateUndo = useCallback(() => setDateUndo(undefined), []);
    async function bulk(tasks: Task[], change: BulkChange) {
        if (!root.current || previousNavigation.current !== navigationRevision) return;
        let result: Awaited<ReturnType<typeof bulkTasks>> | undefined;
        const applied = await run(async () => {
            result = await bulkTasks(store, {
                prepareTask: task => editor.prepare(task),
                acceptTask: document => editor.accept(document),
            }, tasks, change);
        });
        if (!applied || previousNavigation.current !== navigationRevision || !result) return;
        if (result.receipt) {
            setUndoImportant(undefined);
            setDateUndo(undefined);
            setBulkUndo(result.receipt);
        } else if (!result.changed && !result.failures.length) new Notice('No changes needed.');
        return result;
    }
    async function moveTasks(tasks: Task[], due?: string): Promise<DateMoveResult | undefined> {
        let result: DateMoveResult | undefined;
        const applied = await run(async () => { result = await applyDateMoves(store, editor, tasks.map(task => ({ task, due }))); });
        if (!applied || previousNavigation.current !== navigationRevision) return;
        const outcome = result;
        if (!outcome) return;
        const count = outcome.moved.length;
        if (count) {
            const date = due ? moveDate.format(new Date(due + 'T12:00:00')) : '';
            const moved = date ? count + (count === 1 ? ' task moved to ' : ' tasks moved to ') + date : 'Due date removed';
            const unchanged = outcome.unchanged ? ' · ' + outcome.unchanged + ' already scheduled' : '';
            setBulkUndo(undefined);
            setUndoImportant(undefined);
            setDateUndo({ moves: outcome.moved, message: moved + unchanged });
        } else if (outcome.unchanged) {
            new Notice(outcome.unchanged === 1 ? 'Task is already scheduled for that date.' : 'The selected tasks are already scheduled for that date.');
        }
        return outcome;
    }
    async function moveOne(task: Task, due?: string): Promise<boolean> {
        const result = await moveTasks([task], due);
        const failure = result?.failures[0];
        if (failure) throw Error(failure.message);
        return !!result;
    }
    async function moveCalendarTask(task: Task, due: string): Promise<boolean> {
        try { return await moveOne(task, due); }
        catch (error) { setError(error instanceof Error ? error.message : String(error)); return false; }
    }
    async function undoDateMoves(moves: DateMove[]): Promise<void> {
        let result: DateMoveResult | undefined;
        const applied = await run(async () => {
            result = await applyDateMoves(store, editor, moves.map(({ task, previousDue }) => ({ task, due: previousDue })));
        });
        if (!applied || previousNavigation.current !== navigationRevision || !result) return;
        setDateUndo(undefined);
        if (result.moved.length) new Notice(result.moved.length === 1 ? 'Previous date restored.' : 'Previous dates restored.');
        if (result.failures.length) setError('Could not restore the date for ' +
            result.failures.map(({ task, message }) => task.title + ' · ' + message).join(' '));
    }

    async function changeStatus(task: Task, status: TaskStatus): Promise<void> {
        if (status === 'done' && task.status !== 'done') {
            await run(async () => {
                await completeNoteTask(store, task, () => [{
                    prepareTask: current => editor.prepare(current),
                    acceptTask: document => editor.accept(document),
                }]);
            });
            return;
        }
        if (!await editor.prepare(task)) return;
        await run(async () => {
            editor.accept(await store.setTaskStatus(task, status));
        });
    }
    async function undoBulkChange(receipt: BulkTaskReceipt): Promise<void> {
        if (await run(receipt.undo)) setBulkUndo(undefined);
    }
    const dismissBulkUndo = useCallback(() => setBulkUndo(undefined), []);
    const taskHandlers = (task: Task): TaskActionHandlers => ({
        openCopy: copy => {
            if (root.current && previousNavigation.current === navigationRevision) void openTask(copy);
        },
        complete: () => changeStatus(task, task.status === 'done' ? 'open' : 'done'),
        status: value => changeStatus(task, value),
        reschedule: task.status === 'done' ? undefined : due => moveOne(task, due),
        prepare: async () => !savingRef.current && await editor.prepare(task),
        accept: document => editor.accept(document),
        important: value => changeImportant(task,value),
        edit: () => { if(!savingRef.current)void openTask(task); },
        run,
        changed: async deleted => { if(deleted)editor.remove(task); }
    });
    const currentImportant = (task:Task):boolean => {const key=editor.key(task);const draft=key?editor.snapshot().session.details[key]:undefined;const local = draft?.edit.important;
        return local !== draft?.document.task.important ? local ?? task.important ?? false : task.important ?? false;};
    const [undoImportant, setUndoImportant] = useState<{ task: Task; value: boolean }>();
    async function changeImportant(task: Task, value: boolean, undo = false): Promise<void> {
        if(savingRef.current)return;
        const key = editor.key(task);
        const cached = key ? editor.snapshot().session.details[key] : undefined;
        let previous = currentImportant(task);
        const useDraft = !!cached && isDetailDirty(cached);
        if(undo && useDraft && previous === value){setError('Important changed elsewhere. Refresh before undoing.');return;}
        let applied = false;
        if(key && useDraft){ editor.change(key,{important:value},true); applied = await editor.flush(key); }
        else applied = await run(async () => { const document = await store.readDocument(task);previous=!!document.task.important;if(undo&&previous===value)throw Error('Important changed elsewhere.');editor.accept(await store.saveDocument(document,{...document.task,body:document.body,important:value})); });
        if (applied && previousNavigation.current === navigationRevision) {
            const removed = !undo && previous !== value && scope === 'important' && !value;
            if (removed) {
                setBulkUndo(undefined);
                setDateUndo(undefined);
            }
            setUndoImportant(removed ? { task, value: previous } : undefined);
        }
    }
    const dismissUndo = useCallback(() => setUndoImportant(undefined), []);
    const drafts = Object.entries(details).filter(([key]) => !!editorState.errors[key] || !!editorState.recoveryError);
    const closeDetail = (fromBack = false) => {
        const origin = detailOrigin.current;
        if (fromBack && origin?.scope === scope && detail && origin.path === detail.document.task.path) origin.returnFocus = true;
        editor.close();
    };
    function addListOptions(menu: Menu): void {
        if (canSelectPage) menu.addItem(item => item.setTitle('Select tasks')
            .setDisabled(saving).onClick(startRescheduling));
        menu.addItem(item => item.setTitle('Show metadata').setChecked(!hideMetadata)
            .onClick(() => updateViewPreference({ hideMetadata: !hideMetadata })));
        menu.addItem(item => item.setTitle('Show description preview').setChecked(!!descriptionPreview)
            .onClick(() => updateViewPreference({ descriptionPreview: !descriptionPreview })));
    }
    function displayOptions(event: MouseEvent): void {
        const menu = new Menu();
        if (!Platform.isMobile) menu.setUseNativeMenu(false);
        if (contextNote && watchNote) {
            menu.addItem(item => item.setTitle('Follow active note')
                .setChecked(following).onClick(() => setFollowing(value => !value)));
            if (Platform.isMobile) menu.addSeparator();
        }
        addMenuHeading(menu, event, 'View layout');
        for (const option of PLANNER_LAYOUTS) {
            menu.addItem(item => item.setTitle(option[0]!.toUpperCase() + option.slice(1)).setChecked(layout === option)
                .onClick(() => updateViewPreference({ layout: option })));
        }
        if (layout !== 'list' && scope !== 'done') {
            menu.addSeparator();
            menu.addItem(item => item.setTitle('Show completed').setChecked(showCompleted).onClick(() => updateViewPreference({ showCompleted: !showCompleted })));
        }
        if (layout === 'list') {
            menu.addSeparator();
            addListOptions(menu);
        }
        if (scope === 'today') {
            menu.addSeparator();
            for (const range of OVERDUE_RANGES) {
                const label = range ? 'Overdue: Last ' + range + ' days' : 'Overdue: All dates';
                menu.addItem(item => item.setTitle(label).setChecked(range === overdueRange)
                 .onClick(() => updateViewPreference({ overdueRange: range })));
            }
        }
        const defaults = defaultViewPreference(scope);
        if (layout !== defaults.layout || preference.order !== defaults.order || direction !== defaults.direction ||
            showCompleted !== defaults.showCompleted || descriptionPreview || hideMetadata || calendarPeriod !== defaultPeriod || overdueRange) {
            menu.addSeparator();
            menu.addItem(item => item.setTitle('Reset view options').onClick(() => updateViewPreference({ ...defaults, hideMetadata: false, descriptionPreview: false, calendarPeriod: defaultPeriod, overdueRange: 0 })));
        }
        showMenu(menu, event);
    }
    function sortOptions(event: MouseEvent): void {
        const menu = new Menu();
        if (!Platform.isMobile) menu.setUseNativeMenu(false);
        addMenuHeading(menu, event, 'Sort by');
        for (const option of TASK_ORDERS) {
            if (option === 'completed' && scope !== 'done') continue;
            menu.addItem(item => item.setTitle(sortLabels[option]).setChecked(order === option)
                .onClick(() => updateViewPreference({ order: option, direction: option === order ? direction : option === 'completed' ? 'desc' : 'asc' })));
        }
        if (manualAvailable && layout !== 'calendar') {
            menu.addItem(item => item.setTitle(sortLabels.manual).setChecked(order === 'manual').onClick(() =>
                updateViewPreference({ order: 'manual', manualOrder: manualOrder ?? (layout === 'board' ? planning.map(manualKey) : groups.flatMap(group => group.tasks.map(manualKey))) })));
        }
        if (order !== 'manual') menu.addSeparator();
        if (order !== 'manual') for (const option of ['asc', 'desc'] as const) {
            menu.addItem(item => item.setTitle(directionLabels[order][option]).setChecked(direction === option)
                .onClick(() => updateViewPreference({ direction: option })));
        }
        showMenu(menu, event);
    }
    // Group headings already identify these dates. Overdue rows still need the exact date.
    const renderTask = (task: Task) => <TaskRow planInHeading={scope === 'my-day'}
        hideMetadata={layout === 'list' && !searching && hideMetadata}
        currentList={listPath}
        dateInHeading={layout === 'calendar' || (layout === 'list' &&
            (scope === 'upcoming' || (scope === 'today' && task.due === today)))}
        key={JSON.stringify([task.id, task.path])} task={task} boardCard={layout === 'board'} previewMarkdown={layout === 'list' && !searching && descriptionPreview ? renderMarkdown : undefined} body={snapshot.searchBodies?.get(task.path)} listsByPath={listsByPath} today={today} disabled={saving} selected={!!detail && detail.document.task.id === task.id && detail.document.task.path === task.path}
                        importantValue={currentImportant(task)} important={() => { void changeImportant(task, !currentImportant(task)); }} actions={event => taskMenu(event, task)} openTask={trigger => { void openTask(task, trigger); }} complete={completed => { void changeStatus(task, completed ? 'done' : 'open'); }} />;
    const mobile = Platform.isMobile;
    const canChangeLayout = !rescheduling && !missingList && !searching;
    const canSort = !rescheduling && !missingList && layout !== 'calendar';
    const canSelectPage = !editing && !rescheduling && !searching && layout === 'list' && scope !== 'done' &&
        scope !== 'today' && !selectedList?.archived && taskCount > 0;
    const canReschedule = !editing && !rescheduling && scope === 'today' && groups.some(group => group.tasks.length);
    const undatedCount = layout === 'calendar' && canChangeLayout && calendarAllowsUndated ? visiblePlanning.filter(task => !task.due).length : 0;
    const noDateLabel = undatedCount ? 'No date (' + undatedCount + ')' : selectedCalendarDay.undated ? 'No date' : undefined;
    const canOpenOptions = canChangeLayout || canSort || canReschedule || !!managedList || !!drafts.length;
    const toggleUndated = () => setCalendarSelection({ ...selectedCalendarDay, undated: !selectedCalendarDay.undated });
    const layoutLabel = layout[0]!.toUpperCase() + layout.slice(1);
    const addLabel = scope === 'recurring' ? 'New recurring task' : 'Add task';

    function startRescheduling(): void {
        editor.close();
        setRescheduling(true);
    }

    function openDrafts(event: MouseEvent): void {
        showDrafts(event, drafts.map(([key, draft]) => ({
            title: draft.edit.title || 'Untitled task',
            open: () => { editor.select(key); },
        })));
    }

    function compactOptions(event: MouseEvent): void {
        const menu = new Menu();
        if (!mobile) menu.setUseNativeMenu(false);
        const anchor = viewOptionsButton.current;
        // Let the current menu finish dismissing before opening another at the same trigger.
        const next = (open: (event: MouseEvent) => void) => {
            menu.hide();
            anchor?.ownerDocument.defaultView?.requestAnimationFrame(() => {
                if (anchor.isConnected) open(event);
            });
        };
        if (canChangeLayout) menu.addItem(item => item.setTitle('View · ' + layoutLabel).setIcon('sliders-horizontal').onClick(() => next(displayOptions)));
        if (canSort) menu.addItem(item => item.setTitle('Sort · ' + sortLabels[order]).setIcon('arrow-down-up').onClick(() => next(sortOptions)));
        if ((canChangeLayout || canSort) && (canReschedule || managedList || drafts.length)) menu.addSeparator();
        if (canReschedule) menu.addItem(item => item.setTitle('Reschedule tasks').setIcon('calendar').setDisabled(saving).onClick(startRescheduling));
        if (managedList) menu.addItem(item => item.setTitle('List actions…').setIcon('list').setDisabled(saving)
            .onClick(() => next(activation => showListMenu(activation, managedList))));
        if (drafts.length) menu.addItem(item => item.setTitle('Recover local edits (' + drafts.length + ')').setIcon('file-pen').setDisabled(saving)
            .onClick(() => next(openDrafts)));
        showMenu(menu, event);
    }

    const canAdd = !smart && !rescheduling && !missingList && scope !== 'done' && !searching && !selectedList?.archived;
    const addButton = canAdd && !editing
        ? <NamedButton ref={globalAddButton} type="button" className="mod-cta todo-add-task" label={addLabel}
            disabled={saving} onClick={event => startTask(layout === 'calendar' ? (selectedCalendarDay.undated ? null : selectedCalendarDay.day) : undefined, undefined, event.currentTarget)}>
            <Icon name="plus" size={20}/>
          </NamedButton>
        : undefined;
    const taskMenu = (event: MouseEvent, task: Task) => {
        if (savingRef.current) return;
        const siblings = order === 'manual'
         ? (layout === 'board' ? visiblePlanning.filter(item => item.status === task.status) : visibleGroups.find(group => group.tasks.includes(task))?.tasks)?.map(manualKey)
         : undefined;
        const key = manualKey(task);
        const index = siblings?.indexOf(key) ?? -1;
        const up = siblings?.[index - 1], down = siblings?.[index + 1];
        const reposition = (to: string, after: boolean) => {
         if (siblings) updateViewPreference({ manualOrder: moveWithinOrder(manualOrder ?? [], siblings, key, to, after) });
        };
        showTaskMenu(event, task, { ...taskHandlers(task), extras: [
         ...(up ? [{ title: 'Move up', icon: 'arrow-up', action: () => reposition(up, false) }] : []),
         ...(down ? [{ title: 'Move down', icon: 'arrow-down', action: () => reposition(down, true) }] : []),
        ] });
    };
    const offerFirstTask = scope === 'all' && !snapshot.tasks.length && !snapshot.issues.length &&
        !snapshot.recoveries?.length && !snapshot.syncConflicts?.length && !loadError && !error &&
        !drafts.length && !editorState.recoveryError;
    const empty = loaded && !missingList && !missingFilterList && !editing && !groups.some(group => group.tasks.length);
    return <div ref={root} data-empty-search={searching && empty && !rescheduling || undefined} className="todo-shell" data-density={density} data-layout={wide ? 'wide' : 'compact'} data-detail-open={!!detail}>
        {loadError && <div className="todo-error" role="alert">{loadError}</div>}
        {error && <div className="todo-error" role="alert">{error}</div>}
        {!!snapshot.recoveries?.length && <div className="todo-error" role="alert">A List operation is in progress or needs recovery. Original notes are preserved in the recovery copies. Compare them before retrying.{snapshot.recoveries.map(note => <button type="button" className="todo-quiet-button todo-recovery-link" key={note.path} onClick={() => openNote(note.path)}>Open recovery copy: {note.path}</button>)}</div>}
        {!!snapshot.syncConflicts?.length && <details className="todo-error">
         <summary><span role="status">Sync conflicts</span></summary>
         <ul className="todo-issue-paths">{snapshot.syncConflicts.map(note => <li key={note.path}>
          <button type="button" className="todo-quiet-button todo-recovery-link" onClick={() => openNote(note.path)}>Open conflict copy: {note.path}</button>
         </li>)}</ul>
        </details>}
        {snapshot.issues.length > 0 && <details className="todo-error">
         <summary><span role="status">Invalid properties in {snapshot.issues.length} {snapshot.issues.length === 1 ? 'note' : 'notes'}</span></summary>
         <ul className="todo-issue-paths">{snapshot.issues.map(path => <li key={path}>{path}</li>)}</ul>
        </details>}
        {dateUndo && !bulkUndo && !undoImportant && root.current && <UndoToast host={root.current} action={dateUndo} message={dateUndo.message} aboveReschedule={mobile && rescheduling}
            disabled={saving} dismiss={dismissDateUndo} undo={() => { void undoDateMoves(dateUndo.moves); }} />}
        {bulkUndo && root.current && <UndoToast host={root.current} action={bulkUndo} aboveReschedule={mobile && rescheduling} message={bulkUndo.message} disabled={saving}
            dismiss={dismissBulkUndo} undo={() => { void undoBulkChange(bulkUndo); }} />}
        {!bulkUndo && undoImportant && root.current && <UndoToast host={root.current} action={undoImportant} disabled={saving} dismiss={dismissUndo} undo={() => { void changeImportant(undoImportant.task, undoImportant.value, true); }}/>}
        {editorState.recoveryError && <DraftStorageWarning text={recoveryDraftText(editorState.session)} />}
        <main className="todo-workspace">
            <section className="todo-list-pane" data-search={searching} hidden={compactDetail} onClick={event => {
                const target = event.target;
                if (wide && detail && !savingRef.current && target instanceof event.currentTarget.ownerDocument.defaultView!.HTMLElement && !target.closest('button, input, textarea, a, label, form, .todo-task, .todo-board, .todo-calendar-planning, .todo-header, .todo-archived-state, .todo-error')) closeDetail();
            }}>
                <header className="todo-header">
                    <NamedButton type="button" className="todo-icon-button todo-menu" label="Toggle task navigation" onClick={showNavigation}><Icon name="menu"/></NamedButton>
                    <h1 ref={heading} tabIndex={-1} id={headingId} data-todo-touch-menu={managedList ? true : undefined} onContextMenu={event => { if (managedList) showListMenu(event.nativeEvent, managedList); }}>{selectedList ? <button className="todo-heading-link" onClick={() => openNote(selectedList.path)}><span className="todo-heading-name">{title}</span><span className="todo-heading-arrow" aria-hidden="true">↗</span></button> : contextNote ? <button className="todo-heading-link" onClick={() => openNote(contextNote)}><span className="todo-heading-name">{title}</span><span className="todo-heading-arrow" aria-hidden="true">↗</span></button> : title}</h1>
                    {canOpenOptions && <NamedButton ref={viewOptionsButton} type="button" className="todo-icon-button todo-compact-options"
                     label="Task view options" aria-haspopup="menu" onClick={event => compactOptions(event.nativeEvent)}><Icon name="more"/></NamedButton>}
                    <div className="todo-wide-options">
                    {!!drafts.length && <NamedButton type="button" className="todo-icon-button todo-draft-access" label={'Recover local edits (' + drafts.length + ')'} disabled={saving} onClick={event => openDrafts(event.nativeEvent)}><Icon name="draft"/><span>{drafts.length}</span></NamedButton>}
                    {managedList && <NamedButton type="button" className="todo-icon-button" label="List actions" aria-haspopup="menu" disabled={saving} onClick={event => showListMenu(event.nativeEvent, managedList)}><Icon name="more"/></NamedButton>}
                    {canChangeLayout && <NamedButton ref={displayOptionsButton} type="button" className="todo-display-button todo-quiet-button" label="Display options" aria-haspopup="menu" onClick={event => displayOptions(event.nativeEvent)}>
                     <Icon name="display" size={16}/><span className="todo-toolbar-label">{layoutLabel}</span>
                    </NamedButton>}
                    {canSort && <NamedButton type="button" className="todo-sort-button todo-quiet-button"
                     label={'Sort: ' + sortLabels[order] + (order === 'manual' ? '' : ', ' + directionLabels[order][direction])} aria-haspopup="menu" onClick={event => sortOptions(event.nativeEvent)}>
                     <Icon name="sort" size={16}/><span className="todo-toolbar-label">Sort</span>
                    </NamedButton>}
                    {canReschedule && <NamedButton ref={rescheduleButton} type="button"
                     className="todo-quiet-button todo-reschedule-trigger" label="Reschedule tasks"
                     disabled={saving} onClick={startRescheduling}><Icon name="calendar" size={16}/>Reschedule</NamedButton>}
                    </div>
                    {addButton}
                </header>
                {contextNote && following && <div className="todo-overdue-range">
                 <span className="todo-muted">{followPaused ? 'Following paused while editing' : 'Following active note'}</span>
                 <button className="todo-quiet-button" type="button" onClick={() => setFollowing(false)}>Stop following</button>
                </div>}
                {selectedList?.archived && <div className="todo-archived-state"><span>This list is archived.</span><button type="button" className="todo-quiet-button" disabled={saving} onClick={() => { void run(async () => { const document = await store.readList(selectedList); await store.saveList(document, { title: document.list.title, body: document.body, archived: false }); }); }}>Restore list</button></div>}
                {missingFilterList && <p className="todo-error" role="status">This smart list references a list that could not be found. Edit the filter to choose an existing list.</p>}
                {missingList && <p className="todo-error" role="status">This list was moved, renamed, or removed. Choose a list in task navigation.</p>}
                {editing && <TaskForm originLabel={captureOrigin.current?.scope !== scope ? captureOrigin.current?.label : undefined} suggestDates={suggestDates} keepAdding={keepAdding} bindAddShortcut={bindAddShortcut} titleInput={composerInput} store={store} pickSelection={pickSelection} pickRepeat={pickRepeat} dateActions={dateActions} snapshot={snapshot} initial={editing} saving={saving} save={saveTask} cancel={dismissCapture} />}
                {searching && <div className="todo-view-controls">
                  <label className="todo-visually-hidden" htmlFor={searchId}>Search tasks</label>
                  <input ref={searchInput} id={searchId} type="search" placeholder="Search tasks..." value={query} onChange={event => setQuery(event.target.value)} />
                  <div className="todo-search-status"><span aria-hidden="true">Status</span>
                   <OptionMenu name="Status" value={searchStatus} change={setSearchStatus}
                    options={[{ value: 'any' as const, label: 'Any status' }, ...TASK_STATUSES.map(value => ({ value, label: STATUS_LABELS[value] }))]} />
                  </div>
                </div>}
                {!loaded && !loadError && <p className="todo-muted" role="status">Loading tasks...</p>}
                {rescheduling && <RescheduleTasks bulk={bulk} fromProjectNote={contextNote ? scope : undefined} pickSelection={pickSelection} paged={paged && scope !== 'today'} includesHiddenOverdue={hideOlder ? olderOverdue : undefined} groups={scope === 'today' ? groups : displayedGroups} today={today} saving={saving}
                 lists={listsByPath} bodies={snapshot.searchBodies} dateActions={dateActions} apply={moveTasks} exit={exitRescheduling} />}
                {!rescheduling && !!olderOverdue.size && <div className="todo-overdue-range">
                 <span className="todo-muted">{olderOverdue.size} older overdue {olderOverdue.size === 1 ? 'task' : 'tasks'}{showOlder ? '' : ' hidden'}</span>
                 <button type="button" className="todo-quiet-button" aria-expanded={showOlder}
                   onClick={() => setRevealedOverdueRange(showOlder ? undefined : overdueRange)}>{showOlder ? 'Hide older' : 'Show older'}</button>
                </div>}
                {layout === 'board' && !rescheduling && <PlannerBoard tasks={visiblePlanning} completed={showCompleted || scope === 'done'} render={renderTask}
                 emptyMessage={smart ? 'No tasks match this smart list' : taskEmptyMessages.get(scope) ?? 'No tasks yet'}
                 add={canAdd ? (status, trigger) => startTask(undefined, status, trigger) : undefined}
                 editing={!!editing} move={changeStatus} disabled={saving}
                 reorder={order === 'manual' ? (tasks, from, to, after) => flushSync(() => updateViewPreference({
                  manualOrder: moveWithinOrder(manualOrder ?? [], tasks.map(manualKey), manualKey(from), manualKey(to), after),
                 })) : undefined} />}
                {layout === 'calendar' && !rescheduling && <PlannerCalendar weekStart={weekStart} key={scope} tasks={visiblePlanning} today={today}
                 undatedLabel={noDateLabel} toggleUndated={toggleUndated}
                 selection={selectedCalendarDay} select={setCalendarSelection} period={calendarPeriod}
                 choosePeriod={value => { if (value !== calendarPeriod) updateViewPreference({ calendarPeriod: value }); }}
                 showCompleted={showCompleted || scope === 'done'} render={renderTask} open={task => { void openTask(task); }}
                 disabled={saving} reschedule={moveCalendarTask} actions={taskMenu} />}
                {layout === 'list' && !rescheduling && <div onKeyDown={navigateTaskRows}
                    className={searching ? "todo-task-list todo-search-results" : "todo-task-list"} aria-labelledby={headingId}>

                    {empty &&
                        <TaskEmptyState scope={scope} searching={searching} filtered={!!query.trim() || searchStatus !== 'any'}
                            firstTask={offerFirstTask}
                            disabled={saving} smart={!!smart} resetStatus={searching && searchStatus !== 'any' ? () => {
                                setSearchStatus('any');
                                searchInput.current?.focus({ preventScroll: true });
                            } : undefined} create={trigger => startTask(undefined, undefined, trigger)} />}
                    {paged && renderTaskPages(true)}
                    {displayedGroups.map(group => <section className="todo-task-group" key={group.key} aria-labelledby={group.key === 'tasks' ? undefined : headingId + '-' + group.key}>
                        {group.key !== 'tasks' && <header className="todo-group-heading"><h2 id={headingId + '-' + group.key}><span className="todo-group-label">{group.date ? groupDate.format(new Date(group.date + 'T12:00:00')) : group.key}</span><span className="todo-muted">{group.count}</span></h2>
                            {group.date && canAdd && !editing && !rescheduling && <NamedButton type="button" className="todo-icon-button" label={'Add task on ' + group.date} data-capture-return={group.date} disabled={saving} onClick={event => startTask(group.date, undefined, event.currentTarget)}><Icon name="plus"/></NamedButton>}
                        </header>}
                    {order === 'manual' && group.tasks.length > 1
                     ? <ManualTaskGroup key={preferenceKey + ':' + group.key} disabled={saving}
                       rows={group.tasks.map(task => ({ key: manualKey(task), content: renderTask(task) }))}
                       move={(from, to, after) => flushSync(() => updateViewPreference({
                        manualOrder: moveWithinOrder(manualOrder ?? [], group.tasks.map(manualKey), from, to, after),
                       }))} />
                     : group.tasks.map(renderTask)}
                    </section>)}
                    {paged && renderTaskPages(false)}
                </div>}
            </section>
            {splitDetail && <DetailSplitter paneId={detailPaneId} width={detailWidth} max={maxDetailWidth} preview={setDragWidth}
             commit={next => { setPreferredDetailWidth(next); saveDetailWidth?.(next); }} />}
            {detail && <aside id={detailPaneId} className="todo-detail-pane" style={wide ? { inlineSize: detailWidth } : undefined}><TaskDetail key={selectedDetail} actions={event => showTaskMenu(event, detail.document.task, taskHandlers(detail.document.task))}
                discardEdits={() => confirmDiscard(() => {
                    const task = detail.document.task;
                    const stillExists = snapshot.tasks.some(item => item.id === task.id && item.path === task.path);
                    const discard = stillExists ? editor.reload(selectedDetail) : editor.discard(selectedDetail);
                    void discard.catch(reason => setError(String(reason)));
                })}
                renderMarkdown={renderMarkdown} dateActions={dateActions} pickRepeat={pickRepeat} changeStatus={value => { void changeStatus(detail.document.task, value); }} draft={detail} snapshot={snapshot} saving={saving} pending={!!editorState.pending[selectedDetail]} failure={editorState.errors[selectedDetail]} retry={()=>{void editor.retry(selectedDetail);}} pickSelection={pickSelection} openNote={path=>{void editor.flushAll();openNote(path);}}
                change={(intent,immediate)=>editor.change(selectedDetail,intent,immediate)} flush={()=>{void editor.flush(selectedDetail);}} commitTitle={title => {
                  void editor.flush(selectedDetail).then(async saved => {
                    const task = editor.snapshot().session.details[selectedDetail]?.document.task ?? detail.document.task;
                    if (saved) await store.renameNoteToTitle?.(task, title);
                  }).catch((reason: unknown) => setError('Task title saved. The filename could not be updated. ' + String(reason)));
                }} back={() => closeDetail(true)} backRef={detailBackButton}/></aside>}

        </main>
    </div>;
}
