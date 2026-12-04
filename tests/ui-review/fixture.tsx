import { InsertTaskListModal, NoteTaskBlock } from '../../src/ui/NoteTaskBlock';
import { embeddedTasksBase } from '../../src/domain/noteTaskContext';
import { TFile } from 'obsidian';
import type { ListAppearance } from '../../src/domain/listAppearance';
import { readWeekStart, WEEK_START_KEY } from '../../src/ui/calendarPreferences';
import { flattenMarkdownPreview } from '../../src/ui/inlineMarkdown';
import type { RenderMarkdown } from '../../src/ui/MarkdownPreview';
import { TodoView } from '../../src/ui/TodoView';
import { EditListModal } from '../../src/ui/EditListModal';
import { registerMobileFieldVisibility } from '../../src/ui/mobileFieldVisibility';
import { DraftRecovery } from '../../src/application/DraftRecovery';
import { DetailEditor } from '../../src/application/DetailEditor';
import { taskSchedule } from '../../src/domain/taskSchedule';
import { localDate } from '../../src/domain/task';
import { SelectionModal } from '../../src/ui/SelectionModal';
import { CreateListModal } from '../../src/ui/CreateListModal';
import { NavigationView } from '../../src/ui/NavigationView';
import { NativeActions } from '../../src/ui/NativeActions';
import { RepeatModal } from '../../src/ui/RepeatModal';
import { QuickAddModal } from '../../src/ui/QuickAddModal';
import { dateActions as nativeDateActions } from '../../src/ui/DatePickerModal';
import { confirmDiscard as nativeConfirmDiscard } from '../../src/ui/confirmDiscard';
import type { App, Editor, WorkspaceLeaf } from 'obsidian';
import type { SelectionRequest } from '../../src/ui/SelectionPicker';
import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { TodoApp } from '../../src/ui/TodoApp';
import type { NewTask, Snapshot, Task, TaskStore } from '../../src/domain/task';
import type { TaskDocument, TaskEdit } from '../../src/domain/taskDocument';
import { EMPTY_SESSION, readDetailSession } from '../../src/application/detailSession';
import type { DetailSession } from '../../src/application/detailSession';

const lists = [{path:'ToDo/Lists/Personal.md',title:'Personal',icon:'heart',color:'red' as const}, {path:'ToDo/Lists/School.md',title:'School'}, ...Array.from({length:24},(_,i)=>({path:'ToDo/Lists/List-'+i+'.md',title:i===0||i===1?'Repeated list': 'Example list '+String(i+1)}))];
let data: Snapshot = {tasks:[
 {path:'ToDo/Tasks/Plan.md',id:'one',title:'Plan a quiet weekend',status:'open',lists:[lists[0]!.path],related:['Reference.md'],due:'2026-11-09'},
 {path:'ToDo/Tasks/Read.md',id:'two',title:'Read project notes and prepare a concise outline for the next review with the team',status:'open',lists:[lists[0]!.path,lists[1]!.path],related:[]},
 {path:'ToDo/Tasks/Walk.md',id:'three',title:'Go for a walk',status:'open',lists:[],related:[]},
 {path:'ToDo/Tasks/Duplicate.md',id:'four',title:'Plan a quiet weekend',status:'open',lists:[lists[1]!.path],related:[]},
 {path:'ToDo/Tasks/Done.md',id:'done',title:'Archived synthetic task',status:'done',lists:[],related:[],due:localDate()}
],lists,notes:[{path:'Reference.md',title:'Reference'},{path:'Folder/Reference.md',title:'Reference'},{path:'Ideas.md',title:'Ideas'}],issues:[]};
const bodies = new Map(data.tasks.map(task=>[task.id,'A short **Markdown description** with [[Reference]].\n\n- [ ] An ordinary checklist item\n- [x] Completed source item']));
const revisions = new Map(data.tasks.map(task=>[task.id,1]));
const callbacks = new Set<()=>void>();
const renameCallbacks = new Set<(oldPath:string,newPath:string)=>void>();
interface Gate { promise: Promise<void>; release: () => void }
function gate(): Gate { let release: () => void = () => undefined; const promise = new Promise<void>(resolve => { release = resolve; }); return { promise, release }; }
const readGates = new Map<string,Gate>(); let saveGate: Gate | undefined;
let session: DetailSession = EMPTY_SESSION;
const opened: string[] = [];
let renameCommittedTitles = false;
const notify=()=>callbacks.forEach(callback=>callback());
function renameTask(id:string,newPath:string,emitEvent:boolean):void {
 const task=data.tasks.find(item=>item.id===id);
 if(!task)throw Error('Missing fixture task');
 const oldPath=task.path;
 task.path=newPath;
 if(emitEvent)renameCallbacks.forEach(callback=>callback(oldPath,newPath));
 notify();
}
const store: TaskStore = {
 renameNoteToTitle: async (note, expected) => {
  if (!renameCommittedTitles || !expected || !note.id) return;
  const task = data.tasks.find(item => item.id === note.id);
  if (task?.title === expected) renameTask(task.id, 'ToDo/Tasks/' + expected + '.md', true);
 },
 readList: async list=>({list:{...list,id:list.path},body:'Synthetic List description',source:'List source'}), saveList: async(original,edit)=>{data.lists=data.lists.map(list=>list.path===original.list.path?{...list,title:edit.title,archived:edit.archived}:list);notify();}, prepareListRemoval:async()=>{throw Error('Native removal is tested in Obsidian');}, removeList:async()=>{throw Error('Native removal is tested in Obsidian');}, trashTask:async document=>{data.tasks=data.tasks.filter(task=>task.id!==document.task.id);notify();},
 snapshot:async()=>structuredClone({ ...data, searchBodies: new Map(data.tasks.flatMap(task => bodies.has(task.id) ? [[task.path, bodies.get(task.id)!]] : [])) }),
 readDocument:async(task:Task)=>{const pending=readGates.get(task.id);if(pending)await pending.promise;const current=data.tasks.find(item=>item.id===task.id && item.path===task.path);if(!current)throw Error('Missing task');return {task:structuredClone(current),body:bodies.get(task.id)||'',source:'revision-'+revisions.get(task.id)};},
 saveDocument:async(original:TaskDocument,edit:TaskEdit)=>{
  const pending=saveGate;if(pending)await pending.promise;
  if(!data.tasks.some(task=>task.id===original.task.id && task.path===original.task.path))throw Error('The task moved while saving.');
  if(original.source!=='revision-'+revisions.get(original.task.id))throw Error('This note changed outside the editor. Your draft is kept.');
  data.tasks = data.tasks.map(task => {
   if (task.id !== original.task.id) return task;
   const next = { ...task, title: edit.title, important: edit.important ?? task.important, due: edit.due, lists: edit.lists, related: edit.related };
   if (edit.repeatRule === null) delete next.repeatRule;
   else if (edit.repeatRule) next.repeatRule = edit.repeatRule;
   Object.assign(next, taskSchedule(task, edit));
   if (!next.reminderAt) delete next.reminderAt;
   if (next.reminderOffset === undefined) delete next.reminderOffset;
   if (!next.taskTime) delete next.taskTime;
   return next;
  });
  bodies.set(original.task.id,edit.body);revisions.set(original.task.id,(revisions.get(original.task.id)||0)+1);const saved={task:structuredClone(data.tasks.find(task=>task.id===original.task.id)!),body:edit.body,source:'revision-'+revisions.get(original.task.id)};notify();return saved;
 },
 createTask:async(input:NewTask)=>{const id='new-'+data.tasks.length;const path='ToDo/Tasks/'+id+'.md';data.tasks.push({id,path,status:'open',...input});bodies.set(id,'');revisions.set(id,1);notify();return path;},
 createList:async(title:string,appearance?:ListAppearance)=>{if(saveGate)await saveGate.promise;data.lists.push({title,path:'ToDo/Lists/New.md',...appearance});notify();},
 setCompleted:async(task:Task,completed:boolean)=>store.setTaskStatus(task,completed?'done':'open'),
 setTaskStatus:async(task:Task,status:Task['status'])=>{data.tasks=data.tasks.map(item=>item.id===task.id?{...item,status}:item);revisions.set(task.id,(revisions.get(task.id)||0)+1);const saved={task:structuredClone(data.tasks.find(item=>item.id===task.id)!),body:bodies.get(task.id)||'',source:'revision-'+revisions.get(task.id)};notify();return saved;},
 watch:callback=>{callbacks.add(callback);return()=>callbacks.delete(callback);},
 watchRenames:callback=>{renameCallbacks.add(callback);return()=>{renameCallbacks.delete(callback);};}
};
const localPreferences = new Map<string, unknown>();
const hostApp = {workspace:{containerEl:document.body,requestSaveLayout:()=>{}}, vault:{getName:()=> 'ToDo Dev'},
 loadLocalStorage:(key:string)=>localPreferences.get(key),saveLocalStorage:(key:string,value:unknown)=>localPreferences.set(key,value)} as unknown as App; // Only passed to the simulated public Modal/Menu adapter.
function pickSelection(request: SelectionRequest, anchor: HTMLElement):void { new SelectionModal(hostApp,request,store).openNear(anchor); }
const dateActions=(event:MouseEvent,value:string|undefined,change:(date:string)=>void)=>nativeDateActions(hostApp,event,value,change);
const confirmDiscard=(discard:()=>void)=>nativeConfirmDiscard(hostApp,discard);
const nativeActions=new NativeActions(hostApp,store);
const showDrafts=(event:MouseEvent,drafts:{title:string;open:()=>void}[])=>nativeActions.drafts(event,drafts);
const renderMarkdown: RenderMarkdown = (text, element, _path, mode) => {
 // Representative synthetic HTML only; this does not test Obsidian's Markdown parser.
 element.replaceChildren(); let list: HTMLUListElement | undefined;
 for(const source of text.split('\n')) {
  const line = source.replace(/^#{1,6} +/, '');
  const check = /^- \[([ x])\] (.*)$/.exec(line);
  const paragraph = check ? document.createElement('li') : document.createElement('p');
  if(check){ if(!list){list=document.createElement('ul');list.className='contains-task-list';element.append(list);}paragraph.className='task-list-item';const input=document.createElement('input');input.type='checkbox';input.className='task-list-item-checkbox';input.checked=check[1]==='x';input.disabled=true;paragraph.append(input);list.append(paragraph);}else{list=undefined;element.append(paragraph);}
  const content=check?check[2]!:line;
  for(const token of content.split(/(\*\*[^*]+\*\*|\[\[[^\]]+\]\])/g)) {
   if(token.startsWith('**')){const strong=document.createElement('strong');strong.textContent=token.slice(2,-2);paragraph.append(strong);}
   else if(token.startsWith('[[')){const link=document.createElement('a');link.href='#';link.className='internal-link';link.textContent=token.slice(2,-2).split('|').at(-1) ?? '';link.onclick=event=>{event.preventDefault();opened.push(link.textContent||'');};paragraph.append(link);}
   else paragraph.append(document.createTextNode(token));
  }
 }
 if (mode === 'inline') element.replaceChildren(flattenMarkdownPreview(element));
 return()=>element.replaceChildren();
};

let navigate: (scope: string) => void = () => undefined;
let currentEditor:DetailEditor;
function Fixture(){
 const [editor]=useState(()=>new DetailEditor(store,session,{set:(fn,delay)=>window.setTimeout(fn,delay),clear:timer=>window.clearTimeout(timer)},value=>{session=structuredClone(value);}));currentEditor=editor;useEffect(()=>()=>editor.dispose(),[editor]);
 const [scope,setScope]=useState('all');const [navigationRevision,setNavigationRevision]=useState(0);
 navigate = next => { setScope(next); setNavigationRevision(value => value + 1); };
 return <><div className="fixture-banner">Isolated browser simulation · synthetic data · host APIs mocked</div><div className="fixture-host"><section className="workspace-leaf-content" data-type="obsidian-todo"><div className="view-content obsidian-todo-view obsidian-todo-ui"><TodoApp weekStart={readWeekStart(hostApp)} initialDetailWidth={localPreferences.get('obsidian-todo.detail-width.v1')}
  saveDetailWidth={width=>localPreferences.set('obsidian-todo.detail-width.v1',width)}
  pickRepeat={(request, anchor) => new RepeatModal(hostApp, request).openNear(anchor)} dateActions={dateActions} pickSelection={pickSelection} showDrafts={showDrafts} showListMenu={(event,list)=>nativeActions.list(event,list)} showTaskMenu={(event,task,handlers)=>nativeActions.task(event,task,handlers)} store={store} openNote={path=>opened.push(path)} scope={scope} showNavigation={()=>{setScope(current=>current==='all'?'done':'all');setNavigationRevision(value=>value+1);}} renderMarkdown={renderMarkdown} confirmDiscard={confirmDiscard} editor={editor} navigationRevision={navigationRevision}/></div></section></div></>;
}
interface CreateOptions { text?: string; cls?: string; attr?: Record<string,string> }
function createElement(parent:Node,tag:string,options:CreateOptions|string={}):HTMLElement {const config=typeof options==='string'?{cls:options}:options;const element=(parent.ownerDocument ?? document).createElement(tag);if(config.text)element.textContent=config.text;if(config.cls)element.className=config.cls;for(const [key,value]of Object.entries(config.attr||{}))element.setAttribute(key,value);parent.appendChild(element);return element;}
Object.defineProperties(Node.prototype,{
 createEl:{configurable:true,value(this:Node,tag:string,options?:CreateOptions){return createElement(this,tag,options);}},
 createDiv:{configurable:true,value(this:Node,options?:CreateOptions|string){return createElement(this,'div',options);}},
 createSpan:{configurable:true,value(this:Node,options?:CreateOptions){return createElement(this,'span',options);}}
});
Object.defineProperties(HTMLElement.prototype,{
 doc:{configurable:true,get(this:HTMLElement){return this.ownerDocument;}},
 addClass:{configurable:true,value(this:HTMLElement,...names:string[]){this.classList.add(...names);}},
 empty:{configurable:true,value(this:HTMLElement){this.replaceChildren();}},
 setText:{configurable:true,value(this:HTMLElement,text:string){this.textContent=text;}}
});
Object.defineProperty(Node.prototype,'instanceOf',{configurable:true,value(this:Node,kind:typeof Node){return Object.prototype.isPrototypeOf.call(kind.prototype,this);}});
Object.defineProperty(HTMLElement.prototype,'win',{configurable:true,get(this:HTMLElement){return this.ownerDocument.defaultView;}});
Object.defineProperty(HTMLElement.prototype,'setCssProps',{configurable:true,value(this:HTMLElement,props:Record<string,string>){for(const [name,value] of Object.entries(props))this.style.setProperty(name,value);}});
let fakeUuid=0; if(!crypto.randomUUID) Object.defineProperty(crypto,'randomUUID',{value:()=> '00000000-0000-4000-8000-'+String(++fakeUuid).padStart(12,'0')});
const simulatedViewport=new EventTarget();let visibleHeight=innerHeight,visibleTop=0;
Object.defineProperties(simulatedViewport,{height:{get:()=>visibleHeight},offsetTop:{get:()=>visibleTop}});
const actualViewport=window.visualViewport;
const visibleViewport=(height:number,top=0)=>{visibleHeight=height;visibleTop=top;Object.defineProperty(window,'visualViewport',{configurable:true,value:simulatedViewport});simulatedViewport.dispatchEvent(new Event('resize'));};
const nativeLeaves=new Map<string,{view:TodoView;element:HTMLElement}>();let nativeLeafId=0;let recoveryData:unknown;
const nativeRecovery=new DraftRecovery(undefined,data=>{recoveryData=structuredClone(data);});
async function newNativeLeaf(state?:unknown):Promise<string>{const id='native-leaf-'+(++nativeLeafId),element=document.createElement('section');element.id=id;element.className='fixture-native-leaf workspace-leaf-content';const content=document.createElement('div');content.className='view-content';element.append(content);document.body.append(element);const view=new TodoView({app:hostApp,contentEl:content} as unknown as WorkspaceLeaf,hostApp,store,nativeRecovery,async()=>{},()=>{});nativeLeaves.set(id,{view,element});await view.onOpen();if(state)await view.setState(state,{history:false});return id;}
let closeNavigation=()=>{};
const target=document.getElementById('root');if(!target)throw Error('Missing fixture root');const appRoot=createRoot(target);let mountRevision=0;appRoot.render(<Fixture/>);
const restoreSession=(value:unknown)=>{session=readDetailSession(value);appRoot.render(<Fixture key={++mountRevision}/>);};
Object.assign(window, {
 openFixtureQuickAdd: (suggestions = true) => new QuickAddModal(hostApp, store, () => suggestions).open(),
 enableFixtureFilenameSync: () => { renameCommittedTitles = true; },
 startMobileFieldVisibility: () => registerMobileFieldVisibility(document),
 openFixtureEditList: () => new EditListModal(hostApp, store, {list:data.lists[0]!,body:'',source:'fixture'}).open(),
});
Object.assign(window,{uiReview:{setSundayStart:()=>localPreferences.set(WEEK_START_KEY,0),detailWidth:()=>localPreferences.get('obsidian-todo.detail-width.v1'),newNativeLeaf,nativeLeafState:(id:string)=>nativeLeaves.get(id)!.view.getState(),closeNativeLeaf:async(id:string)=>{const leaf=nativeLeaves.get(id)!;await leaf.view.onClose();leaf.element.remove();nativeLeaves.delete(id);},recoveryData:()=>structuredClone(recoveryData),body:(id:string)=>bodies.get(id),editor:()=>currentEditor.snapshot(),flush:()=>currentEditor.flushAll(),retrySelected:()=>currentEditor.retry(currentEditor.snapshot().session.selectedDetail),ensureFiftyLists:()=>{for(let i=data.lists.length;i<50;i++)data.lists.push({path:'ToDo/Lists/Viewport-'+i+'.md',title:'Viewport list '+i});notify();},visibleViewport,resetViewport:()=>{Object.defineProperty(window,'visualViewport',{configurable:true,value:actualViewport});},closeNavigation:()=>closeNavigation(),patchTask:(id:string,patch:Partial<Task>)=>{data.tasks=data.tasks.map(task=>task.id===id?{...task,...patch}:task);revisions.set(id,(revisions.get(id)||0)+1);notify();}, openNewList:()=>new CreateListModal(hostApp,store).open(), openNavigation:async()=>{const element=document.createElement('aside');element.id='fixture-native-navigation';document.body.append(element);let selectedScope = '';
 const view=new NavigationView({app:hostApp,contentEl:element} as unknown as WorkspaceLeaf,store,()=>selectedScope,async scope=>{
  selectedScope = scope;
  navigate(scope);
  await view.refresh();
 });await view.onOpen();closeNavigation=()=>{void view.onClose();element.remove();};}, archiveList:()=>{data.lists[0]={...data.lists[0]!,archived:true};notify();}, navigate:(scope:string)=>navigate(scope), setBody:(id:string, body:string)=>{bodies.set(id, body);notify();}, replaceTasks:(tasks:Task[])=>{data.tasks=tasks;bodies.clear();revisions.clear();for(const task of tasks){bodies.set(task.id,'Synthetic body');revisions.set(task.id,1);}notify();}, snapshot:()=>structuredClone(data),session:()=>structuredClone(session),opened:()=>[...opened],externalChange:()=>revisions.set('one',(revisions.get('one')||0)+1),restoreSession,
 renameTask,holdRead:(id:string)=>{readGates.set(id,gate());},releaseRead:(id:string)=>{readGates.get(id)?.release();readGates.delete(id);},
 holdSave:()=>{saveGate=gate();},releaseSave:()=>{saveGate?.release();saveGate=undefined;},
 restoreInvalidDate:()=>{const task=data.tasks.find(item=>item.id==='one');if(!task)throw Error('Missing fixture task');const key=task.id+'\n'+task.path;restoreSession({details:{[key]:{document:{task:structuredClone(task),body:bodies.get(task.id)||'',source:'revision-'+revisions.get(task.id)},edit:{title:task.title,body:bodies.get(task.id)||'',due:'invalid-restored-date',lists:task.lists,related:task.related}}},selectedDetail:key});}
}});


Object.assign(window, {
 mountEmbeddedFixtures: (preview?: 'desktop' | 'compact') => {
  const host = document.getElementById('root')!;
  const embedded = document.createElement('article');
  embedded.className = 'markdown-rendered markdown-preview-view fixture-embedded';
  if (preview) embedded.classList.add('fixture-embedded-showcase');
  host.hidden = true;
  document.body.append(embedded);
  embedded.dataset.editorMenus = '0';
  embedded.addEventListener('contextmenu', () => {
   embedded.dataset.editorMenus = String(Number(embedded.dataset.editorMenus) + 1);
  });
  const open = async (scope: string, task?: Task) => {
   const id = await newNativeLeaf({scope});
   const leaf = nativeLeaves.get(id)!;
   if (task) await leaf.view.openEmbeddedTask(scope, task);
  };
  if (preview) {
   const heading = document.createElement('h1');
   heading.textContent = 'Website launch';
   const description = document.createElement('p');
   description.textContent = 'Final review and launch-day follow-up.';
   embedded.append(heading, description);
  }
  const note = Object.assign(new TFile(), { path: 'Reference.md' });
  const noteApp = { ...hostApp, vault: { getAbstractFileByPath: (path: string) => path === note.path ? note : null },
   metadataCache: { getFileCache: () => ({ frontmatter: { todoDay: '2026-11-09' } }) } } as unknown as App;
  for (const kind of preview === 'compact' ? ['related'] as const : ['related', 'day'] as const) {
   const container = document.createElement('div');
   embedded.append(container);
   new NoteTaskBlock(container, kind, note, noteApp, store, open, () => [...nativeLeaves.values()].map(leaf => leaf.view)).load();
  }
 },
});


let fixtureNoteSource = '';
Object.assign(window,{
 getFixtureNoteSource: () => fixtureNoteSource,
 showInsertTaskList: () => {
  const note = Object.assign(new TFile(), { path: 'Website launch.md' });
  fixtureNoteSource = 'Project notes.\n\n' + embeddedTasksBase('related') + '\n';
  const noteApp = { ...hostApp, vault: { getAbstractFileByPath: (path: string) => path === note.path ? note : null },
   metadataCache: { getFileCache: () => ({ frontmatter: { todoDay:'2026-11-09' } }) } } as unknown as App;
  const editor = {
   getValue: () => fixtureNoteSource,
   offsetToPos: (offset: number) => ({offset}),
   replaceRange: (value: string, start: {offset: number}, end = start) => {
    fixtureNoteSource = fixtureNoteSource.slice(0,start.offset) + value + fixtureNoteSource.slice(end.offset);
   },
  } as unknown as Editor;
  new InsertTaskListModal(noteApp,note,editor,()=>true).open();
 },
});
