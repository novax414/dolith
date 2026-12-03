import { it } from 'node:test';
import assert from 'node:assert/strict';
import { listTaskCounts, selectTasks } from '../src/domain/task.ts';
import type { Task } from '../src/domain/task.ts';
const task = (path: string, lists: string[], status: Task['status'] = 'open'): Task => ({ path, id: path, title: path, lists, related: [], status });
void it('counts unique open notes once in each exact membership; no parent-path aggregation', () => {
 const one = task('one.md', ['Lists/A.md', 'Lists/A.md', 'Lists/Nested/B.md']);
 const tasks = [one, one, task('two.md', ['Lists/A.md']), task('done.md', ['Lists/A.md'], 'done'), task('inbox.md', [])];
 const counts = listTaskCounts(tasks); assert.equal(counts.get('Lists/A.md'), 2); assert.equal(counts.get('Lists/Nested/B.md'), 1); assert.equal(counts.get('Lists/Nested'), undefined); assert.equal(counts.get('zero.md') || 0, 0);
 assert.deepEqual(listTaskCounts([]), new Map());
});
void it('archiving a List does not remove its active task from All/Today or change counts', () => {
 const note = { ...task('archived-member.md', ['Archived.md']), due: '2026-11-09' }; const tasks = [note];
 assert.equal(listTaskCounts(tasks).get('Archived.md'), 1); assert.equal(selectTasks(tasks, 'all', undefined, '2026-11-09').length, 1); assert.equal(selectTasks(tasks, 'today', undefined, '2026-11-09').length, 1);
});
