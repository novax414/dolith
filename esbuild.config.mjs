import esbuild from 'esbuild';
import process from 'process';
import { builtinModules } from 'node:module';
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { disableReactDomScripts } from './scripts/disable-react-dom-scripts.mjs';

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
	plugins: prod ? [disableReactDomScripts] : [],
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
	outfile: publicBuild ? releaseDir + '/main.js' : 'dist/dev/main.js',
	minify: prod,
});

if (prod) {
	try {
		await context.rebuild();
		if (publicBuild) {
			await mkdir(releaseDir, { recursive: true });
			const releaseText = ['manifest.json', 'styles.css', ...licenseFiles];
			await Promise.all(releaseText.map(async file => {
				const source = await readFile(file, 'utf8');
				await writeFile(releaseDir + '/' + file, source.replace(/\r\n?/g, '\n'), 'utf8');
			}));
			// The directory scanner expects the production entry point at the repository root.
			await copyFile(releaseDir + '/main.js', 'main.js');
		}
	} finally {
		await context.dispose();
	}
} else {
	await context.watch();
}
