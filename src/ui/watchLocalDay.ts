import { localDate } from '../domain/task.ts';
/** Poll while open and immediately recheck after a suspended mobile app resumes. */
export function watchLocalDay(win: Window, changed: (day: string) => void, { emitInitial = false } = {}): () => void {
 let day = localDate();
 if (emitInitial) changed(day);
 const check = () => { const next = localDate(); if (day !== next) { day = next; changed(next); } };
 const timer = win.setInterval(check, 30_000);
 win.addEventListener('focus', check); win.document.addEventListener('visibilitychange', check);
 return () => { win.clearInterval(timer); win.removeEventListener('focus', check); win.document.removeEventListener('visibilitychange', check); };
}
