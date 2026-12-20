import assert from 'node:assert/strict';
import test from 'node:test';
import { LIST_ORDER_KEY, smartListKey } from '../src/domain/listNavigation.ts';
import { archivedSmartLists, removeSavedSmartList, retargetSavedSmartLists, savedAppearances,
 savedFilters, savedSmartListForScope, saveSmartList, setSmartListArchived, VIEW_PREFERENCES_KEY } from '../src/storage/savedSmartLists.ts';

const old = 'name: Work\nlist: Lists/Work.md';
const moved = 'name: Work\nlist: Lists/Moved.md';
const renamed = 'name: Deep work\nlist: Lists/Moved.md';
const other = 'name: Priorities\nimportant: yes';
function localStore() {
 const state = new Map<string, unknown>();
 return {
  loadLocalStorage: (key: string) => state.get(key),
  saveLocalStorage: (key: string, value: unknown) => { state.set(key, value); },
 };
}

void test('Smart list edit and linked-note rename preserve archive, appearance and mixed order', () => {
 const local = localStore();
 saveSmartList(local, old, { icon: 'calendar' });
 saveSmartList(local, other, {});
 setSmartListArchived(local, old, true);
 local.saveLocalStorage(LIST_ORDER_KEY, ['id:ordinary-one', smartListKey(old), 'id:ordinary-two', smartListKey(other)]);
 assert.equal(retargetSavedSmartLists(local, 'Lists/Work.md', 'Lists/Moved.md'), true);
 assert.equal(archivedSmartLists(local).has(moved), true);
 assert.deepEqual(savedAppearances(local).get(moved), { icon: 'calendar', color: undefined });
 saveSmartList(local, renamed, { icon: 'calendar' }, moved);
 assert.deepEqual(savedFilters(local), [renamed, other]);
 assert.deepEqual([...archivedSmartLists(local)], [renamed]);
 assert.deepEqual(local.loadLocalStorage(LIST_ORDER_KEY), ['id:ordinary-one', smartListKey(renamed), 'id:ordinary-two', smartListKey(other)]);
 assert.equal(savedSmartListForScope(local, smartListKey(renamed))?.archived, true);
 assert.equal(savedSmartListForScope(local, smartListKey(old)), undefined);
 setSmartListArchived(local, renamed, false);
 assert.equal(savedSmartListForScope(local, smartListKey(renamed))?.archived, false);
});

void test('Removal only clears the saved view and its navigation preferences', () => {
 const local = localStore();
 saveSmartList(local, old, { icon: 'calendar' });
 saveSmartList(local, other, { icon: 'star' });
 setSmartListArchived(local, old, true);
 local.saveLocalStorage(LIST_ORDER_KEY, [smartListKey(old), 'id:ordinary-one', smartListKey(other)]);
 removeSavedSmartList(local, old);
 assert.deepEqual(savedFilters(local), [other]);
 assert.deepEqual([...archivedSmartLists(local)], []);
 assert.equal(savedAppearances(local).has(old), false);
 assert.equal(savedAppearances(local).get(other)?.icon, 'star');
 assert.deepEqual(local.loadLocalStorage(LIST_ORDER_KEY), ['id:ordinary-one', smartListKey(other)]);
 assert.throws(() => removeSavedSmartList(local, old), /changed/);
 assert.throws(() => setSmartListArchived(local, old, true), /changed/);
 assert.throws(() => saveSmartList(local, renamed, {}, old), /changed/);
 assert.deepEqual(savedFilters(local), [other]);
});
const preferenceKey = (source: string): string => 'scope:' + smartListKey(source);
const boardView = { layout: 'board', order: 'title', direction: 'desc', showCompleted: false, manualOrder: ['id:task'] };
const calendarView = { layout: 'calendar', order: 'date', direction: 'asc', showCompleted: true };

void test('Smart list edit and retarget preserve its exact view preferences and leave other routes alone', () => {
 const local = localStore();
 saveSmartList(local, old, {});
 saveSmartList(local, other, {});
 local.saveLocalStorage(VIEW_PREFERENCES_KEY, {
  [preferenceKey(old)]: boardView, [preferenceKey(renamed)]: calendarView,
  [preferenceKey(other)]: calendarView, 'list:plain-id': calendarView,
 });
 retargetSavedSmartLists(local, 'Lists/Work.md', 'Lists/Moved.md');
 assert.deepEqual(local.loadLocalStorage(VIEW_PREFERENCES_KEY), {
  [preferenceKey(moved)]: boardView, [preferenceKey(renamed)]: calendarView,
  [preferenceKey(other)]: calendarView, 'list:plain-id': calendarView,
 });
 saveSmartList(local, renamed, {}, moved);
 assert.deepEqual(local.loadLocalStorage(VIEW_PREFERENCES_KEY), {
  [preferenceKey(renamed)]: boardView, [preferenceKey(other)]: calendarView, 'list:plain-id': calendarView,
 });
 removeSavedSmartList(local, renamed);
 assert.deepEqual(local.loadLocalStorage(VIEW_PREFERENCES_KEY), {
  [preferenceKey(other)]: calendarView, 'list:plain-id': calendarView,
 });
});

void test('Smart lists that converge on renaming preserve the already-existing destination layout', () => {
 const local = localStore();
 saveSmartList(local, old, {});
 saveSmartList(local, moved, {});
 local.saveLocalStorage(VIEW_PREFERENCES_KEY, { [preferenceKey(old)]: boardView, [preferenceKey(moved)]: calendarView });
 retargetSavedSmartLists(local, 'Lists/Work.md', 'Lists/Moved.md');
 assert.deepEqual(savedFilters(local), [moved]);
 assert.deepEqual(local.loadLocalStorage(VIEW_PREFERENCES_KEY), { [preferenceKey(moved)]: calendarView });
});

void test('A default view does not inherit orphaned settings when changing its filter', () => {
 const local = localStore();
 saveSmartList(local, old, {});
 local.saveLocalStorage(VIEW_PREFERENCES_KEY, { [preferenceKey(renamed)]: calendarView });
 saveSmartList(local, renamed, {}, old);
 assert.deepEqual(local.loadLocalStorage(VIEW_PREFERENCES_KEY), {});
});
