import { registerLiveSyncTests } from './liveSyncContracts.mjs';
import { bulkTasks } from '../../src/application/bulkTasks.ts';
import { it } from 'node:test';
import assert from 'node:assert/strict';
import { setTimeout, clearTimeout } from 'node:timers';
import { TFile, TFolder } from './obsidian.mjs';
import { ObsidianTaskStore, noteProperties, wikiLink } from '../../src/storage/obsidianTaskStore.ts';
import { completeNoteTask, undoLastCompletion } from '../../src/application/completeNoteTask.ts';
import { restorableOccurrence, selectTasks } from '../../src/domain/task.ts';
function setup(name='ToDo Dev', persist=false, settings=new Map()) {
 const files=new Map(); const text=new Map(); const folders=new Map(); const trash=new Map();
 const listeners=new Map();
 const on=(event,callback)=>{const bucket=listeners.get(event)||new Set();listeners.set(event,bucket);bucket.add(callback);return {event,callback};};
 const offref=({event,callback})=>listeners.get(event)?.delete(callback);
 const emit=(event,...args)=>{for(const callback of listeners.get(event)||[]) callback(...args);};
 const add=(path,data,body='Body with [[Welcome]]\n')=>{ const file=new TFile(path); files.set(path,file); text.set(path,'---\n'+JSON.stringify(data)+'\n---\n'+body); return file; };
 const app={loadLocalStorage:key=>settings.get(key),saveLocalStorage:(key,value)=>settings.set(key,value),vault:{on,offref,getName:()=>name,getMarkdownFiles:()=>[...files.values()],getAllLoadedFiles:()=>[...files.values(),...folders.values()],getAbstractFileByPath:p=>files.get(p) || folders.get(p),read:async f=>text.get(f.path),
 process:async(f,fn)=>{if(files.get(f.path)!==f)throw Error('Replaced file');const next=fn(text.get(f.path));text.set(f.path,next);emit('modify',f);return next;},trash:async(f,system)=>{assert.equal(system,false);trash.set(f.path,text.get(f.path));files.delete(f.path);text.delete(f.path);emit('delete',f);},createFolder:async p=>{folders.set(p,Object.assign(new TFolder(),{path:p}));},create:async(p,contents)=>{if(files.has(p)||folders.has(p))throw Error('The destination already exists.');const f=new TFile(p);files.set(p,f);text.set(p,contents);emit('create',f);return f;}},workspace:{containerEl:{win:{setTimeout,clearTimeout}}},metadataCache:{on,offref,getFirstLinkpathDest:p=>files.get(p) || files.get(p+'.md'),getFileCache:f=>{try{return {frontmatter:noteProperties(text.get(f.path))};}catch{return null;}}},fileManager:{processFrontMatter:async(f,fn)=>{const before=text.get(f.path); const data=noteProperties(before); fn(data); text.set(f.path,'---\n'+JSON.stringify(data)+'\n---\n'+before.split('\n---\n')[1]);}}};
 app.fileManager.renameFile = async (file,path) => {
  if (files.has(path) || folders.has(path)) throw Error('The destination already exists.');
  const oldPath = file.path;
  text.set(path,text.get(oldPath));text.delete(oldPath);
  files.delete(oldPath);file.path=path;file.basename=path.split('/').at(-1).slice(0,-3);files.set(path,file);
  emit('rename',file,oldPath);
 };
 return {store:new ObsidianTaskStore(app,persist),app,files,folders,text,trash,add,emit,listeners,settings};
}
const data={type:'todo-task',id:'one',title:'Test',status:'open',custom:{keep:true},lists:[]};

await it('reuses a healthy recent snapshot but refreshes after a vault change and a serialized write',async()=>{
 const x=setup();const file=x.add('Task.md',data);
 let scans=0;const get=x.app.vault.getMarkdownFiles;
 x.app.vault.getMarkdownFiles=()=>{scans++;return get();};
 const first=await x.store.snapshot();assert.equal(await x.store.snapshot(),first);assert.equal(scans,1);
 x.emit('modify',file);
 const afterEvent=await x.store.snapshot();assert.notEqual(afterEvent,first);assert.equal(scans,2);
 await x.store.setTaskStatus(afterEvent.tasks[0],'in-progress');
 assert.equal((await x.store.snapshot()).tasks[0].status,'in-progress');assert.ok(scans>=3);
});

await it('retries an in-flight snapshot when the vault changes before its read completes',async()=>{
 const x=setup();const file=x.add('Task.md',data);
 const read=x.app.vault.read;
 let unblock,entered;
 const gate=new Promise(resolve=>{unblock=resolve;});
 const reading=new Promise(resolve=>{entered=resolve;});
 let block=true, scans=0;
 const get=x.app.vault.getMarkdownFiles;
 x.app.vault.getMarkdownFiles=()=>{scans++;return get();};
 x.app.vault.read=async f=>{
  if(f===file&&block){block=false;const old=await read(f);entered();await gate;return old;}
  return read(f);
 };
 const pending=x.store.snapshot();await reading;
 x.text.set(file.path,x.text.get(file.path).replace('"title":"Test"','"title":"New version"'));
 x.emit('modify',file);
 unblock();
 assert.equal((await pending).tasks[0].title,'New version');
 assert.equal(scans,2);
});

await it('does not memoize snapshots of temporarily unreadable task notes',async()=>{
 const x=setup();const file=x.add('ToDo/Tasks/Retry.md',data);
 const read=x.app.vault.read;let failed=false;
 x.app.vault.read=async f=>{if(f===file&&!failed){failed=true;throw Error('temporarily unreadable');}return read(f);};
 assert.equal((await x.store.snapshot()).tasks.length,0);
 assert.equal((await x.store.snapshot()).tasks[0].id,data.id);
});
await it('duplicates a recurring note beside its source without inheriting history, reminders or step completion', async () => {
 const x = setup();
 const due = '2030-11-22';
 const rule = {cadence:'daily',interval:1,anchor:due};
 const body = ['[Brief](./brief.md)', '- [x] personal checklist', '', '<!-- obsidian-todo:steps -->',
  '- [X] First', '- [ ] Second', '<!-- /obsidian-todo:steps -->', ''].join('\r\n');
 const file = x.add('Project/Test.md', {...data, status:'in-progress', due, important:true,
  lists:['[[Work]]'], related:['[[Brief]]'], todoRepeat:rule,
  todoOccurrences:[{plannedFor:'2030-11-21',nextDue:due,completedAt:'2030-11-21T11:00:00Z'}],
  todoReminderAt:'2030-11-22T11:00:00.000Z', 'todoReminderLocal-done':'2030-11-22T11:00:00'}, body);
 const original = x.text.get(file.path);
 const [task] = (await x.store.snapshot()).tasks;
 const copy = await x.store.duplicateTask(task);
 const saved = await x.store.readDocument(copy);
 const properties = noteProperties(saved.source);
 assert.match(copy.path, /^Project\/Test \(copy\) - [a-f0-9]{12}\.md$/);
 assert.notEqual(copy.id, task.id);
 assert.equal(copy.title, 'Test (copy)');
 assert.equal(copy.status, 'open');
 assert.equal(copy.important, true);
 assert.equal(copy.due, due);
 assert.ok(copy.createdAt);
 assert.deepEqual(properties.todoRepeat, rule);
 assert.deepEqual(properties.custom, data.custom);
 assert.deepEqual(properties.lists, ['[[Work]]']);
 assert.deepEqual(properties.related, ['[[Brief]]']);
 for (const key of ['todoOccurrences','todoReminderAt','todoReminderLocal-done','completedAt']) assert.ok(!(key in properties));
 assert.equal(saved.body, body.replace('[X] First','[ ] First'));
 assert.equal(x.text.get(file.path), original);
});

await it('keeps fenced examples and custom properties and refuses unsafe anchored edits before writing', async () => {
 const x=setup();
 const body = ['~~~', '<!-- obsidian-todo:steps -->', '- [x] Example', '<!-- /obsidian-todo:steps -->','~~~'].join('\n');
 const file = x.add('Source.md',data,body);
 const [task] = (await x.store.snapshot()).tasks;
 const copy = await x.store.duplicateTask(task);
 assert.equal((await x.store.readDocument(copy)).body,body);
 const source = '---\ntype: todo-task\nid: &ident one\ntitle: Test\nstatus: open\ncustom: *ident\n---\nOriginal';
 x.text.set(file.path,source);
 await assert.rejects(x.store.duplicateTask(task),/anchored/i);
 assert.equal(x.files.size,2);
 assert.equal(x.text.get(file.path),source);
});

await it('copies the latest saved task, handles long names, and refuses a replaced source', async () => {
 const x = setup();
 const file = x.add('Task.md', {...data,status:'done',completedAt:'2026-01-02T10:00:00Z'});
 const [task] = (await x.store.snapshot()).tasks;
 const title = 'A'.repeat(172) + '😀';
 x.add(file.path, {...data,title,status:'done',completedAt:'2026-01-02T10:00:00Z'}, 'Updated');
 const [first,second] = await Promise.all([x.store.duplicateTask(task), x.store.duplicateTask(task)]);
 assert.notEqual(first.path, second.path);
 assert.notEqual(first.id, second.id);
 assert.equal(first.title, 'A'.repeat(172) + ' (copy)');
 assert.equal(first.completedAt, undefined);
 assert.equal((await x.store.readDocument(first)).body,'Updated');
 x.add(file.path, {...data,id:'replacement'});
 await assert.rejects(x.store.duplicateTask(task),/replaced/);
 assert.equal(x.files.size, 3);
});
await it('storage preserves body and unknown properties through completion and restore',async()=>{
 const x=setup(); const f=x.add('ToDo/Tasks/test.md',data); const before=x.text.get(f.path); const task=(await x.store.snapshot()).tasks[0];
 await x.store.setCompleted(task,true); await x.store.setCompleted(task,false); assert.deepEqual(noteProperties(x.text.get(f.path)),noteProperties(before)); assert.equal(x.text.get(f.path).split('\n---\n')[1],before.split('\n---\n')[1]);
});
await it('deleted, moved and replaced task snapshots cannot update another note',async()=>{
 const x=setup(); const f=x.add('ToDo/Tasks/test.md',data); const task=(await x.store.snapshot()).tasks[0]; x.files.delete(f.path);
 await assert.rejects(x.store.setCompleted(task,true)); x.add(f.path,{...data,id:'replacement'}); const before=x.text.get(f.path);
 await assert.rejects(x.store.setCompleted(task,true)); assert.equal(x.text.get(f.path),before);
 x.files.delete(f.path); x.add('ToDo/Tasks/moved.md',data); assert.equal((await x.store.snapshot()).tasks[0].path,'ToDo/Tasks/moved.md');
});
await it('invalid frontmatter is reported without changing files and recovers after correction',async()=>{
 const x=setup();const f=x.add('ToDo/Tasks/test.md',data); x.text.set(f.path,'---\n{broken\n---\nbody');const before=x.text.get(f.path);
 assert.deepEqual((await x.store.snapshot()).issues,[f.path]); assert.equal(x.text.get(f.path),before);x.add(f.path,data);assert.equal((await x.store.snapshot()).tasks.length,1);
});
await it('missing selected targets and wrong vault fail before task creation',async()=>{
 const x=setup();await assert.rejects(x.store.createTask({title:'Test',lists:['missing.md'],related:[]}));assert.equal(x.files.size,0);
 await assert.rejects(setup('not-dev').store.snapshot()); await assert.rejects(setup('not-dev').store.createList('Test'));
 assert.throws(()=>wikiLink('bad|name.md'));assert.equal(wikiLink('Notes/Čtení.md'),'[[Notes/Čtení]]');
});
await it('resolved native links filter by current path while missing links stay visible',async()=>{
 const x=setup(); x.add('ToDo/Lists/New name.md',{type:'todo-list',title:'New name'}); x.add('ToDo/Tasks/test.md',{...data,lists:['[[ToDo/Lists/New name|Alias]]','[[Missing]]']});
 const task=(await x.store.snapshot()).tasks[0];assert.deepEqual(task.lists,['ToDo/Lists/New name.md','[[Missing]]']);
});

await it('shares concurrent snapshots and reads only changed files across 5000 notes',async()=>{
 const x=setup();let reads=0;const read=x.app.vault.read;
 x.app.vault.read=async file=>{reads++;return read(file);};
 for(let index=0;index<5000;index++)x.add('Notes/'+index+'.md',{});
 const task=x.add('Task.md',data);
 const [primary,secondary,sidebar]=await Promise.all([x.store.snapshot(),x.store.snapshot(),x.store.snapshot()]);
 assert.equal(primary,secondary);assert.equal(primary,sidebar);assert.equal(reads,1);
 x.text.set(task.path,x.text.get(task.path).replace('Test','Changed'));
 x.emit('modify',task);
 const [updated,copy]=await Promise.all([x.store.snapshot(),x.store.snapshot()]);
 assert.equal(updated,copy);assert.equal(updated.tasks[0].title,'Changed');assert.equal(reads,2);
 x.emit('resolved');await x.store.snapshot();assert.equal(reads,2);
 x.store.dispose();assert.ok([...x.listeners.values()].every(bucket=>bucket.size===0));
});
await it('refreshes a snapshot invalidated during a read and retries transient failures',async()=>{
 const x=setup();const file=x.add('ToDo/Task.md',data);const read=x.app.vault.read;
 let release;const hold=new Promise(resolve=>{release=resolve;});
 x.app.vault.read=async()=>{const stale=await read(file);await hold;return stale;};
 const first=x.store.snapshot();
 x.text.set(file.path,x.text.get(file.path).replace('Test','Changed'));
 x.app.vault.read=read;x.emit('modify',file);release();
 assert.equal((await first).tasks[0].title,'Changed');
 const oldPath=file.path;const source=x.text.get(oldPath);
 x.files.delete(oldPath);x.text.delete(oldPath);file.path='Moved.md';x.files.set(file.path,file);x.text.set(file.path,source);
 x.emit('rename',file,oldPath);
 assert.equal((await x.store.snapshot()).tasks[0].path,'Moved.md');
 x.app.vault.read=async()=>{throw Error('Transient read');};x.emit('modify',file);
 assert.equal((await x.store.snapshot()).tasks.length,0);
 x.app.vault.read=read;
 assert.equal((await x.store.snapshot()).tasks.length,1);
 x.files.delete(file.path);x.emit('delete',file);
 assert.equal((await x.store.snapshot()).tasks.length,0);
});
await it('resolves literal percentage characters in native wiki links and encoded Markdown links',async()=>{
 const x=setup();
 const list=x.add('Plans/100%.md',{type:'todo-list',title:'Percentage'});
 x.add('Task.md',{...data,lists:['[[Plans/100%]]','[Alias](Plans/100%25.md)']});
 assert.deepEqual((await x.store.snapshot()).tasks[0].lists,[list.path,list.path]);
 const plan=await x.store.prepareListRemoval({path:list.path,title:'Percentage'});
 assert.equal(plan.members.length,1);
});
await it('rejects a replaced List when an old action is invoked at the same path',async()=>{
 const x=setup();x.add('List.md',{type:'todo-list',id:'old',title:'Original'});
 const list=(await x.store.snapshot()).lists[0];
 x.add('List.md',{type:'todo-list',id:'new',title:'Replacement'});
 await assert.rejects(x.store.readList(list),/replaced/);
 await assert.rejects(x.store.prepareListRemoval(list),/replaced/);
 assert.equal(x.trash.size,0);
});
await it('checks the stored bytes if the write callback ran but the completion of the write failed',async()=>{
 const x=setup();x.add('List.md',{type:'todo-list',title:'List'});
 x.add('Task.md',{...data,lists:['[[List]]']});
 const plan=await x.store.prepareListRemoval({path:'List.md',title:'List'});
 const process=x.app.vault.process;
 let failed=false;
 x.app.vault.process=async(file,change)=>{
  const result=await process(file,change);
  if(file.path==='Task.md'&&!failed){failed=true;throw Error('Write acknowledgement failed');}
  return result;
 };
 await assert.rejects(x.store.removeList(plan),/rolled back/);
 assert.equal(x.text.get('Task.md'),plan.members[0].before);
 assert.equal(x.trash.size,0);
});
await it('finds Lists and tasks moved outside ToDo without reporting ordinary notes',async()=>{
 const x=setup();x.add('Projects/list.md',{type:'todo-list',title:'Moved'});x.add('Projects/task.md',data);x.add('Notes/ordinary.md',{title:'Note'});
 const result=await x.store.snapshot();assert.equal(result.lists[0].path,'Projects/list.md');assert.equal(result.tasks[0].path,'Projects/task.md');assert.equal(result.notes[0].path,'Notes/ordinary.md');assert.deepEqual(result.issues,[]);
});

await it('validates the selected List from file contents even when metadata is stale',async()=>{
 const x=setup(); x.add('Projects/list.md',{type:'todo-list',title:'Moved'}); x.app.metadataCache.getFileCache=()=>({frontmatter:{type:'old-type'}});
 await x.store.createTask({title:'New test',lists:['Projects/list.md'],related:[]});
 const task=[...x.files.values()].find(f=>f.path.startsWith('ToDo/Tasks/')); assert.ok(task); assert.match(x.text.get(task.path),/Projects\/list/);
});
await it('refuses a replaced List even if stale metadata still says List',async()=>{
 const x=setup(); x.add('Projects/list.md',{type:'other'}); x.app.metadataCache.getFileCache=()=>({frontmatter:{type:'todo-list'}});
 await assert.rejects(x.store.createTask({title:'New test',lists:['Projects/list.md'],related:[]}));
 assert.equal([...x.files.keys()].filter(p=>p.startsWith('ToDo/Tasks/')).length,0);
});

await it('edits one document atomically, preserves unknown metadata and native aliases',async()=>{
 const x=setup(); const f=x.add('ToDo/Tasks/test.md',{...data,lists:['[[Missing|alias]]'],related:['[[Unknown#heading]]']},'\nOriginal **body**\n');
 const task=(await x.store.snapshot()).tasks[0];const doc=await x.store.readDocument(task);
 await x.store.saveDocument(doc,{...doc.task,title:'Edited',body:'\nNew [[Welcome]]\n',due:'2026-12-01'});
 const saved=noteProperties(x.text.get(f.path));assert.equal(saved.title,'Edited');assert.deepEqual(saved.custom,{keep:true});assert.deepEqual(saved.lists,['[[Missing|alias]]']);assert.deepEqual(saved.related,['[[Unknown#heading]]']);assert.ok(x.text.get(f.path).endsWith('\nNew [[Welcome]]\n'));assert.equal(x.files.size,1);
});
await it('rejects concurrent body or metadata edits without overwriting either version',async()=>{
 const x=setup();const f=x.add('ToDo/Tasks/test.md',data);const doc=await x.store.readDocument((await x.store.snapshot()).tasks[0]);
 const external=x.text.get(f.path)+'External edit';x.text.set(f.path,external);
 await assert.rejects(x.store.saveDocument(doc,{...doc.task,title:'Draft',body:'My draft'}),/changed outside/);assert.equal(x.text.get(f.path),external);
});

await it('preserves real YAML comments, quoted values, nested metadata and body-only headers', async()=>{
 const x=setup();const f=x.add('ToDo/Tasks/yaml.md',data);
 const source='---\r\ntype: todo-task\r\nid: one\r\ntitle: "Quoted: title" # title comment\r\nstatus: open\r\ncustom: # keep my metadata\r\n  nested: [true, 42, "yes"]\r\n  text: |\r\n    two lines\r\n    remain here\r\nlists: []\r\nrelated: []\r\n---\r\n\r\nOriginal [[Welcome]]\r\n';x.text.set(f.path,source);
 let doc=await x.store.readDocument((await x.store.snapshot()).tasks[0]);await x.store.saveDocument(doc,{...doc.task,body:'Changed body'});
 assert.equal(x.text.get(f.path),source.slice(0,source.indexOf('\r\n\r\nOriginal')+2)+'Changed body');
 doc=await x.store.readDocument((await x.store.snapshot()).tasks[0]);await x.store.saveDocument(doc,{...doc.task,title:'Edited',body:doc.body,due:'2026-12-01'});
 const saved=x.text.get(f.path);assert.match(saved,/# keep my metadata/);assert.match(saved,/# title comment/);assert.deepEqual(noteProperties(saved).custom,noteProperties(source).custom);assert.equal(noteProperties(saved).due,'2026-12-01');
});

await it('preserves distinct aliases to the same List and rejects deleted or replaced documents',async()=>{
 const x=setup(); x.add('List.md',{type:'todo-list',title:'List'}); const f=x.add('Task.md',{...data,lists:['[[List|first]]','[[List|second]]']});
 const doc=await x.store.readDocument((await x.store.snapshot()).tasks[0]);
 await x.store.saveDocument(doc,{...doc.task,title:'Edited',body:doc.body});assert.deepEqual(noteProperties(x.text.get(f.path)).lists,['[[List|first]]','[[List|second]]']);
 const fresh=await x.store.readDocument((await x.store.snapshot()).tasks[0]); x.files.delete(f.path);await assert.rejects(x.store.saveDocument(fresh,{...fresh.task,body:'Draft'}));
 x.add(f.path,{...data,id:'replacement'});const replaced=x.text.get(f.path);await assert.rejects(x.store.saveDocument(fresh,{...fresh.task,body:'Draft'}));assert.equal(x.text.get(f.path),replaced);
});

await it('refuses edits to YAML anchors that could silently change unknown aliases',async()=>{
 const x=setup();const f=x.add('Task.md',data);const source='---\ntype: todo-task\nid: one\ntitle: &name Original\nstatus: open\ncustom: *name\nlists: []\nrelated: []\n---\nBody';x.text.set(f.path,source);
 const doc=await x.store.readDocument((await x.store.snapshot()).tasks[0]);await assert.rejects(x.store.saveDocument(doc,{...doc.task,title:'Changed',body:doc.body}),/Anchored/);assert.equal(x.text.get(f.path),source);
});

await it('rejects invalid dates and new missing targets before changing the existing task',async()=>{
 const x=setup();const f=x.add('Task.md',data);const doc=await x.store.readDocument((await x.store.snapshot()).tasks[0]);const before=x.text.get(f.path);
 await assert.rejects(x.store.saveDocument(doc,{...doc.task,body:doc.body,due:'2026-02-30'}));
 await assert.rejects(x.store.saveDocument(doc,{...doc.task,body:doc.body,lists:['missing.md']}));
 assert.equal(x.text.get(f.path),before);
});

await it('List edit and archive preserve source body, identity, unknown YAML and all memberships', async()=>{
 const x=setup();const list=x.add('Lists/School.md',{type:'todo-list',id:'school',title:'School',custom:{color:'blue'}},'List **description**');
 const task=x.add('Task.md',{...data,lists:['[[Lists/School|alias]]']});
 const rename=x.app.fileManager.renameFile;
 x.app.fileManager.renameFile=async (file,path)=>{
  assert.equal(file,list);
  await rename(file,path);
  x.text.set(task.path,x.text.get(task.path).replace('[[Lists/School|alias]]','[[Lists/Studies|alias]]'));
  x.emit('modify',task);
 };
 let doc=await x.store.readList({path:list.path,title:'School'});
 await x.store.saveList(doc,{title:'Studies',body:doc.body,archived:true});
 assert.equal(list.path,'Lists/Studies.md');assert.equal(x.files.get(list.path),list);
 assert.deepEqual(noteProperties(x.text.get(task.path)).lists,['[[Lists/Studies|alias]]']);
 const savedList=noteProperties(x.text.get(list.path));
 assert.equal(savedList.id,'school');assert.deepEqual(savedList.custom,{color:'blue'});
 assert.deepEqual((await x.store.snapshot()).tasks[0].lists,[list.path]);
 assert.equal((await x.store.snapshot()).lists[0].archived,true);
 doc=await x.store.readList({path:list.path,title:'Studies'});await x.store.saveList(doc,{title:'Studies',body:doc.body,archived:false});
 assert.equal((await x.store.snapshot()).lists[0].archived,false);
 const external=x.text.get(list.path)+'External';x.text.set(list.path,external);await assert.rejects(x.store.saveList(doc,{title:'Lost',body:'Draft',archived:false}),/changed outside/);assert.equal(x.text.get(list.path),external);
});
await it('List removal unlinks only matching memberships, retains other Lists/body and saves recovery before trash', async()=>{
 const x=setup();const list=x.add('List.md',{type:'todo-list',title:'List'});x.add('Other.md',{type:'todo-list',title:'Other'});
 x.add('Task.md',{...data,lists:['[[List|first]]','[[Other|keep]]','[[List|second]]'],related:['[[Welcome]]']},'Exact body');
 const plan=await x.store.prepareListRemoval({path:list.path,title:'List'});assert.equal(plan.members.length,1);assert.deepEqual(plan.blockers,[]);
 const recovery=await x.store.removeList(plan);assert.ok(x.trash.has(list.path));assert.equal(x.files.has('Task.md'),true);assert.deepEqual(noteProperties(x.text.get('Task.md')).lists,['[[Other|keep]]']);assert.ok(x.text.get('Task.md').endsWith('Exact body'));
 assert.match(x.text.get(recovery),/first/);assert.equal((await x.store.snapshot()).notes.some(note=>note.path===recovery),false);
});
await it('List removal refuses ordinary, body, related and Markdown/reference backlinks rather than breaking them', async()=>{
 for(const body of ['[[List|alias]]','[List](List.md)','[ref]: <List.md>']){
  const x=setup();x.add('List.md',{type:'todo-list',title:'List'});x.add('Note.md',{custom:true},body);
  const plan=await x.store.prepareListRemoval({path:'List.md',title:'List'});assert.ok(plan.blockers.includes('Note.md'));await assert.rejects(x.store.removeList(plan),/Other links/);assert.equal(x.trash.size,0);
 }
 const x=setup();x.add('List.md',{type:'todo-list',title:'List'});x.add('Task.md',{...data,lists:['[[List]]'],related:['[[List]]']});const plan=await x.store.prepareListRemoval({path:'List.md',title:'List'});assert.ok(plan.blockers.includes('Task.md'));
});
await it('List removal stale plans and backup failure never start membership edits', async()=>{
 const x=setup();x.add('List.md',{type:'todo-list',title:'List'});x.add('Task.md',{...data,lists:['[[List]]']});const plan=await x.store.prepareListRemoval({path:'List.md',title:'List'});const before=x.text.get('Task.md');
 x.text.set('Task.md',before+'Concurrent');await assert.rejects(x.store.removeList(plan),/changed/);assert.equal(x.trash.size,0);
 x.text.set('Task.md',before);x.app.vault.create=async()=>{throw Error('Disk full');};await assert.rejects(x.store.removeList(plan),/Disk full/);assert.equal(x.text.get('Task.md'),before);
});
await it('List removal rolls back preceding writes when a later write or trash fails', async()=>{
 for(const failure of ['task','trash']){
  const x=setup();x.add('List.md',{type:'todo-list',title:'List'});x.add('A.md',{...data,lists:['[[List]]']});x.add('B.md',{...data,id:'two',lists:['[[List]]']});
  const plan=await x.store.prepareListRemoval({path:'List.md',title:'List'});const process=x.app.vault.process;
  if(failure==='task')x.app.vault.process=async(f,fn)=>{if(f.path==='B.md')throw Error('Write failed');return process(f,fn);};else x.app.vault.trash=async()=>{throw Error('Trash failed');};
  await assert.rejects(x.store.removeList(plan),/rolled back/);assert.equal(x.files.has('List.md'),true);for(const member of plan.members)assert.equal(x.text.get(member.path),member.before);
 }
});
await it('List recovery never overwrites a concurrent edit and preserves a durable original', async()=>{
 const x=setup();x.add('List.md',{type:'todo-list',title:'List'});x.add('A.md',{...data,lists:['[[List]]']});x.add('B.md',{...data,id:'two',lists:['[[List]]']});
 const plan=await x.store.prepareListRemoval({path:'List.md',title:'List'});const process=x.app.vault.process;
 x.app.vault.process=async(f,fn)=>{if(f.path==='B.md'){x.text.set('A.md',x.text.get('A.md')+'External');throw Error('Write failed');}return process(f,fn);};
 await assert.rejects(x.store.removeList(plan),/could not overwrite newer data.*A.md.*Recovery copy/);assert.ok(x.text.get('A.md').endsWith('External'));assert.ok([...x.text.values()].some(text=>text.includes('List removal recovery')&&text.includes('[[List]]')));assert.equal(x.files.has('List.md'),true);
});
await it('new concurrent memberships prevent List trash and do not get silently detached',async()=>{
 const x=setup();x.add('List.md',{type:'todo-list',title:'List'});x.add('A.md',{...data,lists:['[[List]]']});const plan=await x.store.prepareListRemoval({path:'List.md',title:'List'});const process=x.app.vault.process;let added=false;
 x.app.vault.process=async(f,fn)=>{const result=await process(f,fn);if(f.path==='A.md'&&!added){added=true;x.add('New.md',{...data,id:'new',lists:['[[List]]']});}return result;};
 await assert.rejects(x.store.removeList(plan),/New links/);assert.equal(x.trash.size,0);assert.deepEqual(noteProperties(x.text.get('A.md')).lists,['[[List]]']);assert.deepEqual(noteProperties(x.text.get('New.md')).lists,['[[List]]']);
});
await it('task trash guards stale source and keeps the original Markdown recoverable',async()=>{
 const x=setup();x.add('Task.md',data,'Exact body');const doc=await x.store.readDocument((await x.store.snapshot()).tasks[0]);x.text.set('Task.md',doc.source+'External');await assert.rejects(x.store.trashTask(doc),/changed/);assert.equal(x.trash.size,0);
 x.text.set('Task.md',doc.source);await x.store.trashTask(doc);assert.equal(x.trash.get('Task.md'),doc.source);assert.equal(x.files.has('Task.md'),false);
});
await it('completion preserves real YAML comments, CRLF, unknown fields and rejects anchored status',async()=>{
 const x=setup();x.add('Task.md',data);const source='---\r\ntype: todo-task\r\nid: one\r\ntitle: Test\r\nstatus: open # status comment\r\ncustom: ["quoted", 42] # keep\r\n---\r\nBody **kept**\r\n';x.text.set('Task.md',source);const task=(await x.store.snapshot()).tasks[0];await x.store.setCompleted(task,true);await x.store.setCompleted({...task,status:'done'},false);assert.match(x.text.get('Task.md'),/# status comment/);assert.match(x.text.get('Task.md'),/# keep/);assert.ok(x.text.get('Task.md').endsWith('Body **kept**\r\n'));
 const anchored=source.replace('status: open # status comment','status: &state open\r\nforeign: *state');x.text.set('Task.md',anchored);await assert.rejects(x.store.setCompleted(task,true),/Anchored/);assert.equal(x.text.get('Task.md'),anchored);
});

await it('archived Lists cannot receive new memberships but existing links remain editable',async()=>{
 const x=setup();x.add('Archived.md',{type:'todo-list',title:'Archived',archived:true});x.add('Task.md',{...data,lists:['[[Archived|kept]]']});
 await assert.rejects(x.store.createTask({title:'New',lists:['Archived.md'],related:[]}),/archived/);
 const doc=await x.store.readDocument((await x.store.snapshot()).tasks[0]);await x.store.saveDocument(doc,{...doc.task,title:'Keep current membership',body:doc.body});assert.deepEqual(noteProperties(x.text.get('Task.md')).lists,['[[Archived|kept]]']);
});
await it('List removal is independent of file enumeration order and refuses moved or replaced Lists',async()=>{
 const x=setup();x.add('List.md',{type:'todo-list',title:'List'});x.add('A.md',{...data,lists:['[[List]]']});x.add('B.md',{...data,id:'b',lists:['[[List]]']});const plan=await x.store.prepareListRemoval({path:'List.md',title:'List'});x.app.vault.getMarkdownFiles=()=>[...x.files.values()].reverse();await x.store.removeList(plan);assert.equal(x.files.has('List.md'),false);
 const y=setup();y.add('List.md',{type:'todo-list',id:'original',title:'List'});const stale=await y.store.prepareListRemoval({path:'List.md',title:'List'});y.add('List.md',{type:'todo-list',id:'replacement',title:'List'});await assert.rejects(y.store.removeList(stale),/changed|replaced/);assert.equal(y.trash.size,0);
 y.files.delete('List.md');await assert.rejects(y.store.removeList(stale),/no longer exists/);
});
await it('List trash failure after move never recreates broken task memberships',async()=>{
 const x=setup();x.add('List.md',{type:'todo-list',title:'List'});x.add('Task.md',{...data,lists:['[[List]]']});const plan=await x.store.prepareListRemoval({path:'List.md',title:'List'});const trash=x.app.vault.trash;x.app.vault.trash=async(...args)=>{await trash(...args);throw Error('Post-trash failure');};await assert.rejects(x.store.removeList(plan),/already absent.*Recovery copy/);assert.deepEqual(noteProperties(x.text.get('Task.md')).lists,[]);assert.ok(x.trash.has('List.md'));
});
await it('bare related paths and non-generated recovery notes still prevent broken List links',async()=>{
 const x=setup();x.add('List.md',{type:'todo-list',title:'List'});x.add('Task.md',{...data,related:['List.md']});x.app.metadataCache.getFirstLinkpathDest=p=>x.files.get(p)||x.files.get(p+'.md');let plan=await x.store.prepareListRemoval({path:'List.md',title:'List'});assert.ok(plan.blockers.includes('Task.md'));
 x.files.delete('Task.md');x.add('Not a generated backup.md',{type:'todo-recovery'},'[[List]]');plan=await x.store.prepareListRemoval({path:'List.md',title:'List'});assert.ok(plan.blockers.includes('Not a generated backup.md'));
});

await it('interrupted List operations stay visible after reload and block repeating the same removal',async()=>{
 const x=setup();x.add('List.md',{type:'todo-list',title:'List'});x.add('ToDo/Recovery/List-removal-pending.md',{type:'todo-recovery',state:'pending',target:'List.md'},'Original backup');
 assert.equal((await x.store.snapshot()).recoveries.length,1);const plan=await x.store.prepareListRemoval({path:'List.md',title:'List'});assert.ok(plan.blockers.some(path=>path.includes('unfinished recovery')));await assert.rejects(x.store.removeList(plan));assert.equal(x.trash.size,0);
});
await it('completed and rolled-back recovery records do not raise an unfinished-operation warning',async()=>{
 const x=setup();x.add('List.md',{type:'todo-list',title:'List'});x.add('Task.md',{...data,lists:['[[List]]']});const recovery=await x.store.removeList(await x.store.prepareListRemoval({path:'List.md',title:'List'}));assert.equal(noteProperties(x.text.get(recovery)).state,'complete');assert.deepEqual((await x.store.snapshot()).recoveries,[]);
});

await it('Important changes only its field and keeps comments, CRLF, aliases, body and identity', async()=>{
 const x=setup(); const f=x.add('Task.md',data);
 const source='---\r\ntype: todo-task\r\nid: one\r\ntitle: Test\r\nstatus: open # status comment\r\ndue: 2026-11-08\r\nlists: ["[[Missing|alias]]"]\r\nrelated: ["[[Welcome#heading]]"]\r\ncustom: # keep\r\n  nested: [true, 42]\r\n---\r\n\r\nBody **with** [[Welcome]]\r\n';
 x.text.set(f.path,source);let doc=await x.store.readDocument((await x.store.snapshot()).tasks[0]);
 await x.store.saveDocument(doc,{...doc.task,body:doc.body,important:true});let saved=x.text.get(f.path);
 assert.equal(x.files.size,1);assert.deepEqual(noteProperties(saved),{...noteProperties(source),important:true});assert.equal(saved.slice(saved.indexOf('\r\n---\r\n')+7),doc.body);assert.match(saved,/# status comment/);assert.match(saved,/# keep/);
 await x.store.setCompleted((await x.store.snapshot()).tasks[0],true);await x.store.setCompleted((await x.store.snapshot()).tasks[0],false);
 doc=await x.store.readDocument((await x.store.snapshot()).tasks[0]);assert.equal(doc.task.important,true);
 await x.store.saveDocument(doc,{title:doc.task.title,body:doc.body,due:doc.task.due,lists:doc.task.lists,related:doc.task.related});assert.equal(noteProperties(x.text.get(f.path)).important,true,'Legacy edit does not erase Important');
 doc=await x.store.readDocument((await x.store.snapshot()).tasks[0]);await x.store.saveDocument(doc,{...doc.task,body:doc.body,important:false});assert.equal(noteProperties(x.text.get(f.path)).important,false);
});
await it('Important protects stale sources, anchored foreign aliases and invalid writes', async()=>{
 const x=setup();const f=x.add('Task.md',{...data,important:true});let doc=await x.store.readDocument((await x.store.snapshot()).tasks[0]);
 x.text.set(f.path,x.text.get(f.path)+'External');const external=x.text.get(f.path);await assert.rejects(x.store.saveDocument(doc,{...doc.task,body:doc.body,important:false}),/changed outside/);assert.equal(x.text.get(f.path),external);
 x.text.set(f.path,'---\ntype: todo-task\nid: one\ntitle: Test\nstatus: open\nimportant: &flag true\ncustom: *flag\n---\nBody');doc=await x.store.readDocument((await x.store.snapshot()).tasks[0]);const before=x.text.get(f.path);
 await assert.rejects(x.store.saveDocument(doc,{...doc.task,body:doc.body,important:false}),/Anchored/);assert.equal(x.text.get(f.path),before);
 await assert.rejects(x.store.saveDocument(doc,{...doc.task,body:doc.body,important:'yes'}),/Important/);assert.equal(x.text.get(f.path),before);
 await assert.rejects(x.store.createTask({title:'Bad',lists:[],related:[],important:1}),/Important/);assert.equal(x.files.size,1);
});
await it('creates an Important task without duplicating notes or adding synthetic Lists',async()=>{
 const x=setup();await x.store.createTask({title:'Starred',important:true,due:'2027-01-01',lists:[],related:[]});const snapshot=await x.store.snapshot();assert.equal(snapshot.tasks.length,1);assert.equal(snapshot.tasks[0].important,true);assert.deepEqual(snapshot.tasks[0].lists,[]);assert.equal(snapshot.lists.length,0);
});

await it('versioned save returns its exact committed source even if a later external write already arrived',async()=>{
 const x=setup();const f=x.add('Task.md',data);const doc=await x.store.readDocument((await x.store.snapshot()).tasks[0]);const process=x.app.vault.process;let committed;
 x.app.vault.process=async(file,change)=>{committed=await process(file,change);x.text.set(file.path,committed+'External later');return committed;};
 const saved=await x.store.saveDocument(doc,{...doc.task,body:'Saved body'});assert.equal(saved.source,committed);assert.equal(saved.body,'Saved body');assert.notEqual(saved.source,x.text.get(f.path));
 await assert.rejects(x.store.saveDocument(saved,{...saved.task,body:'Next local edit'}),/changed outside/);assert.equal(x.text.get(f.path),committed+'External later');
});

await it('acknowledgements need no fallible metadata lookup after the file was committed',async()=>{
 const x=setup();x.add('Task.md',{...data,lists:['[[Missing|alias]]']});const doc=await x.store.readDocument((await x.store.snapshot()).tasks[0]);const process=x.app.vault.process;let committed=false;const resolve=x.app.metadataCache.getFirstLinkpathDest;x.app.metadataCache.getFirstLinkpathDest=(...args)=>{if(committed)throw Error('cache unavailable');return resolve(...args);};x.app.vault.process=async(file,change)=>{const source=await process(file,change);committed=true;return source;};
 const saved=await x.store.saveDocument(doc,{...doc.task,body:'Committed once',due:''});assert.equal(saved.body,'Committed once');assert.equal(saved.task.due,undefined);assert.equal(saved.source,x.text.get('Task.md'));
});

await it('completes repeated occurrences once in the same note, with guarded Undo', async () => {
 const x=setup();const file=x.add('Task.md',{...data,due:'2024-02-29',todoRepeat:{cadence:'yearly',anchor:'2024-02-29',interval:1}},'Body remains.');
 const original=(await x.store.snapshot()).tasks[0];
 const [first,duplicate]=await Promise.allSettled([x.store.setCompleted(original,true),x.store.setCompleted(original,true)]);
 assert.equal(first.status,'fulfilled');assert.equal(duplicate.status,'rejected');
 const persisted=first.value;
 const stored=noteProperties(x.text.get(file.path));
 assert.equal(stored.status,'open');assert.equal(stored.id,original.id);assert.equal(x.files.size,1);
 assert.equal(stored.todoOccurrences.length,1);assert.equal(stored.todoOccurrences[0].plannedFor,'2024-02-29');
 assert.equal(stored.todoOccurrences[0].nextDue,stored.due);assert.deepEqual(stored.custom,data.custom);
 assert.ok(x.text.get(file.path).endsWith('Body remains.'));
 const undone=await x.store.undoOccurrence(persisted);
 assert.equal(undone.task.due,'2024-02-29');assert.equal(undone.task.occurrences,undefined);
 const again=await x.store.setCompleted(undone.task,true);
 x.text.set(file.path,x.text.get(file.path)+' External body change.');
 await assert.rejects(x.store.undoOccurrence(again),/changed after completion/);
 assert.ok(x.text.get(file.path).endsWith(' External body change.'));
});

await it('restores a fresh recurring completion after reload without overwriting later unrelated Markdown edits', async () => {
 const x = setup();
 const originalDue = '2030-11-20';
 const file = x.add('Persisted series.md', {...data, status:'in-progress', due:originalDue, todoPlanned:'2030-11-19',
  todoRepeat:{cadence:'daily',anchor:originalDue,interval:1}});
 const original = (await x.store.snapshot()).tasks[0];
 const completed = await x.store.setTaskStatus(original,'done');
 assert.ok(restorableOccurrence(completed.task));
 const external = x.text.get(file.path) + 'Later body text.';
 x.text.set(file.path,external);
 const reopened = new ObsidianTaskStore(x.app,false);
 const [fresh] = (await reopened.snapshot()).tasks;
 assert.ok(restorableOccurrence(fresh));
 const restored = await undoLastCompletion(reopened,fresh);
 assert.equal(restored.task.due,originalDue);
 assert.equal(restored.task.todoPlanned,'2030-11-19');
 assert.equal(restored.task.status,'in-progress');
 assert.equal(restored.task.occurrences,undefined);
 assert.ok(restored.body.endsWith('Later body text.'));
 assert.deepEqual(noteProperties(restored.source).custom,data.custom);
 reopened.dispose();
});

await it('completes grouped tasks without a receipt and keeps distinct ways to restore them', async () => {
 const x = setup();
 const due = '2030-11-21';
 x.add('Single.md', {...data, id:'one', title:'Single', status:'open'});
 x.add('Series.md', {...data, id:'series', title:'Series', status:'in-progress', todoPlanned:due,
  due, todoRepeat:{cadence:'daily', anchor:due, interval:1}});
 const {tasks} = await x.store.snapshot();
 const accepted = [];
 const result = await bulkTasks(x.store, {prepareTask:async()=>true, acceptTask:doc=>accepted.push(doc.task)}, tasks, 'done');
 assert.equal(result.changed, 2);
 assert.equal(result.receipt, undefined);
 assert.deepEqual(result.failures, []);
 const single = accepted.find(task=>task.id==='one');
 const series = accepted.find(task=>task.id==='series');
 assert.equal(single.status, 'done');
 assert.equal(series.due, '2030-11-22');
 assert.equal(series.occurrences.length, 1);
 await x.store.setTaskStatus(single, 'open');
 const restored = await undoLastCompletion(x.store, series);
 assert.equal(restored.task.due, due);
 assert.equal(restored.task.status, 'in-progress');
 assert.equal(restored.task.todoPlanned, due);
 assert.equal(restored.task.occurrences, undefined);
});

await it('rejects late Undo if a write races it after re-reading the task', async () => {
 const x = setup();
 const file = x.add('Late Undo raced.md', {...data, due:'2030-11-21',
  todoRepeat:{cadence:'daily',anchor:'2030-11-21',interval:1}});
 const [first] = (await x.store.snapshot()).tasks;
 const completed = await x.store.setTaskStatus(first,'done');
 const process = x.app.vault.process;
 const external = completed.source + 'Edited after Undo started.';
 x.app.vault.process = async (target,update) => {
  x.text.set(target.path,external);
  return process(target,update);
 };
 await assert.rejects(undoLastCompletion(x.store,completed.task),/changed after completion/);
 assert.equal(x.text.get(file.path),external);
});

await it('does not expose late undo for old history or a completion with a later scheduling change', async () => {
 const x = setup();
 const file = x.add('Series to replan.md', {...data, due:'2030-11-21',
  todoRepeat:{cadence:'daily',anchor:'2030-11-21',interval:1},
  todoOccurrences:[{plannedFor:'2030-11-20',nextDue:'2030-11-21',completedAt:'2030-11-20T08:00:00Z'}]});
 const [legacy] = (await x.store.snapshot()).tasks;
 assert.equal(restorableOccurrence(legacy),undefined);
 const completed = await x.store.setTaskStatus(legacy,'done');
 const newerPlan = await x.store.saveDocument(completed,{...completed.task,body:completed.body,todoPlanned:'2030-11-23'});
 assert.equal(restorableOccurrence(newerPlan.task),undefined);
 await assert.rejects(undoLastCompletion(x.store,completed.task),/schedule changed/);
 assert.equal(x.text.get(file.path),newerPlan.source);
});

await it('persists optional appearance without altering a List identity, body or unrelated fields', async () => {
 const x=setup();const list=x.add('ToDo/Lists/Test.md',{type:'todo-list',id:'keep',title:'Test',custom:[1,2]},'Base content.');
 const ref=(await x.store.snapshot()).lists[0];const doc=await x.store.readList(ref);
 await x.store.saveList(doc,{title:ref.title,body:doc.body,archived:false,appearance:{color:'blue',icon:'briefcase'}});
 const after=await x.store.readList(ref);
 assert.equal(after.list.color,'blue');assert.equal(after.list.icon,'briefcase');
 assert.equal(after.list.id,'keep');assert.equal(after.body,doc.body);
 assert.deepEqual(noteProperties(x.text.get(list.path)).custom,[1,2]);
 await x.store.saveList(after,{title:ref.title,body:after.body,archived:false,appearance:{}});
 assert.equal((await x.store.readList(ref)).list.color,undefined);
});

await it('moves a task through Board statuses without changing its date, identity, memberships or body',async()=>{
 const x=setup(); const file=x.add('Board.md',{...data,due:'2030-02-12',lists:['[[List]]']},'Board body.');
 const todo=(await x.store.snapshot()).tasks[0];
 const progress=await x.store.setTaskStatus(todo,'in-progress');
 assert.equal(progress.task.status,'in-progress'); assert.equal(progress.task.due,todo.due);
 assert.deepEqual(progress.task.lists,todo.lists); assert.equal(progress.task.id,todo.id);
 assert.equal(progress.body,'Board body.');
 assert.deepEqual(noteProperties(x.text.get(file.path)).custom,data.custom);
 await assert.rejects(x.store.setTaskStatus(todo,'done'),/task status changed/i);
 const done=await x.store.setTaskStatus(progress.task,'done');
 assert.equal(done.task.status,'done'); assert.equal(done.task.due,todo.due);
 const restored=await x.store.setTaskStatus(done.task,'open');
 assert.equal(restored.task.status,'open'); assert.equal(noteProperties(restored.source).completedAt,undefined);
});
await it('completing a recurring in-progress card starts the next occurrence in To do; Undo restores progress',async()=>{
 const x=setup();
 x.add('Series.md',{...data,status:'in-progress',due:'2026-11-18',todoRepeat:{cadence:'daily',anchor:'2026-11-18',interval:1}});
 const active=(await x.store.snapshot()).tasks[0];
 const completed=await x.store.setTaskStatus(active,'done');
 assert.equal(completed.task.status,'open');
 assert.ok(completed.task.due>active.due);
 assert.equal(completed.task.occurrences[0].previousStatus,'in-progress');
 const undo=await x.store.undoOccurrence(completed);
 assert.equal(undo.task.status,'in-progress'); assert.equal(undo.task.due,active.due);
});
await it('writes supported List color and the chosen icon in the create operation',async()=>{
 const x=setup();
 await x.store.createList('New styled list',{ color:'purple',icon:'sparkles' });
 const result=await x.store.snapshot();
 assert.equal(result.lists.length,1);
 assert.equal(result.lists[0].color,'purple');
 assert.equal(result.lists[0].icon,'sparkles');
});

await it('recovers an exact task write acknowledged with an error, without retrying the mutation', async () => {
 const x = setup();
 const file = x.add('Task.md', { ...data, due: '2026-11-20', todoRepeat: { cadence: 'daily', interval: 1, anchor: '2026-11-20' } });
 const initial = await x.store.readDocument((await x.store.snapshot()).tasks[0]);
 const process = x.app.vault.process;
 let writes = 0;
 x.app.vault.process = async (target, update) => {
  writes++;
  await process(target, update);
  throw Error('Lost acknowledgement');
 };
 const saved = await x.store.saveDocument(initial, { ...initial.task, body: 'Confirmed bytes' });
 assert.equal(saved.body, 'Confirmed bytes');
 assert.equal(saved.source, x.text.get(file.path));
 const completed = await x.store.setTaskStatus(saved.task, 'done');
 assert.equal(completed.task.occurrences.length, 1);
 const undone = await x.store.undoOccurrence(completed);
 assert.equal(undone.task.due, initial.task.due);
 assert.equal(undone.source, x.text.get(file.path));
 assert.equal(writes, 3);
});

await it('keeps a task write failure when exact written bytes cannot be verified', async () => {
 const x = setup();
 const file = x.add('Task.md', data);
 const initial = await x.store.readDocument((await x.store.snapshot()).tasks[0]);
 x.app.vault.process = async (target, update) => {
  update(x.text.get(target.path));
  throw Error('Primary write failed');
 };
 await assert.rejects(x.store.saveDocument(initial, { ...initial.task, body: 'Uncommitted' }), /Primary write failed/);
 assert.equal(x.text.get(file.path), initial.source);
 const external = initial.source + 'A later write';
 x.app.vault.process = async (target, update) => {
  update(x.text.get(target.path));
  x.text.set(target.path, external);
  throw Error('Lost acknowledgement');
 };
 await assert.rejects(x.store.saveDocument(initial, { ...initial.task, body: 'Unknown outcome' }), /Lost acknowledgement/);
 assert.equal(x.text.get(file.path), external);
});

void it('preserves retired time and reminder properties when editing, completing and undoing a recurring task', async () => {
 const x=setup();
 const planned='2030-11-22';
 const legacy={
  todoTime:'09:00',todoTimeZone:'Europe/Prague',todoReminderOffset:30,
  todoReminderAt:'2030-11-22T07:30:00.000Z',todoReminderLocal:'2030-11-22T08:30:00',
  todoReminderZone:'Europe/Prague',todoReminderBasis:'2030-11-22T07:30:00.000Z',
 };
 x.add('ToDo/Tasks/legacy-reminder.md',{...data,due:planned,...legacy,todoRepeat:{cadence:'daily',interval:1,anchor:planned}});
 const [task]=(await x.store.snapshot()).tasks;
 const initial=await x.store.readDocument(task);
 const moved=await x.store.saveDocument(initial,{...task,body:'Keep [[this]]',due:'2030-11-23'});
 const next=await x.store.setTaskStatus(moved.task,'done');
 const restored=await x.store.undoOccurrence(next);
 assert.equal(next.task.due,'2030-11-24');
 assert.equal(restored.task.due,'2030-11-23');
 for (const document of [moved,next,restored]) {
  const properties=noteProperties(document.source);
  for (const [key,value] of Object.entries(legacy)) assert.equal(properties[key],value,key);
  assert.equal(document.body,'Keep [[this]]');
 }
});

void it('does not write retired fields when creating a task', async () => {
 const x=setup();
 const path=await x.store.createTask({title:'Task',lists:[],related:[],due:'2030-11-22'});
 const properties=noteProperties(x.text.get(path));
 assert.equal(properties.due,'2030-11-22');
 assert.ok(!Object.keys(properties).some(key=>/^todo(?:Time|Reminder)/.test(key)));
});


await it('filters embedded and normal note views by resolved links, preserving aliases in the source', async () => {
 const x=setup();
 const note=x.add('Projects/Origin.md',{});
 const path=await x.store.createTask({title:'Linked task',lists:[],related:[note.path]});
 const snapshot=await x.store.snapshot();
 const [task]=selectTasks(snapshot.tasks,'note:'+note.path);
 assert.equal(task.path,path);
 assert.deepEqual(task.related,[note.path]);
 assert.deepEqual(noteProperties(x.text.get(path)).related,['[[Projects/Origin]]']);
 assert.deepEqual((await x.store.readDocument(task)).task.related,[note.path]);
});

await it('embedded completion waits for open drafts and rejects conflicts without modifying the note', async () => {
 const x=setup();const file=x.add('Task.md',{...data,status:'in-progress'});
 const [task]=(await x.store.snapshot()).tasks;
 const original=x.text.get(file.path);
 const views=(prepareTask,acceptTask=()=>{})=>()=>[{prepareTask,acceptTask}];
 await assert.rejects(completeNoteTask(x.store,task,views(async()=>false)),/pending task edit/);
 assert.equal(x.text.get(file.path),original);
 const accepted=[];
 await completeNoteTask(x.store,task,views(async current=>{
  const document=await x.store.readDocument(current);
  if (current.status==='in-progress') await x.store.saveDocument(document,{...current,title:'Saved before completion',body:document.body});
  return true;
 },document=>accepted.push(document.task.status)));
 assert.equal((await x.store.snapshot()).tasks[0].title,'Saved before completion');
 assert.deepEqual(accepted,['done']);
 const [done]=await x.store.snapshot().then(result=>result.tasks);
 await x.store.setTaskStatus(done,'open');
 assert.equal(noteProperties(x.text.get(file.path)).status,'open');
 assert.equal((await x.store.snapshot()).tasks[0].title,'Saved before completion');
});

await it('creates a board task with its initial active status in the original file', async () => {
 const x = setup();
 const task = {title:'Board item', lists:[], related:[]};
 const path = await x.store.createTask({...task, status:'in-progress'});
 const properties = noteProperties(x.text.get(path));
 assert.equal(properties.status, 'in-progress');
 assert.equal(properties.completedAt, undefined);
 assert.equal((await x.store.snapshot()).tasks[0].status, 'in-progress');
 await assert.rejects(x.store.createTask({...task, status:'done'}), /active status/);
 assert.equal(x.files.size, 1);
});

await it('rejects a stale completion from a different pane', async () => {
 const x = setup();
 x.add('Task.md', {...data, status:'open'});
 const [task] = (await x.store.snapshot()).tasks;
 await completeNoteTask(x.store, task, () => []);
 await assert.rejects(completeNoteTask(x.store, task, () => []), /status changed/i);
 const [done] = (await x.store.snapshot()).tasks;
 await x.store.setTaskStatus(done, 'in-progress');
 assert.equal((await x.store.snapshot()).tasks[0].status, 'in-progress');
});

await it('protects a second embedded occurrence from stale completion and restores history on undo', async () => {
 const x=setup();
 const day='2030-11-21';
 const file=x.add('Task.md',{...data,status:'in-progress',due:day,todoRepeat:{cadence:'daily',interval:1,anchor:day}});
 const [task]=(await x.store.snapshot()).tasks;
 const results=await Promise.allSettled([completeNoteTask(x.store,task,()=>[]),completeNoteTask(x.store,task,()=>[])]);
 assert.equal(results.filter(result=>result.status==='fulfilled').length,1);
 assert.equal(noteProperties(x.text.get(file.path)).due,'2030-11-22');
 assert.equal(noteProperties(x.text.get(file.path)).todoOccurrences.length,1);
 const [completed]=(await x.store.snapshot()).tasks;
 await undoLastCompletion(x.store, completed);
 const restored=noteProperties(x.text.get(file.path));
 assert.equal(restored.due,day);
 assert.equal(restored.status,'in-progress');
 assert.equal(restored.todoOccurrences,undefined);
});

await it('re-reads an incomplete external file when Obsidian has indexed its metadata', async () => {
 const x = setup();
 const file = x.add('ToDo/Tasks/External.md', data);
 const complete = x.text.get(file.path);
 x.text.set(file.path, '');
 assert.equal((await x.store.snapshot()).tasks.length, 0);
 x.text.set(file.path, complete);
 x.emit('changed', file);
 const snapshot = await x.store.snapshot();
 assert.equal(snapshot.tasks[0].id, data.id);
 assert.deepEqual(snapshot.issues, []);
 x.store.dispose();
});

await it('saves to a uniquely moved file only when its original bytes still match', async () => {
 const x = setup();
 const file = x.add('Old.md', data);
 const original = await x.store.readDocument((await x.store.snapshot()).tasks[0]);
 x.files.delete(file.path);
 x.text.delete(file.path);
 const moved = x.add('New.md', data);
 const duplicate = x.add('Duplicate.md', data);
 const edit = { ...original.task, body: 'Local edit' };
 await assert.rejects(x.store.saveDocument(original, edit), /no longer exists/);
 x.files.delete(duplicate.path);
 x.text.delete(duplicate.path);
 x.text.set(moved.path, original.source + 'External edit');
 x.emit('modify', moved);
 await assert.rejects(x.store.saveDocument(original, edit), /changed outside/);
 assert.equal(x.text.get(moved.path), original.source + 'External edit');
 x.text.set(moved.path, original.source);
 const saved = await x.store.saveDocument(original, edit);
 assert.equal(saved.task.path, moved.path);
 assert.equal(saved.body, 'Local edit');
 assert.equal(x.files.has(file.path), false);
 x.store.dispose();
});

await it('keeps BOM and retired import metadata in normal task edits', async () => {
 const x = setup();
 const note = x.add('Source.md', { title: 'Original' });
 const path = 'ToDo/Tasks/Old task.md';
 x.add(path, { ...data, todoImportSource: 'legacy:one', related: ['[[Source]]'] });
 x.text.set(path, '\uFEFF' + x.text.get(path));
 const original = await x.store.readDocument((await x.store.snapshot()).tasks[0]);
 const saved = await x.store.saveDocument(original, { ...original.task, title: 'Renamed', body: original.body });
 assert.ok(saved.source.startsWith('\uFEFF---'));
 assert.equal(saved.task.title, 'Renamed');
 assert.equal(noteProperties(saved.source).todoImportSource, 'legacy:one');
 assert.deepEqual(saved.task.related, [note.path]);
 x.store.dispose();
});

await it('does not split an emoji at the UTF-16 filename limit', async () => {
 const x = setup();
 const title = 'a'.repeat(69) + '🚀';
 const path = await x.store.createTask({ title, lists: [], related: [] });
 assert.ok(path.isWellFormed());
 assert.equal((await x.store.snapshot()).tasks[0].title, title);
 x.store.dispose();
});

await it('uses readable filenames with distinct task paths even on disconnected devices', async () => {
 const x = setup();
 x.add('ToDo/Tasks/CAFE\u0301.md',{title:'Ordinary note'});
 const first = await x.store.createTask({ title:'Café', lists:[], related:[] });
 const otherDevice = setup();
 const second = await otherDevice.store.createTask({ title:'Café', lists:[], related:[] });
 assert.match(first,/^ToDo\/Tasks\/Café - [a-f0-9]{12}\.md$/u);
 assert.match(second,/^ToDo\/Tasks\/Café - [a-f0-9]{12}\.md$/u);
 assert.notEqual(first,second);
 const sources = [noteProperties(x.text.get(first)),noteProperties(otherDevice.text.get(second))];
 assert.ok(sources.every(source => source.title==='Café'));
 assert.notEqual(sources[0].id,sources[1].id);
 await x.store.createList('CON');
 assert.match((await x.store.snapshot()).lists[0].path, /^ToDo\/Lists\/_CON - [a-f0-9]{12}\.md$/u);
 const existing=x.add('Legacy title-deadbeef.md',{...data,title:'Café'});
 x.emit('create',existing);
 await x.store.renameNoteToTitle((await x.store.snapshot()).tasks.find(task=>task.id==='one'));
 assert.equal(existing.path,'Café.md');
 assert.equal(noteProperties(x.text.get(existing.path)).id,'one');
});

await it('keeps a saved list edit and lets the filename be retried if the native rename fails', async () => {
 const x = setup();
 const list = x.add('Work.md',{type:'todo-list',id:'work',title:'Work'},'Old body.');
 const rename = x.app.fileManager.renameFile;
 x.app.fileManager.renameFile = async () => { throw Error('Rename refused.'); };
 const original = await x.store.readList({path:list.path,title:'Work'});
 const warning = await x.store.saveList(original,{title:'Office',body:'New body.',archived:false});
 assert.match(warning,/List changes saved/);
 assert.equal(list.path,'Work.md');
 assert.ok(x.text.get(list.path).endsWith('New body.'));
 x.app.fileManager.renameFile = rename;
 await x.store.renameNoteToTitle((await x.store.snapshot()).lists[0]);
 assert.equal(list.path,'Office.md');
 assert.equal(noteProperties(x.text.get(list.path)).id,'work');
});

await it('persists a nested data folder, follows folder moves and refuses to recreate a missing root', async () => {
 const x = setup('ToDo Dev', true);
 assert.equal(x.store.dataFolder.status, 'new');
 assert.throws(() => x.store.dataFolder.choose('Plugins/../Other'), /inside the vault/);
 await x.app.vault.create('Blocked.md', '');
 assert.throws(() => x.store.dataFolder.choose('Blocked.md/Subfolder'), /blocks/);
 const original = await x.store.createTask({title:'Existing',lists:[],related:[]});
 const originalSource = x.text.get(original);
 x.store.dataFolder.choose('Plugins/ToDo');
 await x.store.createList('Home');
 assert.equal(x.store.dataFolder.status, 'available');
 assert.match((await x.store.snapshot()).lists.find(item=>item.title==='Home').path, /^Plugins\/ToDo\/Lists\/Home - [a-f0-9]{12}\.md$/u);
 const list = (await x.store.snapshot()).lists.find(item=>item.title==='Home');
 const recovery = await x.store.removeList(await x.store.prepareListRemoval(list));
 assert.match(recovery,/^Plugins\/ToDo\/Recovery\/List-removal-/);
 assert.equal(noteProperties(x.text.get(recovery)).state,'complete');
 assert.equal(x.text.get(original),originalSource);
 assert.ok((await x.store.snapshot()).tasks.some(task=>task.path===original));
 const folder = x.folders.get('Plugins/ToDo');
 await x.app.vault.createFolder('Archive');
 x.folders.delete(folder.path); folder.path = 'Archive/ToDo'; x.folders.set(folder.path,folder);
 x.emit('rename',folder,'Plugins/ToDo');
 assert.match(await x.store.createTask({title:'Moved',lists:[],related:[]}), /^Archive\/ToDo\/Tasks\/Moved - [a-f0-9]{12}\.md$/u);
 const y = setup('ToDo Dev', true, x.settings);
 assert.equal(y.store.dataFolder.path,'Archive/ToDo');
 assert.equal(y.store.dataFolder.status, 'missing');
 await y.app.vault.create('Archive', '');
 assert.equal(y.store.dataFolder.status, 'blocked');
 y.files.delete('Archive');
 await assert.rejects(y.store.createList('Missing'),/data folder is missing/);
 assert.equal(y.folders.size,0);
});

await it('blocks removal for a relocated recovery record identified by the list ID', async () => {
 const x = setup();
 const list = x.add('Plugins/ToDo/Lists/Work.md',{type:'todo-list',id:'work',title:'Work'});
 x.add('Moved recovery.md',{type:'todo-recovery',target:'ToDo/Lists/Old.md',targetId:'work',state:'pending'});
 const plan = await x.store.prepareListRemoval({path:list.path,title:'Work'});
 assert.deepEqual(plan.blockers,['Moved recovery.md (unfinished recovery)']);
 await assert.rejects(x.store.removeList(plan),/protected Properties/);
 assert.equal(x.trash.size,0);
});

await it('projects equivalent synced recurrence copies once and keeps changed copies available',async()=>{
 const x=setup();
 const path='ToDo/Tasks/Routine.md';
 const conflictPath='ToDo/Tasks/Routine.sync-conflict-20261202-120000-AAAAAAA.md';
 const occurrence={plannedFor:'2026-12-02',nextDue:'2026-12-03',completedAt:'2026-12-02T09:00:00.000Z'};
 const recurring={...data,due:occurrence.nextDue,todoRepeat:{cadence:'daily',interval:1,anchor:occurrence.plannedFor},todoOccurrences:[occurrence]};
 const otherDevice={...recurring,todoOccurrences:[{...occurrence,completedAt:'2026-12-02T10:00:00.000Z'}]};
 const duplicate=x.add(conflictPath,otherDevice);
 x.add(path,recurring);
 let snapshot=await x.store.snapshot();
 assert.deepEqual(snapshot.tasks.map(({path})=>path),[path]);
 assert.equal(snapshot.syncConflicts,undefined);
 assert.ok(!snapshot.searchBodies.has(conflictPath));
 const copyBytes=x.text.get(conflictPath);
 await x.store.setTaskStatus(snapshot.tasks[0],'in-progress');
 snapshot=await x.store.snapshot();
 assert.deepEqual(snapshot.tasks.map(({path})=>path),[path]);
 assert.deepEqual(snapshot.syncConflicts?.map(({path})=>path),[conflictPath]);
 assert.equal(x.text.get(conflictPath),copyBytes);
 x.files.delete(path);
 x.emit('delete');
 assert.deepEqual((await x.store.snapshot()).tasks.map(({path})=>path),[conflictPath]);
 x.files.delete(conflictPath);
 x.emit('delete',duplicate);
 x.add(path,recurring);
 x.add(conflictPath,{...otherDevice,id:'another-task'});
 x.emit('create');
 assert.deepEqual((await x.store.snapshot()).tasks.map(({id})=>id),['one','another-task']);
});

await it('keeps a LiveSync-merged occurrence readable and repairs it on the next save', async () => {
 const x = setup();
 const file = x.add('Moved/Routine.md', data);
 x.app.metadataCache.getFileCache = () => ({ sections: [{ type: 'yaml' }] });
 const source = [
  '---', 'type: todo-task', 'id: one', 'title: Routine', 'status: open', 'due: 2026-12-03',
  'todoRepeat: { cadence: daily, interval: 1, anchor: 2026-12-02 }',
  'custom: [keep, 42] # preserve',
  'todoOccurrences:', '  - plannedFor: 2026-12-02',
  '    completedAt: 2026-12-02T10:00:00.000Z',
  '    completedAt: 2026-12-02T09:00:00.000Z',
  '    nextDue: 2026-12-03', '---', 'Original Markdown', '',
 ].join('\n');
 x.text.set(file.path, source);
 const snapshot = await x.store.snapshot();
 assert.deepEqual(snapshot.issues, []);
 const document = await x.store.readDocument(snapshot.tasks[0]);
 assert.equal(document.task.due, '2026-12-03');
 assert.deepEqual(document.task.occurrences, [{ plannedFor: '2026-12-02', completedAt: '2026-12-02T09:00:00.000Z', nextDue: '2026-12-03' }]);
 assert.equal(x.text.get(file.path), source);
 const saved = await x.store.saveDocument(document, { ...document.task, body: 'New body\n' });
 assert.equal((saved.source.match(/completedAt:/g) ?? []).length, 1);
 assert.match(saved.source, /# preserve/);
 assert.equal(saved.body, 'New body\n');
 assert.throws(() => noteProperties(source.replace('title: Routine', 'title: Routine\ntitle: Unrelated conflict')));
 assert.throws(() => noteProperties(source.replace('2026-12-02T09:00:00.000Z', 'invalid date')));
});

await it('groups documented Obsidian Sync copies only when the original path and ID agree', async () => {
 const x = setup();
 x.add('Routine.md', data);
 x.add('Routine (Conflicted copy My Phone 202612021230).md', data, 'Offline edits');
 x.add('Routine (Conflicted copy Desktop 202612021231).md', { ...data, id: 'independent' });
 x.add('List.md', { type: 'todo-list', id: 'list', title: 'List' });
 x.add('List (Conflicted copy Desktop 202612021232).md', { type: 'todo-list', id: 'list', title: 'List' }, 'Offline list edits');
 const snapshot = await x.store.snapshot();
 assert.deepEqual(snapshot.tasks.map(({ id }) => id), ['one', 'independent']);
 assert.deepEqual(snapshot.lists.map(({ path }) => path), ['List.md']);
 assert.deepEqual(snapshot.syncConflicts.map(({ path }) => path), [
  'Routine (Conflicted copy My Phone 202612021230).md',
  'List (Conflicted copy Desktop 202612021232).md',
 ]);
 assert.equal(x.files.size, 5);
});

await it('retains task and list filename identities after a Dolith rename', async () => {
 const x = setup();
 const y = setup();
 await x.store.createList('Home');
 await y.store.createList('Home');
 const list = (await x.store.snapshot()).lists[0];
 assert.notEqual(list.path, (await y.store.snapshot()).lists[0].path);
 const old = await x.store.readList(list);
 await x.store.saveList(old, { title: 'New home', body: old.body, archived: false });
 assert.equal((await x.store.snapshot()).lists[0].path, list.path.replace('Home', 'New home'));
 const path = await x.store.createTask({ title: 'Old task', lists: [], related: [] });
 const task = (await x.store.snapshot()).tasks[0];
 const taskDoc = await x.store.readDocument(task);
 await x.store.saveDocument(taskDoc, { ...task, title: 'New task (2)', body: taskDoc.body });
 await x.store.renameNoteToTitle(task, 'New task (2)');
 const expected = path.replace('Old task', 'New task (2)');
 assert.equal((await x.store.snapshot()).tasks[0].path, expected);
 await x.store.renameNoteToTitle((await x.store.snapshot()).tasks[0]);
 assert.equal((await x.store.snapshot()).tasks[0].path, expected);
});

await it('recovers equivalent duplicate history blocks and rows from text merge output', async () => {
 const x = setup();
 const file = x.add('Merged.md', data);
 const row = (date, time, due) => '  - plannedFor: ' + date + '\n    completedAt: ' + time + '\n    nextDue: ' + due + '\n';
 const first = row('2026-12-02', '2026-12-02T09:00:00.000Z', '2026-12-03');
 const alternate = row('2026-12-02', '2026-12-02T10:00:00.000Z', '2026-12-03');
 const prefix = '---\ntype: todo-task\nid: one\ntitle: Test\nstatus: open\ndue: 2026-12-03\ntodoRepeat: { cadence: daily, interval: 1, anchor: 2026-12-02 }\ntodoOccurrences:\n';
 for (const extra of ['todoOccurrences:\n', '']) {
  const merged = prefix + alternate + extra + first + '---\nBody\n';
  x.text.set(file.path, merged);
  x.emit('modify', file);
  const snapshot = await x.store.snapshot();
  assert.deepEqual(snapshot.issues, []);
  const doc = await x.store.readDocument(snapshot.tasks[0]);
  assert.equal(doc.task.occurrences.length, 1);
  assert.equal(doc.task.occurrences[0].completedAt, '2026-12-02T09:00:00.000Z');
  assert.equal(x.text.get(file.path), merged);
  const saved = await x.store.saveDocument(doc, { ...doc.task, body: 'Edited body\n' });
  assert.equal((saved.source.match(/todoOccurrences:/g) ?? []).length, 1);
  assert.equal((saved.source.match(/plannedFor:/g) ?? []).length, 1);
 }
 x.text.set(file.path, prefix + alternate + first.replace('nextDue: 2026-12-03', 'nextDue: 2026-12-04') + '---\nBody\n');
 x.emit('modify', file);
 assert.deepEqual((await x.store.snapshot()).issues, [file.path]);
});

await it('keeps the work plan independent and restores it only for the completed occurrence', async () => {
 const x = setup();
 const due = '2030-11-22';
 const todoPlanned = '2030-11-18';
 const path = await x.store.createTask({title:'Plan', lists:[], related:[], due, todoPlanned, repeatRule:{cadence:'daily',interval:1,anchor:due}});
 const task = (await x.store.snapshot()).tasks.find(item=>item.path===path);
 assert.equal(task.todoPlanned,todoPlanned);
 await completeNoteTask(x.store,task,()=>[]);
 assert.equal(noteProperties(x.text.get(path)).todoPlanned,undefined);
 const completed=(await x.store.snapshot()).tasks.find(item=>item.path===path);
 await undoLastCompletion(x.store,completed);
 const restored = await x.store.readDocument(task);
 assert.equal(restored.task.todoPlanned,todoPlanned);
 assert.equal(restored.task.due,due);
 const cleared = await x.store.saveDocument(restored,{...restored.task,body:restored.body,todoPlanned:undefined});
 assert.equal(cleared.task.todoPlanned,undefined);
 assert.equal(cleared.task.due,due);
 await assert.rejects(x.store.saveDocument(cleared,{...cleared.task,body:cleared.body,todoPlanned:'2030-02-29'}));
});

await it('keeps retired clock fields unchanged without interpreting them',async()=>{
 const x=setup();
 const todoClock={value:'12:00',zone:'Europe/Prague',minutesBefore:15};
 const file=x.add('Work/Test.md',{...data,due:'2031-02-01',todoClock,todoTime:'11:00',todoTimeZone:'UTC'});
 const doc=await x.store.readDocument((await x.store.snapshot()).tasks[0]);
 assert.equal(doc.task.todoClock,undefined);
 await x.store.saveDocument(doc,{...doc.task,body:doc.body,important:true});
 const saved=noteProperties(x.text.get(file.path));
 assert.deepEqual(saved.todoClock,todoClock);
 assert.equal(saved.todoTime,'11:00');
});

await it('bulk planning isolates conflicts and never undoes a newer plan',async()=>{
 const x=setup();
 x.add('Work/Test.md',{...data,due:'2031-02-01'});
 x.add('Work/Other.md',{...data,id:'two'});
 const tasks=(await x.store.snapshot()).tasks;
 const editor={prepareTask:async task=>task.id!=='two',acceptTask(){}};
 const result=await bulkTasks(x.store,editor,tasks,{plan:'2031-01-30'});
 assert.deepEqual(result.failures.map(f=>f.task.id),['two']);
 const saved=await x.store.readDocument(tasks.find(t=>t.id==='one'));
 assert.equal(saved.task.todoPlanned,'2031-01-30');
 assert.equal(saved.task.due,'2031-02-01');
 await x.store.saveDocument(saved,{...saved.task,body:saved.body,todoPlanned:'2031-01-31'});
 await assert.rejects(result.receipt.undo(),/changed/);
 assert.equal((await x.store.readDocument(saved.task)).task.todoPlanned,'2031-01-31');
});
await it('bulk membership keeps earlier links and undo only removes additions',async()=>{
 const x=setup();
 x.add('Work/Test.md',{...data,lists:['[[Old|Alias]]']});
 x.add('Work/New.md',{type:'todo-list',id:'list',title:'New'});
 const tasks=(await x.store.snapshot()).tasks;
 const editor={prepareTask:async()=>true,acceptTask(){}};
 const result=await bulkTasks(x.store,editor,tasks,{lists:['Work/New.md']});
 assert.deepEqual(result.failures,[]);
 assert.equal(noteProperties(x.text.get('Work/Test.md')).lists.length,2);
 await result.receipt.undo();
 assert.deepEqual(noteProperties(x.text.get('Work/Test.md')).lists,['[[Old|Alias]]']);
});

await it('writes completion-based recurrence in a format older clients reject',async()=>{
 const x=setup(),day='2026-12-01';
 const path=await x.store.createTask({title:'Weekly',due:day,lists:[],related:[],
  repeatRule:{cadence:'daily',anchor:day,interval:7,afterCompletion:true}});
 assert.equal(noteProperties(x.text.get(path)).todoRepeat.cadence,'after-daily');
 const [task]=(await x.store.snapshot()).tasks;
 assert.equal(task.repeatRule.cadence,'daily');
 assert.equal(task.repeatRule.afterCompletion,true);
});

await it('bulk additions and undo preserve multiple aliases to the same list',async()=>{
 const x=setup();
 const links=['[[List|First]]','[[List|Second]]'];
 x.add('List.md',{type:'todo-list',id:'old',title:'List'});
 x.add('New.md',{type:'todo-list',id:'new',title:'New'});
 x.add('Task.md',{...data,lists:links});
 const {tasks}=await x.store.snapshot();
 assert.deepEqual(tasks[0].lists,['List.md','List.md']);
 const result=await bulkTasks(x.store,{prepareTask:async()=>true,acceptTask(){}},tasks,{lists:['New.md','New.md']});
 assert.deepEqual(result.failures,[]);
 assert.deepEqual(noteProperties(x.text.get('Task.md')).lists.slice(0,2),links);
 assert.equal(noteProperties(x.text.get('Task.md')).lists.length,3);
 await result.receipt.undo();
 assert.deepEqual(noteProperties(x.text.get('Task.md')).lists,links);
});
await it('rejects stale transitions to the same status so another pane cannot claim undo',async()=>{
 const x=setup();
 x.add('Task.md',data);
 const [task]=(await x.store.snapshot()).tasks;
 await x.store.setTaskStatus(task,'in-progress');
 await assert.rejects(x.store.setTaskStatus(task,'in-progress'),/status changed/);
});
await it('does not consume another devices new plan when completing an old occurrence',async()=>{
 const x=setup();
 const due='2031-02-01';
 x.add('Task.md',{...data,due,todoRepeat:{cadence:'daily',interval:1,anchor:due}});
 const [task]=(await x.store.snapshot()).tasks;
 const doc=await x.store.readDocument(task);
 await x.store.saveDocument(doc,{...task,body:doc.body,todoPlanned:'2031-01-30'});
 await assert.rejects(x.store.setTaskStatus(task,'done'),/occurrence changed/);
 assert.equal(noteProperties(x.text.get('Task.md')).todoPlanned,'2031-01-30');
});


await it('keeps a closing Properties fence at EOF valid when adding the first description', async () => {
 for (const newline of ['\n', '\r\n']) {
  const x = setup();
  const taskFile = x.add('Task.md', data);
  const listData = {type:'todo-list', id:'list', title:'List'};
  const listFile = x.add('List.md', listData);
  const taskSource = ['---', JSON.stringify(data), '---'].join(newline);
  const listSource = ['---', JSON.stringify(listData), '---'].join(newline);
  x.text.set(taskFile.path, taskSource); x.text.set(listFile.path, listSource);
  const snapshot = await x.store.snapshot();
  const task = await x.store.readDocument(snapshot.tasks[0]);
  const list = await x.store.readList(snapshot.lists[0]);
  await x.store.saveDocument(task, {...task.task, body:''});
  await x.store.saveList(list, {title:list.list.title, archived:false, body:''});
  assert.equal(x.text.get(taskFile.path), taskSource);
  assert.equal(x.text.get(listFile.path), listSource);
  const body = 'First description';
  const updated = await x.store.saveDocument(task, {...task.task, body});
  await x.store.saveList(list, {title:list.list.title, archived:false, body});
  assert.equal(updated.source, taskSource + newline + body);
  assert.equal((await x.store.readList(list.list)).source, listSource + newline + body);
  assert.equal((await x.store.snapshot()).lists[0].id, listData.id);
 }
});


await it('stops reading an invalidated snapshot before scanning its later batches', async () => {
 const x = setup();
 const task = x.add('Task.md', data);
 for (let i = 0; i < 40; i++) x.add('Note-' + i + '.md', {type:'ordinary'});
 const last = x.files.get('Note-39.md');
 const read = x.app.vault.read;
 const cache = x.app.metadataCache.getFileCache;
 let inspectLast = 0;
 x.app.metadataCache.getFileCache = file => {
  if (file === last) inspectLast++;
  return cache(file);
 };
 let unblock, entered;
 const gate = new Promise(resolve => { unblock = resolve; });
 const reading = new Promise(resolve => { entered = resolve; });
 let block = true;
 x.app.vault.read = async file => {
  if (file === task && block) {
   block = false;
   const source = await read(file);
   entered();
   await gate;
   return source;
  }
  return read(file);
 };
 const stale = x.store.snapshot();
 await reading;
 try {
  x.text.set(task.path, x.text.get(task.path).replace('"title":"Test"', '"title":"New version"'));
  x.emit('modify', task);
  const fresh = await x.store.snapshot();
  assert.equal(fresh.tasks[0].title, 'New version');
  assert.equal(fresh.notes.length, 40);
 } finally {
  unblock();
 }
 assert.equal((await stale).tasks[0].title, 'New version');
 assert.equal(inspectLast, 1, 'Only the current revision should inspect the final note');
});

await registerLiveSyncTests(setup);

await it('keeps a List changed during the last scan and rolls its members back',async()=>{
 const x=setup();
 const list=x.add('List.md',{type:'todo-list',id:'list1',title:'List'},'Original List');
 const member=x.add('Task.md',{...data,lists:['[[List]]']},'Task');
 const plan=await x.store.prepareListRemoval({path:list.path,title:'List',id:'list1'});
 const before=x.text.get(member.path), read=x.app.vault.read, enumerate=x.app.vault.getMarkdownFiles;
 let scans=0, changed=false;
 x.app.vault.getMarkdownFiles=()=>{scans++;return enumerate();};
 x.app.vault.read=async f=>{
  if(scans===2 && f===member && !changed){
   changed=true;
   x.text.set(list.path,x.text.get(list.path)+'\nNewest external edit');
   x.emit('modify',list);
  }
  return read(f);
 };
 await assert.rejects(x.store.removeList(plan),/concurrent changes.*List was kept/);
 assert.equal(changed,true);
 assert.equal(x.trash.size,0);
 assert.ok(x.text.get(list.path).endsWith('Newest external edit'));
 assert.equal(x.text.get(member.path),before);
 assert.ok([...x.text.values()].some(text=>text.includes('rolled-back')));
});

await it('keeps a List linked via balanced, escaped or angled Markdown destinations',async()=>{
 for(const link of ['[see](List(foo).md)','[see](List\\(foo\\).md)','[see](<List(foo).md>)',
  '[see [nested] label](List(foo).md)','[see [nested] label](\n  List(foo).md)',
  '   [see]: List(foo).md','   [see \\]]:\n  List(foo).md']){
  const x=setup();
  const list=x.add('List(foo).md',{type:'todo-list',id:'list1',title:'List(foo)'});
  x.add('Note.md',{title:'Ref'},link);
  const plan=await x.store.prepareListRemoval({path:list.path,title:'List(foo)',id:'list1'});
  assert.deepEqual(plan.blockers,['Note.md']);
  await assert.rejects(x.store.removeList(plan),/Other links/);
  assert.equal(x.trash.size,0);
 }
});

await it('keeps new backlinks added to a note already checked in the last scan',async()=>{
 const x=setup();
 const list=x.add('List.md',{type:'todo-list',id:'list1',title:'List'},'Original List');
 const ordinary=x.add('A.md',{title:'Ordinary'},'No links');
 const member=x.add('B.md',{...data,lists:['[[List]]']},'Task');
 const plan=await x.store.prepareListRemoval({path:list.path,title:'List',id:'list1'});
 const before=x.text.get(member.path), read=x.app.vault.read, enumerate=x.app.vault.getMarkdownFiles;
 let scans=0, changed=false;
 x.app.vault.getMarkdownFiles=()=>{scans++;return enumerate();};
 x.app.vault.read=async f=>{
  if(scans===2 && f===member && !changed){
   changed=true;
   x.text.set(ordinary.path,x.text.get(ordinary.path)+'\nNew [[List]] link');
   x.emit('modify',ordinary);
  }
  return read(f);
 };
 await assert.rejects(x.store.removeList(plan),/concurrent changes/);
 assert.equal(x.trash.size,0);
 assert.ok(x.text.get(ordinary.path).endsWith('New [[List]] link'));
 assert.equal(x.text.get(member.path),before);
});

await it('re-reads List bytes even if an external editor has not emitted a change event',async()=>{
 const x=setup();
 const list=x.add('List.md',{type:'todo-list',id:'list1',title:'List'},'Original List');
 const member=x.add('Task.md',{...data,lists:['[[List]]']},'Task');
 const plan=await x.store.prepareListRemoval({path:list.path,title:'List',id:'list1'});
 const before=x.text.get(member.path), read=x.app.vault.read, enumerate=x.app.vault.getMarkdownFiles;
 let scans=0, changed=false;
 x.app.vault.getMarkdownFiles=()=>{scans++;return enumerate();};
 x.app.vault.read=async f=>{
  if(scans===2 && f===member && !changed){
   changed=true;
   x.text.set(list.path,x.text.get(list.path)+'\nEdit not yet observed');
  }
  return read(f);
 };
 await assert.rejects(x.store.removeList(plan),/concurrent changes/);
 assert.equal(x.trash.size,0);
 assert.ok(x.text.get(list.path).endsWith('Edit not yet observed'));
 assert.equal(x.text.get(member.path),before);
});
