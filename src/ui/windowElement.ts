/**
 * Check event targets in their own pop-out/host realm rather than the main window.
 */
export function isWindowElement(value: EventTarget | null, win: { readonly Element: typeof Element }): value is Element {
 return value !== null && Object.prototype.isPrototypeOf.call(win.Element.prototype, value);
}
