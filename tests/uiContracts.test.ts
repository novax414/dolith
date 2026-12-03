import { build } from 'esbuild';
import { mkdtemp, rm } from 'node:fs/promises'; import { tmpdir } from 'node:os'; import { join } from 'node:path'; import { pathToFileURL } from 'node:url';
const dir = await mkdtemp(join(tmpdir(), 'todo-ui-contracts-'));
try {
 const outfile = join(dir, 'test.cjs');
 await build({ entryPoints: ['tests/fixtures/ui-contracts.mjs'], outfile, bundle: true, platform: 'node', external: ['node:*'], format: 'cjs', alias: { obsidian: './tests/fixtures/ui-contract-host.mjs' }, define: { 'process.env.NODE_ENV': '"production"' }, jsx: 'automatic' });
 // eslint-disable-next-line no-unsanitized/method -- Import our freshly generated local test bundle only.
 await import(pathToFileURL(outfile).href);
} finally { await rm(dir, { recursive: true, force: true }); }
