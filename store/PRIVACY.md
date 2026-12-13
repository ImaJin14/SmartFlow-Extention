# SmartFlow privacy policy

Last updated: 2 December 2026

SmartFlow is a Chrome extension that saves your open tabs as workspaces, runs a focus timer, and includes Flow, an optional AI assistant. This policy says what SmartFlow stores, and what leaves your browser when you choose to use Flow.

## The short version

- Workspaces, focus history and settings are stored in your browser and are never sent anywhere.
- SmartFlow's developer runs no server and receives no data from you. There is no account and no analytics.
- Flow can run on Chrome's built-in model, which works entirely on your computer and sends nothing anywhere.
- If you instead add your own API key, what you ask and the information needed to answer is sent to the AI provider you chose (Anthropic, OpenAI or Google), under your own account with them.

## What SmartFlow stores on your device

Stored in Chrome's local extension storage:

- **Workspaces you save.** For each saved page: its address (URL), title, site icon address, whether it was pinned, and the name and colour of its tab group. Plus the name and description you give the workspace.
- **Focus session history.** For each session: when it started and ended, its planned and actual length, whether it finished, and the optional label you typed.
- **Your settings**, such as theme and default session length.
- **Flow settings**, if you set Flow up: your API key for the provider you chose, the model, and your voice and safety preferences.
- **Flow memory**: short facts you asked Flow to remember. You can see and delete each one in Flow settings.

- **The Flow conversation**: what you asked, Flow's replies and the results of its actions, including the text of pages it read for you. It is kept so you can pick the conversation up later, and is removed when you press New conversation in the panel.

A workspace is only created when you choose to save one. SmartFlow does not record your browsing in the background.

## What is sent to an AI provider when you use Flow

Flow works either with Chrome's built-in model or with an API key that you enter.

**Built-in model.** Chrome downloads this model once and runs it on your computer. Requests answered by it, and everything Flow reads to answer them, stay on your device.

**Your own API key.** Each time you send Flow a request that one of these providers answers, SmartFlow sends the following directly from your browser to the provider you selected: Anthropic (api.anthropic.com), OpenAI (api.openai.com) or Google Gemini (generativelanguage.googleapis.com):

- what you typed or said, and the conversation so far;
- the facts you asked Flow to remember;
- the results of the actions Flow takes for you, which can include the titles and addresses of your open tabs, the names and contents of your saved workspaces, and your focus session totals;
- the text and the list of links, buttons and fields of a web page, but only when Flow reads that page for you, and only on a site you have allowed;
- a short recording of your spoken request, if you use always-on listening (see Voice below).

Flow never reads what is typed into password, payment, code or identity fields, and never types into them. It asks you before it presses a button or types anything on a page.

The provider handles this data under its own terms and privacy policy, as part of your own account with them:

- Anthropic: https://www.anthropic.com/legal/privacy
- OpenAI: https://openai.com/policies/privacy-policy
- Google Gemini API: https://ai.google.dev/gemini-api/terms

If you have saved keys for more than one provider and left "Use my other keys if this one can't answer" on, a request that your chosen provider cannot answer (no credit, a rejected key or a rate limit) is sent to another provider you saved a key for, together with a short recap of the conversation so far. Flow says in the conversation when it does this, and you can turn it off in Flow settings.

If you set a custom API address in Flow's advanced settings, requests go to that address instead.

Your API key is stored only in your browser and is sent only to the provider it belongs to (or to the custom address, if you set one).

## Voice

Flow can be spoken to in three ways. All are off until you use or enable them.

- **The microphone button, and "Hey Flow" while the panel is open.** These use Chrome's built-in speech recognition. Chrome processes the audio to turn it into text, which for most languages means the audio is sent to Google. Listening happens only while the Flow panel is open.
- **Always-on listening for "Hey SmartFlow".** A small model on your computer listens for the wake phrase. That audio is analysed on your device and is not recorded, stored or sent anywhere. Only after the wake phrase is heard does SmartFlow record what you say next, a few seconds at most, and send that recording to your AI provider (Google Gemini or OpenAI) to be turned into text. If your provider is Claude, a Gemini or OpenAI key you have also saved is used for that one step. In a spoken conversation, Flow also records your next sentence after it replies, so you do not have to repeat the wake phrase; if you say nothing, nothing is sent. Chrome shows its microphone indicator the whole time this is on.

SmartFlow does not keep recordings. Spoken replies use the voice built into your computer.

## What SmartFlow does not do

- It does not send any data to its developer.
- It does not read web pages in the background. A page is only read when you ask Flow to, on a site you have allowed.
- It does not sell or share data, and it does not use data for advertising or to assess creditworthiness.
- It does not sync data between devices.

## Why SmartFlow asks for each permission

| Permission | What it is used for |
| --- | --- |
| Tabs | Read the address and title of open tabs so you can search them and save them as a workspace; open, focus and close tabs when you ask. |
| Tab groups | Save and recreate Chrome tab groups, and group tabs when you ask. |
| Storage | Keep workspaces, focus history, settings and Flow's settings and memory on your device. |
| Alarms | End a focus session on time and update the countdown on the toolbar icon. |
| Notifications | Tell you when a focus session finishes. You can turn this off. |
| Idle | Pause a focus session when you step away. You can turn this off. |
| Side panel | Show Flow beside the page you are on. |
| Text to speech | Read Flow's replies aloud with your computer's voice. You can turn this off. |
| Offscreen document | Run the on-device wake-phrase listener in the background when you turn it on. |
| Scripting, with access to a site | Let Flow read a page or click and type on it when you ask. Chrome asks you to allow each site the first time, and you can remove a site at any time in Flow settings. |
| Access to api.anthropic.com, api.openai.com and generativelanguage.googleapis.com | Send your Flow requests to the AI provider you chose. Only the one you chose is contacted. |

## Site icons

To show a small icon beside a saved page, SmartFlow displays the icon address that Chrome reported for that page when you saved it. Your browser loads that image from the site the same way it would if you visited the page.

## Your control

- **Export:** Settings → Back up workspaces downloads your workspaces as a file.
- **Remove a site:** Flow settings lists every site Flow may read and act on, each with a Remove button.
- **Delete memory:** Flow settings lists what Flow remembers, each with a delete button.
- **End a conversation:** New conversation in the Flow panel deletes the saved conversation.
- **Delete everything:** Settings → Delete everything removes all workspaces, history, settings, your API keys, the conversation and Flow's memory. Uninstalling SmartFlow does the same.

## Changes

If this policy changes, the new version will be published at this address with a new date.

## Contact

Questions about this policy: open an issue at https://github.com/ImaJin14/SmartFlow-Extention/issues
