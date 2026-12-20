# Release checklist

[Back to development](development.md)

## 1. Prepare and verify the candidate

- Read the diff against the last public tag. Keep internal files, vaults, test artefacts and local settings out of the public tree.
- Update the README, user guide and changelog for user-visible changes. Call out compatibility, migration and rollback constraints in [Installation and upgrades](installation.md).
- Check that `manifest.json`, `package.json` and the lockfile agree on the version, and that `versions.json` records the same minimum Obsidian version where applicable.
- Use Node.js 24 and npm 11 with the locked dependencies: `npm ci`, `npm test`, `npm run lint -- --max-warnings 0`, `npm audit --omit=dev --audit-level=high`, `npm run build`.
- Test the release build in a separate native vault on desktop and on a real phone. Include upgrade from the current public version using a copy of the data. Browser simulations do not prove mobile keyboard, native gestures, app lifecycle or sync behaviour.
- Verify that `dist/release/` contains `main.js`, `manifest.json`, `styles.css`, `LICENSE` and `THIRD_PARTY_NOTICES.md`. The plugin files must come from the same commit/build. Optionally use [Review branch](https://docs.obsidian.md/community-directory/manage-entry) as a preflight where the directory has access to the branch.

## 2. Create and inspect the draft

After release approval, update the public repository. Tag the exact approved commit with the manifest version, without a `v` prefix (for example `1.1.0`). Dispatch **Prepare Obsidian release draft** on that tag, not on a branch. The workflow tests and builds the exact tag and produces a GitHub release draft; public builds also attest the assets.

- Confirm the workflow passed on the tag and the draft points to the approved commit.
- Confirm the five files shown above are separate GitHub release assets. Obsidian installs the three plugin files; the licence and notices also travel with the standalone release. Do not attach test vaults.
- Replace the generated description with the curated changelog for this version. Make the upgrade warning visible and link to the installation guide.

## 3. Publish and verify

- Publish the inspected draft once approved. Existing plugins do not need a new submission to the Obsidian directory.
- Verify the new release and its assets on GitHub, then install or update from the community listing in a clean vault. Confirm the directory reports the new version and check the automated review for that version. A preview or older score is not the final result.
- If a public build has a regression, document it, point users to the [rollback instructions](installation.md#roll-back-to-101) where applicable, and prepare a versioned fix. Do not overwrite assets of a published release.

Official references: [Submit or update a plugin](https://docs.obsidian.md/plugins/releasing/submit-plugin) · [Manage a directory entry and preview review](https://docs.obsidian.md/community-directory/manage-entry).
