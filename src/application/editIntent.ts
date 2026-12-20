import type { TaskDocument, TaskEdit } from '../domain/taskDocument';
const fields = ['title', 'body', 'todoPlanned', 'due', 'important', 'repeatRule', 'lists', 'related'] as const;
const differs = (a: TaskEdit, b: TaskEdit, field: typeof fields[number]): boolean =>
 JSON.stringify(a[field]) !== JSON.stringify(b[field]);

export function hasOverlappingEdits(base: TaskEdit, local: TaskEdit, latest: TaskEdit): boolean {
 return fields.some(field => differs(base, local, field) &&
  differs(base, latest, field) && differs(local, latest, field));
}

export function documentEdit(document: TaskDocument): TaskEdit {
 const {title,due,todoPlanned,important,repeatRule,lists,related}=document.task;
 return {title,body:document.body,due,todoPlanned,important,repeatRule,lists:[...lists],related:[...related]};
}
/** Rebase only newer local intent onto our exact write acknowledgement. */
export function rebaseEdit(before: TaskEdit, current: TaskEdit, saved: TaskDocument): TaskEdit {
 const result = documentEdit(saved);
 for (const key of fields) {
  if (differs(before, current, key)) Object.assign(result,{[key]:current[key]});
 }
 return result;
}
