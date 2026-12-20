import assert from 'node:assert/strict';
import { arch, cpus, platform, release, totalmem } from 'node:os';
import { performance } from 'node:perf_hooks';
import { setTimeout as sleep } from 'node:timers/promises';
import { TFile } from './obsidian.mjs';
import { ObsidianTaskStore } from '../../src/storage/obsidianTaskStore.ts';

function fixture(taskCount, ordinaryCount, indexed) {
 const listCount = Math.min(60, Math.max(1, Math.ceil(taskCount / 20)));
 const files = [];
 const byPath = new Map();
 const notes = new Map();
 const listeners = new Map();
 const stats = { scans: 0, reads: 0, metadata: 0, linkResolutions: 0 };
 function add(path, frontmatter, body) {
  const file = new TFile(path);
  const source = frontmatter ? '---\n' + JSON.stringify(frontmatter, null, 2) + '\n---\n\n' + body : body;
  files.push(file);
  byPath.set(path, file);
  notes.set(file, { source, frontmatter });
  return file;
 }
 const lists = Array.from({ length: listCount }, (_, index) =>
  add('ToDo/Lists/List-' + index + '.md', { type:'todo-list', id:'l-' + index, title:'List ' + index }, 'Project notes.\n'));
 const ordinary = Array.from({ length: ordinaryCount }, (_, index) =>
  add('Notes/Note-' + index + '.md', index % 4 === 0 ? { tags:['reference'], topic:'Example' } : undefined,
   'Synthetic reference note.\n\n' + 'Reusable technical information. '.repeat(12) + '\n'));
 const tasks = [];
 for (let index = 0; index < taskCount; index++) {
  const list = lists[index % lists.length];
  const due = '2030-01-' + String(index % 28 + 1).padStart(2, '0');
  const recurring = index % 25 === 0;
  tasks.push(add('ToDo/Tasks/Task-' + index + '.md', {
   type:'todo-task', id:'t-' + index, title:'Review task ' + index,
   status:index % 7 === 0 ? 'done' : index % 5 === 0 ? 'in-progress' : 'open',
   createdAt:'2029-12-01T10:00:00.000Z',
   ...(index % 4 === 0 || recurring ? { due } : {}),
   ...(index % 6 === 0 ? { todoPlanned:due } : {}),
   ...(index % 10 === 0 ? { important:true } : {}),
   ...(recurring ? { todoRepeat:{cadence:'daily', anchor:due, interval:1} } : {}),
   lists:index % 8 ? ['[[' + list.path.slice(0, -3) + ']]'] : [],
   related:ordinary.length && index % 3 === 0 ? ['[[' + ordinary[index % ordinary.length].path.slice(0, -3) + ']]'] : [],
  }, 'Synthetic project task, no personal data.\n\n' + 'Draft details for the checklist. '.repeat(index % 12) + '\n'));
 }
 const on = (kind, callback) => {
  const bucket = listeners.get(kind) ?? new Set();
  bucket.add(callback);
  listeners.set(kind, bucket);
  return { kind, callback };
 };
 const offref = ({ kind, callback }) => { listeners.get(kind)?.delete(callback); };
 const app = {
  vault: {
   getName: () => 'ToDo Dev', on, offref,
   getMarkdownFiles: () => { stats.scans++; return [...files]; },
   getAbstractFileByPath: path => byPath.get(path),
   read: async file => { stats.reads++; return notes.get(file).source; },
  },
  metadataCache: {
   on, offref,
   getFileCache: file => {
    stats.metadata++;
    return indexed ? { frontmatter:notes.get(file).frontmatter } : null;
   },
   getFirstLinkpathDest: target => {
    stats.linkResolutions++;
    return byPath.get(target) ?? byPath.get(target + '.md');
   },
  },
  workspace: { containerEl: { win:{setTimeout,clearTimeout} } },
 };
 const store = new ObsidianTaskStore(app);
 const change = (index = 0) => {
  const current = notes.get(tasks[index]);
  const before = current.frontmatter.title;
  current.frontmatter.title = before === 'Changed task' ? 'Review task ' + index : 'Changed task';
  current.source = current.source.replace(before, current.frontmatter.title);
  for (const listener of listeners.get('modify') ?? []) listener(tasks[index]);
  return current.frontmatter.title;
 };
 return { store, stats, listCount, change };
}

function percentile(values, percentileValue) {
 const sorted = [...values].sort((a,b) => a-b);
 return sorted[Math.max(0, Math.ceil(sorted.length * percentileValue) - 1)];
}
function summarize(samples) {
 const values = key => samples.map(sample => sample[key]);
 const ms = p => Number(percentile(values('ms'), p).toFixed(4));
 const range = key => [Math.min(...values(key)), Math.max(...values(key))];
 return {
  samples:samples.length, medianMs:ms(0.5), p95Ms:ms(0.95),
  scans:range('scans'), reads:range('reads'), metadata:range('metadata'), linkResolutions:range('linkResolutions'),
 };
}
async function measure(stats, snapshot) {
 const { scans, reads, metadata, linkResolutions } = stats;
 const start = performance.now();
 const result = await snapshot();
 return { result, stats:{ ms:performance.now() - start, scans:stats.scans-scans, reads:stats.reads-reads,
  metadata:stats.metadata-metadata, linkResolutions:stats.linkResolutions-linkResolutions } };
}
function assertContents(result, taskCount, listCount, ordinaryCount) {
 assert.equal(result.tasks.length, taskCount);
 assert.equal(result.lists.length, listCount);
 assert.equal(result.notes.length, ordinaryCount);
 assert.equal(result.issues.length, 0);
}
function count(position, fallback, min, max) {
 const input = process.argv[position];
 if (input === undefined) return fallback;
 const number = Number(input);
 if (!/^\d+$/.test(input) || !Number.isSafeInteger(number) || number < min || number > max) {
  throw new Error('Expected integer argument ' + position + ' in ' + min + '..' + max);
 }
 return number;
}
const tasks = count(2, 2000, 1, 20000), ordinary = count(3, 8000, 0, 100000), iterations = count(4, 9, 3, 30);
const cases = { coldIndexed:[], coldUnindexed:[], hot:[], afterIdle350ms:[], oneEdit:[], burstEdits:[], concurrentViews:[] };
for (let run = 0; run <= iterations; run++) {
 // Run zero primes JS/parser code but uses an independent, empty store.
 const collect = (key, stats) => { if (run > 0) cases[key].push(stats); };
 // Alternate which cold path goes first to avoid a fixed allocation/GC bias.
 for (const indexed of run % 2 ? [false,true] : [true,false]) {
  const {store,stats,listCount,change} = fixture(tasks, ordinary, indexed);
  try {
   const cold = await measure(stats, () => store.snapshot());
   assertContents(cold.result, tasks, listCount, ordinary);
   collect(indexed ? 'coldIndexed' : 'coldUnindexed', cold.stats);
   if (!indexed) continue;

   const hot = await measure(stats, () => store.snapshot());
   assert.strictEqual(hot.result, cold.result);
   collect('hot', hot.stats);
   await sleep(350); // Exclude the idle wait; cross the current 300ms projection TTL.
   const expired = await measure(stats, () => store.snapshot());
   assertContents(expired.result, tasks, listCount, ordinary);
   collect('afterIdle350ms', expired.stats);

   const title = change();
   const edit = await measure(stats, () => store.snapshot());
   assert.equal(edit.result.tasks.find(task => task.id === 't-0').title, title);
   collect('oneEdit', edit.stats);

   const nextTitle = change();
   const concurrent = await measure(stats, () => Promise.all(Array.from({length:6}, () => store.snapshot())));
   assert.ok(concurrent.result.every(result => result === concurrent.result[0]));
   assert.equal(concurrent.result[0].tasks.find(task => task.id === 't-0').title, nextTitle);
   collect('concurrentViews', concurrent.stats);

   const burst = Array.from({length:Math.min(tasks, 24)}, (_, index) => change(index));
   const synced = await measure(stats, () => store.snapshot());
   assert.deepEqual(synced.result.tasks.slice(0, burst.length).map(task => task.title), burst);
   collect('burstEdits', synced.stats);
  } finally { store.dispose(); }
 }
}
process.stdout.write(JSON.stringify({
 runtime:process.version, machine:{ os:platform() + ' ' + release(), arch:arch(), cpu:cpus()[0]?.model, logicalCpus:cpus().length, ramGiB:Math.round(totalmem()/2**30) },
 dataset:{ tasks, ordinary, lists:Math.min(60, Math.max(1, Math.ceil(tasks / 20))) },
 scenarios:Object.fromEntries(Object.entries(cases).map(([key, samples]) => [key, summarize(samples)])),
 }, null, 2) + '\n');
