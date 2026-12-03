import obsidianmd from 'eslint-plugin-obsidianmd';
import globals from 'globals';
import { globalIgnores, defineConfig } from 'eslint/config';

export default defineConfig(
	globalIgnores([
		'node_modules',
		'dist',
		'esbuild.config.mjs',
		'version-bump.mjs',
		'versions.json',
		'main.js',
		'package.json',
		'package-lock.json',
		'tsconfig.json',
	]),
	{
		languageOptions: {
			globals: {
				...globals.browser,
			},
			parserOptions: {
				projectService: {
					allowDefaultProject: ['eslint.config.mts', 'manifest.json', 'scripts/disable-react-dom-scripts.mjs', 'tests/fixtures/*.mjs'],
				},
				tsconfigRootDir: import.meta.dirname,
				extraFileExtensions: ['.json'],
			},
		},
	},
	...obsidianmd.configs.recommended,
    // FileManager.trashFile permanently deletes when trashOption=none (host 1.15.0).
    // This explicit recoverable action uses public Vault.trash(file, false) to force .trash.
    { files: ['src/storage/trashRecoverably.ts'], rules: { 'obsidianmd/prefer-file-manager-trash-file': 'off' } },
    // The pinned Obsidian SDK declares display abstract. Settings use getSettingDefinitions at runtime.
    { files: ['src/ui/TodoSettings.ts'], rules: { 'obsidianmd/settings-tab/no-deprecated-display': 'off' } },
    // Headless host adapters implement Obsidian DOM extensions using the plain browser DOM.
    { files: ['tests/ui-review/**/*.tsx', 'tests/ui-review/obsidian-mock.ts'], rules: { 'obsidianmd/prefer-create-el': 'off' } },
	{ files: ['scripts/disable-react-dom-scripts.mjs', 'tests/**/*.ts', 'tests/**/*.mjs'], languageOptions: { globals: globals.node }, rules: { 'obsidianmd/no-nodejs-modules': 'off' } },
	{
		rules: {
			'obsidianmd/ui/sentence-case': ['warn', { brands: ['Obsidian To-Do', 'Markdown'] }],
		},
	},
);
