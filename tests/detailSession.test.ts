import { it } from 'node:test';
import assert from 'node:assert/strict';
import { readDetailSession } from '../src/application/detailSession.ts';
void it('restores a dirty detail draft without turning it into task data', () => {
 const document = { task: { path: 'task.md', id: 'one', title: 'Original', status: 'open', lists: [], related: [] }, body: 'Saved', source: 'Original source' };
 const value = { details: { draft: { document, edit: { title: '', body: 'Unsaved [[link]]', lists: [], related: [] } } }, selectedDetail: 'draft' };
 const restored = readDetailSession(JSON.parse(JSON.stringify(value)));
 assert.equal(restored.details.draft!.edit.body,'Unsaved [[link]]'); assert.equal(restored.details.draft!.edit.title,''); assert.equal(restored.details.draft!.document.source,'Original source');assert.equal(restored.selectedDetail,'draft');
});
void it('ignores malformed persisted drafts and invalid selections', () => {
 assert.deepEqual(readDetailSession({details:{bad:{document:{},edit:{}}},selectedDetail:'bad'}),{details:{},selectedDetail:''});
});

void it('distinguishes an opened task from edits without losing invalid in-progress input', async () => {
 const { isDetailDirty } = await import('../src/application/detailSession.ts');
 const task = { path:'task.md',id:'id',title:'Title',status:'open' as const,lists:[],related:[] };
 const draft = { document:{task,body:'Saved',source:'Source'},edit:{title:'Title',body:'Saved',lists:[],related:[]} };
 assert.equal(isDetailDirty(draft),false);assert.equal(isDetailDirty({...draft,edit:{...draft.edit,title:''}}),true);
});

void it('keeps Important in persisted drafts and defaults legacy drafts without a write',async()=>{
 const { isDetailDirty } = await import('../src/application/detailSession.ts');
 const document={task:{path:'one.md',id:'one',title:'One',status:'open',important:true,lists:[],related:[]},body:'Body',source:'Source'};
 const edit={title:'One',body:'Body',lists:[],related:[]};
 const restored=readDetailSession({details:{one:{document,edit}},selectedDetail:'one'});assert.equal(restored.details.one!.edit.important,undefined);assert.equal(isDetailDirty(restored.details.one!),false);
 const changed=readDetailSession({details:{one:{document,edit:{...edit,important:false}}},selectedDetail:'one'});assert.equal(isDetailDirty(changed.details.one!),true);assert.equal(changed.details.one!.edit.important,false);
 assert.equal(readDetailSession({details:{one:{document,edit:{...edit,important:'yes'}}}}).details.one,undefined);
});
