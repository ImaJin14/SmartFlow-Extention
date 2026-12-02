// End-to-end check of the built extension in a real Chrome with a throwaway profile.
// Run with `npm run test:browser`. It exercises the same UI a user clicks.
const path = require('node:path');
const assert = require('node:assert/strict');
const http = require('node:http');
const launch = require('./chrome.cjs');

const root = path.resolve(__dirname, '..');
const pass = (name) => console.log(`PASS  ${name}`);

const server = http.createServer((request, response) => {
  response.writeHead(200, { 'Content-Type': 'text/html' });
  response.end(`<html><head><title>Fixture ${request.url}</title></head><body><h1>${request.url}</h1></body></html>`);
});

(async () => {
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const chrome = launch();
  try {
    const { id } = await chrome.call('Extensions.loadUnpacked', { path: path.join(root, 'dist') });
    const ext = (file) => `chrome-extension://${id}/${file}`;
    await chrome.sleep(1000);

    const m = await chrome.open(ext('manager.html#/workspaces'), { width: 1280, height: 800 });
    await m.waitFor(`document.body.innerText.includes('No workspaces yet')`, 'empty library');
    await m.evaluate(launch.pageHelpers);
    const js = (fn, ...args) => m.evaluate(`(${fn})(${args.map((a) => JSON.stringify(a)).join(',')})`);
    const store = () => js(async () => chrome.storage.local.get(null));
    const fixtures = () => js(async (b) => (await chrome.tabs.query({})).filter((t) => (t.url || t.pendingUrl || '').startsWith(b)), base);
    const until = async (check, what) => {
      for (let i = 0; i < 80; i++) {
        if (await check()) return;
        await chrome.sleep(100);
      }
      throw new Error(`Timed out waiting for: ${what}`);
    };
    const closeFixtures = () => js(async (b) => chrome.tabs.remove((await chrome.tabs.query({})).filter((t) => (t.url || t.pendingUrl || '').startsWith(b)).map((t) => t.id)), base);
    const loaded = () => until(async () => (await fixtures()).every((t) => t.status === 'complete'), 'fixture pages to load');

    // --- First run -----------------------------------------------------------
    const welcome = await js(async () => (await chrome.tabs.query({})).filter((t) => (t.url || t.pendingUrl || '').includes('#/welcome')).map((t) => t.id));
    assert.equal(welcome.length, 1, 'install opens the welcome page once');
    await js(async (ids) => chrome.tabs.remove(ids), welcome);
    pass('first install opens the welcome page');

    // --- Save ----------------------------------------------------------------
    await js(async (b) => {
      const make = (p, o = {}) => chrome.tabs.create({ url: b + p, active: false, ...o });
      await make('/pinned', { pinned: true });
      const a1 = await make('/research/1');
      const a2 = await make('/research/2');
      await make('/loose');
      await chrome.tabs.create({ url: 'chrome://version', active: false });
      const groupId = await chrome.tabs.group({ tabIds: [a1.id, a2.id] });
      await chrome.tabGroups.update(groupId, { title: 'Research', color: 'purple' });
    }, base);
    await loaded();

    await m.evaluate(`$click('Save current tabs')`);
    await m.waitFor(`document.querySelector('dialog[open] input.input')`, 'save dialog');
    await m.waitFor(`document.querySelector('dialog[open]').innerText.includes('Saves 4 web pages')`, 'dialog counts only web pages');
    await m.evaluate(`$fill('dialog[open] input.input', 'Smoke Project')`);
    await m.evaluate(`$fill('dialog[open] textarea', 'Saved by the smoke test')`);
    await m.evaluate(`$click('Save workspace')`);
    await m.waitFor(`!document.querySelector('dialog[open]') && document.querySelector('.ws-card-title')?.textContent === 'Smoke Project'`, 'saved card');
    let data = await store();
    let ws = data['sf.workspaces'][0];
    assert.equal(ws.windows.length, 1);
    assert.deepEqual(ws.windows[0].tabs.map((t) => t.url), [`${base}/pinned`, `${base}/research/1`, `${base}/research/2`, `${base}/loose`]);
    assert.equal(ws.windows[0].tabs[0].pinned, true);
    assert.equal(ws.windows[0].groups.length, 1);
    assert.deepEqual([ws.windows[0].groups[0].title, ws.windows[0].groups[0].color], ['Research', 'purple']);
    assert.equal(ws.windows[0].tabs.filter((t) => t.groupId === ws.windows[0].groups[0].id).length, 2);
    assert.equal(ws.description, 'Saved by the smoke test');
    assert.equal((await fixtures()).length, 4, 'saving closes nothing');
    pass('save through the dialog keeps order, pin, group and skips browser pages');

    // --- Restore -------------------------------------------------------------
    await m.evaluate(`$click('Open', '.ws-card button')`);
    await m.waitFor(`document.querySelector('.banner')?.innerText.includes('4 already open')`, 'skip banner');
    assert.equal((await fixtures()).length, 4, 'pages already open are not duplicated');
    pass('restore skips pages that are already open');

    await closeFixtures();
    const windowsBefore = await js(async () => (await chrome.windows.getAll()).length);
    await m.evaluate(`$click('Open', '.ws-card button')`);
    await until(async () => (await fixtures()).length === 4, 'four restored tabs');
    await m.waitFor(`document.querySelector('.banner')?.innerText.includes('4 tabs')`, 'restore banner');
    const restored = await js(async (b) => {
      const tabs = (await chrome.tabs.query({})).filter((t) => (t.url || t.pendingUrl || '').startsWith(b)).sort((x, y) => x.index - y.index);
      const groups = await chrome.tabGroups.query({ windowId: tabs[0].windowId });
      const me = await chrome.windows.getCurrent();
      return { tabs: tabs.map((t) => ({ url: t.url || t.pendingUrl, pinned: t.pinned, grouped: t.groupId >= 0, windowId: t.windowId })), groups, me: me.id, windows: (await chrome.windows.getAll()).length };
    }, base);
    assert.equal(restored.windows, windowsBefore + 1, 'restore opens one new window');
    assert.ok(restored.tabs.every((t) => t.windowId !== restored.me), 'restored tabs are kept apart from the current window');
    assert.deepEqual(restored.tabs.map((t) => t.url), [`${base}/pinned`, `${base}/research/1`, `${base}/research/2`, `${base}/loose`]);
    assert.deepEqual(restored.tabs.map((t) => t.pinned), [true, false, false, false]);
    assert.deepEqual(restored.tabs.map((t) => t.grouped), [false, true, true, false]);
    assert.deepEqual(restored.groups.map((g) => [g.title, g.color]), [['Research', 'purple']]);
    pass('restore rebuilds the window, order, pin and tab group');

    await m.evaluate(`$click('Undo', '.banner button')`);
    await until(async () => (await fixtures()).length === 0, 'undo to close restored tabs');
    await m.waitFor(`!document.querySelector('.banner')`, 'banner to clear');
    pass('undo closes exactly the tabs the restore opened');

    await m.evaluate(`$click('More actions for Smoke Project')`);
    await m.evaluate(`$click('Open in this window')`);
    await until(async () => (await fixtures()).length === 4, 'tabs in this window');
    const here = await js(async (b) => {
      const me = await chrome.windows.getCurrent();
      const tabs = (await chrome.tabs.query({ windowId: me.id })).filter((t) => (t.url || t.pendingUrl || '').startsWith(b));
      return { count: tabs.length, groups: (await chrome.tabGroups.query({ windowId: me.id })).map((g) => g.title) };
    }, base);
    assert.equal(here.count, 4);
    assert.ok(here.groups.includes('Research'));
    assert.deepEqual(await js(() => window.$rpc('workspace.undoRestore')), { closed: 4 });
    pass('restore into the current window, then undo');

    // --- Edit ----------------------------------------------------------------
    await m.evaluate(`location.hash = '#/workspaces/${ws.id}'`);
    await m.waitFor(`document.querySelector('.title-input')?.value === 'Smoke Project'`, 'detail page');
    await m.evaluate(`$fill('.title-input', 'Renamed Project'); document.querySelector('.title-input').dispatchEvent(new FocusEvent('focusout', { bubbles: true }))`);
    await until(async () => (await store())['sf.workspaces'][0].name === 'Renamed Project', 'rename to persist');
    await m.evaluate(`document.querySelector('[aria-label^="Remove Fixture /loose"]').click()`);
    await until(async () => (await store())['sf.workspaces'][0].windows[0].tabs.length === 3, 'page removal');
    pass('rename and remove a saved page on the detail page');

    // --- Duplicate, delete, recover -----------------------------------------
    await m.evaluate(`location.hash = '#/workspaces'`);
    await js(() => window.$rpc('workspace.duplicate', { id: document.querySelector('.ws-card-title').getAttribute('href').split('/').pop() }));
    await m.waitFor(`document.querySelectorAll('.ws-card').length === 2`, 'duplicate card');
    data = await store();
    assert.equal(data['sf.workspaces'][0].name, 'Renamed Project copy');
    assert.notEqual(data['sf.workspaces'][0].windows[0].tabs[0].id, data['sf.workspaces'][1].windows[0].tabs[0].id, 'the copy has its own IDs');
    await m.evaluate(`$click('More actions for Renamed Project copy')`);
    await m.evaluate(`$click('Delete')`);
    await m.waitFor(`document.body.innerText.includes('Recently deleted (1)') && document.querySelectorAll('.ws-card').length === 1`, 'trash');
    await m.evaluate(`document.querySelector('details').open = true`);
    await m.evaluate(`$click('Restore')`);
    await m.waitFor(`document.querySelectorAll('.ws-card').length === 2 && !document.body.innerText.includes('Recently deleted')`, 'recovered card');
    pass('duplicate, delete to Recently deleted, and recover');

    // --- Backup --------------------------------------------------------------
    const backup = JSON.stringify({
      format: 'smartflow-workspaces',
      version: 1,
      workspaces: [{ name: 'Renamed Project', windows: [{ tabs: [{ url: 'https://example.com/a', title: 'A' }, { url: 'javascript:alert(1)', title: 'bad' }] }] }],
    });
    await m.evaluate(`location.hash = '#/settings'`);
    await m.waitFor(`document.querySelector('input[type=file]')`, 'settings page');
    const upload = (text) => js((t) => {
      const input = document.querySelector('input[type=file]');
      const transfer = new DataTransfer();
      transfer.items.add(new File([t], 'backup.json', { type: 'application/json' }));
      input.files = transfer.files;
      input.dispatchEvent(new Event('change', { bubbles: true }));
    }, text);
    await upload(backup);
    await m.waitFor(`document.querySelector('.banner.success')?.innerText.includes('Imported 1 workspace')`, 'import confirmation');
    data = await store();
    assert.equal(data['sf.workspaces'].length, 3);
    assert.equal(data['sf.workspaces'][0].name, 'Renamed Project (2)', 'imports never overwrite a workspace of the same name');
    assert.deepEqual(data['sf.workspaces'][0].windows[0].tabs.map((t) => t.url), ['https://example.com/a'], 'unsafe addresses are dropped');
    await upload('{ this is not json');
    await m.waitFor(`document.querySelector('.banner.error')?.innerText.includes('not valid JSON')`, 'import error');
    assert.equal((await store())['sf.workspaces'].length, 3, 'a bad file changes nothing');
    pass('import a backup file; reject a malformed one');

    // --- Settings ------------------------------------------------------------
    await m.evaluate(`$click('Dark', '.seg button')`);
    await m.waitFor(`document.documentElement.dataset.theme === 'dark'`, 'dark theme');
    assert.equal((await store())['sf.settings'].theme, 'dark');
    await m.evaluate(`$click('System', '.seg button')`);
    await m.waitFor(`!document.documentElement.dataset.theme`, 'system theme');
    pass('theme setting applies and persists');

    // --- Focus ---------------------------------------------------------------
    await m.evaluate(`location.hash = '#/focus'`);
    await m.waitFor(`!!$text('Start 25 min focus')`, 'focus page');
    await m.evaluate(`$text('Start 25 min focus').click()`);
    await m.waitFor(`!!$text('Pause')`, 'running session');
    const focusState = () => js(async () => ({
      session: (await chrome.storage.local.get('sf.session'))['sf.session'] ?? null,
      alarm: !!(await chrome.alarms.get('sf.focus.end')),
      badge: await chrome.action.getBadgeText({}),
    }));
    let focus = await focusState();
    assert.equal(focus.session.durationMs, 25 * 60000);
    assert.deepEqual([focus.alarm, focus.badge], [true, '25m']);
    await m.evaluate(`$click('Pause')`);
    await m.waitFor(`!!$text('Resume')`, 'paused session');
    focus = await focusState();
    assert.ok(focus.session.pausedAt);
    assert.deepEqual([focus.alarm, focus.badge], [false, 'II'], 'a paused session has no end alarm');
    await m.evaluate(`$click('Resume')`);
    await m.waitFor(`!!$text('Pause')`, 'resumed session');
    assert.equal((await focusState()).alarm, true);
    await m.evaluate(`$click('End session')`);
    await m.waitFor(`!!$text('Start 25 min focus')`, 'ended session');
    focus = await focusState();
    assert.deepEqual([focus.session, focus.alarm, focus.badge], [null, false, '']);
    assert.equal(((await store())['sf.history'] ?? []).length, 0, 'a session ended within a minute is not recorded');
    pass('focus start, pause, resume, end with alarms and badge in step');

    // A session that reaches its end: move the start back so it is due in a moment.
    await js(async () => {
      await window.$rpc('focus.start', { minutes: 25, label: 'Deep work' });
      const { 'sf.session': s } = await chrome.storage.local.get('sf.session');
      await chrome.storage.local.set({ 'sf.session': { ...s, startedAt: Date.now() - 25 * 60000 + 800 } });
      await chrome.alarms.create('sf.focus.end', { when: Date.now() + 1000 });
    });
    await until(async () => (await focusState()).session === null, 'the session to complete on its alarm');
    const record = (await store())['sf.history'][0];
    assert.equal(record.completed, true);
    assert.equal(record.label, 'Deep work');
    assert.equal(record.focusedMs, 25 * 60000);
    await m.waitFor(`document.body.innerText.includes('Deep work') && document.body.innerText.includes('Completed')`, 'history row');
    assert.equal((await store())['sf.history'].length, 1, 'the session is recorded exactly once');
    pass('a session that runs out is completed and recorded once');

    // --- Popup ---------------------------------------------------------------
    await js(async (b) => {
      for (const p of ['/docs/1', '/docs/2', '/docs/3', '/docs/3']) await chrome.tabs.create({ url: b + p, active: false });
    }, base);
    await loaded();
    const p = await chrome.open(ext('popup.html'), { width: 384, height: 580 });
    await p.waitFor(`document.querySelectorAll('.row').length >= 3`, 'popup home');
    await p.evaluate(launch.pageHelpers);
    assert.ok(await p.evaluate(`document.documentElement.scrollWidth <= 384`), 'popup has no sideways scroll');
    await p.evaluate(`$fill('.save-card input', 'From the popup'); true`);
    await p.evaluate(`$click('Save', '.save-card button')`);
    await p.waitFor(`document.querySelector('.save-card').innerText.includes('Saved “From the popup”')`, 'popup save confirmation');
    assert.equal((await store())['sf.workspaces'][0].name, 'From the popup');
    pass('save a workspace from the popup');

    await p.evaluate(`$fill('input[type=search]', 'docs/2')`);
    // One open tab matches, and so does the workspace that was just saved with that page in it.
    await p.waitFor(`document.querySelectorAll('[role=option]').length === 2 && document.querySelector('[role=option]').innerText.includes('Fixture /docs/2') && document.querySelectorAll('[role=option]')[1].innerText.includes('From the popup')`, 'search results');
    await p.evaluate(`$fill('input[type=search]', 'zzzz-nothing')`);
    await p.waitFor(`document.body.innerText.includes('Nothing matches')`, 'no-results message');
    await p.evaluate(`$fill('input[type=search]', '')`);
    pass('popup search finds open tabs and reports no matches');

    await p.evaluate(`[...document.querySelectorAll('.popup-nav button')][1].click()`);
    await p.waitFor(`!!$text('Close 1 duplicate', '.chip')`, 'duplicate suggestion');
    await p.evaluate(`$text('Close 1 duplicate', '.chip').click()`);
    await until(async () => (await fixtures()).length === 3, 'the duplicate to close');
    await p.waitFor(`[...document.querySelectorAll('.chip')].some((c) => c.innerText.includes('Group 3 from 127.0.0.1'))`, 'group suggestion');
    await p.evaluate(`[...document.querySelectorAll('.chip')].find((c) => c.innerText.includes('Group 3')).click()`);
    await until(async () => (await fixtures()).every((t) => t.groupId >= 0), 'the site tabs to be grouped');
    pass('tidy suggestions close a duplicate and group a site');

    await js(async (b) => {
      const tabs = (await chrome.tabs.query({})).filter((t) => (t.url || '').startsWith(b));
      await chrome.tabs.ungroup(tabs.map((t) => t.id));
    }, base);
    await p.waitFor(`document.querySelectorAll('.check').length >= 3 && !document.querySelector('.group-head .dot')`, 'ungrouped list');
    await p.evaluate(`[...document.querySelectorAll('.row')].filter((r) => r.innerText.includes('Fixture /docs/')).slice(0, 2).forEach((r) => r.querySelector('.check').click())`);
    await p.waitFor(`document.querySelector('.selection-bar')?.innerText.includes('2 selected')`, 'selection bar');
    await p.evaluate(`$click('Group', '.selection-bar button')`);
    await p.waitFor(`document.querySelector('.selection-bar input')`, 'group form');
    await p.evaluate(`$fill('.selection-bar input', 'Batch')`);
    await p.evaluate(`$click('green', '.swatch')`);
    await p.waitFor(`document.querySelector('.swatch[aria-pressed=true]').getAttribute('aria-label') === 'green'`, 'colour selection');
    await p.evaluate(`$click('Group 2', '.selection-bar button')`);
    await until(async () => (await js(async () => (await chrome.tabGroups.query({})).map((g) => `${g.title}:${g.color}`))).includes('Batch:green'), 'the named group');
    await p.waitFor(`!document.querySelector('.selection-bar')`, 'selection to clear');
    pass('select tabs in the popup and group them with a name and colour');

    // --- Layout and cleanup --------------------------------------------------
    await m.evaluate(`location.hash = '#/workspaces'`);
    for (const width of [560, 1280]) {
      await chrome.call('Emulation.setDeviceMetricsOverride', { width, height: 800, deviceScaleFactor: 1, mobile: false }, m.sessionId);
      await chrome.sleep(200);
      assert.ok(await m.evaluate(`document.documentElement.scrollWidth <= window.innerWidth`), `manager fits at ${width}px`);
    }
    pass('manager fits narrow and wide windows');

    await js(() => window.$rpc('data.clear'));
    const left = await store();
    assert.deepEqual(Object.keys(left).filter((k) => k.startsWith('sf.')), [], 'delete all data leaves nothing behind');
    await m.waitFor(`document.body.innerText.includes('No workspaces yet')`, 'empty library after clearing');
    pass('delete all data');

    assert.deepEqual(chrome.exceptions, [], 'no uncaught errors in any SmartFlow page');
    pass('no uncaught page errors');
    console.log('\nAll browser checks passed.');
  } finally {
    await chrome.close();
    server.close();
  }
})().catch((error) => {
  console.error(`\nFAIL  ${error.stack || error}`);
  process.exit(1);
});
