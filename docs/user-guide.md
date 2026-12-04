# Dolith user guide

[Back to Dolith](../README.md)

## Capture a task

Press **+** in the task manager, or run **Dolith: Quick add task** from the command palette. Enter a name and add a date, list, or related note as needed. Open tasks without a list appear in **Inbox**. Use **New list** in the sidebar to create a list. A task can belong to several lists while keeping one Markdown note.

Try `review the homepage tomorrow`, `Weekly review every Friday`, or `Zitra zavolat`. Accept the suggestion to apply the date or repeat. Keep typing to leave the words in the title. Suggestions work in English and Czech, including Czech without accents. You can also pick a date or repeat rule yourself.

## Find your tasks

| View | What it shows |
| --- | --- |
| **Inbox** | Open tasks without a list. |
| **Today** | Tasks due today or overdue. |
| **Upcoming** | Open tasks due after today. |
| **Important** | Open tasks you starred. |
| **All tasks** | All open tasks. |
| **Recurring** | Active repeating tasks. |
| **Done** | Completed one-off tasks. |
| **Search** | Matches in task titles, list names, and descriptions. Filter by status if needed. |

Select a list in the sidebar to open it. The menu button beside the view title opens navigation if it is hidden. Use **Sort** to change the order where available. To change a list's name, icon, or color, open its menu and choose **Edit list**. To reorder lists, drag them or use **Move up** and **Move down** in their menus. Right-click on desktop or touch and hold on mobile to open item actions.

## Plan your work

Open **Display options** to select a layout. In a narrow pane, open **⋯ → View**.

- **List.** Scan tasks, check them off, or open their details. Turn on **Show description preview** to see a short excerpt on each row.
- **Board.** Move cards between **To do**, **In progress**, and **Done**. You can also change the status from a task's details.
- **Calendar.** Select a date to see its agenda. Select the period heading to switch between week and month. Use **Today** to return to the current date. Where available, **No date** shows undated tasks. On a wide desktop calendar, drag a task to another date, or use the task's due date control.

![Board for the Studio refresh project, grouped by task status](../assets/task-board.png)

![Weekly calendar with the selected date and its agenda](../assets/task-calendar.png)

In **Today**, use **Reschedule** to move several tasks to a different date at once. The display menu also lets you limit how far back overdue tasks appear. Use **Show older** when you need to see them again.

## Use task details and repeats

Open a task to edit the title, status, due date, lists, linked notes, steps, and Markdown description. The star marks it important. The circle completes it. For a one-off task, open **Done** to restore it.

Use **Set repeat** for a routine. Pick a preset or choose **Custom** for an interval and days of the week. When you complete an occurrence, the task advances to its next date and keeps its history in the same note. Changing that occurrence's date keeps the repeat rule. Steps carry over to the next occurrence.

![Task details with status, due date, linked notes, steps, and Markdown description](../assets/task-list-and-detail.png)

## Work from a note

The commands below are in the command palette under **Dolith**.

| Command | What it does |
| --- | --- |
| **Create linked task** | Create a task tied to the current note. Select text first to use it as the starting title. |
| **Show tasks for current note** | Open the tasks linked to the active note or assigned to the active list note. |
| **Insert task list** | Add an interactive list to the note. Choose **Linked to this note** or **Scheduled for this date**. |
| **Show tasks for this date** | Open the tasks scheduled for the active dated note. |
| **Insert link to task** | Insert a link to an existing task at the cursor. |
| **Convert checkbox on this line to task** | Turn a plain unchecked checkbox into a linked Dolith task. You can keep the original checkbox or replace it with a link. |

For a dated note, use a filename like `2026-12-02.md` or set the Date property `todoDay`. For an existing task, **Link note** adds context and **Open as Markdown** opens its original file.

## Settings and your files

In **Settings → Dolith**, choose your start page, visible sidebar views, first day of the week, and whether to suggest dates and repeats or ask before moving a task to trash. The **Graph view** section has queries you can copy into Obsidian's Graph view to filter or color Dolith notes.

Tasks and lists remain Markdown files in your vault. **Data folder** controls where Dolith creates new files on this device. Existing notes stay where they are. If you sync your vault, include the folders containing your tasks and lists.

New tasks and lists use a short ID in their Markdown filenames, so devices can create items with the same title while offline. Dolith shows the title you entered.

Task details autosave. If an external edit interrupts a save, Dolith keeps the unsaved draft on that device. Use **Recover local edits** if the command is available. To keep a list and its links for later, archive it from its menu. Use **Match filename to title** in a task or list menu to update the title portion of its filename.

### Recover deleted files

Dolith moves removed task and list notes to the vault’s local trash folder (`.trash`), even if Obsidian is set to delete files permanently. To restore a note, move its Markdown file from `.trash` back to its original location in the vault. When you remove a list, its tasks stay in the vault. Dolith saves a recovery copy in the data folder before removing list memberships. Use that copy to identify the affected tasks and reassign them to the restored list.

## Sync between devices

With Obsidian Sync, connect your local vaults to the same remote vault and include all folders holding Dolith notes. If you use a custom **Data folder**, choose it on each device. Dolith preferences and unsaved drafts stay on the device. This includes manually arranged orders. [Obsidian Sync settings](https://obsidian.md/help/sync/settings)

If you see **Sync conflicts** in Dolith, open the listed copy to compare it with the original note. For other overlapping edits, use Obsidian Sync’s version history to review earlier versions. [Version history](https://obsidian.md/help/sync/version-history)


## Data format and privacy

A task note uses the `todo-task` type and a stable ID. Its Properties hold the title, status, due date, importance, list membership, related notes, and repeat rule as applicable. For example:

```yaml
---
type: todo-task
id: 5ad46f52-c8f5-4ebe-8849-7b35db8d4320
title: Review homepage
status: in-progress
due: 2026-12-03
important: true
lists:
  - "[[ToDo/Lists/Studio refresh]]"
related:
  - "[[Projects/Studio brief]]"
---
```

The task note body holds the Markdown description and a checklist for steps between Dolith’s step markers. A list note uses the `todo-list` type and holds its description in the body. Use **Open as Markdown** to inspect a note and keep its ID when editing Properties by hand.

Dolith reads and writes notes inside the vault. It does not send data to a service, collect telemetry, or require an account. If you have enabled vault sync, saved Markdown notes in synced folders are handled by your sync service. List removal recovery copies are Markdown files in the vault too.

Dolith manages tasks it owns. The checkbox conversion command handles individual plain unchecked checkboxes. Calendar view shows Dolith due dates and is not an external calendar integration. On mobile, use the due date control to reschedule a task from Calendar.
