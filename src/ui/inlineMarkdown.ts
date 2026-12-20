import { hostFragment } from './hostFragment.ts';

/** Keep a short excerpt and treat Markdown images and note embeds as text links. */
export function inlineMarkdownSource(text: string): string {
 const lines = text.replace(/^(?:\s*(?:<!--[\s\S]*?-->|%%[\s\S]*?%%))+/, '').split(/\r?\n/);
 const excerpt: string[] = [];
 let fence: string | undefined;
 let length = 0;
 for (const line of lines) {
  const [, marker, info] = /^ {0,3}(\x60{3,}|~{3,})(.*)$/.exec(line) ?? [];
  if (fence) {
   if (marker && marker[0] === fence[0] && marker.length >= fence.length && !info?.trim()) fence = undefined;
   continue;
  }
  if (marker) {
   if (excerpt.length) break;
   fence = marker;
   continue;
  }
  if (!line.trim() && excerpt.length) break;
  if (!line.trim()) continue;
  if (excerpt.length >= 8 || length >= 2048) break;
  const piece = line.slice(0, 2048 - length);
  excerpt.push(piece);
  length += piece.length;
 }
 return excerpt.join('\n').replace(/(\x60+)[^\r\n]*?\1|\\.|!\[|<(?:!--[\s\S]*?--\s*>|\/?[a-z][^>]*>)/gi, match => {
  if (match === '![') return '[';
  if (match.startsWith('<') && !/^<[a-z][\w+.-]*:\/\//i.test(match) && !/^<[^<>\s]+@[^<>\s]+>$/i.test(match)) return '';
  return match;
 });
}

const inlineTags = new Set<keyof HTMLElementTagNameMap>(['strong', 'em', 'del', 's', 'code', 'mark', 'sub', 'sup']);
const skippedTags = new Set(['script', 'style', 'svg', 'iframe', 'object', 'img', 'video', 'audio', 'pre']);
const blockTags = new Set(['br', 'div', 'p', 'li', 'blockquote', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6']);

export function flattenMarkdownPreview(rendered: HTMLElement): DocumentFragment {
 const document = rendered.ownerDocument;
 const output = hostFragment(document);
 function append(node: Node, destination: HTMLElement | DocumentFragment): void {
  if (node.nodeType === 3) { destination.appendChild(document.createTextNode(node.textContent ?? '')); return; }
  if (node.nodeType !== 1) return;
  const tag = (node as Element).localName as keyof HTMLElementTagNameMap;
  if (skippedTags.has(tag)) return;
  if (blockTags.has(tag)) destination.appendChild(document.createTextNode(' '));
  const target = inlineTags.has(tag) ? destination.createEl(tag) : destination;
  for (const child of Array.from(node.childNodes)) append(child, target);
  if (blockTags.has(tag) && tag !== 'br') destination.appendChild(document.createTextNode(' '));
 }
 for (const child of Array.from(rendered.childNodes)) append(child, output);
 return output;
}
