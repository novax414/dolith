# Changelog

## 1.1.1

- Improved keyboard focus visibility on task rows, including in high-contrast mode.
- Refined compatibility with Obsidian's interface across windows and updated plugin review checks.
- No changes to task data or vault format. Obsidian 1.15.1 or later is still required.


## 1.1.0

### Planning and views

- **My Day and planned dates.** Choose what to work on today or on another day without changing the deadline. **Open My Day** and **Open Today** are available as separate commands.
- **Smart lists.** Save a set of filters, pick an icon and colour, and show a copy of the filter in a Markdown note. The results stay live, while edits to the saved filter don't rewrite existing note blocks.
- **Bulk task actions.** Select tasks to move their due dates, add them to My Day or a list, or change their status. Existing list memberships are preserved.
- **Calendar on smaller screens.** Calendar starts in Week view on mobile and Month view on desktop, with the selected day preserved when you switch.

### Capture and completion

- **Faster Quick Add.** Keep the form open to enter another task with **Ctrl+Enter** (**⌘+Enter** on macOS) or the **Keep Quick Add open** setting. **Create linked task** uses the full Quick Add form with the current note selected.
- **Completion-based repeats.** Daily, monthly and yearly rules can count from completion when a task is finished late. Eligible recurring tasks offer **Undo last completion** from their menu.
- **Quieter completion.** Completing a task no longer shows a pop-up in the main view or embedded lists. Reopen one-off tasks in **Done**.
- **Clearer task rows.** Planned dates are shown separately from due dates. Inserted Smart lists use their configured icon and colour, and unavailable list references show a recovery hint.

### Before updating

1.1.0 requires Obsidian **1.15.1 or later**. [Back up the vault and update all devices that edit it](docs/installation.md#upgrade-from-dolith-101) before using completion-based repeats, Smart list note blocks or the new recurring-task planning behaviour. 1.0.1 does not display tasks with completion-based repeat rules or render Smart list blocks.

## 1.0.1 and earlier

See the [GitHub release notes](https://github.com/novax414/dolith/releases).
