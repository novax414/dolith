# Isolated UI review

This harness renders the real React TodoApp and repository styles.css in a fresh **headless** Chromium or WebKit context. It never attaches to running Obsidian/Chrome, launches native windows, moves the pointer, or reads a vault. It blocks network requests. All store data is synthetic.

The installed Obsidian app.css is extracted read-only from its ASAR into memory for closer default-theme styling. That proprietary stylesheet is not copied into Git. Host APIs, Markdown rendering, note picking and confirmation dialogs are mocked: this is a **browser simulation**, not proof of native Obsidian or iPhone behavior. Soft keyboard, iOS picker, native workspace persistence and host link/render behavior remain separate acceptance tests.

## Run

Use a separate temporary tooling installation; do not add Playwright to the plugin dependencies.

```powershell
node tests/ui-review/run.mjs "<temporary directory containing node_modules/playwright>"
```

Set `OBSIDIAN_ASAR` to the path of a local Obsidian ASAR. `PLAYWRIGHT_TOOLS` can replace the positional tools directory. Optional variables include `PLAYWRIGHT_EXECUTABLE` for a custom Chromium executable and `UI_REVIEW_OUTPUT` for screenshots and results. The default engine is Chromium; set `UI_REVIEW_BROWSER=webkit` to use Playwright WebKit. Install the selected engine in the separate tooling workspace first.

A passing run exits with status 0 and writes `results.json` in the output directory. Review `errors`, `checks` and `adversarial` together. Some touch-drag cases that use the Chrome DevTools Protocol only run in Chromium.

Artifacts stay outside Git in the configured output directory. The matrix covers dark/light/synthetic high-contrast at 1440, 390, 340 and 320 px with list/detail/Quick Add/keyboard-date/long-title screenshots. Assertions cover real component wiring for create/cancel, pick-and-return, Markdown edit/blur/link handling, dirty draft retention through width changes, date keyboard focus/size, title readability, horizontal overflow (including expanded date shortcuts) and saving into the synthetic store. The narrow cases use touch emulation. The sidebar regression checks include creation, archived disclosure, compact spacing and navigation with fifty Lists. Steps checks include edit/cancel, save, toggling, removal, discarding a new step, and the location of the checkbox and mark within the hit target. The actual storage implementation has its separate regression suite.

The final adversarial page uses deterministic manually released read/save promises, not sleep-based races. It checks Quick Add remains mounted when a detail opens/resizes, date-menu Escape/light-dismiss, an invalid restored date, conflict retention of both title/body, pending Save selection lock, and late read A after selected read B. The fixture remount helper validates recovery state with the production readDetailSession function. These tests exercise component state/wiring against a synthetic store; they do not replace real Vault.process or native host tests.
