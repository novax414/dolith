import { App, parseYaml } from 'obsidian';
import { hasDuplicateOccurrenceDates, repairMergedOccurrenceYaml } from './mergedOccurrenceYaml';
export function noteProperties(text: string): Record<string, unknown> {
	const match = /^\uFEFF?---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(text);
	if (!match) throw new Error('Missing YAML properties.');
	const yaml = match[1]!;
	let value: unknown;
	try { value = parseYaml(yaml); }
	catch (error) {
		const repaired = yaml.includes('todoOccurrences:') ? repairMergedOccurrenceYaml(yaml) : undefined;
		if (repaired === undefined) throw error;
		value = parseYaml(repaired);
	}
	if (value && typeof value === 'object' && 'todoOccurrences' in value && hasDuplicateOccurrenceDates(value.todoOccurrences)) {
		const repaired = repairMergedOccurrenceYaml(yaml);
		if (repaired !== undefined) value = parseYaml(repaired);
	}
	if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid YAML properties.');
	return value as Record<string, unknown>;
}
export function wikiLink(path: string): string {
	if (/[[\]#|\r\n]/.test(path)) throw new Error('This note path contains characters that cannot be used in a link.');
	return `[[${path.replace(/\.md$/, '')}]]`;
}

export function bodyOf(source: string): string {
 const header = /^\uFEFF?---\r?\n[\s\S]*?\r?\n---(?:\r?\n|$)/.exec(source);
 if (!header) throw new Error('Missing YAML properties.');
 return source.slice(header[0].length);
}
export function resolveNoteLink(app: App, link: string, sourcePath: string): string {
 const wiki = link.startsWith('[[') && link.endsWith(']]');
 let target = wiki ? link.slice(2, -2).split('|')[0]! : link;
 const markdown = /^\[[^\]]*\]\(<?(.*?)>?\)$/.exec(target);
 if (markdown) target = markdown[1]!;
 target = target.split('#')[0]!;
 if (!wiki) {
  try { target = decodeURIComponent(target); }
  catch { /* Literal percent signs are also valid in vault paths. */ }
 }
 return app.metadataCache.getFirstLinkpathDest(target, sourcePath)?.path || link;
}
