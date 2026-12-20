import assert from 'node:assert/strict';
import test from 'node:test';
import { LatestRead } from '../src/application/LatestRead.ts';

function pending<T>() {
 let resolve!: (value: T) => void;
 let reject!: (error: Error) => void;
 const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no; });
 return { promise, resolve, reject };
}

void test('watcher and explicit refresh share an order, even when either is slower', async () => {
 const earlier = pending<string>(), latest = pending<string>();
 const reads = [earlier.promise, latest.promise];
 const reader = new LatestRead(() => reads.shift()!);
 const applied: string[] = [];
 const watch = reader.refresh(value => { applied.push('watch: ' + value); });
 const write = reader.refresh(value => { applied.push('write: ' + value); });
 latest.resolve('new view');
 await write;
 earlier.resolve('outdated');
 await watch;
 assert.deepEqual(applied, ['write: new view']);
});

void test('only the current refresh can report an error; disposal suppresses late results', async () => {
 const earlier = pending<string>(), latest = pending<string>(), closing = pending<string>();
 const reads = [earlier.promise, latest.promise, closing.promise];
 const reader = new LatestRead(() => reads.shift()!);
 const applied: string[] = [];
 const watch = reader.refresh(value => { applied.push(value); });
 const write = reader.refresh(value => { applied.push(value); });
 earlier.reject(new Error('stale failure'));
 await watch;
 latest.reject(new Error('current failure'));
 await assert.rejects(write, /current failure/);
 const late = reader.refresh(value => { applied.push(value); });
 reader.dispose();
 closing.resolve('should not render');
 await late;
 assert.deepEqual(applied, []);
});
