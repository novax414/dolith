/** Hide one existing Markdown header/body separator in the editor, retaining it on write. */
export function bodyText(body: string): { separator: string; text: string } {
 const separator = /^\r?\n/.exec(body)?.[0] || '';
 return { separator, text: body.slice(separator.length) };
}

/** A textarea exposes LF even when the original note uses Windows line endings. */
export function editBodyText(body: string, separator: string, text: string): string {
 const newline = body.includes('\r\n') && !/(?:^|[^\r])\n/.test(body) ? '\r\n' : '\n';
 return separator + text.replace(/\r\n?|\n/g, newline);
}
