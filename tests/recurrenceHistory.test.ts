import assert from 'node:assert/strict';
import { it } from 'node:test';
import { nextOccurrence, readRepeat } from '../src/domain/recurrence.ts';

void it('skips previously completed slots after a manual move to an earlier date', () => {
 const rule = readRepeat({ cadence: 'daily', interval: 1, anchor: '2099-01-01' });
 const history = new Set(['2099-01-03', '2099-01-04', '2099-01-06']);
 assert.equal(nextOccurrence(rule, '2099-01-02', '2098-12-30', history), '2099-01-05');
});

void it('skips a completed month without re-anchoring a relative repeat to a clamped date', () => {
 const rule = readRepeat({ cadence: 'monthly', interval: 1, anchor: '2099-01-01', afterCompletion: true });
 assert.equal(nextOccurrence(rule, '2099-01-30', '2099-01-31', new Set(['2099-02-28'])), '2099-03-31');
});
