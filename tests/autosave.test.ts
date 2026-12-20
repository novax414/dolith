import { it } from 'node:test';
import assert from 'node:assert/strict';
import { DetailEditor } from '../src/application/DetailEditor.ts';
import { DraftRecovery } from '../src/application/DraftRecovery.ts';
import { EMPTY_SESSION, isDetailDirty } from '../src/application/detailSession.ts';
import type { DetailSession } from '../src/application/detailSession';
import type { TaskDocument, TaskEdit } from '../src/domain/taskDocument';
function deferred(){let release=()=>{};const promise=new Promise<void>(resolve=>{release=resolve;});return{promise,release};}
function setup(initial=EMPTY_SESSION,persist:((session:DetailSession)=>void)|undefined=undefined){
 let document:TaskDocument={task:{id:'one',path:'One.md',title:'One',status:'open',important:false,lists:[],related:[]},body:'Body',source:'version-1'};let revision=1;let held:ReturnType<typeof deferred>|undefined;let writes=0;const timers=new Map<number,()=>void>();let timer=0;const persisted:DetailSession[]=[];
 const store={readDocument:async()=>structuredClone(document),saveDocument:async(original:TaskDocument,edit:TaskEdit)=>{const gate=held;if(gate)await gate.promise;if(original.source!==document.source)throw Error('External change');writes++;document={task:{...document.task,title:edit.title.trim(),due:edit.due,important:edit.important??document.task.important,lists:[...edit.lists],related:[...edit.related]},body:edit.body,source:'version-'+(++revision)};return structuredClone(document);}};
 const editor=new DetailEditor(store,structuredClone(initial),{set:fn=>{timers.set(++timer,fn);return timer;},clear:id=>{timers.delete(id);}},session=>{persisted.push(structuredClone(session));persist?.(session);});
 return{editor,store,persisted,timers,get document(){return document;},get writes(){return writes;},hold:()=>{held=deferred();return held;},external:()=>{document={...document,source:'external',body:'External body'};},tick:()=>{for(const [id,fn]of timers){timers.delete(id);fn();}}};
}
void it('debounces text and flushes it with metadata in the same serial source history',async()=>{
 const x=setup();await x.editor.open(x.document.task);const key=x.editor.key(x.document.task)!;
 x.editor.change(key,{body:'Typed'});assert.equal(x.writes,0);assert.equal(x.timers.size,1);x.editor.change(key,{due:'2026-11-08',important:true},true);assert.equal(await x.editor.flush(key),true);
 assert.equal(x.writes,1);assert.equal(x.document.body,'Typed');assert.equal(x.document.task.important,true);assert.equal(x.document.task.due,'2026-11-08');assert.equal(isDetailDirty(x.editor.snapshot().session.details[key]!),false);
});
void it('keeps typing and metadata made during an in-flight save, without stale acknowledgements',async()=>{
 const x=setup();await x.editor.open(x.document.task);const key=x.editor.key(x.document.task)!;const gate=x.hold();x.editor.change(key,{body:'First'});const work=x.editor.flush(key);await Promise.resolve();
 x.editor.change(key,{body:'Second'});x.editor.change(key,edit=>({important:!edit.important,lists:['List.md']}));gate.release();assert.equal(await work,true);assert.equal(x.writes,2);assert.equal(x.document.body,'Second');assert.deepEqual(x.document.task.lists,['List.md']);assert.equal(x.document.task.important,true);
});
void it('normalizes the acknowledged title without endlessly resaving the same edit',async()=>{
 const x=setup();await x.editor.open(x.document.task);const key=x.editor.key(x.document.task)!;x.editor.change(key,{title:' One '});await x.editor.flush(key);assert.equal(x.writes,1);assert.equal(x.editor.snapshot().session.details[key]!.edit.title,'One');
});
void it('external changes stop autosave, retain recoverable text and require explicit retry/reload',async()=>{
 const x=setup();await x.editor.open(x.document.task);const key=x.editor.key(x.document.task)!;x.editor.change(key,{body:'Local'});x.external();assert.equal(await x.editor.flush(key),false);assert.equal(x.document.body,'External body');assert.equal(x.editor.snapshot().session.details[key]!.edit.body,'Local');
 x.editor.change(key,{body:'More local'});assert.equal(x.timers.size,0);assert.equal(await x.editor.flush(key),false);assert.equal(x.writes,0);await x.editor.reload(key);assert.equal(x.editor.snapshot().session.details[key]!.edit.body,'External body');
});
void it('journals before writes and does not claim success if local recovery cannot persist',async()=>{
 let fail=false;const x=setup(EMPTY_SESSION,()=>{if(fail)throw Error('quota');});await x.editor.open(x.document.task);const key=x.editor.key(x.document.task)!;fail=true;x.editor.change(key,{body:'Retain me'});assert.equal(await x.editor.flush(key),false);assert.equal(x.writes,0);assert.match(x.editor.snapshot().recoveryError,/recovery/);assert.equal(x.editor.snapshot().session.details[key]!.edit.body,'Retain me');fail=false;assert.equal(await x.editor.retry(key),true);assert.equal(x.document.body,'Retain me');
});
void it('recovered edits never overwrite a file just by mounting an editor',async()=>{
 const x=setup();await x.editor.open(x.document.task);const key=x.editor.key(x.document.task)!;x.editor.change(key,{body:'Recovered'});const restored=setup(x.editor.snapshot().session);assert.equal(restored.timers.size,0);assert.equal(await restored.editor.flushAll(),false);assert.equal(restored.writes,0);assert.equal(await restored.editor.retry(key),true);assert.equal(restored.document.body,'Recovered');
});
void it('blur/navigation flush keeps the draft if a write is still pending and completes after selection closes',async()=>{
 const x=setup();await x.editor.open(x.document.task);const key=x.editor.key(x.document.task)!;x.editor.change(key,{body:'Before navigation'});x.editor.close();assert.equal(x.editor.snapshot().session.selectedDetail,'');await x.editor.flushAll();assert.equal(x.document.body,'Before navigation');assert.equal(x.timers.size,0);
});
void it('owned metadata acknowledgements rebase only local intent rather than reverting other fields',async()=>{
 const x=setup();await x.editor.open(x.document.task);const key=x.editor.key(x.document.task)!;x.editor.change(key,{body:'New local body'});x.editor.accept({...x.document,source:'new-version',task:{...x.document.task,due:'2027-01-01',important:true}});const draft=x.editor.snapshot().session.details[key]!;assert.equal(draft.edit.body,'New local body');assert.equal(draft.edit.due,'2027-01-01');assert.equal(draft.edit.important,true);
});
void it('closing an editor cancels pending timers but leaves its journalled draft recoverable',async()=>{
 const x=setup();await x.editor.open(x.document.task);const key=x.editor.key(x.document.task)!;x.editor.change(key,{body:'Pending'});x.editor.dispose();assert.equal(x.timers.size,0);assert.equal(x.persisted.at(-1)!.details[key]!.edit.body,'Pending');
});
const one='00000000-0000-4000-8000-000000000001',two='00000000-0000-4000-8000-000000000002',three='00000000-0000-4000-8000-000000000003';
void it('device-local recovery preserves distinct leaf versions, skips active leaves and clears clean sessions',async()=>{
 let data:unknown;const recovery=new DraftRecovery(undefined,value=>{data=structuredClone(value);});const x=setup();await x.editor.open(x.document.task);const key=x.editor.key(x.document.task)!;x.editor.change(key,{body:'Leaf one'});recovery.save(one,x.editor.snapshot().session);x.editor.change(key,{body:'Leaf two'});recovery.save(two,x.editor.snapshot().session);const release=recovery.register(one);
 const recovered=recovery.recover(three,EMPTY_SESSION);assert.equal(Object.values(recovered.details).length,1);assert.equal(Object.values(recovered.details)[0]!.edit.body,'Leaf two');release();const both=recovery.recover(three,recovered);assert.equal(Object.values(both.details).length,2);assert.deepEqual(new Set(Object.values(both.details).map(draft=>draft.edit.body)),new Set(['Leaf one','Leaf two']));
 recovery.save(three,EMPTY_SESSION);assert.equal(Object.keys(new DraftRecovery(data,()=>{}).recover(three,EMPTY_SESSION).details).length,0);
});
void it('an orphaned draft can be claimed by only one live editor and cannot overwrite a recovery key',async()=>{
 const x=setup();await x.editor.open(x.document.task);const key=x.editor.key(x.document.task)!;
 const recovery=new DraftRecovery(undefined,()=>{});
 x.editor.change(key,{body:'Orphaned work'});recovery.save(one,x.editor.snapshot().session);
 const release=recovery.register(two),releaseOther=recovery.register(three);
 const original=x.editor.snapshot().session.details[key]!;
 const collision=key+'\nrecovery-'+one;
 const draft={...original,edit:{...original.edit,body:'Existing recovery work'}};
 const own={...original,edit:{...original.edit,body:'Current work'}};
 const merged=recovery.recover(two,{details:{[key]:own,[collision]:draft},selectedDetail:key});
 assert.equal(merged.details[collision]?.edit.body,'Existing recovery work');
 assert.equal(merged.details[collision+'-2']?.edit.body,'Orphaned work');
 assert.equal(Object.keys(recovery.recover(three,EMPTY_SESSION).details).length,0);
 assert.equal(recovery.hasOrphanedEdits(),false);
 release();
 assert.equal(recovery.recover(three,EMPTY_SESSION).details[key]?.edit.body,'Orphaned work');
 releaseOther();
});

void it('recovery validates input and leaves its prior durable version intact on storage failure',async()=>{
 let data:unknown,fail=false;const recovery=new DraftRecovery({version:1,sessions:{bad:{details:{bad:{}},selectedDetail:'bad'}}},value=>{if(fail)throw Error('disk full');data=structuredClone(value);});const x=setup();await x.editor.open(x.document.task);const key=x.editor.key(x.document.task)!;x.editor.change(key,{body:'Durable'});recovery.save(one,x.editor.snapshot().session);fail=true;x.editor.change(key,{body:'Newer'});assert.throws(()=>recovery.save(one,x.editor.snapshot().session));const restored=new DraftRecovery(data,()=>{}).recover(one,EMPTY_SESSION);assert.equal(restored.details[key]!.edit.body,'Durable');
});

void it('an asynchronous reload cannot erase text typed after its confirmation',async()=>{
 const x=setup();await x.editor.open(x.document.task);const key=x.editor.key(x.document.task)!;const gate=deferred();const read=x.store.readDocument;x.store.readDocument=async()=>{await gate.promise;return read();};const reloading=x.editor.reload(key);await Promise.resolve();x.editor.change(key,{body:'Typed while reading'});gate.release();await assert.rejects(reloading,/continued editing/);assert.equal(x.editor.snapshot().session.details[key]!.edit.body,'Typed while reading');
});
void it('a recovery cleanup failure after a committed write is not reported as a failed task write',async()=>{
 const x=setup(EMPTY_SESSION,session=>{if(Object.values(session.details).some(draft=>draft.document.body==='Committed'&&!isDetailDirty(draft)))throw Error('cleanup failed');});await x.editor.open(x.document.task);const key=x.editor.key(x.document.task)!;x.editor.change(key,{body:'Committed'});assert.equal(await x.editor.flush(key),true);assert.equal(x.document.body,'Committed');assert.equal(isDetailDirty(x.editor.snapshot().session.details[key]!),false);assert.match(x.editor.snapshot().recoveryError,/cleanup failed/);
});

void it('correcting a temporarily empty title resumes autosave without a recovery action',async()=>{
 const x=setup();await x.editor.open(x.document.task);const key=x.editor.key(x.document.task)!;x.editor.change(key,{title:''});assert.equal(await x.editor.flush(key),false);assert.equal(x.writes,0);x.editor.change(key,{title:'Valid again'});assert.equal(await x.editor.flush(key),true);assert.equal(x.document.task.title,'Valid again');
});
void it('a failed recovery transfer cannot delete its original journal on editor startup',async()=>{
 let data:unknown,fail=false;const recovery=new DraftRecovery(undefined,value=>{if(fail)throw Error('quota');data=structuredClone(value);});const x=setup();await x.editor.open(x.document.task);const key=x.editor.key(x.document.task)!;x.editor.change(key,{body:'Original recovery'});recovery.save(one,x.editor.snapshot().session);fail=true;const merged=recovery.recover(two,EMPTY_SESSION);assert.equal(merged.details[key]!.edit.body,'Original recovery');assert.throws(()=>recovery.save(two,merged));assert.equal(new DraftRecovery(data,()=>{}).recover(one,EMPTY_SESSION).details[key]!.edit.body,'Original recovery');fail=false;recovery.save(two,merged);const restored=new DraftRecovery(data,()=>{}).recover(three,EMPTY_SESSION);assert.equal(Object.keys(restored.details).length,1);
});

void it('refreshes a clean detail after an external change and never replaces text typed during the read', async()=>{
 const x=setup();await x.editor.open(x.document.task);const key=x.editor.key(x.document.task)!;
 x.external();await x.editor.refreshSelected();
 assert.equal(x.editor.snapshot().session.details[key]!.edit.body,'External body');
 const gate=deferred();const read=x.store.readDocument;
 x.store.readDocument=async()=>{await gate.promise;return read();};
 const refresh=x.editor.refreshSelected();x.editor.change(key,{body:'Typed during refresh'});gate.release();await refresh;
 assert.equal(x.editor.snapshot().session.details[key]!.edit.body,'Typed during refresh');
});
void it('detects concurrent edits to the same field when accepting another task action',async()=>{
 const x=setup();await x.editor.open(x.document.task);const key=x.editor.key(x.document.task)!;
 x.editor.change(key,{body:'Local body'});x.external();
 x.editor.accept({...x.document,task:{...x.document.task,status:'done'}});
 assert.match(x.editor.snapshot().errors[key]!,/changed outside/);
 assert.equal(x.editor.snapshot().session.details[key]!.edit.body,'Local body');
 assert.equal(await x.editor.flush(key),false);assert.equal(x.writes,0);
 assert.equal(await x.editor.retry(key),false);assert.equal(x.document.body,'External body');
});
void it('retargets existing and newly picked links without dropping other draft fields',async()=>{
 const x=setup();await x.editor.open(x.document.task);const key=x.editor.key(x.document.task)!;
 x.editor.accept({...x.document,task:{...x.document.task,related:['Old/existing.md']}});
 x.editor.change(key,{body:'Draft body',related:['Old/existing.md','Old/new.md']});
 x.editor.retarget(path=>path.replace(/^Old\//,'Moved/'));
 const draft=x.editor.snapshot().session.details[key]!;
 assert.deepEqual(draft.document.task.related,['Moved/existing.md']);
 assert.deepEqual(draft.edit.related,['Moved/existing.md','Moved/new.md']);
 assert.equal(draft.edit.body,'Draft body');
});

void it('retains only the active clean document while keeping unresolved drafts',async()=>{
 const x=setup();await x.editor.open(x.document.task);
 const first=x.editor.key(x.document.task)!;
 x.editor.close();
 assert.equal(x.editor.key(x.document.task),undefined);
 await x.editor.open(x.document.task);
 x.editor.change(first,{body:'Pending'});
 x.external();x.editor.close();await x.editor.flushAll();
 assert.equal(x.editor.snapshot().session.details[first]!.edit.body,'Pending');
});

void it('retargets an open draft only when the task ID has one new path', async () => {
 const x = setup();
 await x.editor.open(x.document.task);
 const key = x.editor.key(x.document.task)!;
 x.editor.change(key, { body: 'Draft before move' });
 const moved = { ...x.document.task, path: 'Moved.md' };
 x.editor.reconcilePaths([moved, { ...moved, path: 'Duplicate.md' }]);
 assert.equal(x.editor.snapshot().session.details[key]!.document.task.path, 'One.md');
 x.editor.reconcilePaths([moved]);
 assert.equal(x.editor.key(moved), key);
 assert.equal(x.editor.snapshot().session.details[key]!.edit.body, 'Draft before move');
 assert.equal(x.persisted.at(-1)!.details[key]!.document.task.path, 'Moved.md');
});

void it('restoring the same editor retains newer in-memory edits after a journal failure', async () => {
 let fail = false;
 const recovery = new DraftRecovery(undefined, () => { if (fail) throw Error('quota'); });
 const x = setup();
 await x.editor.open(x.document.task);
 const key = x.editor.key(x.document.task)!;
 x.editor.change(key, { body: 'Durable old text' });
 recovery.save(one, x.editor.snapshot().session);
 x.editor.change(key, { body: 'Newer live text' });
 const session = x.editor.snapshot().session;
 fail = true;
 assert.throws(() => recovery.save(one, session), /quota/);
 const restored = recovery.recover(one, session);
 assert.equal(restored.details[key]!.edit.body, 'Newer live text');
 assert.equal(Object.keys(restored.details).length, 1);
});

void it('same-editor journal and live drafts with different baselines stay separate', async () => {
 const recovery = new DraftRecovery(undefined, () => {});
 const x = setup();
 await x.editor.open(x.document.task);
 const key = x.editor.key(x.document.task)!;
 x.editor.change(key, { body: 'Unresolved durable text' });
 recovery.save(one, x.editor.snapshot().session);
 const dirty = x.editor.snapshot().session.details[key]!;
 const current = { ...dirty, document: { ...dirty.document, source: 'other-base' }, edit: { ...dirty.edit, body: 'Live text' } };
 const restored = recovery.recover(one, { details: { [key]: current }, selectedDetail: key });
 assert.equal(restored.details[key]!.edit.body, 'Live text');
 assert.equal(Object.values(restored.details).find(draft => draft !== current)?.edit.body, 'Unresolved durable text');
});

void it('task actions account for unresolved drafts even when a clean revision is selected', async () => {
 const source = setup();
 await source.editor.open(source.document.task);
 const key = source.editor.key(source.document.task)!;
 const clean = source.editor.snapshot().session.details[key]!;
 const other = key + '\nrecovered';
 const unresolved = { ...clean, edit: { ...clean.edit, body: 'Unresolved local draft' } };
 const x = setup({ details: { [key]: clean, [other]: unresolved }, selectedDetail: key });
 assert.equal(await x.editor.prepare(x.document.task), false);
 assert.equal(x.editor.snapshot().session.details[other]!.edit.body, 'Unresolved local draft');
 x.editor.change(key, { body: 'Live version' });
 assert.equal(await x.editor.prepare(x.document.task), false);
 assert.equal(x.writes, 0);
 await x.editor.discard(other);
 assert.equal(await x.editor.prepare(x.document.task), true);
 assert.equal(x.document.body, 'Live version');
});
