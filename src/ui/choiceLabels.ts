import { searchable } from '../domain/taskSearch';
import type { NoteChoice } from './NotePicker';

export function labelChoices<T extends NoteChoice>(choices: T[]) {
 const collator = new Intl.Collator(undefined, { sensitivity: 'base' });
 const sorted = [...choices].sort((a, b) => collator.compare(a.title, b.title) || a.path.localeCompare(b.path));
 return sorted.map((choice, i) => ({
  choice,
  ambiguous: (i > 0 && collator.compare(choice.title, sorted[i - 1]!.title) === 0) ||
   (i + 1 < sorted.length && collator.compare(choice.title, sorted[i + 1]!.title) === 0),
  searchTitle: searchable(choice.title),
  search: searchable(choice.title + ' ' + choice.path),
 }));
}

export function matchChoices<T extends NoteChoice>(choices: ReturnType<typeof labelChoices<T>>, query: string) {
 const needle = searchable(query.trim());
 if (!needle) return choices;
 const exact: typeof choices = [], prefix: typeof choices = [], title: typeof choices = [], details: typeof choices = [];
 for (const item of choices) {
  if (!item.search.includes(needle)) continue;
  const bucket = item.searchTitle === needle ? exact : item.searchTitle.startsWith(needle) ? prefix
   : item.searchTitle.includes(needle) ? title : details;
  bucket.push(item);
 }
 return [...exact, ...prefix, ...title, ...details];
}
