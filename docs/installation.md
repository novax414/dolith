# Installation and upgrades

Dolith requires Obsidian 1.15.1 or later.

## Install from Obsidian

1. In Obsidian, open **Settings → Community plugins**. Turn off Restricted mode if it is enabled.
2. Select **Browse**, search for **Dolith**, then select **Install** and **Enable**.

You can also open the [Dolith community listing](https://community.obsidian.md/plugins/dolith) and select **Add to Obsidian**. Check **Settings → Community plugins** for updates.

## Install from a GitHub release

Use this alternative to install a specific version or if Dolith does not appear in **Browse**.

1. Download `main.js`, `manifest.json`, and `styles.css` from the same [Dolith release](https://github.com/novax414/dolith/releases).
2. Put the three files in `.obsidian/plugins/dolith/` inside your vault. Use your vault's custom configuration folder if you set one.
3. Reload Obsidian, then enable **Dolith** in **Settings → Community plugins**.

To update a manual installation, finish any edits, disable Dolith, replace those three files, then reload and re-enable the plugin.

On iPhone, use a file manager that shows hidden folders, or transfer the plugin through your vault configuration sync. Obsidian Sync requires the community plugin list options under **Vault configuration sync** to be enabled on each device. Once synced, reload Obsidian and check that Dolith is enabled. [Access the configuration folder](https://obsidian.md/help/configuration-folder) · [Obsidian Sync settings](https://obsidian.md/help/sync/settings)

## Switch from the old development build

1. Finish unsaved edits and back up your vault, including its configuration folder. If you sync the vault, let syncing finish and disable the old `obsidian-todo` plugin on every device.
2. Install and enable **Dolith**. Keep the existing Markdown files and old plugin folder while you verify the upgrade.
3. Check that the existing tasks appear and that **Settings → Dolith → Data folder** points to your intended location on each device. Reassign custom command hotkeys under Dolith's new plugin ID.
