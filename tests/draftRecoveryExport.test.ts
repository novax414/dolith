import { it } from 'node:test';
import assert from 'node:assert/strict';
import { recoveryDraftText } from '../src/application/draftRecoveryExport.ts';
import { documentEdit } from '../src/application/editIntent.ts';
import type { TaskDocument } from '../src/domain/taskDocument';

const doc: TaskDocument = {
 task: { id: 'one', path: 'One.md', title: 'One', status: 'open', important: false, lists: [], related: [] },
 body: 'private baseline Markdown',
 source: 'original disk snapshot not needed for manual restoration',
};

void it('exports all unsaved versions and never includes a clean draft or baseline sources', () => {
 const baseline = documentEdit(doc);
 const edit = { ...baseline, title: '', body: 'Příliš žluťoučký kůň\r\n\nLast line', due: '2026-12-24', lists: ['Work.md'] };
 const second = { ...baseline, title: 'Alternate draft', important: true };
 const text = recoveryDraftText({ selectedDetail: 'clean', details: {
  clean: { document: doc, edit: baseline },
  local: { document: doc, edit },
  otherVersion: { document: doc, edit: second },
 } });
 assert.ok(text);
 assert.doesNotMatch(text,/original disk snapshot|selectedDetail|otherVersion/);
 assert.equal(text,JSON.stringify({ drafts: [{ path:'One.md', ...edit },{ path:'One.md', ...second }] },null,2));
});

void it('does not create clipboard content for a clean selected note or an empty session', () => {
 assert.equal(recoveryDraftText({ selectedDetail:'clean', details:{ clean:{ document:doc, edit:documentEdit(doc) } } }),undefined);
 assert.equal(recoveryDraftText({ selectedDetail:'', details:{} }),undefined);
});
