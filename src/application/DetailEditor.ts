import { cleanTitle } from '../domain/task.ts';
import type { Task, TaskStore } from '../domain/task';
import type { TaskDocument, TaskEdit } from '../domain/taskDocument';
import type { DetailSession } from './detailSession';
import { isDetailDirty } from './detailSession.ts';
import { documentEdit, hasOverlappingEdits, rebaseEdit } from './editIntent.ts';
export interface EditorClock { set:(callback:()=>void,delay:number)=>number; clear:(timer:number)=>void }
export interface EditorSnapshot { session:DetailSession; pending:Readonly<Record<string,true>>; errors:Readonly<Record<string,string>>; recoveryError:string }
export type EditIntent=Partial<TaskEdit>|((edit:TaskEdit)=>Partial<TaskEdit>);
/** Single owner per leaf. Disk writes are CAS-guarded and all newer intent remains queued. */
export class DetailEditor {
 private state:EditorSnapshot;
 private listeners=new Set<()=>void>();
 private timers=new Map<string,number>();
 private flights=new Map<string,Promise<boolean>>();
 private versions=new Map<string,number>();
 private blocked=new Set<string>();
 private validationBlocked=new Set<string>();
 private generation=0;
 private refreshGeneration = 0;
 private disposed=false;
 private store:Pick<TaskStore,'readDocument'|'saveDocument'>;
 private clock:EditorClock;
 private persist:(session:DetailSession)=>void;
 constructor(store:Pick<TaskStore,'readDocument'|'saveDocument'>,initial:DetailSession,clock:EditorClock,persist:(session:DetailSession)=>void) {
  this.store=store;this.clock=clock;this.persist=persist;
  this.state={session:initial,pending:{},errors:Object.fromEntries(Object.entries(initial.details).filter(([,draft])=>isDetailDirty(draft)).map(([key])=>[key,'Recovered local edits. Review them, then retry saving.'])),recoveryError:''};
  this.blocked=new Set(Object.keys(this.state.errors));
  this.publish();
 }
 snapshot=():EditorSnapshot=>this.state;
 subscribe=(listener:()=>void):(()=>void)=>{this.listeners.add(listener);return()=>this.listeners.delete(listener);};
 private publish():boolean {
  const { details, selectedDetail } = this.state.session;
  const clean = Object.entries(details).filter(([key, draft]) =>
   key !== selectedDetail && !isDetailDirty(draft) && !this.flights.has(key) && !this.state.errors[key]);
  if (clean.length) {
   const kept = { ...details };
   for (const [key] of clean) {
    delete kept[key];
    this.versions.delete(key);
   }
   this.state = { ...this.state, session: { details: kept, selectedDetail } };
  }
  let saved=true,recoveryError='';try{this.persist(this.state.session);}catch(error){saved=false;recoveryError='Local recovery could not be saved. Your edits remain open. '+String(error);}
  this.state={...this.state,recoveryError};for(const listener of this.listeners)listener();return saved;
 }
 key(task:Task):string|undefined {const entries=Object.entries(this.state.session.details).filter(([,draft])=>draft.document.task.id===task.id&&draft.document.task.path===task.path);return entries.find(([key])=>key===this.state.session.selectedDetail)?.[0]||entries.find(([,draft])=>isDetailDirty(draft))?.[0]||entries[0]?.[0];}
 private cancelTimer(key:string):void {const timer=this.timers.get(key);if(timer!==undefined)this.clock.clear(timer);this.timers.delete(key);}
 private setDraft(key:string,document:TaskDocument,edit:TaskEdit):void {this.state={...this.state,session:{...this.state.session,details:{...this.state.session.details,[key]:{document,edit}}}};}
 select(key:string):void {this.generation++;if(Object.prototype.hasOwnProperty.call(this.state.session.details,key)){this.state={...this.state,session:{...this.state.session,selectedDetail:key}};this.publish();}}
 /** Resolve a stored selection without overriding a newer interactive open or another restore. */
 async restoreSelection(locate: () => Promise<Task | undefined>): Promise<void> {
  if (this.disposed) return;
  const request = ++this.generation;
  const task = await locate();
  if (task && request === this.generation && !this.disposed) await this.open(task);
 }
 cancelSelectionWork(): void { this.generation++; }
 async open(task:Task):Promise<void> {
  const request=++this.generation,existing=this.key(task),cached=existing?this.state.session.details[existing]:undefined;
  if(existing&&cached&&(isDetailDirty(cached)||this.flights.has(existing))){this.select(existing);return;}
  const document=await this.store.readDocument(task);if(request!==this.generation||this.disposed)return;
  const key=existing||task.id+'\n'+task.path;
  const current=this.state.session.details[key];if(!current||!isDetailDirty(current))this.setDraft(key,document,documentEdit(document));
  this.state={...this.state,session:{...this.state.session,selectedDetail:key}};this.publish();
 }
 change(key:string,intent:EditIntent,immediate=false):void {
  const draft=this.state.session.details[key];if(!draft||this.disposed)return;
  const patch=typeof intent==='function'?intent(draft.edit):intent;
  if(this.validationBlocked.delete(key))this.blocked.delete(key);
  this.versions.set(key,(this.versions.get(key)||0)+1);
  this.setDraft(key,draft.document,{...draft.edit,...patch});
  const errors={...this.state.errors};if(!this.blocked.has(key))delete errors[key];this.state={...this.state,errors};this.publish();this.cancelTimer(key);if(this.blocked.has(key))return;
  if(immediate){void this.flush(key);}else this.timers.set(key,this.clock.set(()=>{this.timers.delete(key);void this.flush(key);},600));
 }
 async prepare(task:Task):Promise<boolean> {
  const relevant = Object.entries(this.state.session.details).filter(([key, draft]) =>
   draft.document.task.id === task.id && draft.document.task.path === task.path &&
   (isDetailDirty(draft) || this.flights.has(key) || this.state.errors[key]));
  if (relevant.length > 1) return false;
  const key = relevant[0]?.[0] ?? this.key(task);
  return key ? this.flush(key) : true;
 }
 flush(key:string):Promise<boolean> {
  this.cancelTimer(key);const running=this.flights.get(key);if(running)return running;
  if(this.state.errors[key])return Promise.resolve(false);
  const current=this.state.session.details[key];if(!current||!isDetailDirty(current))return Promise.resolve(this.state.recoveryError?this.publish():true);
  const work=Promise.resolve().then(()=>this.drain(key)).finally(()=>{this.flights.delete(key);const pending={...this.state.pending};delete pending[key];this.state={...this.state,pending};this.publish();});this.flights.set(key,work);return work;
 }
 private async drain(key:string):Promise<boolean> {
  for(;;){
   const draft=this.state.session.details[key];if(!draft||!isDetailDirty(draft))return true;
   try{cleanTitle(draft.edit.title);}catch(error){this.validationBlocked.add(key);this.blocked.add(key);this.state={...this.state,errors:{...this.state.errors,[key]:String(error)}};this.publish();return false;}
   if(!this.publish())return false;
   const version=this.versions.get(key)||0;const edit={...draft.edit,lists:[...draft.edit.lists],related:[...draft.edit.related]};
   this.state={...this.state,pending:{...this.state.pending,[key]:true}};this.publish();
   try{
    const saved=await this.store.saveDocument(draft.document,edit);
    const current=this.state.session.details[key];if(!current)return true;
    if(current.document.task.path!==draft.document.task.path&&current.document.task.path!==saved.task.path)throw Error('The task moved while saving. Review the saved note; your local edits are kept.');
    this.setDraft(key,saved,(this.versions.get(key)||0)===version?documentEdit(saved):rebaseEdit(edit,current.edit,saved));this.publish();
   }catch(error){this.blocked.add(key);this.state={...this.state,errors:{...this.state.errors,[key]:error instanceof Error?error.message:String(error)}};this.publish();return false;}
  }
 }
 async flushAll():Promise<boolean>{const results=await Promise.all(Object.keys(this.state.session.details).map(key=>this.flush(key)));return results.every(Boolean);}
 close():void {const key=this.state.session.selectedDetail;this.generation++;this.state={...this.state,session:{...this.state.session,selectedDetail:''}};this.publish();if(key)void this.flush(key);}
 async retry(key:string):Promise<boolean>{this.blocked.delete(key);const errors={...this.state.errors};delete errors[key];this.state={...this.state,errors};return this.flush(key);}
 async reload(key:string):Promise<void>{await this.flights.get(key);const draft=this.state.session.details[key];if(!draft)return;const version=this.versions.get(key)||0;const document=await this.store.readDocument(draft.document.task);if(!this.state.session.details[key])return;if((this.versions.get(key)||0)!==version)throw Error('Reload canceled because you continued editing. Local changes are kept.');this.cancelTimer(key);this.blocked.delete(key);this.setDraft(key,document,documentEdit(document));const errors={...this.state.errors};delete errors[key];this.state={...this.state,errors};this.publish();}
 async discard(key:string):Promise<void>{this.cancelTimer(key);const version=this.versions.get(key)||0;await this.flights.get(key);if((this.versions.get(key)||0)!==version)return;this.blocked.delete(key);const details={...this.state.session.details};delete details[key];const errors={...this.state.errors};delete errors[key];this.state={...this.state,errors,session:{details,selectedDetail:this.state.session.selectedDetail===key?'':this.state.session.selectedDetail}};this.publish();}
 accept(document: TaskDocument): void {
  const key = this.key(document.task);
  if (!key) return;
  const draft = this.state.session.details[key]!;
  const before = documentEdit(draft.document);
  if (hasOverlappingEdits(before, draft.edit, documentEdit(document))) {
   this.cancelTimer(key);
   this.blocked.add(key);
   this.state = { ...this.state, errors: { ...this.state.errors,
    [key]: 'This note changed outside the editor. Your draft is kept. Open as Markdown to compare.' } };
   this.publish();
   return;
  }
  this.setDraft(key, document, rebaseEdit(before, draft.edit, document));
  this.publish();
 }
 remove(task:Task):void {const key=this.key(task);if(key)void this.discard(key);}
 /** Refresh only the currently selected clean detail; a read must never replace a newer edit. */
 async refreshSelected(): Promise<void> {
  const revision = ++this.refreshGeneration;
  const key = this.state.session.selectedDetail;
  const draft = this.state.session.details[key];
  if (!draft || isDetailDirty(draft) || this.flights.has(key) || this.disposed) return;
  const latest = await this.store.readDocument(draft.document.task);
  if (this.disposed || revision !== this.refreshGeneration || this.state.session.selectedDetail !== key ||
      this.state.session.details[key] !== draft || this.flights.has(key) ||
      (latest.source === draft.document.source &&
       JSON.stringify(latest.task) === JSON.stringify(draft.document.task))) return;
  this.setDraft(key, latest, documentEdit(latest));
  this.publish();
 }

 /** Detect external moves that Obsidian reports as delete/create instead of rename. */
 reconcilePaths(tasks: readonly Task[]): void {
  const paths = new Set(tasks.map(task => task.path));
  const candidates = new Map<string, string | undefined>();
  for (const task of tasks) candidates.set(task.id, candidates.has(task.id) ? undefined : task.path);
  const moved = new Map<string, string>();
  for (const { document: { task } } of Object.values(this.state.session.details)) {
   if (paths.has(task.path)) continue;
   const candidate = candidates.get(task.id);
   if (candidate) moved.set(task.path, candidate);
  }
  if (moved.size) this.retarget(path => moved.get(path) ?? path);
 }

 retarget(path: (value: string) => string): void {
  const details = { ...this.state.session.details };
  let changed = false;
  for (const [key, draft] of Object.entries(details)) {
   const { task } = draft.document;
   const currentPaths = {
    path: path(task.path),
    lists: task.lists.map(path),
    related: task.related.map(path),
   };
   const editPaths = { lists: draft.edit.lists.map(path), related: draft.edit.related.map(path) };
   if (currentPaths.path === task.path &&
       JSON.stringify(currentPaths.lists) === JSON.stringify(task.lists) &&
       JSON.stringify(currentPaths.related) === JSON.stringify(task.related) &&
       JSON.stringify(editPaths.lists) === JSON.stringify(draft.edit.lists) &&
       JSON.stringify(editPaths.related) === JSON.stringify(draft.edit.related)) continue;
   changed = true;
   this.versions.set(key, (this.versions.get(key) || 0) + 1);
   details[key] = {
    document: { ...draft.document, task: { ...task, ...currentPaths } },
    edit: { ...draft.edit, ...editPaths },
   };
  }
  if (changed) {
   this.state = { ...this.state, session: { ...this.state.session, details } };
   this.publish();
  }
 }
 dispose():void {this.disposed=true;this.generation++;for(const key of this.timers.keys())this.cancelTimer(key);this.listeners.clear();}
}
