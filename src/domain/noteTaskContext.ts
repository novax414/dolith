import { isDate } from './task.ts';
import { hasOpenFence } from './markdownFence.ts';

export function dailyNoteDate(property: unknown, basename: string): string | undefined {
 if (isDate(property)) return property;
 return property == null && isDate(basename) ? basename : undefined;
}

export function isMarkdownBody(previous: string): boolean {
 const lines = previous.split(/\r?\n/);
 if (/^\uFEFF?---[ \t]*$/.test(lines[0] ?? '')) {
  const end = lines.findIndex((line, index) => index > 0 && /^(---|\.\.\.)[ \t]*$/.test(line));
  if (end < 0) return false;
  return !hasOpenFence(lines.slice(end + 1).join('\n'));
 }
 return !hasOpenFence(previous);
}

export function plainCheckbox(line: string): { title: string; prefix: string } | undefined {
 const match = /^( {0,3}[-+*] +)\[ \] +(\S.*)$/.exec(line);
 if (!match?.[1] || !match[2]) return undefined;
 const title = match[2].trim();
 // Dates, recurrence, IDs and reserved Tasks markers carry semantics beyond a plain checkbox.
 if (title.length > 180 || /\[\[|!?\[[^\]]+\]\(/.test(title) || /\s\^[\w-]+$|(?:⏰|📅|📆|🏁|✅|🛫|⏳|🔁|⏫|🔼|🔽|⏬|🔺|➕|🆔|⛔|❌|🏎)|\[(?:due|scheduled|start|completion|repeat|recurrence|priority|created|cancelled|id|dependsOn)::/iu.test(title)) return undefined;
 return { prefix: match[1], title };
}

export type TasksBase = 'related' | 'day';

export function embeddedTasksBase(kind: TasksBase, legacy = false): string {
 const context = kind === 'related'
  ? '    - or:\n        - lists.contains(this)\n        - related.contains(this)'
  : "    - 'due != null && date(due) == date(if(this.todoDay, this.todoDay, this.file.basename))'";
 return [
  '```base',
  'filters:',
  '  and:',
  '    - \x27type == "todo-task"\x27',
  '    - \x27status != "done"\x27',
  context,
  'formulas:',
  "  taskState: 'if(status == \"in-progress\", \"In progress\", \"To do\")'",
  ...(legacy ? [] : [
   '  taskLink: '+JSON.stringify('file.asLink(if(title, title, file.basename))'),
   '  priority: '+JSON.stringify('if(important == true, icon("star"), "")'),
  ]),
  'properties:',
  ...(legacy ? [] : [
   '  formula.taskLink:',
   '    displayName: Task',
   '  formula.priority:',
   '    displayName: Important',
   '  note.due:',
   '    displayName: Due date',
  ]),
  '  formula.taskState:',
  '    displayName: Status',
  'views:',
  '  - type: table',
  '    name: ' + (kind === 'related' ? 'Open tasks for this note' : 'Planned tasks'),
  '    order:',
  legacy ? '      - file.name' : '      - formula.taskLink',
  ...(legacy || kind === 'related' ? ['      - note.due'] : []),
  '      - formula.taskState',
  legacy ? '      - note.important' : '      - formula.priority',
  '    sort:',
  '      - property: note.due',
  '        direction: ASC',
  '```',
 ].join('\n');
}
