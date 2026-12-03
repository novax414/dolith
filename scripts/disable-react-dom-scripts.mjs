import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { dirname } from 'node:path';

// React DOM 19.3.1 retains script resource support even if the app never uses it.
// Remove that capability from the bundled production renderer.
const upstreamHash = 'a319b413b7a19ee34422d9a12a8e7afd003c07846716d278ba1a0898e8cb6251';
const unsupportedScript = 'throw Error("Dolith does not render script elements.");';

/** @type {import('esbuild').Plugin} */
export const disableReactDomScripts = {
	name: 'disable-react-dom-scripts',
	setup(build) {
		build.onLoad({ filter: /[/\\]react-dom[/\\]cjs[/\\]react-dom-client\.production\.js$/ }, async ({ path }) => {
			const upstream = (await readFile(path, 'utf8')).replace(/\r\n/g, '\n');
			if (createHash('sha256').update(upstream).digest('hex') !== upstreamHash) {
				throw new Error('Review the Dolith script resource patch for the new React DOM renderer.');
			}

			const contents = upstream
				// Stop preinit and preinitModule from inserting executable scripts.
				.replace(/function preinitScript\([\s\S]*?(?=function getResource\()/,
					'function preinitScript() {}\nfunction preinitModuleScript() {}\n')
				// Async script resources would otherwise be inserted into the document head.
				.replace(/(function acquireResource\([\s\S]*?case "script":\n)[\s\S]*?(?=^ {6}case "void":)/m,
					'$1        ' + unsupportedScript + '\n')
				// Reject script JSX that reaches React's ordinary host-element path too.
				.replace(/(^ {16}case "script":\n) {18}nextResource = ownerDocument\.createElement\("div"\);[\s\S]*?(?=^ {16}case "select":)/m,
					'$1                  ' + unsupportedScript + '\n');

			return { contents, loader: 'js', resolveDir: dirname(path) };
		});
	},
};
