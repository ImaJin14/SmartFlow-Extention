// Opens the built extension in a visible Chrome with a temporary profile, for trying it by hand.
const path = require('node:path');
const chrome = require('./chrome.cjs')({ headless: false });

let closing = false;
async function stop() {
  if (closing) return;
  closing = true;
  await chrome.close();
}
process.on('SIGINT', () => stop().then(() => process.exit()));
process.on('SIGTERM', () => stop().then(() => process.exit()));
chrome.browser.on('exit', () => stop().catch(console.error));

(async () => {
  await chrome.call('Extensions.loadUnpacked', { path: path.resolve(__dirname, '../dist') });
  console.log('SmartFlow is running in a temporary Chrome profile. Nothing here is kept.\nPress Ctrl+C to close it.');
})().catch(async (error) => {
  console.error(error);
  await stop();
  process.exitCode = 1;
});
