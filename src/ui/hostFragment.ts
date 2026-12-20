/** Build content in the receiving document, including secondary Obsidian windows. */
export function hostFragment(document: Document): DocumentFragment {
 const win = document.defaultView;
 if (win?.createFragment) return win.createFragment();
 // A detached document has no Window on which Obsidian can install its helper.
 return document.createDocumentFragment();
}
