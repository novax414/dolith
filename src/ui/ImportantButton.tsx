import { useId } from 'react';
export function ImportantButton({ value, disabled, label, toggle }: { value: boolean; disabled: boolean; label: string; toggle: () => void }) {
 const labelId=useId();
 return <button type="button" className="todo-icon-button todo-important" aria-labelledby={labelId} aria-pressed={value} disabled={disabled} onClick={toggle}>
  <span id={labelId} className="todo-visually-hidden">{label}</span><svg viewBox="0 0 24 24" width="20" height="20" fill={value ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m12 3 2.78 5.63L21 9.54l-4.5 4.39 1.06 6.2L12 17.2l-5.56 2.93 1.06-6.2L3 9.54l6.22-.91L12 3Z"/></svg>
 </button>;
}
