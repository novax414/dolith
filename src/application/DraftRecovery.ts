import { isDetailDirty, readDetailSession } from './detailSession.ts';
import type { DetailSession } from './detailSession';
const record=(value:unknown):value is Record<string,unknown>=>!!value&&typeof value==='object'&&!Array.isArray(value);
export const isEditorId=(value:unknown):value is string=>typeof value==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
/** Device/vault-local recovery only, never an alternative task store or synced index. */
export class DraftRecovery {
 private sessions: Record<string,DetailSession> = {};
 private active = new Set<string>();
 private claims = new Map<string,Set<string>>();
 private write:(data:unknown)=>void;
 constructor(data:unknown,write:(data:unknown)=>void) {
  this.write=write;
  if(record(data)&&data.version===1&&record(data.sessions)) for(const [id,value]of Object.entries(data.sessions)) {
   if(!isEditorId(id)) continue;
   const session=readDetailSession(value);if(Object.values(session.details).some(isDetailDirty))this.sessions[id]=session;
  }
 }
 isActive(id:string):boolean{return this.active.has(id);}
 private claimedByAnother(source:string,recipient?:string):boolean {
  for(const [owner,sources] of this.claims) if(owner!==recipient&&this.active.has(owner)&&sources.has(source))return true;
  return false;
 }
 hasOrphanedEdits(): boolean { return Object.keys(this.sessions).some(id => !this.active.has(id)&&!this.claimedByAnother(id)); }
 register(id:string):()=>void {
  this.active.add(id);
  return()=>{this.active.delete(id);this.claims.delete(id);};
 }
 save(id:string,session:DetailSession):void {
  const details=Object.fromEntries(Object.entries(session.details).filter(([,draft])=>isDetailDirty(draft)));
  const next={...this.sessions};
  for(const owner of this.claims.get(id)||[])if(!this.active.has(owner))delete next[owner];
  if(Object.keys(details).length)next[id]={details,selectedDetail:Object.prototype.hasOwnProperty.call(details,session.selectedDetail)?session.selectedDetail:''};else delete next[id];
  if(JSON.stringify(next)!==JSON.stringify(this.sessions))this.write({version:1,sessions:next});this.sessions=next;this.claims.delete(id);
 }
 /** Claim orphan versions without collapsing two distinct edits of the same task. */
 recover(id:string,workspace:DetailSession):DetailSession {
  const details={...workspace.details};let selectedDetail=workspace.selectedDetail;
  for (const [key, draft] of Object.entries(this.sessions[id]?.details ?? {})) {
   const current = Object.prototype.hasOwnProperty.call(details, key) ? details[key] : undefined;
   if (!current || !isDetailDirty(current)) {
    details[key] = draft;
    continue;
   }
   // The live editor may have advanced since the last durable journal write.
   if (current.document.source === draft.document.source && current.document.task.id === draft.document.task.id &&
       current.document.task.path === draft.document.task.path) continue;
   const base = key + '\nrecovery-' + id;
   let target = base, counter = 2;
   while (Object.prototype.hasOwnProperty.call(details, target) && JSON.stringify(details[target]) !== JSON.stringify(draft))
    target = base + '-' + counter++;
   details[target] = draft;
  }
  const claimed=this.claims.get(id)||new Set<string>();
  for(const [owner,session]of Object.entries(this.sessions)) {
   if(owner===id||this.active.has(owner)||this.claimedByAnother(owner,id))continue;
   for(const [key,draft]of Object.entries(session.details)) {
    if(Object.prototype.hasOwnProperty.call(details,key)&&JSON.stringify(details[key])===JSON.stringify(draft))continue;
    const base=Object.prototype.hasOwnProperty.call(details,key)?key+'\nrecovery-'+owner:key;
    let target=base,counter=2;
    while(Object.prototype.hasOwnProperty.call(details,target)&&JSON.stringify(details[target])!==JSON.stringify(draft))target=base+'-'+counter++;
    details[target]=draft;
    if(!selectedDetail)selectedDetail=target;
   }
   claimed.add(owner);
  }
  this.claims.set(id,claimed);
  return {details,selectedDetail};
 }
}
