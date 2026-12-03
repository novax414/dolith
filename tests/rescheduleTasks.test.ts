import assert from 'node:assert/strict';
import { test } from 'node:test';
import { applyDateMoves } from '../src/application/rescheduleTasks.ts';
import type { Task } from '../src/domain/task.ts';
import type { TaskDocument, TaskEdit } from '../src/domain/taskDocument.ts';

function task(id: string, due?: string): Task {
 return { id, path: id + '.md', title: id, status: 'open', due, lists: [], related: [] };
}
function fixture(tasks: Task[]) {
 const data = new Map(tasks.map(task => [task.id, task]));
 const writes: string[] = [];
 return {
  data, writes,
  store: {
   async readDocument(task: Task): Promise<TaskDocument> {
    const current = data.get(task.id);
    if (!current) throw Error('The task no longer exists.');
    return { task: current, source: 'existing markdown', body: 'original description' };
   },
   async saveDocument(original: TaskDocument, edit: TaskEdit): Promise<TaskDocument> {
    assert.equal(edit.body, 'original description');
    const updated = { ...original.task, due: edit.due };
    data.set(updated.id, updated);
    writes.push(updated.id);
    return { ...original, task: updated };
   },
  },
  editor: { prepare: async () => true, accept: () => {} },
 };
}

void test('reschedules only eligible current occurrences and reports skipped and failed tasks separately', async () => {
 const normal = task('normal', '2026-11-08');
 const unchanged = task('unchanged', '2026-11-09');
 const recurring: Task = { ...task('recurring', '2026-11-10'),
  repeatRule: { cadence: 'weekly', anchor: '2026-11-02', weekdays: [1], interval: 1 },
  occurrences: [{ plannedFor: '2026-11-09', nextDue: '2026-11-10', completedAt: '2026-11-09T10:00:00.000Z' }] };
 const stale = task('stale', '2026-11-01');
 const f = fixture([normal, unchanged, recurring, { ...stale, due: '2026-11-03' }]);
 const result = await applyDateMoves(f.store, f.editor, [normal, unchanged, recurring, stale].map(task => ({task, due:'2026-11-09'})));
 assert.equal(result.unchanged, 1);
 assert.deepEqual(f.writes, ['normal']);
 assert.deepEqual(result.failures.map(({task}) => task.id), ['recurring','stale']);
 assert.match(result.failures[0]!.message, /completed occurrence/);
 const moved = await applyDateMoves(f.store, f.editor, [{task:recurring,due:'2026-11-12'}]);
 assert.equal(moved.moved[0]?.previousDue, '2026-11-10');
 assert.deepEqual(f.data.get('recurring'), {...recurring, due:'2026-11-12'});
});

void test('undo restores an undated task, preserves other edits and refuses a changed schedule', async () => {
 const first = task('first');
 const second = task('second','2026-11-08');
 const f = fixture([first, second]);
 const result = await applyDateMoves(f.store, f.editor, [first,second].map(task => ({task,due:'2026-11-09'})));
 f.data.set('first', {...f.data.get('first')!, title:'Renamed'});
 f.data.set('second', {...f.data.get('second')!, due:'2026-11-13'});
 const undo = await applyDateMoves(f.store, f.editor, result.moved.map(({task, previousDue}) => ({task, due:previousDue})));
 assert.deepEqual(f.data.get('first'), {...first,title:'Renamed'});
 assert.equal(f.data.get('second')!.due,'2026-11-13');
 assert.deepEqual(undo.failures.map(({task}) => task.id),['second']);
});
