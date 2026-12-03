import { Document, isMap, isScalar, isSeq, parseDocument } from 'yaml';
import type { YAMLMap, YAMLSeq } from 'yaml';
import { isoInstant } from '../domain/taskDates';

function propertyPairs(map: YAMLMap, key: string) {
 return map.items.filter(pair => isScalar(pair.key) && pair.key.value === key);
}

function normalizedOccurrence(occurrence: YAMLMap): { timestamp: string; signature: string; changed: boolean } | undefined {
 const timestamps = propertyPairs(occurrence, 'completedAt');
 const values: string[] = [];
 for (const { key, value } of timestamps) {
  if (!isScalar(key) || key.anchor || !isScalar(value) || value.anchor ||
      typeof value.value !== 'string' || value.value !== isoInstant(value.value)) return undefined;
  values.push(value.value);
 }
 if (!values.length) return undefined;
 const timestamp = values.reduce((a, b) => a < b ? a : b);
 const keep = timestamps[values.indexOf(timestamp)]!;
 const redundant = new Set(timestamps.filter(pair => pair !== keep));
 occurrence.items = occurrence.items.filter(pair => !redundant.has(pair));
 const comparable = occurrence.clone();
 comparable.set('completedAt', '1970-01-01T00:00:00.000Z');
 return { timestamp, signature: new Document(comparable).toString({ lineWidth: 0 }), changed: redundant.size > 0 };
}

function normalizeSequence(history: YAMLSeq): { signature: string; changed: boolean } | undefined {
 const rows = new Map<string, { occurrence: YAMLMap; timestamp: string; signature: string }>();
 let changed = false;
 for (const occurrence of history.items) {
  if (!isMap(occurrence) || propertyPairs(occurrence, 'plannedFor').length !== 1) return undefined;
  const planned = occurrence.get('plannedFor');
  if (typeof planned !== 'string') return undefined;
  const version = normalizedOccurrence(occurrence);
  if (!version) return undefined;
  const prior = rows.get(planned);
  if (prior && prior.signature !== version.signature) return undefined;
  if (!prior || version.timestamp < prior.timestamp) rows.set(planned, { occurrence, ...version });
  changed ||= version.changed || !!prior;
 }
 history.items = [...rows.values()].map(row => row.occurrence);
 return { signature: JSON.stringify([...rows.values()].map(row => row.signature)), changed };
}

export function hasDuplicateOccurrenceDates(history: unknown): boolean {
 if (!Array.isArray(history) || history.length < 2) return false;
 const dates = new Set<string>();
 const entries: unknown[] = history;
 for (const occurrence of entries) {
  if (!occurrence || typeof occurrence !== 'object' || !('plannedFor' in occurrence) || typeof occurrence.plannedFor !== 'string') continue;
  if (dates.has(occurrence.plannedFor)) return true;
  dates.add(occurrence.plannedFor);
 }
 return false;
}

// Text merges may duplicate a timestamp key, a history row, or the whole history block.
export function repairMergedOccurrenceYaml(source: string): string | undefined {
 const doc = parseDocument(source, { uniqueKeys: false });
 if (doc.errors.length || doc.warnings.length || !isMap(doc.contents) || doc.get('type') !== 'todo-task') return undefined;
 const histories = propertyPairs(doc.contents, 'todoOccurrences');
 if (!histories.length) return undefined;
 let baseline: YAMLSeq | undefined;
 let signature: string | undefined;
 let changed = histories.length > 1;
 for (const { key, value } of histories) {
  if (!isScalar(key) || key.anchor || !isSeq(value) || value.anchor) return undefined;
  const version = normalizeSequence(value);
  if (!version || (signature !== undefined && signature !== version.signature)) return undefined;
  if (!baseline) baseline = value;
  else {
   baseline.items.push(...value.items);
   if (!normalizeSequence(baseline)) return undefined;
  }
  signature = version.signature;
  changed ||= version.changed;
 }
 if (!changed) return undefined;
 const duplicates = new Set(histories.slice(1));
 doc.contents.items = doc.contents.items.filter(pair => !duplicates.has(pair));
 const result = doc.toString({ lineWidth: 0 }).replace(/\n$/, '');
 const strict = parseDocument(result);
 return strict.errors.length || strict.warnings.length ? undefined : result;
}
