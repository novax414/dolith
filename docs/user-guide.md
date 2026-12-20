# Dolith user guide

[Back to Dolith](../README.md)

## Capture a task

Press **+** in the task manager, or run **Dolith: Quick add task** from the command palette. Enter a name and add a date, list, or related note as needed. From an editable note, **Dolith: Create linked task** opens the same form with that note already selected and any selected text filled in as the task name. Open tasks without a list appear in **Inbox**. Use **New list** in the sidebar to create a list. A task can belong to several lists while keeping one Markdown note.

Try `Review the homepage tomorrow` or `Weekly review every Friday`. Select a suggestion to apply it, or press **↓** then **Enter** to select it with the keyboard. Pressing **Enter** from the title without selecting a suggestion saves the title as typed. You can always pick a date or repeat rule yourself.

### Add several tasks in a row

Press **Ctrl+Enter** (**⌘+Enter** on macOS) in the title. To make the regular **Add** button behave the same way, enable **Keep Quick Add open** in Dolith settings. After the task is saved, the title clears and stays focused for the next task. The selected date, lists, linked notes and board column carry over. The star and repeat rule return to the view's defaults. If you remove the date, the next task has no repeat rule.

With **Keep Quick Add open** off, use **Add** or **Enter** for the last task. With it on, save the last task, then use **Escape** or the form’s close control. Closing the form does not save the current title; tasks you already saved stay in the vault. If a save fails, the form keeps your title and selections for another try.

## Find your tasks

| View | What it shows |
| --- | --- |
| **Inbox** | Open tasks without a list. |
| **My Day** | Open tasks you chose to work on today, including tasks without a deadline. |
| **Today** | Tasks due today or overdue. |
| **Upcoming** | Open tasks due after today. |
| **Important** | Open tasks you starred. |
| **All tasks** | All open tasks. |
| **Recurring** | Active repeating tasks. |
| **Done** | Completed one-off tasks. |
| **Search** | Matches in task titles, list names, and descriptions. Filter by status if needed. |

Select a list in the sidebar to open it. The menu button beside the view title opens navigation if it is hidden. Use **Sort** to change the order where available. To change a list's name, icon, or colour, open its menu and choose **Edit list**. To reorder lists, drag them or use **Move up** and **Move down** in their menus. Right-click on desktop or touch and hold on mobile to open item actions.

## Plan your day

Choose **Add to My Day** from a task menu. To plan another day, open the task and change **Planned for**. In Quick Add, the calendar button also offers **Planned for…** without setting a deadline. A new task in My Day has no deadline unless you choose one. **Today**, **Upcoming**, the calendar and daily note blocks still use **Due date**. After midnight yesterday's choices leave My Day. To find unfinished plans, create a Smart list with **Planned for → Before today**. Use **Dolith: Open Today** and **Dolith: Open My Day** for direct access from the command palette.

To change multiple open tasks, choose **Display options → Select tasks** in a list. In a narrow pane open **Task view options → View** first. Today has its own **Reschedule** action which includes older overdue tasks. Other paged lists select only the current page. **Clear selection** works even if only one task is selected. Pick **Move to…** to change due dates or **Actions** to add tasks to My Day or a list, change status, or complete them. Adding lists keeps existing links. Review failures individually. Undo applies to successful changes except completion.

<img src="../assets/task-mobile.png" alt="My Day in the mobile layout, showing a task due today and a task due tomorrow" width="360">

Hide individual built-in views under **Dolith → Sidebar**. This only changes the sidebar; your tasks and saved filters remain untouched. **All tasks** stays available.

### Open Today or My Day with a link

With the target vault already open, use `obsidian://dolith?vault=Example%20Vault&view=today` or change the view to `my-day`. Replace `Example%20Vault` with the exact vault name, URL-encoded. The link opens a view; it does not edit tasks.

## Plan your work

Open **Display options** to select a layout. In a narrow pane, open **⋯ → View**.

- **List.** Turn off **Show metadata** to hide details under titles. Metadata starts on. **Show description preview** adds a short excerpt independently. Both settings are saved per view on this device.
- **Board.** Use **+** in **To do** or **In progress** to create a task with that status. For **In progress**, the form shows the selected column above the title. Move cards between columns or change the status in task details. Move an existing task to **Done** to complete it.
- **Calendar.** The default is **Month** on desktop and **Week** on mobile. Open the calendar mode menu and choose **Week** or **Month**; Dolith keeps the selected day and remembers your choice for that view on this device. The month shows only the weeks it needs. On narrow screens, a dot means one item and a number means several; select the date to see the full agenda. **Today** returns to the current date, and **No date** shows undated tasks where available. On a wide desktop calendar, drag a task to another date, or use the task's due date control.

![Board for the Studio refresh project, grouped by task status](../assets/task-board.png)

![Weekly calendar with the selected date and its agenda](../assets/task-calendar.png)

In **Today**, use **Reschedule** to move several tasks to a different date at once. The display menu also lets you limit how far back overdue tasks appear. Use **Show older** when you need to see them again.

In a list, focus a task title, checkbox or star with **Tab**. Use **↑** and **↓** to move to the same control on another row, including across date groups. **Home** and **End** jump to the first and last task on this page. Press **Enter** on a title to open it or **Shift+F10** for task actions.

## Use task details and repeats

Open a task to edit the title, status, due date, lists, linked notes, steps, and Markdown description. The star marks it important. The circle completes it. Completing a task does not show a pop-up. To reopen a one-off task, open **Done** and select its completion checkbox again.

Use **Add step** and press **Enter** after each step. Drag a step onto another step to reorder. On a phone drag the grip, or tap it for options. Right-click a step or press **Shift+F10** on its title to move or remove it. **Undo step removal** restores it while the remaining steps are unchanged. **Hide completed** hides checked steps in the current detail. **Show completed** brings them back in their original positions.

Choose **Duplicate task** from the task menu to open an independent copy beside the original file. The copy starts in **To do** with unchecked steps. It keeps the description, ordinary Markdown checkboxes, lists, note links, due date, importance, repeat rule and custom properties. It gets a new ID and creation time. Completion history and legacy reminders stay with the original.

Use **Set repeat** for a routine. Pick a preset or choose **Custom** for an interval and days of the week. When you complete an occurrence, the task advances to its next date and keeps its history in the same note. Changing that occurrence's date keeps the repeat rule. Steps carry over to the next occurrence.

![Task details with status, due date, linked notes, steps, and Markdown description](../assets/task-list-and-detail.png)

### Completion-based repeats

In **Repeat → Custom**, daily, monthly and yearly intervals can count from completion when a task is finished late. Finishing early keeps the original schedule. For a recently completed occurrence, use **Undo last completion** in the task menu if the current schedule still permits it. The action does not undo older history.

Update Dolith on all synced devices before choosing a completion-based rule. 1.0.1 cannot display those tasks. See [upgrade and rollback instructions](installation.md#upgrade-from-dolith-101).

## Work from a note

The commands below are in the command palette under **Dolith**.

| Command | What it does |
| --- | --- |
| **Create linked task** | Create a task tied to the current note. Select text first to use it as the starting title. |
| **Show tasks for current note** | Open the tasks linked to the active note or assigned to the active list note. |
| **Insert task list** | Add an interactive list to the note. Choose **Linked to this note**, **Scheduled for this date**, or a saved Smart list. |
| **Show tasks for this date** | Open the tasks scheduled for the active dated note. |
| **Insert link to task** | Insert a link to an existing task at the cursor. |
| **Convert checkbox on this line to task** | Turn a plain unchecked checkbox into a linked Dolith task. You can keep the original checkbox or replace it with a link. |

For a dated note, use a filename like `2026-12-02.md` or set the Date property `todoDay`. For an existing task, **Link note** adds context and **Open as Markdown** opens its original file.

## Smart lists and notes

Use **+** in **Lists** to open **New list** directly. Leave **Smart list** off for a regular list, or turn it on to show the filters in the same dialog. The name and appearance are preserved when you switch. Give it a name and choose **Add filter** for each condition. Use × to remove a condition. All conditions must match. For **Due date** or **Planned for**, use a preset or **Choose a date…**. The preview counts open tasks. Choose an icon and colour below the filters, just like in a regular list. Open the list menu and choose **Edit list** to change the saved filter. Archiving or removing a Smart list leaves its matching tasks in place.

Run **Insert task list** in a Markdown note and choose a saved filter. The note contains a copy of the definition. Results update as tasks and dates change. Editing the sidebar filter later leaves existing notes alone. For example, this block shows important work planned for today with a later deadline.

```todo-task-list
name: Focus
planned: today
due: future
important: yes
```

Use `today`, `tomorrow`, `past`, `future`, `none` or an ISO date for `planned` and `due`. Other fields include `text` (part of a title), `list` (full Markdown path), `status` (open or in-progress), `important` and `recurring` (yes or no). New blocks inserted through Dolith follow a list by its stable ID when the list has one. If the ID is missing from the vault or matches more than one list, the block does not select a different list automatically. Replace the unavailable block through **Insert task list** to choose the intended list again. For hand-written or older path-only blocks, update the path if the list note moves. The original `related` and `day` blocks keep their quick add controls.

Run **Show tasks for current note** and enable **Follow active note** under Display options. The panel follows Markdown notes in the same window and pauses during editing or selection. **Stop following** keeps the current note in view.

## Settings and your files

In **Settings → Dolith**, choose your start page, visible sidebar views, first day of the week, and whether to suggest dates and repeats or ask before moving a task to trash. The **Graph view** section has queries you can copy into Obsidian's Graph view to filter or colour Dolith notes.

Tasks and lists remain Markdown files in your vault. **Data folder** controls where Dolith creates new files on this device. Changing it does not move existing notes. If you sync, include the folders containing your tasks and lists.

New tasks and lists use a short ID in their Markdown filenames, so devices can create items with the same title while offline. Dolith shows the title you entered.

Task details autosave. If an external edit interrupts a save, Dolith keeps the unsaved draft on that device. Use **Recover local edits** if the command is available. To keep a list and its links for later, archive it from its menu. Use **Match filename to title** in a task or list menu to update the title portion of its filename.

### Recover deleted files

Dolith moves removed task and list notes to the vault’s local trash folder (`.trash`), even if Obsidian is set to delete files permanently. To restore a note, move its Markdown file back to its original location in the vault. When you remove a list, its tasks stay in the vault. Dolith saves a recovery copy in the data folder before removing list memberships. Compare it with the current notes and reassign tasks as needed; do not overwrite newer edits.

## Sync between devices

With Obsidian Sync, connect your local vaults to the same remote vault and include all folders holding Dolith notes. If you use a custom **Data folder**, choose it on each device. Dolith preferences and unsaved drafts stay on the device. This includes manually arranged orders. [Obsidian Sync settings](https://obsidian.md/help/sync/settings)

If you see **Sync conflicts** in Dolith, open the listed copy and compare it with the original note before discarding either. For other overlapping edits, use [Obsidian Sync version history](https://obsidian.md/help/sync/version-history) if available. Before using completion-based repeats or other 1.1.0 features in a shared vault, [update Dolith on every device that edits it](installation.md#upgrade-from-dolith-101).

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

A list note uses the `todo-list` type. A task note’s body holds its Markdown description and a marked checklist for steps. Use **Open as Markdown** to inspect a note and keep its ID when editing Properties by hand.

Dolith reads and writes notes inside the vault. It does not send data to a service, collect telemetry, or require an account. If you have enabled vault sync, saved Markdown notes in synced folders are handled by your sync service. List removal recovery copies are Markdown files in the vault too.

Dolith manages tasks it owns. The checkbox conversion command handles individual plain unchecked checkboxes. Calendar view shows Dolith due dates and is not an external calendar integration. On mobile, use the due date control to reschedule a task from Calendar.
