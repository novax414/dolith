# Develop Dolith

[Back to Dolith](../README.md)

Use Node.js 24 and npm 11. Run these commands from the repository root.

```sh
npm ci
npm test
npm run lint -- --max-warnings 0
npm run build
```

## Builds

| Command | Output | Use |
| --- | --- | --- |
| `npm run dev` | `dist/dev/main.js` | Watch source changes for ToDo Dev. |
| `npm run build:dev` | `dist/dev/main.js` | Type-check and build for ToDo Dev. |
| `npm run build` | `main.js` and `dist/release/` | Type-check and produce the same public build for the Obsidian scanner and releases. |
| `npm run build:release` | Same as `npm run build` | Alias for the public build. |

The development builds run in a test vault named **ToDo Dev**. Copy `dist/dev/main.js` and the root `manifest.json` and `styles.css` into that vault's `.obsidian/plugins/dolith/` directory, reload Obsidian, and enable Dolith. Recopy `main.js` after a watch build and `styles.css` when styles change. Use test tasks when checking file changes.

The release build includes the licence and third-party notices in the bundle and copies them into `dist/release/`. To test it in a different vault, follow the [manual installation steps](installation.md#install-from-a-github-release) using the files in `dist/release/`. Keep a single Dolith installation active per vault.

The production build retains the public plugin’s build-time restriction on React DOM script insertion. The transform checks the expected upstream renderer hash and fails the build if the renderer changes. When updating React DOM, review the transform rather than bypassing that check.

To reproduce the release, check out its tag and use `npm ci` with the committed lockfile before building. The lockfile includes esbuild's platform binaries as optional dependencies. Installation scripts are disabled in `.npmrc`, so keep optional dependencies enabled. The release workflow checks that the tag, manifest, and compatibility table agree and audits production dependencies. The npm overrides in `package.json` apply to the development lint toolchain. Remove them when the affected upstream ranges resolve to patched versions.

For simulated desktop and narrow layouts, see the [isolated UI test harness](../tests/ui-review/README.md). Test storage changes and touch, keyboard and lifecycle behaviour in an isolated native vault as well.

For the publishing procedure, see the [release checklist](releasing.md).

## Project credits

Dolith started from the [Obsidian Sample Plugin](https://github.com/obsidianmd/obsidian-sample-plugin/tree/07ceb81d1fb3384af611ebf665a1ec42a7e5926d). See the [MIT License](../LICENSE) and [third-party notices](../THIRD_PARTY_NOTICES.md) for the template and bundled libraries.
