import { it } from 'node:test';
import assert from 'node:assert/strict';
import { renamedRoute } from '../src/ui/renamedRoute.ts';
void it('updates only affected List routes after file or folder moves', () => {
 assert.equal(renamedRoute('ToDo/Lists/a.md','ToDo/Lists/a.md','ToDo/Lists/b.md'),'ToDo/Lists/b.md');
 assert.equal(renamedRoute('ToDo/Lists/a.md','ToDo/Lists','ToDo/New'),'ToDo/New/a.md');
 assert.equal(renamedRoute('ToDo/Lists2/a.md','ToDo/Lists','ToDo/New'),'ToDo/Lists2/a.md');
 assert.equal(renamedRoute('all','all','new'),'all');
});
