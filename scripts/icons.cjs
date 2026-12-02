// Renders the toolbar and store icons from one SVG, using headless Chrome.
const path = require('node:path');
const { mkdirSync } = require('node:fs');
const launch = require('./chrome.cjs');

const mark = (inset) => `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="100%" height="100%">
  <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#22B8CC"/><stop offset="1" stop-color="#0B5F6C"/></linearGradient></defs>
  <g transform="translate(${inset} ${inset}) scale(${(24 - inset * 2) / 24})">
    <rect width="24" height="24" rx="6.5" fill="url(#g)"/>
    <path d="M16.2 8.4c0-1.8-1.8-3-4.2-3s-4.2 1.3-4.2 3.3c0 4.6 8.4 2.3 8.4 6.8 0 1.9-1.9 3.1-4.2 3.1s-4.2-1.2-4.2-3" fill="none" stroke="#fff" stroke-width="2.3" stroke-linecap="round"/>
  </g>
</svg>`;

(async () => {
  const out = path.resolve(__dirname, '../public/icons');
  mkdirSync(out, { recursive: true });
  const chrome = launch();
  try {
    for (const size of [16, 32, 48, 128]) {
      // The store asks for the 128px icon to keep a transparent margin around the artwork.
      const inset = size === 128 ? 1.5 : 0;
      const html = `<html><body style="margin:0;background:transparent"><div style="width:${size}px;height:${size}px">${mark(inset)}</div></body></html>`;
      const page = await chrome.open(`data:text/html,${encodeURIComponent(html)}`, { width: size, height: size });
      await chrome.sleep(200);
      await page.screenshot(path.join(out, `icon-${size}.png`), { transparent: true, clip: { x: 0, y: 0, width: size, height: size } });
      await page.close();
      console.log(`icon-${size}.png`);
    }
  } finally {
    await chrome.close();
  }
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
