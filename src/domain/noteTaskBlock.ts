import { parseSmartList, SMART_PREFIX } from './smartList.ts';
import { DAY_SCOPE, NOTE_SCOPE } from './task.ts';
import type { NewTask, Snapshot } from './task';
import { dailyNoteDate, isMarkdownBody } from './noteTaskContext.ts';
import type { TasksBase } from './noteTaskContext';

export const TASK_LIST_BLOCK = 'todo-task-list';
export const EMBEDDED_SMART_PREFIX = 'smart-embed:';

export type BlockKind = TasksBase | { source: string };

export function parseEmbeddedSmartList(source: string) {
 if (source.length > 2048) return;
 const marker = /^listid:[ \t]*([A-Za-z0-9._-]{1,128})[ \t]*$/u;
 const lines = source.trim().split(/\r?\n/u);
 const ids = lines.filter(line => /^listid:/u.test(line));
 const listId = ids[0]?.match(marker)?.[1];
 if (ids.length > 1 || (ids.length && !listId)) return;
 const definition = lines.filter(line => !/^listid:/u.test(line)).join('\n');
 const filter = parseSmartList(definition);
 if (!filter || (listId && !filter.list)) return;
 return { filter, listId, definition };
}

export function embedSmartList(source: string, lists: Snapshot['lists']): string | undefined {
 const parsed = parseEmbeddedSmartList(source);
 if (!parsed || parsed.listId) return;
 if (!parsed.filter.list) return parsed.definition;
 const matches = lists.filter(list => list.path === parsed.filter.list);
 if (!matches.length) return;
 const listId = matches[0]?.id;
 if (!listId) return matches.length === 1 ? parsed.definition : undefined;
 if (matches.length !== 1 || lists.filter(list => list.id === listId).length !== 1) return;
 const stable = parsed.definition + '\nlistid: ' + listId;
 return parseEmbeddedSmartList(stable) ? stable : undefined;
}

/** An explicit ID never falls back to the old path. Legacy filters keep exact-path behavior. */
export function resolveEmbeddedSmartScope(scope: string, lists: Snapshot['lists']) {
 const prefix = scope.startsWith(EMBEDDED_SMART_PREFIX) ? EMBEDDED_SMART_PREFIX : SMART_PREFIX;
 if (!scope.startsWith(prefix)) return { scope, missing: false };
 const parsed = parseEmbeddedSmartList(scope.slice(prefix.length));
 if (!parsed) return { scope, missing: false };
 if (!parsed.listId) return { scope: prefix === SMART_PREFIX ? scope : SMART_PREFIX + parsed.definition,
  filter: parsed.filter, missing: !!parsed.filter.list && !lists.some(list => list.path === parsed.filter.list) };
 const matches = lists.filter(list => list.id === parsed.listId);
 const path = matches[0]?.path;
 if (matches.length !== 1 || !path || /[\r\n]/u.test(path)) return { scope, filter: parsed.filter, missing: true };
 const next = parsed.definition.replace(/^list:[^\r\n]+/mu, () => 'list: ' + path);
 const filter = parseSmartList(next);
 if (filter?.list !== path) return { scope, filter: parsed.filter, missing: true };
 return { scope: SMART_PREFIX + next, filter, missing: false };
}

function stableSignature(source: string): string | undefined {
 const parsed = parseEmbeddedSmartList(source);
 if (!parsed?.listId) return;
 const rules = Object.entries(parsed.filter).filter(([key]) => key !== 'list').sort(([a], [b]) => a.localeCompare(b));
 return JSON.stringify([parsed.listId, rules]);
}

/** Find equivalent stable-ID blocks without treating examples or YAML as real embeds. */
export function hasEquivalentSmartEmbed(markdown: string, source: string): boolean {
 const signature = stableSignature(source);
 if (!signature) return !!generatedBlockRange(markdown, taskListBlock({ source }));
 const lines = markdown.split(/\r?\n/u);
 let start = 0;
 if (/^\uFEFF?---[ \t]*$/u.test(lines[0] ?? '')) {
  const end = lines.findIndex((line, index) => index > 0 && /^(---|\.\.\.)[ \t]*$/u.test(line));
  if (end < 0) return false;
  start = end + 1;
 }
 let marker: string | undefined;
 let body: string[] | undefined;
 let length = 0;
 for (let index = start; index < lines.length; index++) {
  const line = lines[index]!;
  const fence = /^ {0,3}([\x60]{3,}|~{3,})(.*)$/u.exec(line);
  if (!marker) {
   if (!fence?.[1]) continue;
   marker = fence[1];
   body = line.startsWith(marker) && marker[0] === '\x60' && fence[2]?.trim() === TASK_LIST_BLOCK ? [] : undefined;
   length = 0;
  } else if (fence && fence[1] && fence[1][0] === marker[0] && fence[1].length >= marker.length && !fence[2]?.trim()) {
   if (body && stableSignature(body.join('\n')) === signature) return true;
   body = undefined;
   marker = undefined;
  } else if (body) {
   length += line.length + 1;
   if (length > 2049) body = undefined;
   else body.push(line);
  }
 }
 return false;
}
export function taskListKind(source: string): BlockKind | undefined {
 const value = source.trim();
 return value === 'day' || value === 'related' ? value : parseEmbeddedSmartList(value) ? { source: value } : undefined;
}

export function taskListBlock(kind: BlockKind): string {
 return ['```' + TASK_LIST_BLOCK, typeof kind === 'string' ? kind : kind.source, '```'].join('\n');
}

export function noteTaskScope(kind: BlockKind, path: string, basename: string, property: unknown): string | undefined {
 if (typeof kind !== 'string') return EMBEDDED_SMART_PREFIX + kind.source;
 if (kind === 'related') return NOTE_SCOPE + path;
 const day = dailyNoteDate(property, basename);
 return day ? DAY_SCOPE + day : undefined;
}

export function noteTaskDefaults(scope: string, lists: Snapshot['lists']): Pick<NewTask, 'due' | 'lists' | 'related'> {
 if (scope.startsWith(DAY_SCOPE)) return { due: scope.slice(DAY_SCOPE.length), lists: [], related: [] };
 const path = scope.slice(NOTE_SCOPE.length);
 return lists.some(list => list.path === path && !list.archived)
  ? { lists: [path], related: [] }
  : { lists: [], related: [path] };
}

/** Match a complete, top-level generated block, including CRLF notes. */
export function generatedBlockRange(source: string, block: string): { start: number; end: number } | undefined {
 const newline = source.includes('\r\n') ? '\r\n' : '\n';
 const text = block.replaceAll('\n', newline);
 let start = source.indexOf(text);
 while (start >= 0) {
  const end = start + text.length;
  if ((start === 0 || source[start - 1] === '\n') &&
      (end === source.length || source.startsWith(newline, end)) &&
      isMarkdownBody(source.slice(0, start))) return { start, end };
  start = source.indexOf(text, end);
 }
 return undefined;
}
