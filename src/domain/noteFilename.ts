function titleStem(title: string): string {
 // eslint-disable-next-line no-control-regex -- Control characters are invalid in portable filenames.
 const stem = title.normalize('NFC').replace(/[\\/:*?"<>|#[\]^\u0000-\u001f]/g, '-')
  .replace(/^[. ]+/, '').slice(0, 70).replace(/[\uD800-\uDBFF]$/u, '').replace(/[. ]+$/, '');
 if (/^(?:CON|PRN|AUX|NUL|(?:COM|LPT)[1-9¹²³])(?:\.|$)/i.test(stem)) return '_' + stem;
 return stem || 'Untitled';
}

export function noteFilename(title: string, number = 1, identitySuffix = ''): string {
 return titleStem(title) + (identitySuffix ? ' - ' + identitySuffix : '') + (number === 1 ? '' : ' (' + number + ')') + '.md';
}

export function noteIdentitySuffix(id?: string): string {
 return id && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id) ? id.replace(/-/g, '').slice(0, 12).toLowerCase() : '';
}

export function filenameMatchesTitle(path: string, title: string, id?: string): boolean {
 const filename = path.slice(path.lastIndexOf('/') + 1).normalize('NFC');
 const identity = noteIdentitySuffix(id);
 if (filename === noteFilename(title) || filename === noteFilename(title, 1, identity)) return true;
 const suffix = / \(([2-9]|[1-9]\d+)\)\.md$/.exec(filename);
 if (!suffix) return false;
 const number = Number(suffix[1]);
 return filename === noteFilename(title, number) || filename === noteFilename(title, number, identity);
}
