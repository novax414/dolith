import { build } from 'esbuild';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const dir = await mkdtemp(join(tmpdir(), 'dolith-benchmark-'));
try {
 const outfile = join(dir, 'storage.mjs');
 await build({ entryPoints:['tests/fixtures/storage-benchmark.mjs'], outfile, bundle:true,
  platform:'browser', external:['node:*'], format:'esm', alias:{obsidian:'./tests/fixtures/obsidian.mjs'} });
 // eslint-disable-next-line no-unsanitized/method -- Import the local bundle just generated in a unique directory.
 await import(pathToFileURL(outfile).href);
} finally { await rm(dir, {recursive:true, force:true}); }
