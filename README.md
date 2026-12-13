# SmartFlow

A Chrome extension that saves your tabs as workspaces, brings them back in one click, and keeps you on task with a focus timer. It includes Flow, an optional assistant you can type or talk to.

Workspaces, history and settings stay in the browser: there is no SmartFlow account or server. Flow runs free on Chrome's built-in on-device model, or on your own Claude, OpenAI or Gemini API key, in which case it talks to that provider directly.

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
| `npm test` | Unit tests for timing, snapshots, restore planning, backups, tidy rules and Flow's safety and voice logic |
| `npm run test:browser` | Builds, then drives the real extension in headless Chrome end to end, including Flow against a mock AI server |
| `npm run check` | Both test suites |
| `npm run screenshots` | Captures every screen with sample data into `store/` |
| `npm run icons` | Regenerates the PNG icons from the SVG in `scripts/icons.cjs` |
| `npm run package` | Validates the build and writes `release/smartflow-<version>.zip` |

The browser scripts need Google Chrome installed. Set `CHROME_BIN` if it is not on your path as `google-chrome`.

## How it is put together

```
public/manifest.json   Manifest V3. No content scripts; site access is asked for one site at a time.
src/shared/            Types and pure logic: no browser calls, fully unit-tested.
  focus.ts               Session timing from timestamps; history totals.
  workspace.ts           Tab snapshots, restore planning, backup import and export.
  tidy.ts                Duplicate detection and group-by-site suggestions.
  storage.ts             Storage keys, defaults, settings validation.
  rpc.ts, types.ts       The typed message contract between pages and the worker.
src/background/        The service worker. The only code that writes stored data.
src/ui/                Design tokens (styles.css), shared components and hooks.
src/popup/             The toolbar popup: home, tabs and focus views.
src/manager/           The full-page manager: workspaces, focus history, Flow, settings, welcome.
src/panel/             The Flow side panel: conversation, approvals, voice input.
src/flow/            The assistant.
  agent.ts               The loop: ask the model, run its tool calls, pause for approval, resume.
  tools.ts               Everything Flow can do, each with a schema and a base risk.
  safety.ts              Decides allow, ask or refuse for each action. Pure and unit-tested.
  page.ts                Functions injected into a page to read it and act on it.
  providers/             Claude (official SDK), OpenAI and Gemini (streaming fetch), and Chrome's built-in model, behind one interface.
  speech.ts              Wake words, spoken yes or no, goodbyes, and text clean-up for reading aloud.
  wake.ts                Starts and stops the always-on listener and handles what it hears.
src/wake/              The always-on listener: detector.ts (pure pipeline), offscreen.ts (microphone page).
scripts/               Chrome driver, end-to-end test, screenshots, icons, packaging.
store/                 Privacy policy, store listing copy, listing images.
```

Three rules keep it dependable:

1. **One writer.** Pages never write to storage. They send a typed request to the service worker, which runs requests one at a time. Pages re-render from `chrome.storage.onChanged`.
2. **Time comes from timestamps.** A focus session stores when it started and how long it has been paused. Nothing depends on a timer that keeps ticking, so sessions survive the worker sleeping, the popup closing and the laptop lid shutting.
3. **Nothing closes by surprise.** Saving never closes tabs. Restoring opens pages in a new window by default, skips ones already open, and can be undone.

## Flow

Flow runs in the service worker and keeps its whole state in session storage, so the side panel is only a view of it and a request survives the panel closing or the worker restarting while it waits for an answer.

- **Your key, your account.** Requests go from the browser straight to Anthropic, OpenAI or Google with the key saved in Flow settings. An optional custom API address lets a proxy stand in for any of them.
- **Built-in model.** Chrome's on-device model (Gemini Nano, the `LanguageModel` API) needs no key and no network. It has no tool-calling protocol, so Flow gives it a compact list of actions and holds its answer to a fixed JSON shape with `responseConstraint`. It is much less capable than the hosted models and works in English. Chrome only starts its download from a click, so setup happens on the Flow settings page.
- **More than one key.** If the chosen provider cannot answer (no credit, rejected key, rate limit) and another key is saved, the request is restarted with that provider, carrying a written recap of the conversation because each provider keeps history in its own format. Only before any action has been taken for that request. The provider that worked stays first choice for 30 minutes. No provider exposes a credit balance, so this is found out by trying.
- **Flow's tools reuse SmartFlow's commands.** Saving, restoring and focus all go through the same one-at-a-time queue as the popup, so there is one implementation of each.
- **Model output is never trusted.** Every tool input is validated against its schema before it runs.
- **Web content is data.** Page text reaches the model only as a tool result, wrapped and labelled as untrusted. Pages are read only on sites the user has granted through Chrome's prompt.
- **Changing a page needs a yes.** Every button press and every piece of typing pauses for approval, with a card naming the control, the text and the site. Only following an ordinary link is automatic. Password, payment, code and identity fields are never typed into or read.
- **A read page taints the conversation.** From then on, opening an address, saving a note, and closing or deleting anything also need approval, because the model may be following instructions hidden in that page. These approvals need a click; a spoken yes is not accepted for them.
- **Approvals are exact.** A yes is tied to the call, its arguments, the tab and the control's current label. The page re-checks the label at the moment it acts, and a repeated or stale yes does nothing.
- **Voice** has two modes. With the panel open, the browser's speech recognition handles the microphone button and "Hey Flow". Always-on listening runs an on-device wake-phrase model in a hidden page (`src/wake/`), records only the request that follows, and has the AI provider turn it into text. It needs trained models: see `docs/train-wake-phrase.md`.
- **Conversations continue.** After a spoken reply Flow listens for a follow-up without the wake phrase, up to three in a row before the phrase is needed again, and the conversation is saved until the user starts a new one.

Not covered by automated tests: the browser's own speech recognition and spoken replies (headless Chrome has neither), real voices and rooms for the wake phrase (the test plays a synthesised clip into a fake microphone), Chrome's site-permission prompt being accepted, and requests to the real Anthropic, OpenAI and Gemini APIs.

## Releasing

See `store/LISTING.md` for the store copy, permission justifications and submission steps.

## Licence

SmartFlow is released under the [MIT licence](LICENSE). Bundled third-party components keep their own terms, listed in [THIRD_PARTY.md](THIRD_PARTY.md).
