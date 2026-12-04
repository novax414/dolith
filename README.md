<h1><img src="assets/logo.svg" alt="" width="40" height="40" align="absmiddle"> Dolith</h1>

**Simple by design. Powerful when needed.**

Dolith is a Markdown-native task manager for Obsidian, designed for desktop and mobile. Capture a task in seconds, then plan your day or manage a project from its own note. Tasks and lists are ordinary Markdown notes in your vault. You can read and edit them even with Dolith disabled.

![Dolith in Obsidian with its navigation sidebar, the Studio refresh list, and a task detail](assets/dolith-overview.png)

## Get started

1. In Obsidian, go to **Settings → Community plugins → Browse**, search for **Dolith**, then select **Install** and **Enable**. You can also open the [Dolith community listing](https://community.obsidian.md/plugins/dolith) or [install manually from GitHub Releases](docs/installation.md#install-from-a-github-release).
2. Select **Open Dolith** in the ribbon or run **Dolith: Open task manager** from the command palette.
3. Press **+** and type `review the homepage tomorrow`. Accept the date suggestion and save. Natural-language date suggestions work in English and Czech, including `zítra` or `zitra`.

Dolith requires Obsidian **1.15.1 or later**.

## From a quick task to a project plan

- **Start with the Inbox or Today.** Capture first, organize later. Star important tasks, search across lists, or reschedule overdue work in one pass.
- **Plan in a list, board, or calendar.** Switch layouts as the work changes. The calendar starts with a week, and compact layouts keep the task list in view on a phone.
- **Give complex tasks more detail.** Add steps, a Markdown description, links to notes, or a repeat rule. A recurring task keeps its occurrence history in its original note.

## Work from your notes

Tasks and lists use Obsidian Properties and internal links. Open any task as Markdown, link it to several lists or project notes, and use the Graph View filters under Dolith's settings to explore those connections.

Run **Dolith: Insert task list** in a project note to embed its linked tasks. In a Daily Note, choose **Scheduled for this date**. For example, this block in `2026-12-03.md` renders that day's interactive task list in Reading view:

````markdown
```todo-task-list
day
```
````

Dolith runs locally, with no account, telemetry, or network requests of its own. Your vault's sync service can carry saved notes between devices. See [data, privacy, and sync](docs/user-guide.md#data-format-and-privacy).

## Learn more

- [User guide](docs/user-guide.md) · [Installation](docs/installation.md) · [Development](docs/development.md)
- [Report an issue](https://github.com/novax414/dolith/issues) · [Report a security issue privately](SECURITY.md)

Developed by [novax414](https://github.com/novax414) under the [MIT License](LICENSE).
