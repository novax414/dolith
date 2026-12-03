import assert from 'node:assert/strict';
import { it } from 'node:test';
import { runInNewContext } from 'node:vm';
import { build } from 'esbuild';
import { allowsVault } from '../src/vaultAccess.ts';

void it('keeps the unbundled development guard active', () => {
 assert.equal(allowsVault('ToDo Dev'), true);
 assert.equal(allowsVault('Work'), false);
});

void it('allows arbitrary vault names only in the public bundle', async () => {
 for (const publicBuild of [false, true]) {
  const bundle = await build({
   entryPoints: ['src/vaultAccess.ts'],
   bundle: true,
   format: 'cjs',
   write: false,
   define: { __TODO_PUBLIC_BUILD__: JSON.stringify(publicBuild) },
  });
  const exported: { exports: { allowsVault?: typeof allowsVault } } = { exports: {} };
  runInNewContext(bundle.outputFiles[0]!.text, { module: exported });
  assert.equal(exported.exports.allowsVault?.('ToDo Dev'), true);
  assert.equal(exported.exports.allowsVault?.('Release QA Alpha'), publicBuild);
  assert.equal(exported.exports.allowsVault?.('Release QA Beta'), publicBuild);
 }
});
