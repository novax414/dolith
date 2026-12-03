import { isMap, isNode, isSeq, parseDocument, visit } from 'yaml';
import { hasDuplicateOccurrenceDates, repairMergedOccurrenceYaml } from './mergedOccurrenceYaml';

/** Edit only owned Properties. Body-only edits keep the entire header byte-for-byte. */
export function editDocument(source: string, changes: Record<string, unknown>, body: string): string {
 const header = /^(\uFEFF?---\r?\n)([\s\S]*?)(\r?\n---(?:\r?\n|$))/.exec(source);
 if (!header) throw new Error('Missing YAML properties.');
 const yaml = header[2]!;
 if (!Object.keys(changes).length && !yaml.includes('todoOccurrences:')) return header[0] + body;
 let doc = parseDocument(yaml);
 const sequence = doc.get('todoOccurrences', true);
 const history = isSeq(sequence) ? sequence.items.map(item => ({ plannedFor: isMap(item) ? item.get('plannedFor') : undefined })) : undefined;
 const needsRepair = yaml.includes('todoOccurrences:') && (doc.errors.length > 0 || hasDuplicateOccurrenceDates(history));
 const repaired = needsRepair ? repairMergedOccurrenceYaml(yaml) : undefined;
 if (repaired !== undefined) doc = parseDocument(repaired);
 if (!Object.keys(changes).length && repaired === undefined) return header[0] + body;
 if (doc.errors.length || doc.warnings.length || !isMap(doc.contents)) throw new Error('These Properties cannot be safely edited. Open as Markdown.');
 for (const [key, value] of Object.entries(changes)) {
  const existing = doc.get(key, true);
  if (isNode(existing)) visit(existing, { Node: (_key, node) => {
   if ('anchor' in node && node.anchor) throw new Error('Anchored task fields must be edited as Markdown to preserve their references.');
  } });
  if (value === undefined) doc.delete(key); else doc.set(key, value);
 }
 const newline = source.includes('\r\n') ? '\r\n' : '\n';
 return (source.startsWith('\uFEFF') ? '\uFEFF' : '') + '---' + newline + doc.toString({ lineWidth: 0 }).replace(/\r?\n/g, newline) + '---' + newline + body;
}
