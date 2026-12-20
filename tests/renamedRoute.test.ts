import { it } from 'node:test';
import assert from 'node:assert/strict';
import { renamedRoute } from '../src/ui/renamedRoute.ts';
import { EMBEDDED_SMART_PREFIX, resolveEmbeddedSmartScope } from '../src/domain/noteTaskBlock.ts';
import { parseSmartList, renameSmartListSource, smartPredicate } from '../src/domain/smartList.ts';
import { SMART_VIEWS } from '../src/domain/task.ts';
import type { Task } from '../src/domain/task.ts';
void it('updates only affected List routes after file or folder moves', () => {
 assert.equal(renamedRoute('ToDo/Lists/a.md','ToDo/Lists/a.md','ToDo/Lists/b.md'),'ToDo/Lists/b.md');
 assert.equal(renamedRoute('ToDo/Lists/a.md','ToDo/Lists','ToDo/New'),'ToDo/New/a.md');
 assert.equal(renamedRoute('ToDo/Lists2/a.md','ToDo/Lists','ToDo/New'),'ToDo/Lists2/a.md');
 assert.equal(renamedRoute('all','all','new'),'all');
});
void it('does not retarget built-in views when a same-named folder moves', () => {
 for (const route of [...SMART_VIEWS, 'search']) {
  assert.equal(renamedRoute(route, route, 'new-folder'), route);
 }
 assert.equal(renamedRoute('today.md', 'today.md', 'renamed.md'), 'renamed.md');
});
void it('keeps smart filters matched after a list or parent folder moves', () => {
 const old = 'ToDo/Lists/a.md';
 const moved = 'My Lists/a.md';
 const source = 'name: Work\r\nlist: ' + old + '\r\nimportant: yes';
 const changed = renameSmartListSource(source, 'ToDo/Lists', 'My Lists');
 assert.equal(changed, 'name: Work\r\nlist: ' + moved + '\r\nimportant: yes');
 const filter = parseSmartList(changed)!;
 const task: Task = { id: 'a', title: 'Review', status: 'open', path: 'Review.md', important: true, related: [], lists: [moved] };
 assert.equal(smartPredicate(filter, '2026-12-12', '2026-12-13')(task), true);
 assert.equal(renamedRoute('smart:' + source, old, moved), 'smart:' + changed);
 assert.equal(renamedRoute(EMBEDDED_SMART_PREFIX + source, old, moved), EMBEDDED_SMART_PREFIX + changed);
 const stable = EMBEDDED_SMART_PREFIX + source + '\nlistid: a';
 assert.equal(renamedRoute(stable, old, moved), stable);
 assert.equal(resolveEmbeddedSmartScope(stable, [{ title: 'Work', path: moved, id: 'a' }]).filter?.list, moved);
 assert.equal(renameSmartListSource(source, 'ToDo/List', 'My Lists'), source);
 assert.equal(renameSmartListSource('name: Work\ntext: ' + old, old, moved), 'name: Work\ntext: ' + old);
});
