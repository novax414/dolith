export function nameControl(element: HTMLElement, label: string): void {
 const text = element.ownerDocument.createElement('span'); text.id = 'todo-name-' + crypto.randomUUID(); text.className = 'todo-visually-hidden'; text.textContent = label;
 element.append(text); element.removeAttribute('aria-label'); element.removeAttribute('title'); element.setAttribute('aria-labelledby', text.id);
}
