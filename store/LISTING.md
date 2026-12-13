# Chrome Web Store listing

Everything to paste into the Developer Dashboard when submitting `release/smartflow-1.1.0.zip`.

## Store listing tab

**Name** (from the manifest): SmartFlow: Workspaces & Focus

**Summary** (from the manifest, 132 characters max):
Save tabs as workspaces, restore them in one click, focus with a timer, and ask Flow, a voice assistant, to do it for you.

**Category:** Workflow & Planning

**Language:** English

**Description:**

```
Pick up exactly where you left off.

SmartFlow saves a window's tabs as a named workspace and brings them back in one click, with your tab groups and pinned tabs in place. Switch between projects without keeping fifty tabs open "just in case".

SAVE AND RETURN
• Save the current window, or every window, as a workspace. Your tabs stay open.
• Reopen a workspace in a new window or the current one. Pages you already have open are skipped, so you don't get duplicates.
• Changed your mind? Undo closes exactly the tabs that were just opened.
• Rename workspaces, add notes, remove pages, duplicate, and update a workspace from your current tabs.
• Deleted workspaces stay in Recently deleted for 30 days.

FIND AND TIDY TABS
• Search every open tab by title or address, across all windows, and jump straight to it.
• One click to group a site's loose tabs or close duplicate tabs.
• Tick several tabs to group them with a name and colour, save them, or close them.

FOCUS
• Start a timed focus session from the popup or with a keyboard shortcut.
• The toolbar icon counts down the minutes. Pause, resume or end at any time.
• Sessions pause automatically when you step away, if you want them to.
• See how long you actually focused today and over the past week. No scores, no guilt.

FLOW, YOUR ASSISTANT (OPTIONAL)
• Type or talk: "save this window as Client Portal", "close the duplicate tabs", "start 50 minutes on the report".
• Flow can read a page and click or type on it for you, one site at a time, only on sites you allow.
• It asks before pressing any button or typing anything on a page, showing you exactly what and where, and never types into password, payment or code fields.
• Once Flow has read a web page, it also asks before opening addresses, saving notes or closing tabs, so hidden text on a page cannot steer it.
• Say "Hey SmartFlow" from any tab to wake it, with the listening done on your own computer, or "Hey Flow" while its panel is open. Keep talking without repeating it, and have replies read aloud.
• Your conversation is kept until you start a new one.
• Free to use with Chrome's built-in AI model, which runs on your own computer: no key, no account, no cost, nothing sent anywhere. (Needs a recent Chrome and a capable computer; Chrome downloads the model once.)
• Or bring your own Claude (Anthropic), OpenAI or Google Gemini API key for a more capable assistant.
• Save more than one key and Flow switches to another when one runs out of credit or is rate-limited, and tells you when it does. It also picks a model your key can use, so there is nothing to configure.

PRIVATE BY DESIGN
• Workspaces, focus history and settings are stored in your browser, on your device.
• No SmartFlow account. No SmartFlow server. No analytics.
• With the built-in model, your requests never leave your computer. With your own API key, they go straight from your browser to the AI provider you chose, under your own account with them. Nothing goes to SmartFlow's developer.
• Pages are only read when you ask Flow to, on sites you have allowed.
• Export your workspaces to a file at any time, and delete everything in one click.

GOOD TO KNOW
• Flow is free with Chrome's built-in model. If you add your own API key instead, that provider bills its use to you.
• The built-in model is small: good for simple requests, less reliable for long or multi-step ones, and it works in English.
• The microphone button and "Hey Flow" use Chrome's speech recognition, which usually sends audio to Google while you are speaking. Always-on "Hey SmartFlow" listening stays on your computer until it hears the phrase, then sends only your request to your AI provider to be turned into text; it needs a Gemini or OpenAI key for that step.
• Reopening a workspace reopens its pages. It can't bring back unsaved form entries, sign-ins or scroll positions.
• Browser pages such as chrome:// settings pages can't be saved.
• Light and dark themes are included.

Shortcuts: Alt+Shift+S opens SmartFlow. Alt+Shift+F starts, pauses or resumes a focus session. Alt+Shift+J opens Flow. Change them at chrome://extensions/shortcuts.
```

**Images** (generate with `npm run screenshots`; files are in `store/listing/`):

| Slot | File |
| --- | --- |
| Store icon, 128×128 | `public/icons/icon-128.png` |
| Screenshot 1 | `1-save-and-return.png` |
| Screenshot 2 | `2-workspace-library.png` |
| Screenshot 3 | `3-tidy-tabs.png` |
| Screenshot 4 | `4-focus.png` |
| Screenshot 5 | `5-flow.png` |
| Spare | `5-dark-and-private.png` (the store allows five screenshots) |
| Small promo tile, 440×280 | `promo-small-440x280.png` |

The sites shown in the screenshots are fictional sample data.

**Homepage URL:** https://github.com/ImaJin14/SmartFlow-Extention

**Support URL:** https://github.com/ImaJin14/SmartFlow-Extention/issues

## Privacy tab

**Single purpose:**
SmartFlow helps people return to and stay on their work in the browser: it saves sets of open tabs as workspaces that can be reopened later, provides a focus timer, and includes an assistant that carries out those same tab, workspace and focus tasks when asked in words.

**Permission justifications:**

- **tabs:** Needed to read the URL and title of open tabs so the user can search their tabs and save them as a workspace, and to detect pages that are already open when a workspace is reopened so they are not duplicated.
- **tabGroups:** Needed to save the name, colour and collapsed state of the user's tab groups with a workspace, recreate those groups when it is reopened, and create a group when the user asks to group selected tabs.
- **storage:** Needed to keep the user's saved workspaces, focus session history and settings on their device.
- **alarms:** Needed to end a focus session at the right time while the service worker is asleep, and to update the minutes remaining shown on the toolbar icon.
- **notifications:** Needed to tell the user when a focus session has finished. The user can turn this off in Settings.
- **idle:** Needed to pause a focus session when the user is away from the computer, so recorded focus time is accurate. The user can turn this off in Settings.
- **sidePanel:** Needed to show the Flow assistant beside the page the user is working on.
- **tts:** Needed to read the assistant's replies aloud when the user speaks to it or turns spoken replies on. It can be turned off in Flow settings.
- **offscreen:** Needed to run the on-device wake-phrase listener in a hidden page when the user turns on always-on listening. The package also sets `wasm-unsafe-eval` in its content security policy for that page, to run the bundled speech model in WebAssembly. No remote code is loaded.
- **scripting:** Needed for the assistant to read the visible text and controls of a page, and to click or type on it, when the user asks. It runs only on sites the user has granted through Chrome's permission prompt, and only bundled functions are injected.

**Host permissions:**

- **https://api.anthropic.com/*, https://api.openai.com/* and https://generativelanguage.googleapis.com/*:** Needed to send the user's assistant requests from their browser to the AI provider they selected (Anthropic, OpenAI or Google Gemini), using the API key they entered. A provider is only contacted if the user has saved a key for it. No other fixed hosts are requested.
- **Optional access to http and https sites (requested one site at a time):** Needed for the assistant to read or act on a page when the user asks. Nothing is granted at install. The first time the assistant needs a site, the user is shown Chrome's permission prompt for that site only, and can remove any site in Flow settings.

**Remote code:** No. All code is included in the package.

**Data usage** (what to tick):

- "Web history": **Yes**. The extension reads the URLs and titles of open tabs, stores the ones the user chooses to save, and sends them to the user's chosen AI provider when the assistant needs them.
- "Website content": **Yes**. When the user asks the assistant to read a page on a site they allowed, that page's text is sent to their chosen AI provider (or stays on the device when the built-in model is used).
- "Authentication information": **Yes**. The user's own AI provider API key is stored in the browser and sent to that provider to authorise their requests.
- "User activity": **Yes**, to be safe. The assistant clicks and types on pages at the user's request.
- All other categories (personally identifiable information, health, financial, personal communications, location): No.
- These answers are a best reading of Google's form. Check each against the dashboard's own wording before you certify.
- Certify all three statements: data is not sold to third parties; not used or transferred for purposes unrelated to the single purpose; not used or transferred to determine creditworthiness or for lending.

**Privacy policy URL:** https://github.com/ImaJin14/SmartFlow-Extention/blob/main/store/PRIVACY.md

## Distribution tab

- Visibility: Public (or Unlisted for a private beta first)
- Regions: All regions
- Pricing: Free

## Notes for the reviewer (Test instructions field)

```
No account or setup is needed.
1. Open a few websites, then click the SmartFlow toolbar icon.
2. Type a name and click Save to save the window as a workspace.
3. Close those tabs, open the popup again and click Open beside the workspace. The pages reopen in a new window.
4. Open the Focus tab in the popup and start a session to see the timer and toolbar badge.
The full manager is at the expand icon in the popup's top-right corner.

The Flow assistant (sparkle icon in the popup, or Alt+Shift+J) works with Chrome's built-in model (Flow → Provider → Built-in → Download model) or an API key from Anthropic, OpenAI or Google (Gemini):
5. Open the manager, choose Flow, paste a key, press Check key, then Open Flow.
6. Ask "what tabs do I have open?" or "save this window as Test".
7. Ask "summarise this page" on any site: Chrome's permission prompt appears for that site only.
Until a model is set up the assistant shows a setup message and does nothing else.
Always-on listening ("Hey SmartFlow") is off by default: Flow → Voice → Listen for the wake phrase → Always. It needs a Gemini or OpenAI key.
```

## Before you submit

1. Register a Chrome Web Store developer account at https://chrome.google.com/webstore/devconsole (one-time US$5 fee, paid to Google) and verify your email address.
2. Run `npm run check` and `npm run package`.
3. Load `dist/` in your own Chrome (chrome://extensions → Developer mode → Load unpacked) and use it for a day.
4. Make sure the privacy policy at the URL above is the current one: it is served from the `main` branch.
5. In the dashboard choose New item, upload `release/smartflow-1.1.0.zip`, complete the three tabs from this file, and Submit for review.

For every later release, raise `version` in both `public/manifest.json` and `package.json`; the store rejects a repeated version number.
