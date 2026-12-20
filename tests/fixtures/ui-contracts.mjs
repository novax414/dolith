import { TaskDueLabel } from '../../src/ui/TaskDueLabel.tsx';
import { labelChoices, matchChoices } from '../../src/ui/choiceLabels.ts';
import { detailWidthLimit, readDetailWidth, SPLIT_VIEW_MIN } from '../../src/ui/detailPaneWidth.ts';
import { PlannerBoard, PlannerCalendar } from '../../src/ui/PlannerViews.tsx';
import { RepeatField, RepeatPicker } from '../../src/ui/RepeatField.tsx';
import { selectionPaths } from '../../src/ui/selectionPaths.ts';
import { SelectionPicker } from '../../src/ui/SelectionPicker.tsx';
import { readHiddenSidebarViews } from '../../src/ui/sidebarViews.ts';
import { NavigationView } from '../../src/ui/NavigationView.ts';
// Node-only event/model + server markup tests. No browser, layout engine or GUI automation.
import { it } from 'node:test'; import assert from 'node:assert/strict';
import { createElement } from 'react'; import { renderToStaticMarkup } from 'react-dom/server';
import { menus } from './ui-contract-host.mjs';
import { occurrenceUndoState } from '../../src/domain/task.ts';
import { NativeActions } from '../../src/ui/NativeActions.ts';
import { ListActions } from '../../src/ui/ListActions.ts';
import { registerTouchMenus } from '../../src/ui/touchMenus.ts';
import { TaskForm } from '../../src/ui/TaskForm.tsx'; import { TaskDetail } from '../../src/ui/TaskDetail.tsx'; import { DatePicker } from '../../src/ui/DatePicker.tsx';
const task = { path: 'Task.md', id: 'task', title: 'Synthetic', status: 'open', due: '2026-11-09', lists: ['List.md'], related: [], important: false };
const snapshot = { tasks: [task], lists: [{ path: 'List.md', title: 'Synthetic List' }], notes: [], issues: [] };
const event = (type, props = {}) => Object.assign(new Event(type, { cancelable: true }), props);
void it('offers the contextual Undo only for matching recurring history', async () => {
 const repeated = {...task,due:'2026-11-10',repeatRule:{cadence:'daily',anchor:'2026-11-09',interval:1}};
 const occurrence = {plannedFor:'2026-11-09',nextDue:repeated.due,completedAt:'2026-11-09T08:00:00Z',undoState:occurrenceUndoState(repeated)};
 repeated.occurrences = [occurrence];
 const current = {task:repeated,body:'Later description',source:'Checked revision'};
 const restored = {...current,task:{...repeated,due:occurrence.plannedFor,occurrences:undefined}};
 const actions = new NativeActions({}, {readDocument:async()=>current,undoOccurrence:async document=>{
  assert.equal(document,current);
  return restored;
 }});
 let accept;
 const accepted = new Promise(resolve=>{accept=resolve;});
 const handlers = {prepare:async()=>true,run:async operation=>{await operation();return true;},accept,changed:async()=>{}};
 const show = value => {
  actions.task(event('contextmenu'),value,handlers);
  return menus.at(-1).items.find(item=>item.title==='Undo last completion');
 };
 assert.equal(show(task),undefined);
 assert.equal(show({...repeated,todoPlanned:'2026-11-12'}),undefined);
 const choice = show(repeated);
 assert.ok(choice);
 choice.callback(event('click'));
 assert.equal(await accepted,restored);
});
void it('renders tomorrow on task cards across the year boundary', () => {
 const label = day => renderToStaticMarkup(createElement(TaskDueLabel, { day, today: '2026-12-31' }));
 assert.match(label('2026-12-31'), />Today<\/span>/);
 assert.match(label('2027-01-01'), />Tomorrow<\/span>/);
 assert.match(label('2027-01-02'), />2 Jan 2027<\/span>/);
 assert.match(label('2026-12-30'), />Overdue · 30 Dec<\/span>/);
});
void it('long press presents the real List menu during the hold and consumes its release', () => {
 const win = new EventTarget();
 const queue = new Map();
 let next = 0;
 const doc = { defaultView: win };
 const root = new EventTarget();
 const row = new EventTarget();
 row.ownerDocument = doc;
 row.instanceOf = kind => row instanceof kind;
 const classes = new Set();
 row.classList = { add: name => classes.add(name), remove: name => classes.delete(name) };
 win.Element = EventTarget;
 win.MouseEvent = class extends Event { constructor(type, init) { super(type, init); this.clientX = init.clientX; this.clientY = init.clientY; } };
 win.setTimeout = callback => { queue.set(++next, callback); return next; };
 win.clearTimeout = id => queue.delete(id);
 root.ownerDocument = doc;
 root.contains = element => element === row;
 row.closest = selector => selector.startsWith('[data-list-reorder]') ? null : row;
 row.matches = () => false;
 const actions = new ListActions({}, {});
 row.addEventListener('contextmenu', context => actions.show(context, { kind: 'note', list: snapshot.lists[0] }));
 const stop = registerTouchMenus(root);
 const touch = { identifier: 1, clientX: 30, clientY: 40 };
 const start = () => { const e = event('touchstart', { touches: [touch] }); Object.defineProperty(e, 'target', { value: row }); win.dispatchEvent(e); };
 start();
 const before = menus.length;
 for (const callback of queue.values()) callback();
 queue.clear();
 assert.equal(menus.length, before + 1);
 const menu = menus.at(-1);
 assert.equal(menu.opens, 1);
 assert.equal(classes.has('todo-list-menu-open'), true);
 assert.deepEqual(menu.items.map(item => item.title), ['Edit list', 'Archive list', 'Open as Markdown', 'Remove list…']);
 for (const e of [event('pointerup', { pointerType: 'touch', isPrimary: true }), event('touchend', { changedTouches: [touch] }), event('mousedown', { detail: 1 }), event('click', { detail: 1 })]) {
  win.dispatchEvent(e);
  assert.equal(e.defaultPrevented, true);
 }
 start();
 win.dispatchEvent(event('touchend', { changedTouches: [touch] }));
 const fresh = event('click', { detail: 1 }); win.dispatchEvent(fresh);
 assert.equal(fresh.defaultPrevented, false);
 assert.equal(classes.has('todo-list-menu-open'), true);
 menu.hide();
 assert.equal(classes.has('todo-list-menu-open'), false);
 stop();
});
function names(markup) {
 assert.ok(!/\s(?:title|aria-label)=/.test(markup), 'Our controls must retain names without visual tooltip attributes');
 const ids = new Set([...markup.matchAll(/\sid="([^"]+)"/g)].map(match => match[1]));
 for (const [, refs] of markup.matchAll(/aria-labelledby="([^"]+)"/g)) for (const id of refs.split(' ')) assert.ok(ids.has(id), 'Accessible label must exist: ' + id);
}
void it('Quick Add and Detail retain named controls without tooltips, and saving disables explicit cancel', () => {
 const quick = renderToStaticMarkup(createElement(TaskForm, { snapshot, initial: { lists: [] }, saving: true, save() {}, cancel() {}, pickSelection() {}, store: {}, dateActions() {} })); names(quick); assert.match(quick, /Cancel new task/); assert.ok(!quick.includes('Discard unsaved changes'));
 const detail = renderToStaticMarkup(createElement(TaskDetail, { draft: { document: { task, body: 'Body' }, edit: { ...task, body: 'Body' } }, snapshot, saving: false, change() {}, flush() {}, back() {}, openNote() {}, pickSelection() {}, renderMarkdown: () => () => {}, actions() {}, dateActions() {} })); names(detail); assert.match(detail, /Remove from list Synthetic List/);
 assert.doesNotMatch(detail, /Created on/);
 const createdAt = '2026-11-27T12:00:00.000Z';
 const datedDetail = renderToStaticMarkup(createElement(TaskDetail, { draft: { document: { task: { ...task, createdAt }, body: 'Body' }, edit: { ...task, body: 'Body' } }, snapshot, saving: false, change() {}, flush() {}, back() {}, openNote() {}, pickSelection() {}, renderMarkdown: () => () => {}, actions() {}, dateActions() {} }));
 // Creation is an instant, displayed in the device's calendar day.
 const localDay = new Date(createdAt).getDate();
 assert.ok(datedDetail.includes(`Created on <time dateTime="${createdAt}">${localDay} Nov 2026</time>`));
});
void it('calendar offers direct date selection, including leap day and the selected value', () => {
 const html = renderToStaticMarkup(createElement(DatePicker, { value: '2028-02-29', pending: false, choose() {} }));
 names(html);
 assert.equal([...html.matchAll(/data-date=/g)].length, 42);
 assert.match(html, /data-date="2028-02-29"[^>]*aria-pressed="true"[^>]*tabindex="0"/i);
 assert.match(html, /todo-calendar-weekdays/);
 assert.doesNotMatch(html, /todo-calendar-legend/);
 assert.ok(!html.includes('Apply'));
});
// Small DOM contract double, not a layout/rendering engine. Exercise actual refresh/filter ownership.
class ElementDouble extends EventTarget {
 constructor(doc, tag = 'div') { super(); this.ownerDocument = this.doc = doc; this.win = doc.defaultView; this.tagName = tag.toUpperCase(); this.children = []; this.parentNode = null; this.dataset = {}; this.attributes = new Map(); this.className = ''; this.hidden = false; this.value = ''; this.scrollTop = 0; }
 append(...children) { for (const child of children) { child.parentNode = this; this.children.push(child); } }
 createEl(tag, options = {}) { const child = new ElementDouble(this.doc, tag); child.textContent = options.text || ''; child.className = options.cls || ''; for (const [key, value] of Object.entries(options.attr || {})) child.setAttribute(key, value); this.append(child); return child; }
 createDiv(cls = '') { return this.createEl('div', { cls }); } createSpan(options = {}) { return this.createEl('span', options); }
 setAttribute(key, value) { this.attributes.set(key, value); if (key.startsWith('data-')) this.dataset[key.slice(5).replace(/-([a-z])/g, (_, char) => char.toUpperCase())] = value; }
 getAttribute(key) { return this.attributes.get(key) || null; } removeAttribute(key) { this.attributes.delete(key); }
 replaceChildren(...children) { for (const child of this.children) child.parentNode = null; this.children = []; this.append(...children); } empty() { this.replaceChildren(); }
 setText(text) { this.errorText = text; } focus(options) { this.doc.activeElement = this; this.lastFocus = options; }
 querySelectorAll(selector) { const matches = []; const walk = parent => { for (const child of parent.children) { if (selector.startsWith('.') && child.className.split(' ').includes(selector.slice(1))) matches.push(child); walk(child); } }; walk(this); return matches; }
}
void it('actual NavigationView keeps an uncluttered sidebar, archive focus/scroll and exact counts across 50-list refresh', async () => {
 const doc = { activeElement: null, defaultView: {}, createElement: tag => new ElementDouble(doc, tag) }; const root = new ElementDouble(doc);
 const lists = [...Array.from({ length: 50 }, (_, index) => ({ path: 'List' + index + '.md', title: 'List ' + String(index).padStart(2, '0') })), { path: 'Archive.md', title: 'Archived Alpha', archived: true }];
 let data = { tasks: [{ ...task, lists: ['List43.md', 'Archive.md'] }], lists, notes: [], issues: [] }; let route; let fail = false; let listOrder; const app = { loadLocalStorage: () => listOrder, saveLocalStorage: (_key, value) => { listOrder = value; } }; const view = new NavigationView({ app, contentEl: root }, { snapshot: async () => { if (fail) throw Error('Temporary read error'); return data; } }, () => 'all', async scope => { route = scope; });
 await view.refresh(); assert.equal(root.errorText, undefined); assert.equal(root.querySelectorAll('.todo-navigation-list-row').length, 51);
 const nav = root.children.find(child => child.tagName === 'NAV');
 const archive = root.querySelectorAll('.todo-archive-section')[0]; const archiveBody = root.querySelectorAll('.todo-archive-body')[0]; const toggle = archive.children[0].children.find(child => child.tagName === 'BUTTON');
 const activeRows = nav.children.find(child => child.className === 'todo-navigation-custom').children.find(child => child.className === 'todo-navigation-lists');
 assert.equal(activeRows.children.length, 50);
 assert.equal(nav.children.some(child => child.tagName === 'INPUT'), false);
 assert.equal(archiveBody.children.some(child => child.tagName === 'INPUT'), false);
 root.scrollTop = 800; toggle.focus(); for (let cycle = 0; cycle < 5; cycle++) { toggle.onclick(); toggle.onclick(); assert.equal(root.scrollTop, 800); assert.equal(doc.activeElement, toggle); } assert.equal(archiveBody.hidden, true);
 data = { ...data, tasks: [...data.tasks, { ...task, id: 'second', path: 'Second.md', lists: ['List43.md'] }] }; await view.refresh();
 assert.equal(doc.activeElement, toggle); assert.equal(root.scrollTop, 800);
 const visible = activeRows.children.find(child => child.children[0]?.getAttribute('data-route') === 'List43.md');
 assert.equal(visible.children.length, 1);
 const rowButton = visible.children[0];
 assert.equal(rowButton.children.find(child => child.className === 'todo-navigation-count').textContent, '2');
 rowButton.onclick();
 assert.equal(route, 'List43.md');
 rowButton.focus();
 await view.refresh();
 const refreshed = activeRows.children.find(child => child.children[0]?.getAttribute('data-route') === 'List43.md').children[0];
 assert.equal(doc.activeElement, refreshed);
 assert.equal(refreshed.lastFocus.preventScroll, true);
 fail = true;
 await view.refresh();
 const alert = root.children.find(child => child.getAttribute('role') === 'alert');
 assert.equal(alert.hidden, false);
 assert.match(alert.errorText, /Temporary read error/);
 assert.ok(root.children.includes(nav));
 fail = false;
 await view.refresh();
 assert.equal(alert.hidden, true);
 assert.equal(root.scrollTop, 800);
 await view.onClose();
});

void it('a selection keeps its original checkbox keys through chained folder and file moves', () => {
 const paths=selectionPaths(['Folder/List.md','Folder/Sibling.md','Other/Untouched.md']);
 assert.equal(paths.rename('Folder','Moved'),true);
 assert.equal(paths.rename('Moved/List.md','Moved/Renamed.md'),true);
 assert.equal(paths.rename('Missing','Unused'),false);
 assert.deepEqual(['Folder/List.md','Folder/Sibling.md','Other/Untouched.md'].map(paths.resolve),
  ['Moved/Renamed.md','Moved/Sibling.md','Other/Untouched.md']);
});
void it('the shared picker has a hidden search label and disambiguates equivalent names',()=>{
 const html=renderToStaticMarkup(createElement(SelectionPicker,{request:{
  title:'Choose notes',choices:[{title:'Shared',path:'A/Shared.md'},{title:'shared',path:'B/shared.md'}],
  selected:['A/Shared.md'],apply() {},
 }, onApplied() {}}));
 assert.match(html,/class="todo-visually-hidden" for="([^"]+)">Search<\/label><input id="\1"/);
 assert.match(html,/<small>A\/Shared.md<\/small>/);
 assert.match(html,/<small>B\/shared.md<\/small>/);
});

void it('calendar renders an active task and completion history on the selected day', () => {
 const today='2026-11-18';
 const completed={...task,path:'Completed.md',title:'Completed scheduled task',status:'done',due:today};
 const series={...task,path:'Series.md',title:'Recurring review',due:'2026-11-19',
  occurrences:[{plannedFor:today,completedAt:'2026-11-18T12:00:00Z',nextDue:'2026-11-19'}]};
 const html=renderToStaticMarkup(createElement(PlannerCalendar,{tasks:[completed,series],today,showCompleted:true,selection:{day:today,undated:false},select(){},undatedLabel:'No date (0)',toggleUndated(){},period:'week',choosePeriod(){},
  render:item=>createElement('strong',{key:item.path},item.title),open() {}}));
 assert.match(html,/aria-current="date" aria-pressed="true"/);
 assert.match(html,/Completed scheduled task/);
 assert.match(html,/>16[–\s]+22 Nov<\/h2>/u);
 assert.match(html,/aria-haspopup="menu"[^>]+>.*Calendar view: Week/);
 assert.equal([...html.matchAll(/data-drop-date="/g)].length, 7);
 assert.doesNotMatch(html,/Add task on this day/);
 assert.match(html,/todo-planner-agenda[^>]*>.*Wednesday, 18 November 2026/);
 assert.equal([...html.matchAll(/tabindex="0"/g)].length, 1);
 assert.match(html,/Completed · Recurring review/);
 assert.doesNotMatch(html,/aria-label=/);
});
void it('board and repeat history expose usable native controls and completion counts', () => {
 const done={...task,path:'Done.md',title:'Done task',status:'done'};
 const board=renderToStaticMarkup(createElement(PlannerBoard,{tasks:[task,done],completed:true,move() {},disabled:false,
  render:item=>createElement('span',{key:item.path},item.title)}));
 for (const label of ['To do','Done','In progress']) assert.ok(board.includes('>' + label + '</span>'));
 assert.equal([...board.matchAll(/aria-labelledby=/g)].length,3);
 assert.doesNotMatch(board,/aria-label=|title=/);
 assert.match(board,/class="todo-board-card"/);
 assert.doesNotMatch(board,/draggable=/);
 assert.doesNotMatch(board,/todo-drag-handle/);
 const repeat=renderToStaticMarkup(createElement(RepeatField,{rule:{cadence:'weekly',interval:2,anchor:'2026-11-09',weekdays:[1]},
  due:'2026-11-09',history:[{plannedFor:'2026-10-26',completedAt:'2026-10-26T12:00:00Z',nextDue:'2026-11-09'}],
  disabled:false,apply() {}}));
 assert.match(repeat,/Every 2 weeks/);
 assert.match(repeat,/History \(1\)/);
 assert.match(repeat,/dateTime="2026-10-26"/i);
});

void it('renders repeat presets in a normal task composer and calendar task titles in day cells', () => {
 const quick=renderToStaticMarkup(createElement(TaskForm,{snapshot,initial:{lists:[]},saving:false,
  save() {},cancel() {},pickSelection() {},dateActions() {},store:{watchRenames(){return()=>{};}}}));
 assert.match(quick,/aria-haspopup="dialog"[^>]*>[^>]*>Set repeat/);
 assert.doesNotMatch(quick,/todo-repeat-picker/);
 const presets=renderToStaticMarkup(createElement(RepeatPicker,{due:'2026-11-18',disabled:false,apply(){}}));
 for (const name of ['Daily','Weekdays','Weekly','Monthly','Yearly','Custom']) assert.ok(presets.includes(name));
 assert.doesNotMatch(presets,/Start date|Schedule from/);
 const today='2026-11-18';
 const calendar=renderToStaticMarkup(createElement(PlannerCalendar,{tasks:[{...task,due:today}],today,showCompleted:true,selection:{day:today,undated:false},select(){},undatedLabel:'No date (0)',toggleUndated(){},period:'week',choosePeriod(){},render(){},open(){}}));
 assert.match(calendar,/class="todo-planner-task"[^>]*><span>Synthetic<\/span>/);
});

void it('allows hiding only optional sidebar routes and ignores invalid persisted entries', () => {
 assert.deepEqual(readHiddenSidebarViews(['search','inbox','today','all','my-day','upcoming','important','upcoming','done',null]), ['inbox','my-day','today','upcoming','important','done']);
 assert.deepEqual(readHiddenSidebarViews({ done: true }), []);
});

void it('clamps an obsolete detail width and leaves a usable range at the split boundary', () => {
 assert.equal(readDetailWidth(Infinity), 344);
 assert.equal(readDetailWidth('360'), 344);
 assert.equal(readDetailWidth(900), 560);
 assert.equal(readDetailWidth(10), 280);
 assert.equal(detailWidthLimit(SPLIT_VIEW_MIN), 300);
 assert.equal(detailWidthLimit(1600), 560);
});

void it('ranks note title matches before paths while retaining case and accent folding', () => {
 const choices = labelChoices([
  { title: '01-ready', path: 'QA/01-ready.md' },
  { title: 'Project QA', path: 'Project QA.md' },
  { title: 'QA Poznámka', path: 'QA Poznámka.md' },
  { title: 'QA', path: 'QA.md' },
 ]);
 assert.deepEqual(matchChoices(choices, ' qa ').map(row => row.choice.title), ['QA', 'QA Poznámka', 'Project QA', '01-ready']);
 assert.equal(matchChoices(choices, 'qa poznamka')[0]?.choice.title, 'QA Poznámka');
 assert.deepEqual(matchChoices(choices, ''), choices);
});
