// Drives a real Chrome through the DevTools pipe, in a throwaway profile.
// It never touches the user's own browser profile, and needs no automation library.
const { spawn } = require('node:child_process');
const { mkdtempSync, rmSync } = require('node:fs');
const { tmpdir } = require('node:os');
const path = require('node:path');

module.exports = function launchChrome({ headless = true, args = [], profileDir } = {}) {
  // A given profile folder is kept afterwards; otherwise a throwaway one is made and removed.
  const profile = profileDir ?? mkdtempSync(path.join(tmpdir(), 'smartflow-chrome-'));
  const browser = spawn(
    process.env.CHROME_BIN || 'google-chrome',
    [
      ...(headless ? ['--headless=new'] : []),
      `--user-data-dir=${profile}`,
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-sync',
      '--remote-debugging-pipe',
      '--enable-unsafe-extension-debugging',
      ...args,
      'about:blank',
    ],
    { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'] },
  );
  let sequence = 0;
  let buffer = '';
  const pending = new Map();
  const exceptions = [];
  browser.stdio[4].on('data', (chunk) => {
    buffer += chunk;
    let index;
    while ((index = buffer.indexOf('\0')) >= 0) {
      const message = JSON.parse(buffer.slice(0, index));
      buffer = buffer.slice(index + 1);
      if (message.id) {
        const item = pending.get(message.id);
        if (!item) continue;
        clearTimeout(item.timer);
        pending.delete(message.id);
        if (message.error) item.reject(new Error(`${item.method}: ${JSON.stringify(message.error)}`));
        else item.resolve(message.result);
      } else if (message.method === 'Runtime.exceptionThrown') {
        const details = message.params.exceptionDetails;
        exceptions.push(details.exception?.description || details.text);
      }
    }
  });
  const call = (method, params = {}, sessionId) =>
    new Promise((resolve, reject) => {
      const id = ++sequence;
      const timer = setTimeout(() => {
        pending.delete(id);
        reject(new Error(`Timed out: ${method}`));
      }, 20000);
      pending.set(id, { resolve, reject, timer, method });
      browser.stdio[3].write(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }) + '\0');
    });
  const close = async () => {
    await call('Browser.close').catch(() => {});
    browser.kill();
    for (const item of pending.values()) clearTimeout(item.timer);
    await new Promise((resolve) => setTimeout(resolve, 500));
    if (!profileDir) rmSync(profile, { recursive: true, force: true });
  };

  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  /** Opens a URL in a new tab and returns helpers bound to it. */
  async function open(url, { width, height, newWindow = false } = {}) {
    const { targetId } = await call('Target.createTarget', { url, newWindow });
    const { sessionId } = await call('Target.attachToTarget', { targetId, flatten: true });
    await call('Runtime.enable', {}, sessionId);
    await call('Page.enable', {}, sessionId);
    if (width && height) {
      await call('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false }, sessionId);
    }
    const evaluate = async (expression) => {
      const response = await call('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }, sessionId);
      if (response.exceptionDetails) {
        throw new Error(response.exceptionDetails.exception?.description || response.exceptionDetails.text);
      }
      return response.result.value;
    };
    const waitFor = async (expression, what = expression) => {
      for (let i = 0; i < 80; i++) {
        try {
          if (await evaluate(`!!(document.body && (${expression}))`)) return;
        } catch (error) {
          if (!/context|navigat/i.test(error.message)) throw error;
        }
        await sleep(100);
      }
      throw new Error(`Timed out waiting for: ${what}\n--- page text ---\n${await evaluate('document.body.innerText')}`);
    };
    const screenshot = async (file, { transparent = false, clip } = {}) => {
      if (transparent) await call('Emulation.setDefaultBackgroundColorOverride', { color: { r: 0, g: 0, b: 0, a: 0 } }, sessionId);
      const { data } = await call('Page.captureScreenshot', { format: 'png', ...(clip ? { clip: { ...clip, scale: 1 } } : {}) }, sessionId);
      require('node:fs').writeFileSync(file, Buffer.from(data, 'base64'));
    };
    return { targetId, sessionId, evaluate, waitFor, screenshot, close: () => call('Target.closeTarget', { targetId }) };
  }

  return { browser, call, exceptions, close, open, sleep };
};

// Helpers injected into extension pages by the smoke test and screenshot scripts.
module.exports.pageHelpers = `
  window.$text = (text, selector = 'button, a, [role=menuitem], summary') =>
    [...document.querySelectorAll(selector)].find((el) => el.textContent.trim() === text || el.getAttribute('aria-label') === text);
  window.$click = (text, selector) => {
    const el = window.$text(text, selector);
    if (!el) throw new Error('No control labelled: ' + text);
    el.click();
    return true;
  };
  window.$fill = (selector, value) => {
    const el = document.querySelector(selector);
    if (!el) throw new Error('No field: ' + selector);
    const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, value);
    el.dispatchEvent(new Event('input', { bubbles: true }));
    return true;
  };
  window.$rpc = async (sf, payload = {}) => {
    const reply = await chrome.runtime.sendMessage({ sf, payload });
    if (!reply.ok) throw new Error(reply.error);
    return reply.value;
  };
  true;
`;
