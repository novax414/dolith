import { it } from 'node:test';
import assert from 'node:assert/strict';
import { bodyText, editBodyText } from '../src/ui/bodyText.ts';
void it('projects the header separator without trimming or losing any Markdown content', () => {
 for (const source of ['Text','\nText','\r\nText','\n\nText','\n```\n  code\n```','\n']) {
  const edit = bodyText(source); assert.equal(edit.separator + edit.text, source);
 }
 const {separator,text}=bodyText('\nFirst line');assert.equal(text,'First line');assert.equal(separator+'Edited','\nEdited');
});

void it('keeps Windows line endings when textarea edits return normalized LF', () => {
 assert.equal(editBodyText('\r\nBefore\r\nSecond', '\r\n', 'After\nSecond'), '\r\nAfter\r\nSecond');
 assert.equal(editBodyText('\r\nFirst\nSecond', '\r\n', 'After\nSecond'), '\r\nAfter\nSecond');
 assert.equal(editBodyText('\nBefore\nSecond', '\n', 'After\nSecond'), '\nAfter\nSecond');
});
