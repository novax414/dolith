import { hasOpenFence } from './markdownFence.ts';
import { stepsBlock } from './steps.ts';

export function copyTitle(title: string): string {
 const suffix = ' (copy)';
 const stem = title.slice(0, 180 - suffix.length).replace(/[\uD800-\uDBFF]$/u, '').trimEnd();
 return stem + suffix;
}

/** Reset only checked boxes in the final managed block. Preserve all other bytes. */
export function copyBody(body: string): string {
 const block = stepsBlock(body);
 if (!block?.block || !block.steps.some(step => step.done)) return body;
 const prefix = body.slice(0, -block.block.length);
 if (hasOpenFence(prefix)) return body;
 return prefix + block.block.replace(/^- \[[xX]\] /gm, '- [ ] ');
}
