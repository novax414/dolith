# Develop Dolith

[Back to Dolith](../README.md)

Use Node.js 24 and run these commands from the repository root.

```sh
npm ci
npm test
npm run lint -- --max-warnings 0
```

## Builds

| Command | Output | Use |
| --- | --- | --- |
| `npm run dev` | `dist/dev/main.js` | Watch source changes for ToDo Dev. |
| `npm run build:dev` | `dist/dev/main.js` | Type-check and build for ToDo Dev. |
| `npm run build` | `main.js` and `dist/release/` | Type-check and produce the same public build for the Obsidian scanner and releases. |
| `npm run build:release` | Same as `npm run build` | Alias for the public build. |

The development builds run in a test vault named **ToDo Dev**. Copy `dist/dev/main.js` and the root `manifest.json` and `styles.css` into that vault's `.obsidian/plugins/dolith/` directory, reload Obsidian, and enable Dolith. Recopy `main.js` after a watch build and `styles.css` when styles change. Use test tasks when checking file changes.

The release build includes the license and third-party notices. To test it in a different vault, follow the [manual installation steps](installation.md#install-from-a-github-release) using the files in `dist/release/`. Keep a single Dolith installation active per vault.

Production builds remove React DOM's unused script insertion support using a [build-time patch](../scripts/disable-react-dom-scripts.mjs). Both Dolith and the directory scanner build from this same patch and the committed lockfile. The patch checks the exact upstream renderer before applying. Review it and test the production UI when updating React DOM.

To reproduce the release, check out its tag and use `npm ci` with the committed lockfile before building. The lockfile includes esbuild's platform binaries as optional dependencies. Installation scripts are disabled in `.npmrc`, so keep optional dependencies enabled. The release workflow checks that the tag, manifest, and compatibility table agree and audits production dependencies. The npm overrides in `package.json` apply to the development lint toolchain. Remove them when the affected upstream ranges resolve to patched versions.

For simulated desktop and narrow layouts, see the [isolated UI test harness](../tests/ui-review/README.md).

## Bump the release version

Replace `X.Y.Z` with the new version and run these commands from a clean working tree.

```sh
npm version X.Y.Z --no-git-tag-version
npm run version
```

The first command updates `package.json` and `package-lock.json`. With `ignore-scripts=true`, it skips the version lifecycle script. The explicit second command updates and stages `manifest.json` and `versions.json`. Check that both package versions, the lockfile root entry, and the manifest agree, and that `versions.json` maps the new version to the manifest’s `minAppVersion`. Commit all four files before creating the matching release tag.

## Project credits

Dolith started from the [Obsidian Sample Plugin](https://github.com/obsidianmd/obsidian-sample-plugin/tree/07ceb81d1fb3384af611ebf665a1ec42a7e5926d). See the [MIT License](../LICENSE) and [third-party notices](../THIRD_PARTY_NOTICES.md) for the template and bundled libraries.
