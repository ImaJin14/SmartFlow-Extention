# Chrome Web Store listing

Everything to paste into the Developer Dashboard when submitting `release/smartflow-1.0.0.zip`.
Items marked **TODO** need a decision or a detail only you have.

## Store listing tab

**Name** (from the manifest): SmartFlow: Workspaces & Focus

**Summary** (from the manifest, 132 characters max):
Save your tabs as workspaces, bring them back in one click, and stay on task with a simple focus timer.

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

PRIVATE BY DESIGN
• Everything is stored in your browser, on your device.
• No account. No server. No analytics.
• SmartFlow never reads the content of the pages you visit and asks for no access to websites.
• Export your workspaces to a file at any time, and delete everything in one click.

GOOD TO KNOW
• Reopening a workspace reopens its pages. It can't bring back unsaved form entries, sign-ins or scroll positions.
• Browser pages such as chrome:// settings pages can't be saved.
• Light and dark themes are included.

Shortcuts: Alt+Shift+S opens SmartFlow. Alt+Shift+F starts, pauses or resumes a focus session. Change them at chrome://extensions/shortcuts.
```

**Images** (generate with `npm run screenshots`; files are in `store/listing/`):

| Slot | File |
| --- | --- |
| Store icon, 128×128 | `public/icons/icon-128.png` |
| Screenshot 1 | `1-save-and-return.png` |
| Screenshot 2 | `2-workspace-library.png` |
| Screenshot 3 | `3-tidy-tabs.png` |
| Screenshot 4 | `4-focus.png` |
| Screenshot 5 | `5-dark-and-private.png` |
| Small promo tile, 440×280 | `promo-small-440x280.png` |

The sites shown in the screenshots are fictional sample data.

**Support / homepage URL:** **TODO** (for example the GitHub repository or its issues page)

## Privacy tab

**Single purpose:**
SmartFlow helps people return to their work: it saves sets of open tabs as workspaces that can be reopened later, and provides a focus timer for working on one of them.

**Permission justifications:**

- **tabs:** Needed to read the URL and title of open tabs so the user can search their tabs and save them as a workspace, and to detect pages that are already open when a workspace is reopened so they are not duplicated.
- **tabGroups:** Needed to save the name, colour and collapsed state of the user's tab groups with a workspace, recreate those groups when it is reopened, and create a group when the user asks to group selected tabs.
- **storage:** Needed to keep the user's saved workspaces, focus session history and settings on their device.
- **alarms:** Needed to end a focus session at the right time while the service worker is asleep, and to update the minutes remaining shown on the toolbar icon.
- **notifications:** Needed to tell the user when a focus session has finished. The user can turn this off in Settings.
- **idle:** Needed to pause a focus session when the user is away from the computer, so recorded focus time is accurate. The user can turn this off in Settings.

**Host permissions:** none requested.

**Remote code:** No. All code is included in the package.

**Data usage** (what to tick):

- "Web history": **Yes**. The extension reads the URLs and titles of open tabs and stores the ones the user chooses to save. This is the only category that applies.
- All other categories (personally identifiable information, health, financial, authentication, personal communications, location, user activity, website content): No.
- Certify all three statements: data is not sold to third parties; not used or transferred for purposes unrelated to the single purpose; not used or transferred to determine creditworthiness or for lending.

**Privacy policy URL:** **TODO**. Publish `store/PRIVACY.md` at a public address (GitHub Pages, or the file's page in a public repository) and paste the link. Fill in the contact line in that file first.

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
```

## Before you submit

1. Register a Chrome Web Store developer account at https://chrome.google.com/webstore/devconsole (one-time US$5 fee, paid to Google) and verify your email address.
2. Fill in the two **TODO** items above.
3. Run `npm run check` and `npm run package`.
4. Load `dist/` in your own Chrome (chrome://extensions → Developer mode → Load unpacked) and use it for a day.
5. In the dashboard choose New item, upload `release/smartflow-1.0.0.zip`, complete the three tabs from this file, and Submit for review.

For every later release, raise `version` in both `public/manifest.json` and `package.json`; the store rejects a repeated version number.
