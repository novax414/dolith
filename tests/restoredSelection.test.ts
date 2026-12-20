import { it } from 'node:test';
import assert from 'node:assert/strict';
import { DetailEditor } from '../src/application/DetailEditor.ts';
import { EMPTY_SESSION } from '../src/application/detailSession.ts';
import type { Task } from '../src/domain/task.ts';

function deferred() {
 let release = () => {};
 const promise = new Promise<void>(resolve => { release = resolve; });
 return { promise, release };
}

const stored: Task = { id: 'stored', path: 'Stored.md', title: 'Stored', status: 'open', lists: [], related: [] };
const requested: Task = { id: 'requested', path: 'Requested.md', title: 'Requested', status: 'open', lists: [], related: [] };

function setup(read = deferred()) {
 const opened: string[] = [];
 const editor = new DetailEditor({
  readDocument: async task => {
   opened.push(task.id);
   if (task === requested) await read.promise;
   return { task, body: '', source: 'original' };
  },
  saveDocument: async () => { throw Error('Restoring selection must not write'); },
 }, EMPTY_SESSION, { set: () => 1, clear: () => {} }, () => {});
 return { editor, opened, read };
}

void it('restores a persisted selection when there is no newer intent', async () => {
 const { editor, opened } = setup();
 await editor.restoreSelection(() => Promise.resolve(stored));
 assert.deepEqual(opened, ['stored']);
 assert.equal(editor.snapshot().session.details[editor.snapshot().session.selectedDetail]?.document.task.id, stored.id);
});

void it('does not start an old restore while a newer interactive task read is in flight', async () => {
 const { editor, opened, read } = setup();
 const locate = deferred();
 const restore = editor.restoreSelection(async () => { await locate.promise; return stored; });
 const preferred = editor.open(requested);
 locate.release();
 await restore;
 assert.deepEqual(opened, ['requested']);
 read.release();
 await preferred;
 assert.equal(editor.snapshot().session.details[editor.snapshot().session.selectedDetail]?.document.task.id, requested.id);
});

void it('ignores a persisted selection after lifecycle cancellation or disposal', async () => {
 for (const cancel of [(editor: DetailEditor) => editor.cancelSelectionWork(), (editor: DetailEditor) => editor.dispose()]) {
  const { editor, opened } = setup();
  const locate = deferred();
  const restore = editor.restoreSelection(async () => { await locate.promise; return stored; });
  cancel(editor);
  locate.release();
  await restore;
  assert.deepEqual(opened, []);
  assert.equal(editor.snapshot().session.selectedDetail, '');
 }
});
