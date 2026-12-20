# Installation and upgrades

[Back to Dolith](../README.md)

Dolith requires Obsidian 1.15.1 or later.

## Install from Obsidian

1. Open **Settings → Community plugins**. Turn off Restricted mode if needed.
2. Select **Browse**, search for **Dolith**, then select **Install** and **Enable**.

You can also open the [Dolith community listing](https://community.obsidian.md/plugins/dolith) and select **Add to Obsidian**. For a plugin installed through Obsidian, check **Settings → Community plugins** for updates. Release assets on GitHub are for manual installs.

## Upgrade from Dolith 1.0.1

1. Finish any open edits, let sync settle if you use it, and back up your vault and its configuration folder. Keep a backup of any local drafts you still need.
2. Update Dolith through Community plugins or use the manual steps below. Keep the existing Dolith configuration folder and your task and list notes.
3. Verify that your existing tasks, lists and note links still appear, and that **Settings → Dolith → Data folder** points to your intended location on that device.

Update **every device that edits the same vault** before using 1.1.0's new planning features with recurring tasks, completion-based repeat rules, or Smart list note blocks. Dolith 1.0.1 does not display completion-based tasks or render Smart list note blocks, and it does not apply the 1.1.0 planning rules when completing a recurring task. The Markdown files remain in the vault. If you have more than one device, wait for the updated devices to finish syncing before trying the new features.

### Roll back to 1.0.1

Before changing versions, stop editing on all synced devices, pause sync, and copy your current notes and configuration to a separate backup. Keep that copy so you don't lose work added since the upgrade. In a separate vault, restore the pre-upgrade backup and verify it with 1.0.1. To retain newer edits, first review and reconcile the changed notes with your backup. In 1.1.0, change any completion-based repeat rules you still want to use in 1.0.1 to calendar-based rules. Keep new Smart list blocks in Markdown or remove them; older Dolith versions do not render them. Once you've verified the notes, install all three files from the same 1.0.1 release on each device. Resume sync only after all devices are set to the intended version and you've verified which copy of the vault to keep.

## Install from a GitHub release

1. Download `main.js`, `manifest.json`, and `styles.css` from the same [Dolith release](https://github.com/novax414/dolith/releases).
2. Put those files in `.obsidian/plugins/dolith/` inside your vault. If you use a custom Obsidian configuration folder, use that instead of `.obsidian`.
3. Reload Obsidian, then enable **Dolith** in **Settings → Community plugins**.

To update a manual installation, finish any edits, disable Dolith, replace those three files, then reload and re-enable the plugin.

On iPhone, prefer installing from **Community plugins**. For a manual install, transfer the plugin folder with a file manager that can access your vault’s note and configuration folders, or use Obsidian Sync with the relevant community plugin options enabled under **Vault configuration sync** on each device. Once transferred, reload Obsidian and check that Dolith is enabled. Confirm that your task notes themselves are also included in sync. [Access the configuration folder](https://obsidian.md/help/configuration-folder) · [Obsidian Sync settings](https://obsidian.md/help/sync/settings)

## Switch from the old development build

1. Finish unsaved edits and back up your vault, including its configuration folder. If you sync the vault, let syncing finish and disable the old `obsidian-todo` plugin on every device.
2. Install and enable **Dolith**. Keep the existing Markdown files and old plugin folder while you verify the upgrade.
3. Check that the existing tasks appear and that **Settings → Dolith → Data folder** points to your intended location on each device. Reassign custom command hotkeys under Dolith's new plugin ID.
