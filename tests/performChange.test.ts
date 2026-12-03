import { it } from 'node:test';
import assert from 'node:assert/strict';
import { performChange } from '../src/ui/performChange.ts';
void it('distinguishes saved changes from failures to refresh the display', async () => {
 let writes = 0;
 const result = await performChange(async () => { writes++; }, () => Promise.reject(new Error('offline')));
 assert.equal(writes, 1);
 assert.equal(result.applied, true);
 assert.ok('refreshError' in result);
});
void it('does not refresh after a failed write', async () => {
 let refreshed = false;
 const result = await performChange(() => Promise.reject(new Error('write failed')), async () => { refreshed = true; return []; });
 assert.equal(result.applied, false);
 assert.equal(refreshed, false);
});
