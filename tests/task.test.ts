import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { applyCompletion, cleanTitle, dueState, isDate, readTask, selectTasks } from '../src/domain/task.ts';

void describe('task lifecycle', () => {
	void it('completes and restores without losing properties, date or links', () => {
		const data: Record<string, unknown> = { type:'todo-task', id:'one', title:'Read', status:'open',
			due:'2026-11-06', lists:['[[A]]','[[B]]'], related:['[[Note]]'], custom:42 };
		const initial = {...data};
		applyCompletion(data,'one',true,'2026-11-06T12:00:00Z');
		assert.equal(data.status,'done');
		applyCompletion(data,'one',true,'later');
		assert.equal(data.completedAt,'2026-11-06T12:00:00Z');
		applyCompletion(data,'one',false,'later');
		assert.deepEqual(data, initial);
	});
	void it('rejects replaced, malformed and recurring tasks without changing data', () => {
		for (const data of [{type:'todo-task',id:'other',status:'open'}, {type:'todo-task',id:'one',status:'unknown'},
			{type:'todo-task',id:'one',status:'open',repeat:'daily'}]) {
			const initial = {...data};
			assert.throws(() => applyCompletion(data,'one',true,'now'));
			assert.deepEqual(data,initial);
		}
	});
	void it('All includes undated tasks once, even with multiple Lists', () => {
		const task=readTask('task.md',{type:'todo-task',id:'one',title:'Read',status:'open',lists:['[[A]]','[[B]]']});
		assert.deepEqual(selectTasks([task],'all'),[task]);
		assert.deepEqual(selectTasks([task],'list','[[B]]'),[task]);
		assert.deepEqual(selectTasks([task],'done'),[]);
		assert.deepEqual(selectTasks([task],'ToDo/Lists/missing.md'),[]);
		assert.deepEqual(selectTasks([{...task,status:'done'}],'all'),[]);
		assert.equal(selectTasks([{...task,status:'done'}],'done').length,1);
	});
	void it('validates calendar dates including leap days', () => {
		assert.equal(isDate('2024-02-29'),true);
		for(const value of ['2026-02-29','2026-13-01','2026-04-31','2026-00-00','tomorrow']) assert.equal(isDate(value),false);
		assert.equal(dueState(undefined,'2026-11-06'),'');
		assert.equal(dueState('2026-11-05','2026-11-06'),'overdue');
		assert.equal(dueState('2026-11-06','2026-11-06'),'today');
	});
	void it('rejects invalid properties and blank or multiline titles', () => {
		assert.throws(()=>readTask('bad.md',{type:'todo-task',id:'one',title:'Bad',status:'open',lists:'[[A]]'}));
		assert.throws(()=>cleanTitle('  '));
		assert.throws(()=>cleanTitle('Two\nlines'));
		assert.equal(cleanTitle(' Read '),'Read');
	});
});
