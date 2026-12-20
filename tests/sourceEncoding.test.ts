import { it } from 'node:test';
import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
void it('production source is valid UTF-8 without replacement glyphs', async () => {
 const files = (await readdir('src', { recursive: true })).filter(path => /\.tsx?$/.test(path)).map(path => join('src', path));
 for (const path of [...files, 'styles.css']) {
  const text = new TextDecoder('utf-8', { fatal: true }).decode(await readFile(path));
  assert.ok(!/[\uFFFD\u2500-\u257F\u0080-\u009F]/u.test(text), 'Suspicious encoding glyph in ' + path);
 }
});
