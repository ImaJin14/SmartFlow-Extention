// Captures every screen with realistic sample data, for design review and the store listing.
// Output: store/screens/*.png (raw screens) and store/listing/*.png (1280x800 listing images).
const path = require('node:path');
const { mkdirSync, readFileSync } = require('node:fs');
const launch = require('./chrome.cjs');
const { startServer, OPEN_TABS, demoStore } = require('./demo.cjs');
const startMock = require('./mock-llm.cjs');

const root = path.resolve(__dirname, '..');
const screens = path.join(root, 'store/screens');
const listing = path.join(root, 'store/listing');

(async () => {
  mkdirSync(screens, { recursive: true });
  mkdirSync(listing, { recursive: true });
  const server = await startServer();
  const port = server.address().port;
  const chrome = launch({ args: [`--host-resolver-rules=MAP *.test 127.0.0.1:${port}`, '--window-size=1280,800'] });
  try {
    const { id } = await chrome.call('Extensions.loadUnpacked', { path: path.join(root, 'dist') });
    const ext = (file) => `chrome-extension://${id}/${file}`;
    await chrome.sleep(800);
    const setup = await chrome.open(ext('manager.html#/settings'));
    await setup.waitFor(`document.body.innerText.includes('Appearance')`);
    await setup.evaluate(launch.pageHelpers);

    // Close the install-time welcome tab and the blank tab, then open the sample tabs.
    await setup.evaluate(`(async () => {
      const me = (await chrome.tabs.getCurrent()).id;
      const others = (await chrome.tabs.query({})).filter((t) => t.id !== me).map((t) => t.id);
      const tabs = ${JSON.stringify(OPEN_TABS)};
      const groups = {};
      for (const t of tabs) {
        const tab = await chrome.tabs.create({ url: t.url, pinned: !!t.pinned, active: false });
        if (t.group) (groups[t.group] ??= []).push(tab.id);
      }
      await chrome.tabs.remove(others);
      for (const [title, tabIds] of Object.entries(groups)) {
        const groupId = await chrome.tabs.group({ tabIds });
        await chrome.tabGroups.update(groupId, { title, color: 'blue' });
      }
      await chrome.storage.local.set(${JSON.stringify(demoStore(Date.now()))});
    })()`);
    await chrome.sleep(2500);

    const shoot = async (name, file, size, prepare) => {
      const page = await chrome.open(ext(file), size);
      await page.evaluate(launch.pageHelpers).catch(() => {});
      await chrome.sleep(700);
      await page.evaluate(launch.pageHelpers);
      if (prepare) await prepare(page);
      await chrome.sleep(500);
      await page.screenshot(path.join(screens, `${name}.png`));
      await page.close();
      console.log(`screens/${name}.png`);
    };
    const popup = { width: 384, height: 580 };
    const full = { width: 1280, height: 800 };
    const theme = (value) => setup.evaluate(`$rpc('settings.update', { theme: '${value}' })`);

    for (const mode of ['light', 'dark']) {
      await theme(mode);
      await shoot(`popup-home-${mode}`, 'popup.html', popup);
      await shoot(`popup-tabs-${mode}`, 'popup.html', popup, (p) => p.evaluate(`[...document.querySelectorAll('.popup-nav button')][1].click()`));
      await shoot(`popup-tabs-selected-${mode}`, 'popup.html', popup, async (p) => {
        await p.evaluate(`[...document.querySelectorAll('.popup-nav button')][1].click()`);
        await chrome.sleep(300);
        await p.evaluate(`[...document.querySelectorAll('.check')].slice(5, 8).forEach((c) => c.click())`);
      });
      await shoot(`popup-search-${mode}`, 'popup.html', popup, (p) => p.evaluate(`$fill('input[type=search]', 'portal')`));
      await shoot(`popup-focus-${mode}`, 'popup.html', popup, (p) => p.evaluate(`[...document.querySelectorAll('.popup-nav button')][2].click()`));
      await shoot(`manager-workspaces-${mode}`, 'manager.html#/workspaces', full);
      await shoot(`manager-detail-${mode}`, 'manager.html#/workspaces/ws-thesis', full);
      await shoot(`manager-focus-${mode}`, 'manager.html#/focus', full);
      await shoot(`manager-settings-${mode}`, 'manager.html#/settings', full);
      await shoot(`manager-welcome-${mode}`, 'manager.html#/welcome', full);
      await shoot(`manager-save-dialog-${mode}`, 'manager.html#/workspaces', full, (p) => p.evaluate(`$click('Save current tabs')`));
      await shoot(`manager-narrow-${mode}`, 'manager.html#/workspaces', { width: 560, height: 800 });
    }

    // A running session, for the timer screens.
    await theme('light');
    await setup.evaluate(`$rpc('focus.start', { minutes: 25, label: 'Invoice table review' })`);
    await setup.evaluate(`(async () => {
      const { 'sf.session': s } = await chrome.storage.local.get('sf.session');
      await chrome.storage.local.set({ 'sf.session': { ...s, startedAt: s.startedAt - 6.6 * 60000 } });
    })()`);
    await shoot('popup-focus-running-light', 'popup.html', popup, (p) => p.evaluate(`[...document.querySelectorAll('.popup-nav button')][2].click()`));
    await shoot('popup-home-running-light', 'popup.html', popup);
    await shoot('manager-focus-running-light', 'manager.html#/focus', full);
    await theme('dark');
    await shoot('popup-focus-running-dark', 'popup.html', popup, (p) => p.evaluate(`[...document.querySelectorAll('.popup-nav button')][2].click()`));
    await setup.evaluate(`$rpc('focus.end')`);
    await theme('system');

    // Flow, talking to the mock model so the conversation is the same every time.
    const mock = await startMock();
    try {
      const flowRpc = (name, payload) => setup.evaluate(`chrome.runtime.sendMessage({ sff: ${JSON.stringify(name)}, payload: ${JSON.stringify(payload)} })`);
      const panel = { width: 400, height: 760 };
      const converse = async (p, lines) => {
        for (const line of lines) {
          await p.evaluate(`$fill('.composer textarea', ${JSON.stringify(line)}); $click('Send')`);
          await p.waitFor(`document.querySelector('.ask-card') || (!document.querySelector('.spin') && [...document.querySelectorAll('.msg-user')].pop()?.innerText === ${JSON.stringify(line)} && document.querySelector('.transcript').lastElementChild.previousElementSibling?.classList.contains('msg-assistant'))`, `reply to ${line}`);
        }
      };
      for (const mode of ['light', 'dark']) {
        await theme(mode);
        await flowRpc('settings.update', { provider: 'anthropic', anthropicKey: '', anthropicBaseUrl: '' });
        await flowRpc('reset', {});
        await shoot(`flow-setup-${mode}`, 'sidepanel.html', panel);
        await shoot(`flow-settings-${mode}`, 'manager.html#/flow', { width: 1280, height: 1100 });
        await flowRpc('settings.update', { anthropicKey: 'sk-ant-demo', anthropicBaseUrl: mock.url });
        await shoot(`flow-empty-${mode}`, 'sidepanel.html', panel);
        await shoot(`flow-chat-${mode}`, 'sidepanel.html', panel, (p) => converse(p, ['Save this window as Client Portal', 'Close the duplicate tabs', 'Start 50 minutes on the invoice table review']));
        await setup.evaluate(`$rpc('focus.end')`);
        await setup.evaluate(`(async () => { const all = await chrome.storage.local.get('sf.workspaces'); await chrome.storage.local.set({ 'sf.workspaces': all['sf.workspaces'].filter((w) => !w.id.includes('-') || w.id.startsWith('ws-')) }); })()`);
        await flowRpc('reset', {});
        await shoot(`flow-approval-${mode}`, 'sidepanel.html', panel, (p) => converse(p, ['Close everything except the portal tabs']));
        await flowRpc('stop', {});
        await flowRpc('reset', {});
      }
      await flowRpc('settings.update', { anthropicKey: '', anthropicBaseUrl: '' });
      await theme('system');
    } finally {
      mock.server.close();
    }

    // Listing images: the store wants 1280x800, so popup shots are set on a backdrop with a caption.
    const dataUrl = (name) => `data:image/png;base64,${readFileSync(path.join(screens, `${name}.png`)).toString('base64')}`;
    const compose = async (name, html, size = full) => {
      const page = await chrome.open(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`, size);
      await chrome.sleep(500);
      await page.screenshot(path.join(listing, `${name}.png`));
      await page.close();
      console.log(`listing/${name}.png`);
    };
    const base = `margin:0;font-family:system-ui,sans-serif;-webkit-font-smoothing:antialiased;`;
    const logo = (size) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#22B8CC"/><stop offset="1" stop-color="#0B5F6C"/></linearGradient></defs><rect width="24" height="24" rx="6.5" fill="url(#g)"/><path d="M16.2 8.4c0-1.8-1.8-3-4.2-3s-4.2 1.3-4.2 3.3c0 4.6 8.4 2.3 8.4 6.8 0 1.9-1.9 3.1-4.2 3.1s-4.2-1.2-4.2-3" fill="none" stroke="#fff" stroke-width="2.3" stroke-linecap="round"/></svg>`;
    const hero = (title, text, shots, dark = false) => `<html><body style="${base}width:1280px;height:800px;display:flex;align-items:center;gap:56px;padding:0 84px;box-sizing:border-box;background:${dark ? 'linear-gradient(135deg,#0f1418,#12333a)' : 'linear-gradient(135deg,#eef6f7,#d7eef1)'};color:${dark ? '#e9eef2' : '#17212b'}">
      <div style="flex:1"><div style="display:flex;align-items:center;gap:10px;font-weight:700;font-size:20px;margin-bottom:28px">${logo(34)} SmartFlow</div>
      <h1 style="font-size:46px;line-height:1.1;letter-spacing:-0.03em;margin:0 0 18px;text-wrap:balance">${title}</h1>
      <p style="font-size:20px;line-height:1.5;margin:0;color:${dark ? '#a5b0bb' : '#56626f'}">${text}</p></div>
      ${shots.map((s) => `<img src="${dataUrl(s)}" style="width:384px;max-height:640px;object-fit:cover;object-position:top;border-radius:16px;box-shadow:0 24px 60px rgb(16 24 32 / ${dark ? 60 : 22}%);flex:none">`).join('')}
    </body></html>`;
    const fullShot = (name) => `<html><body style="margin:0"><img src="${dataUrl(name)}" style="display:block;width:1280px;height:800px"></body></html>`;

    await compose('1-save-and-return', hero('Pick up exactly where you left off.', 'Save a window’s tabs as a workspace. Bring every page, tab group and pin back in one click.', ['popup-home-light']));
    await compose('2-workspace-library', fullShot('manager-workspaces-light'));
    await compose('3-tidy-tabs', hero('Find and tidy tabs in seconds.', 'Search every open tab, group a site’s tabs together and close duplicates.', ['popup-tabs-light']));
    await compose('4-focus', fullShot('manager-focus-running-light'));
    await compose('5-flow', hero('Or just ask Flow.', 'Type or talk. Flow saves, finds, tidies and focuses for you, and asks before anything risky. Bring your own Claude, OpenAI or Gemini key.', ['flow-chat-light', 'flow-approval-light']));
    await compose('5-dark-and-private', hero('Calm, private, yours.', 'Light and dark themes. Everything stays in your browser: no account, no tracking, no access to page content.', ['popup-home-dark', 'popup-focus-running-dark'], true));
    await compose('promo-small-440x280', `<html><body style="${base}width:440px;height:280px;display:flex;flex-direction:column;justify-content:center;gap:14px;padding:0 36px;box-sizing:border-box;background:linear-gradient(135deg,#eef6f7,#cfeaee);color:#17212b">
      <div style="display:flex;align-items:center;gap:12px;font-weight:750;font-size:30px;letter-spacing:-0.02em">${logo(48)} SmartFlow</div>
      <div style="font-size:19px;line-height:1.35;color:#3f4b57">Save your tabs as workspaces.<br>Return in one click. Stay focused.</div></body></html>`, { width: 440, height: 280 });

    if (chrome.exceptions.length) throw new Error(`Page errors:\n${chrome.exceptions.join('\n')}`);
  } finally {
    await chrome.close();
    server.close();
  }
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
