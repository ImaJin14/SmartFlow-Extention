# SmartFlow

A Chrome extension that saves your tabs as workspaces, brings them back in one click, and keeps you on task with a focus timer. Everything stays in the browser: no account, no server, no access to page content.

Built with Vite, React and TypeScript.

## Try it

```bash
npm install
npm run build
```

Then open `chrome://extensions`, turn on Developer mode, choose Load unpacked and pick the `dist` folder. Or run `npm run start:chrome` to open it in a temporary Chrome profile.

## Commands

| Command | What it does |
| --- | --- |
| `npm run build` | Type-checks and builds the extension into `dist/` |
| `npm run dev` | Rebuilds on every change (reload the extension in Chrome to pick it up) |
| `npm test` | Unit tests for timing, snapshots, restore planning, backups and tidy rules |
| `npm run test:browser` | Builds, then drives the real extension in headless Chrome end to end |
| `npm run check` | Both test suites |
| `npm run screenshots` | Captures every screen with sample data into `store/` |
| `npm run icons` | Regenerates the PNG icons from the SVG in `scripts/icons.cjs` |
| `npm run package` | Validates the build and writes `release/smartflow-<version>.zip` |

The browser scripts need Google Chrome installed. Set `CHROME_BIN` if it is not on your path as `google-chrome`.

## How it is put together

```
public/manifest.json   Manifest V3. Six permissions, no site access, no content scripts.
src/shared/            Types and pure logic: no browser calls, fully unit-tested.
  focus.ts               Session timing from timestamps; history totals.
  workspace.ts           Tab snapshots, restore planning, backup import and export.
  tidy.ts                Duplicate detection and group-by-site suggestions.
  storage.ts             Storage keys, defaults, settings validation.
  rpc.ts, types.ts       The typed message contract between pages and the worker.
src/background/        The service worker. The only code that writes stored data.
src/ui/                Design tokens (styles.css), shared components and hooks.
src/popup/             The toolbar popup: home, tabs and focus views.
src/manager/           The full-page manager: workspaces, focus history, settings, welcome.
scripts/               Chrome driver, end-to-end test, screenshots, icons, packaging.
store/                 Privacy policy, store listing copy, listing images.
```

Three rules keep it dependable:

1. **One writer.** Pages never write to storage. They send a typed request to the service worker, which runs requests one at a time. Pages re-render from `chrome.storage.onChanged`.
2. **Time comes from timestamps.** A focus session stores when it started and how long it has been paused. Nothing depends on a timer that keeps ticking, so sessions survive the worker sleeping, the popup closing and the laptop lid shutting.
3. **Nothing closes by surprise.** Saving never closes tabs. Restoring opens pages in a new window by default, skips ones already open, and can be undone.

## Releasing

See `store/LISTING.md` for the store copy, permission justifications and submission steps.
