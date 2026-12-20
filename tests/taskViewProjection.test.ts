import assert from 'node:assert/strict';
import test from 'node:test';
import { pageTaskGroups, projectPlannerTasks, projectTaskGroups } from '../src/application/taskViewProjection.ts';
import type { Snapshot, Task } from '../src/domain/task.ts';

const today = '2026-12-17';
const task = (id: string, due?: string, status: Task['status'] = 'open'): Task => ({
 id, path: id + '.md', title: id, due, status, lists: [], related: [],
});
const later = task('Later', today), earlier = task('Earlier', '2026-12-16');
const completed = task('Done', today, 'done');
const unallocated = task('Undated');
const data: Snapshot = { tasks: [later, earlier, completed, unallocated], lists: [], notes: [], issues: [] };
const base = {
 scope: 'today', filterScope: 'today', today, missing: false, layout: 'list',
 order: 'date', direction: 'asc', manualKey: (value: Task) => value.id,
} as const;

void test('projection preserves Today groups, missing filters, and manual ordering', () => {
 assert.deepEqual(projectTaskGroups(data, base, false, undefined, '', 'any').map(group => [group.key, group.tasks.map(value => value.id)]),
  [['Overdue', ['Earlier']], ['Today', ['Later']]]);
 assert.deepEqual(projectTaskGroups(data, { ...base, missing: true }, false, undefined, '', 'any'), []);
 const board = { ...base, scope: 'all', filterScope: 'all', layout: 'board', order: 'manual', manualOrder: ['Later', 'Earlier'] } as const;
 assert.deepEqual(projectPlannerTasks(data.tasks, board, false).map(value => value.id), ['Later', 'Earlier', 'Undated']);
 assert.ok(projectPlannerTasks(data.tasks, board, true).some(value => value.id === completed.id));
 assert.deepEqual(projectTaskGroups(data, board, false, undefined, '', 'any'), []);
});

void test('paging crosses group boundaries without changing counts or splitting manual order', () => {
 const groups = [{ key: 'Overdue', tasks: [earlier] }, { key: 'Today', tasks: [later, completed, unallocated] }];
 const first = pageTaskGroups(groups, 0, true, 2);
 assert.deepEqual(first.displayedGroups.map(group => [group.key, group.count, group.tasks.map(value => value.id)]),
  [['Overdue', 1, ['Earlier']], ['Today', 3, ['Later']]]);
 const last = pageTaskGroups(groups, 4, true, 2);
 assert.equal(last.pageIndex, 1);
 assert.deepEqual(last.displayedGroups.map(group => group.tasks.map(value => value.id)), [['Done', 'Undated']]);
 const manual = pageTaskGroups(groups, 0, false, 2);
 assert.equal(manual.paged, false);
 assert.equal(manual.displayedGroups[1]?.tasks.length, 3);
});

void test('Search keeps indexed relevance and forwards status only when chosen', () => {
 const search = (query: string, order: string, direction: string, status?: Task['status']) => {
  assert.deepEqual([query, order, direction, status], ['release', 'date', 'asc', 'done']);
  return [completed];
 };
 const scope = { ...base, scope: 'search', filterScope: 'search' };
 assert.deepEqual(projectTaskGroups(data, scope, false, search, 'release', 'done')[0]?.tasks, [completed]);
 assert.deepEqual(projectTaskGroups(data, scope, false, search, ' ', 'done')[0]?.tasks, [completed]);
});
