import assert from 'node:assert/strict';
import { it } from 'node:test';
import { completeNoteTask, undoLastCompletion } from '../../src/application/completeNoteTask.ts';
import { DetailEditor } from '../../src/application/DetailEditor.ts';
import { EMPTY_SESSION } from '../../src/application/detailSession.ts';
import { noteProperties } from '../../src/storage/markdown.ts';

// The clients have separate vault bytes, metadata events, snapshots and serialized write queues.
// Deliver exact bytes at an explicit sync boundary. This does not claim to implement LiveSync's transport/merge.
async function deliver(source, client, path, destination = path) {
 const bytes = source.text.get(path);
 assert.equal(typeof bytes, 'string', 'Fixture must send a real file revision');
 const existing = client.files.get(destination);
 if (existing) {
  client.text.set(destination, bytes);
  client.emit('modify', existing);
 } else await client.app.vault.create(destination, bytes);
}

async function taskAt(client, path) {
 const task = (await client.store.snapshot()).tasks.find(task => task.path === path);
 assert.ok(task, 'Expected one active task at ' + path);
 return task;
}

const path = 'ToDo/Tasks/Shared.md';
const properties = { type: 'todo-task', id: 'shared-task', title: 'Shared', status: 'open', custom: ['unmanaged'] };
const due = '2099-12-01';
const recurring = { ...properties, status: 'in-progress', due, todoPlanned: '2099-12-03',
 todoRepeat: { cadence: 'daily', interval: 1, anchor: due } };

export async function registerLiveSyncTests(setup) {
 await it('two clients keep an unsaved draft when a synchronized revision lands before autosave', async () => {
  const laptop = setup(), phone = setup();
  laptop.add(path, properties, 'Shared body\n');
  await deliver(laptop, phone, path);
  let journal;
  const editor = new DetailEditor(laptop.store, EMPTY_SESSION, { set: () => 1, clear: () => {} }, value => { journal = structuredClone(value); });
  try {
   await editor.open(await taskAt(laptop, path));
   const key = editor.snapshot().session.selectedDetail;
   editor.change(key, { body: 'Laptop draft\n' });
   const onPhone = await phone.store.readDocument(await taskAt(phone, path));
   await phone.store.saveDocument(onPhone, { ...onPhone.task, title: 'Updated on phone', body: 'Phone body\n' });
   assert.equal((await taskAt(laptop, path)).title, properties.title);

   await deliver(phone, laptop, path);
   assert.equal((await taskAt(laptop, path)).title, 'Updated on phone');
   assert.equal(await editor.flush(key), false);
   assert.match(editor.snapshot().errors[key], /changed outside the editor/i);
   assert.equal(journal.details[key].edit.body, 'Laptop draft\n');
   assert.equal(laptop.text.get(path), phone.text.get(path));

   await editor.reload(key); // Models the user's explicit decision to discard the local draft.
   assert.equal(editor.snapshot().session.details[key].edit.body, 'Phone body\n');
   assert.equal(editor.snapshot().errors[key], undefined);
   assert.deepEqual(noteProperties(laptop.text.get(path)).custom, properties.custom);
  } finally { editor.dispose(); laptop.store.dispose(); phone.store.dispose(); }
 });

 await it('two clients reject stale recurrence actions and restore a synced occurrence without losing a remote description', async () => {
  const laptop = setup(), phone = setup();
  try {
   laptop.add(path, recurring, 'Shared body\n');
   await deliver(laptop, phone, path);
   const staleLaptop = await taskAt(laptop, path);
   await completeNoteTask(phone.store, await taskAt(phone, path), () => []);
   await deliver(phone, laptop, path);
   assert.equal((await taskAt(laptop, path)).due, '2099-12-02');
   await assert.rejects(completeNoteTask(laptop.store, staleLaptop, () => []), /changed/i);
   assert.equal(laptop.text.get(path), phone.text.get(path));

   const current = await laptop.store.readDocument(await taskAt(laptop, path));
   await laptop.store.saveDocument(current, { ...current.task, body: 'Description edited on laptop\n' });
   await deliver(laptop, phone, path);
   assert.equal(phone.text.get(path), laptop.text.get(path));

   const restored = await undoLastCompletion(phone.store, await taskAt(phone, path));
   assert.equal(restored.task.due, due);
   assert.equal(restored.task.status, 'in-progress');
   assert.equal(restored.task.todoPlanned, recurring.todoPlanned);
   assert.equal(restored.task.occurrences, undefined);
   assert.equal(restored.body, 'Description edited on laptop\n');
   await deliver(phone, laptop, path);
   assert.deepEqual(await taskAt(laptop, path), await taskAt(phone, path));
   assert.deepEqual(noteProperties(laptop.text.get(path)).custom, properties.custom);
  } finally { laptop.store.dispose(); phone.store.dispose(); }
 });

 await it('two offline advances with distinct descriptions keep separate copies for review, not duplicate actionable tasks', async () => {
  const laptop = setup(), phone = setup();
  try {
   laptop.add(path, recurring, 'Shared body\n');
   await deliver(laptop, phone, path);
   const laptopTask = await taskAt(laptop, path);
   const phoneTask = await taskAt(phone, path);
   await completeNoteTask(laptop.store, laptopTask, () => []);
   await completeNoteTask(phone.store, phoneTask, () => []);
   const copyPath = 'ToDo/Tasks/Shared.sync-conflict-20991201-120000-AAAAAAA.md';
   await deliver(phone, laptop, path, copyPath);
   const equivalent = await laptop.store.snapshot();
   assert.deepEqual(equivalent.tasks.map(({ path }) => path), [path]);
   assert.equal(equivalent.syncConflicts, undefined);
   assert.equal(laptop.text.get(copyPath), phone.text.get(path));

   const phoneVersion = await phone.store.readDocument(await taskAt(phone, path));
   await phone.store.saveDocument(phoneVersion, { ...phoneVersion.task, body: 'Offline phone description\n' });
   await deliver(phone, laptop, path, copyPath);

   const snapshot = await laptop.store.snapshot();
   assert.deepEqual(snapshot.tasks.map(({ path }) => path), [path]);
   assert.deepEqual(snapshot.syncConflicts?.map(({ path }) => path), [copyPath]);
   assert.equal(laptop.text.get(copyPath), phone.text.get(path));
   assert.match(laptop.text.get(path), /Shared body/);
   assert.equal(snapshot.tasks[0].occurrences.length, 1);
  } finally { laptop.store.dispose(); phone.store.dispose(); }
 });
}
