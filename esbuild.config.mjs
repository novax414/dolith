import esbuild from 'esbuild';
import process from 'process';
import { builtinModules } from 'node:module';
import { copyFile, mkdir, readFile } from 'node:fs/promises';

const licenseFiles = ['LICENSE', 'THIRD_PARTY_NOTICES.md'];
// Obsidian's catalog installs main.js without the standalone license files.
const licenseTexts = await Promise.all(licenseFiles.map(file => readFile(file, 'utf8')));
const banner = [
	'Dolith | Builds include the following license notices.',
	...licenseTexts.map(text => text.trim()),
].join('\n\n').split(/\r?\n/).map(line => '// ' + line).join('\n');

const publicBuild = process.argv[2] === 'release';
const prod = publicBuild || process.argv[2] === 'production';
const releaseDir = 'dist/release';

const context = await esbuild.context({
	banner: {
		js: banner,
	},
	entryPoints: ['src/main.ts'],
	define: { __TODO_PUBLIC_BUILD__: JSON.stringify(publicBuild) },
	bundle: true,
	loader: { '.svg': 'dataurl' },
	external: [
		'obsidian',
		'electron',
		'@codemirror/autocomplete',
		'@codemirror/collab',
		'@codemirror/commands',
		'@codemirror/language',
		'@codemirror/lint',
		'@codemirror/search',
		'@codemirror/state',
		'@codemirror/view',
		'@lezer/common',
		'@lezer/highlight',
		'@lezer/lr',
		...builtinModules,
	],
	format: 'cjs',
	target: 'es2021',
	logLevel: 'info',
	sourcemap: prod ? false : 'inline',
	treeShaking: true,
	outfile: publicBuild ? releaseDir + '/main.js' : 'main.js',
	minify: prod,
});

if (prod) {
	try {
		await context.rebuild();
		if (publicBuild) {
			await mkdir(releaseDir, { recursive: true });
			await Promise.all(['manifest.json', 'styles.css', ...licenseFiles].map(file =>
				copyFile(file, releaseDir + '/' + file)));
		}
	} finally {
		await context.dispose();
	}
} else {
	await context.watch();
}
