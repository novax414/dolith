export function nameControl(element: HTMLElement, label: string): void {
 const id = 'todo-name-' + crypto.randomUUID();
 element.createSpan({ cls: 'todo-visually-hidden', text: label, attr: { id } });
 element.removeAttribute('aria-label'); element.removeAttribute('title'); element.setAttribute('aria-labelledby', id);
}
