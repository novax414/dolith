import { hasOpenFence } from './markdownFence.ts';

const START = '<!-- obsidian-todo:steps -->';
const END = '<!-- /obsidian-todo:steps -->';

export interface Step { text: string; done: boolean }
interface StepsBlock { description: string; steps: Step[]; block: string; newline: string; fenced?: true }


export function stepsBlock(body: string): StepsBlock | undefined {
 const newline = body.includes('\r\n') ? '\r\n' : '\n';
 const starts = [...body.matchAll(/^<!-- obsidian-todo:steps -->\r?$/gm)];
 const ends = [...body.matchAll(/^<!-- \/obsidian-todo:steps -->\r?$/gm)];
 const end = ends.at(-1)?.index;
 const start = starts.at(-1)?.index;
 if (start === undefined && end === undefined) return hasOpenFence(body) ? undefined : { description: body, steps: [], block: '', newline };
 // A complete managed block must be the final region. Inline marker text is ordinary Markdown.
 if (start === undefined || end === undefined || end < start || body.slice(end + END.length).trim()) {
  // Properly closed code examples can contain the reserved marker lines.
  if (!hasOpenFence(body) && [...starts, ...ends].every(marker => hasOpenFence(body.slice(0, marker.index)))) {
   return { description: body, steps: [], block: '', newline };
  }
  return;
 }
 // Keep trailing bytes separate during description edits, but never mutate an ambiguous
 // block that might instead be part of a Markdown code example.
 const fenced = hasOpenFence(body.slice(0, start));
 // The final line ending before the marker belongs to the block layout, not the editable description.
 const description = body.slice(0, start).replace(/\r?\n$/, '');
 const inner = body.slice(start + START.length, end);
 const lines = inner.split(/\r?\n/).slice(1, -1);
 const steps: Step[] = [];
 for (const line of lines) {
  const match = /^- \[([ xX])\] (.+)$/.exec(line);
  if (!match) return;
  steps.push({ text: match[2]!, done: match[1] !== ' ' });
 }
 return { description, steps, block: body.slice(start), newline, ...(fenced && { fenced: true }) };
}

export function updateSteps(body: string, change: (steps: Step[]) => Step[]): string {
 const block = stepsBlock(body);
 if (!block) throw new Error('The Steps block was changed in Markdown. Open the note to edit it.');
 if (block.fenced) throw new Error('Close the code fence in the description before editing steps.');
 const steps = change(block.steps);
 if (steps.some(step => !step.text.trim() || /[\r\n]/.test(step.text))) throw new Error('Enter a step on one line.');
 const lines = [START, ...steps.map(step => '- [' + (step.done ? 'x' : ' ') + '] ' + step.text), END];
 const prefix = block.block ? body.slice(0, -block.block.length) : blockPrefix(block.description, block.newline);
 return prefix + lines.join(block.newline) + block.newline;
}

export function updateDescription(body: string, description: string): string {
 const block = stepsBlock(body);
 if (!block?.block) return description;
 return blockPrefix(description, block.newline) + block.block;
}

function blockPrefix(description: string, newline: string): string {
 return description ? description + newline : '';
}
