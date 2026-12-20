export function nameControl(element: HTMLElement, label: string): void {
 const text = element.createSpan({ cls: 'todo-visually-hidden', text: label, attr: { id: 'todo-name-' + crypto.randomUUID() } });
 element.removeAttribute('aria-label'); element.removeAttribute('title'); element.setAttribute('aria-labelledby', text.id);
}
