// Opens the built extension in a visible Chrome with a temporary profile, for trying it by hand.
// With WAKE_STANDIN=1 the test-only "Hey Jarvis" wake model replaces the installed ones.
const path = require('node:path');
const { cpSync, mkdtempSync, rmSync, writeFileSync } = require('node:fs');
const { tmpdir } = require('node:os');

const root = path.resolve(__dirname, '..');
let build = path.join(root, 'dist');
let temporary = '';
if (process.env.WAKE_STANDIN) {
  temporary = build = mkdtempSync(path.join(tmpdir(), 'smartflow-standin-'));
  cpSync(path.join(root, 'dist'), build, { recursive: true });
  cpSync(path.join(root, 'tests/fixtures/wake/hey_jarvis_v0.1.onnx'), path.join(build, 'wake/hey_jarvis_v0.1.onnx'));
  writeFileSync(path.join(build, 'wake/models.json'), JSON.stringify({ models: [{ file: 'hey_jarvis_v0.1.onnx', phrase: 'Hey Jarvis' }] }));
}
const chrome = require('./chrome.cjs')({ headless: false });

let closing = false;
async function stop() {
  if (closing) return;
  closing = true;
  await chrome.close();
  if (temporary) rmSync(temporary, { recursive: true, force: true });
}
process.on('SIGINT', () => stop().then(() => process.exit()));
process.on('SIGTERM', () => stop().then(() => process.exit()));
chrome.browser.on('exit', () => stop().catch(console.error));

(async () => {
  await chrome.call('Extensions.loadUnpacked', { path: build });
  console.log(`SmartFlow is running in a temporary Chrome profile. Nothing here is kept.${temporary ? '\nAlways-on listening is available with the stand-in phrase "Hey Jarvis".' : ''}\nPress Ctrl+C to close it.`);
})().catch(async (error) => {
  console.error(error);
  await stop();
  process.exitCode = 1;
});
