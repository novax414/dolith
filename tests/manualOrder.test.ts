import assert from 'node:assert/strict';
import { it } from 'node:test';
import { appendMissing, moveWithinOrder, orderByKeys, readOrder } from '../src/domain/manualOrder.ts';
import { readViewPreferences, taskViewPreference } from '../src/ui/viewPreferences.ts';

void it('keeps known lists in place and appends unseen lists', () => {
 const order = appendMissing(['b', 'c'], ['a', 'b', 'c']);
 assert.deepEqual(orderByKeys(['a', 'b', 'c'], order, value => value), ['b', 'c', 'a']);
 assert.deepEqual(orderByKeys(['a', 'c'], order, value => value), ['c', 'a']);
 assert.deepEqual(orderByKeys(['a', 'b', 'c'], order, value => value), ['b', 'c', 'a']);
});

void it('reorders only visible siblings and keeps positions in other groups', () => {
 const order = ['a', 'other', 'b', 'c'];
 assert.deepEqual(moveWithinOrder(order, ['a', 'b', 'c'], 'a', 'c', true), ['b', 'other', 'c', 'a']);
 assert.deepEqual(moveWithinOrder(order, ['a', 'b', 'c'], 'c', 'a', false), ['c', 'other', 'a', 'b']);
 assert.deepEqual(moveWithinOrder(order, ['a', 'b', 'c'], 'c', 'other', false), order);
 assert.deepEqual(moveWithinOrder([], ['a', 'b', 'c'], 'b', 'a', false), ['b', 'a', 'c']);
});

void it('restores manual ordering across preference reloads and keeps other views independent', () => {
 const raw = { 'list:one': { layout: 'list', order: 'manual', direction: 'asc', showCompleted: true, manualOrder: ['b', 4, 'b', 'a'] } };
 const saved = readViewPreferences(raw);
 assert.deepEqual(readOrder(raw['list:one'].manualOrder), ['b', 'a']);
 assert.deepEqual(taskViewPreference(saved, 'list:one', 'one.md').manualOrder, ['b', 'a']);
 assert.equal(taskViewPreference(saved, 'list:two', 'two.md').order, 'date');
});
