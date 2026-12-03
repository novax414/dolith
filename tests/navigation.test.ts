import { it } from 'node:test';
import assert from 'node:assert/strict';
import { navigationTarget } from '../src/ui/navigationTarget.ts';
void it('native recent task leaf wins over stale focus bookkeeping', () => {
	const left = {}; const right = {}; const sidebar = {};
	assert.equal(navigationTarget([left, right], right, left), right);
	assert.equal(navigationTarget([left, right], sidebar, right), right);
});
void it('closed or foreign-window leaves are never selected', () => {
	const current = {}; const closed = {};
	assert.equal(navigationTarget([current], closed, closed), current);
	assert.equal(navigationTarget([], closed, closed), undefined);
});
