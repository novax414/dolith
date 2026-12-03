import { build } from 'esbuild';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
const dir = await mkdtemp(join(tmpdir(), 'todo-storage-'));
try {
 const outfile = join(dir, 'test.mjs');
 await build({ entryPoints: ['tests/fixtures/storage.mjs'], outfile, bundle: true, platform: 'browser', external: ['node:*'], format: 'esm', alias: { obsidian: './tests/fixtures/obsidian.mjs' } });
 // Import only the local bundle just generated in our unique temporary directory.
 // eslint-disable-next-line no-unsanitized/method -- Path belongs to the bundle generated above in a unique temporary directory.
 await import(pathToFileURL(outfile).href);
} finally { await rm(dir, { recursive: true, force: true }); }
