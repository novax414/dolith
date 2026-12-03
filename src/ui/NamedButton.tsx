import { useId } from 'react';
import type { ComponentPropsWithRef } from 'react';
/** Accessible name without Obsidian's aria-label-triggered visual tooltip. */
export function NamedButton({ label, children, ...props }: ComponentPropsWithRef<'button'> & { label: string }) {
 const id = useId(); return <button {...props} aria-labelledby={id}><span id={id} className="todo-visually-hidden">{label}</span>{children}</button>;
}
