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
 const rank = (title: string) => title === needle ? 0 : title.startsWith(needle) ? 1 : title.includes(needle) ? 2 : 3;
 return choices.filter(item => item.search.includes(needle))
  .sort((a, b) => rank(a.searchTitle) - rank(b.searchTitle));
}
