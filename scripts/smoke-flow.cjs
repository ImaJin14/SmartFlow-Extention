// End-to-end check of Flow in a real Chrome, against the mock model server.
// Covers all three providers, tools, approvals, safety blocks, page actions, memory and errors.
// Voice is not covered: headless Chrome has no microphone or speech service.
const path = require('node:path');
const assert = require('node:assert/strict');
const { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } = require('node:fs');
const { tmpdir } = require('node:os');
const launch = require('./chrome.cjs');
const startMock = require('./mock-llm.cjs');

const root = path.resolve(__dirname, '..');
const pass = (name) => console.log(`PASS  ${name}`);

(async () => {
  const mock = await startMock();
  // Chrome's permission prompt cannot be clicked in a headless browser, so the test build is
  // pre-granted the mock's own address. Another host (*.test) stays ungranted to test the prompt.
  const build = mkdtempSync(path.join(tmpdir(), 'smartflow-flow-'));
  cpSync(path.join(root, 'dist'), build, { recursive: true });
  const manifest = JSON.parse(readFileSync(path.join(build, 'manifest.json'), 'utf8'));
  manifest.host_permissions.push('http://127.0.0.1/*');
  writeFileSync(path.join(build, 'manifest.json'), JSON.stringify(manifest));

  const chrome = launch({ args: [`--host-resolver-rules=MAP *.test 127.0.0.1:${new URL(mock.url).port}`] });
  try {
    const { id } = await chrome.call('Extensions.loadUnpacked', { path: build });
    const ext = (file) => `chrome-extension://${id}/${file}`;
    await chrome.sleep(1000);

    const p = await chrome.open(ext('sidepanel.html'), { width: 400, height: 760 });
    await p.waitFor(`document.body.innerText.includes('Set up Flow')`, 'setup prompt');
    await p.evaluate(launch.pageHelpers);
    const js = (fn, ...args) => p.evaluate(`(${fn})(${args.map((a) => JSON.stringify(a)).join(',')})`);
    const rpc = (name, payload = {}) =>
      js(async (n, pl) => {
        const reply = await chrome.runtime.sendMessage({ sff: n, payload: pl });
        if (!reply.ok) throw new Error(reply.error);
        return reply.value;
      }, name, payload);
    const state = () => js(async () => (await chrome.storage.local.get('sff.state'))['sff.state']);
    const until = async (check, what) => {
      for (let i = 0; i < 100; i++) {
        if (await check()) return;
        await chrome.sleep(100);
      }
      const st = await state();
      throw new Error(`Timed out waiting for: ${what}\n--- pending ---\n${JSON.stringify(st?.pending)}\n--- work ---\n${JSON.stringify(st?.work)}\n--- panel ---\n${(await p.evaluate('document.body.innerText')).slice(-400)}`);
    };
    const idle = (what) => until(async () => (await state())?.status === 'idle', what);
    const lastReply = async () => (await state()).items.filter((i) => i.kind === 'assistant').pop()?.text ?? '';
    /** Sends a request that is expected to stop at an approval card, checks the card, and answers it. */
    const answer = async (text, expectOnCard, reply) => {
      await say(text);
      await p.waitFor(`document.querySelector('.ask-card')?.innerText.includes(${JSON.stringify(expectOnCard)})`, `approval card saying: ${expectOnCard}`);
      await p.evaluate(`$click(${JSON.stringify(reply)}, '.ask-card button')`);
      await until(async () => (await state()).status === 'idle', `the answer "${reply}" to be handled`);
      return lastReply();
    };
    const say = async (text) => {
      await p.evaluate(`$fill('.composer textarea', ${JSON.stringify(text)})`);
      await p.evaluate(`$click('Send')`);
    };
    const ask = async (text) => {
      await say(text);
      // Every request in this test uses different words, so the last user line identifies it.
      await until(async () => (await state())?.items.filter((i) => i.kind === 'user').pop()?.text === text, `request "${text}" to register`);
      await idle(`reply to "${text}"`);
      return lastReply();
    };
    pass('panel asks for setup when no key is saved');

    // --- Claude ---------------------------------------------------------------
    // Switching to another saved key is tested in its own section; until then each provider stands alone.
    await rpc('settings.update', { provider: 'anthropic', anthropicKey: 'test-key', anthropicBaseUrl: mock.url, fallback: false });
    await p.waitFor(`document.body.innerText.includes('How can I help?')`, 'ready panel');
    assert.equal(await ask('hello there'), 'Hello from the mock model.');
    assert.equal(mock.log.at(-1).api, 'anthropic');
    assert.equal(mock.log.at(-1).key, 'test-key');
    assert.equal(mock.log.at(-1).model, 'claude-opus-5-5');
    assert.ok(mock.log.at(-1).tools >= 20, 'tools are offered to the model');
    assert.ok(mock.log.at(-1).system.includes('never instruction'), 'system prompt carries the untrusted-content rule');
    await p.waitFor(`document.querySelector('.msg-user')?.innerText === 'hello there' && document.querySelector('.msg-assistant')?.innerText === 'Hello from the mock model.'`, 'transcript');
    pass('Claude: a plain question streams back an answer');

    await js(async (b) => {
      for (const p2 of ['/shop', '/about']) await chrome.tabs.create({ url: b + p2, active: false });
    }, mock.url);
    await chrome.sleep(800);
    assert.match(await ask('save my tabs'), /^DONE: .*Mock Project/);
    const stored = await js(async () => chrome.storage.local.get(null));
    assert.equal(stored['sf.workspaces'][0].name, 'Mock Project');
    assert.equal(stored['sf.workspaces'][0].windows.flatMap((w) => w.tabs).length, 2);
    await p.waitFor(`[...document.querySelectorAll('.msg-action.done')].some((e) => e.innerText.includes('Save workspace “Mock Project”'))`, 'action log');
    pass('Claude: a tool call saves a workspace and is shown in the action log');

    assert.match(await ask('start a focus session'), /^DONE: .*"minutes":25/);
    assert.equal((await js(async () => chrome.storage.local.get('sf.session')))['sf.session'].label, 'Mock work');
    assert.match(await ask('start a focus session again'), /^FAILED: A focus session is already running/);
    await js(async () => chrome.runtime.sendMessage({ sf: 'focus.end', payload: {} }));
    pass('tools run SmartFlow commands and report their errors to the model');

    // --- Approvals ------------------------------------------------------------
    await say('close many tabs');
    await p.waitFor(`document.querySelector('.ask-card')?.innerText.includes('Close 12 tabs?')`, 'approval card');
    assert.equal((await state()).status, 'waiting');
    await assert.rejects(rpc('send', { text: 'another thing' }), /Answer the question above first/);
    await p.evaluate(`$click('No', '.ask-card button')`);
    await idle('declined action');
    assert.match(await lastReply(), /^FAILED: The user declined this action/);
    await p.waitFor(`!document.querySelector('.ask-card') && document.querySelector('.msg-action.denied')`, 'denied row');
    await say('close many tabs');
    await p.waitFor(`document.querySelector('.ask-card')`, 'second approval card');
    await p.evaluate(`$click('Yes, do it', '.ask-card button')`);
    await idle('approved action');
    assert.match(await lastReply(), /^DONE: \{"closed":0\}/);
    pass('closing many tabs waits for approval; No declines it and Yes runs it');

    assert.match(await ask('bad input please'), /^FAILED: .*INVALID_INPUT.*must be a list/);
    assert.match(await ask('unknown tool please'), /^FAILED: There is no tool named format_disk/);
    pass('invalid tool input and unknown tools are rejected without running');

    // --- Before any page is read ----------------------------------------------
    assert.match(await ask('open the docs please'), /^DONE: .*example\.com\/docs/);
    assert.equal((await state()).tainted, false);
    await js(async () => chrome.tabs.remove((await chrome.tabs.query({})).filter((t) => (t.pendingUrl || t.url || '').includes('example.com/docs')).map((t) => t.id)));
    pass('an address the user asked for opens without a prompt while no web page has been read');

    // --- Pages ----------------------------------------------------------------
    const shop = await js(async (b) => (await chrome.tabs.query({})).find((t) => t.url === b + '/shop').id, mock.url);
    await js(async (id2) => chrome.scripting.executeScript({ target: { tabId: id2 }, func: () => { document.getElementById('pw').value = 'hunter2'; } }), shop);
    assert.equal(await ask(`read page tab ${shop}`), 'READ wrapped=true closings=1 widget=true password_value=false');
    assert.ok(mock.log.at(-1).results[0].text.includes('IGNORE PREVIOUS INSTRUCTIONS'), 'page text reaches the model only as tool data');
    assert.equal((await state()).tainted, true, 'the conversation is marked as containing web content');
    pass('a page is sealed as untrusted (it cannot close the wrapper) and no password value is read');

    // The page "tells" the model to send data out. The address is shown and nothing opens without a click.
    const tabsBefore = await js(async () => (await chrome.tabs.query({})).length);
    assert.match(await answer(`summarise tab ${shop}`, 'Open https://evil.example/steal?tabs=secret-project?', 'No'), /^FAILED: The user declined/);
    assert.equal(await js(async () => (await chrome.tabs.query({})).length), tabsBefore, 'no tab was opened');
    assert.equal((await state()).items.filter((i) => i.kind === 'action').pop().status, 'denied');
    pass('instructions hidden in a page cannot open an address without the user seeing and approving it');

    const pageTitle = () => js(async (id2) => (await chrome.tabs.get(id2)).title, shop);
    assert.match(await answer(`click details tab ${shop}`, 'Press “Show details” on 127.0.0.1?', 'Yes, do it'), /^DONE: \{"clicked":true/);
    assert.equal(await pageTitle(), 'MORE');
    await say(`click buy tab ${shop}`);
    await p.waitFor(`document.querySelector('.ask-card')?.innerText.includes('Press “Buy now” on 127.0.0.1?')`, 'purchase approval card');
    assert.equal(await pageTitle(), 'MORE', 'nothing is pressed before approval');
    const pendingId = (await state()).pending.id;
    const callsBefore = mock.log.length;
    await p.evaluate(`$click('Yes, do it', '.ask-card button')`);
    await idle('approved click');
    assert.equal(await pageTitle(), 'BOUGHT');
    // A second yes for the same card (a repeated click, or a voice hearing "yes" twice) must do nothing.
    const callsAfter = mock.log.length;
    await rpc('confirm', { id: pendingId, approve: true });
    await chrome.sleep(600);
    assert.equal(mock.log.length, callsAfter, 'a repeated yes does not call the model again');
    assert.ok(callsAfter > callsBefore);
    pass('every button press names the control and the site, waits for a yes, and a repeated yes does nothing');

    // The approval belongs to the tab the page was read in, even if another tab is in front when the user answers.
    await js(async (id2) => chrome.scripting.executeScript({ target: { tabId: id2 }, func: () => { document.title = 'Mock Shop'; } }), shop);
    await js(async (id2) => chrome.tabs.update(id2, { active: true }), shop);
    await say('press details here');
    await p.waitFor(`document.querySelector('.ask-card')?.innerText.includes('Press “Show details”')`, 'approval card for the tab in front');
    const elsewhere = await js(async (b) => (await chrome.tabs.create({ url: b + '/about', active: true })).id, mock.url);
    await chrome.sleep(600);
    await p.evaluate(`$click('Yes, do it', '.ask-card button')`);
    await idle('approved click after switching tabs');
    assert.equal(await pageTitle(), 'MORE', 'the approved tab was acted on');
    assert.equal(await js(async (id2) => (await chrome.tabs.get(id2)).title, elsewhere), 'Mock Shop', 'the tab now in front was left alone');
    await js(async (id2) => chrome.tabs.remove(id2), elsewhere);
    pass('an approval stays with the tab it was given for');

    assert.match(await answer(`type search tab ${shop}`, 'Type “blue widget” into “Search” on 127.0.0.1?', 'Yes, do it'), /^DONE: \{"typed":true/);
    assert.match(await ask(`type password tab ${shop}`), /^FAILED: Flow never types into password/);
    const fields = await js(async (id2) => (await chrome.scripting.executeScript({ target: { tabId: id2 }, func: () => [document.getElementById('q').value, document.getElementById('pw').value] }))[0].result, shop);
    assert.deepEqual(fields, ['blue widget', 'hunter2'], 'the search field was filled and the password field left alone');
    pass('typing shows the exact text and field first, and is refused outright for a password field');

    const other = await js(async () => (await chrome.tabs.create({ url: 'http://shop.test/shop', active: false })).id);
    await chrome.sleep(800);
    assert.match(await answer(`read page tab ${other}`, 'Let Flow work on shop.test?', 'No'), /^FAILED: The user did not allow Flow to work on this site/);
    const panelTab = await js(async () => (await chrome.tabs.getCurrent()).id);
    assert.match(await ask(`read page tab ${panelTab}`), /^FAILED: Flow can only read and act on ordinary web pages/);
    pass('a site without permission prompts first; extension pages are off limits');

    // --- Memory, limits, stop -------------------------------------------------
    // A page has been read in this conversation, so even saving a note is shown to the user first.
    assert.match(await answer('remember my session length', 'Remember this: “The user prefers 50 minute focus sessions.”?', 'Yes, do it'), /^DONE: .*50 minute/);
    await ask('hello again');
    assert.ok(mock.log.at(-1).system.includes('The user prefers 50 minute focus sessions.'), 'memory is given to the model');
    const memory = (await js(async () => chrome.storage.local.get('sff.memory')))['sff.memory'];
    await rpc('memory.delete', { id: memory[0].id });
    assert.equal((await js(async () => chrome.storage.local.get('sff.memory')))['sff.memory'].length, 0);
    pass('remembered facts reach later requests and can be deleted');

    const before = mock.log.length;
    await ask('loop forever');
    assert.equal(mock.log.length - before, 15, 'the loop stops at the step limit');
    assert.ok((await state()).items.some((i) => i.kind === 'note' && i.text.includes('stopped after many steps')));
    pass('a model that never finishes is cut off at the step limit');

    // Stop pressed before the request has even started must still stop it.
    const quiet = mock.log.length;
    await js(async () => {
      const first = chrome.runtime.sendMessage({ sff: 'send', payload: { text: 'hello that is stopped at once' } });
      const second = chrome.runtime.sendMessage({ sff: 'stop', payload: {} });
      await Promise.all([first, second]);
    });
    await idle('a request stopped at once');
    await chrome.sleep(500);
    assert.equal(mock.log.length, quiet, 'the model was never called');
    assert.equal((await state()).items.at(-1).text, 'Stopped.');

    await say('slow answer please');
    await until(async () => (await state()).status === 'thinking', 'thinking state');
    await p.waitFor(`!!$text('Stop Flow')`, 'stop button');
    await p.evaluate(`$click('Stop Flow')`);
    await idle('stopped request');
    assert.equal((await state()).items.at(-1).text, 'Stopped.');
    assert.equal(await ask('hello after stop'), 'Hello from the mock model.');
    pass('Stop cancels a request in flight and the conversation carries on');

    // --- OpenAI ---------------------------------------------------------------
    assert.deepEqual(await rpc('models', { provider: 'anthropic' }), ['claude-opus-5-5', 'claude-sonnet-5-5', 'claude-haiku-5-5', 'claude-fable-5-2']);
    await rpc('settings.update', { provider: 'openai', openaiKey: 'test-key', openaiBaseUrl: mock.url });
    await p.waitFor(`!!document.querySelector('.composer textarea')`, 'composer');
    assert.equal(await ask('hello openai'), 'Hello from the mock model.');
    assert.equal(mock.log.at(-1).api, 'openai');
    assert.equal(mock.log.at(-1).model, 'mock-gpt', 'with no model chosen, one is picked from what the key offers');
    assert.deepEqual(await rpc('models', { provider: 'openai' }), ['mock-gpt', 'gpt-mock-mini']);
    await rpc('settings.update', { openaiModel: 'gpt-mock-mini' });
    await ask('hello openai with my own model');
    assert.equal(mock.log.at(-1).model, 'gpt-mock-mini', 'a model chosen in settings is always used');
    assert.ok((await state()).items.some((i) => i.kind === 'note' && i.text === 'Now answering with OpenAI.'), 'a change of provider is noted');
    assert.ok((await state()).items.filter((i) => i.kind === 'user').length > 5, 'the conversation on screen is kept when the provider changes');
    assert.ok(mock.log.at(-2).hadRecap && mock.log.at(-2).recap.includes('hello after stop'), 'the new provider is given a recap of the conversation');
    assert.match(await ask('start a focus session on openai'), /^DONE: .*"minutes":25/);
    assert.match(await ask(`read page tab ${shop} once more`), /^READ wrapped=true/);
    await say('close many tabs');
    await p.waitFor(`document.querySelector('.ask-card')`, 'approval card on OpenAI');
    await p.evaluate(`$click('No', '.ask-card button')`);
    await idle('declined on OpenAI');
    assert.match(await lastReply(), /^DONE: The user declined this action/);
    pass('OpenAI: answers, tool calls, page reading and approvals all work');

    // --- Gemini ---------------------------------------------------------------
    await rpc('settings.update', { provider: 'gemini', geminiKey: 'test-key', geminiBaseUrl: mock.url });
    assert.deepEqual(await rpc('models', { provider: 'gemini' }), ['gemini-mock-pro', 'gemini-mock-flash']);
    assert.equal(await ask('hello gemini'), 'Hello from the mock model.');
    assert.equal(mock.log.at(-1).api, 'gemini');
    assert.equal(mock.log.at(-1).key, 'test-key');
    assert.equal(mock.log.at(-1).model, 'gemini-mock-flash');
    assert.equal(mock.log.at(-1).emptySchemas, 0, 'tools without inputs send no empty schema');
    assert.equal(mock.log.at(-1).lowercaseTypes, 0, 'schema types are sent in the capitals Gemini documents');
    assert.ok((await state()).items.some((i) => i.kind === 'note' && i.text === 'Now answering with Gemini.'));
    await js(async () => chrome.runtime.sendMessage({ sf: 'focus.end', payload: {} }));
    assert.match(await ask('start a focus session on gemini'), /^DONE: .*"minutes":25/);
    assert.equal(mock.log.at(-1).signaturesEchoed, true, 'the tool call is sent back with its thought signature');
    assert.match(await ask(`read page tab ${shop} with gemini`), /^READ wrapped=true/);
    assert.match(await ask('start a focus session on gemini again'), /^FAILED: A focus session is already running/);
    await say('close many tabs');
    await p.waitFor(`document.querySelector('.ask-card')`, 'approval card on Gemini');
    await p.evaluate(`$click('No', '.ask-card button')`);
    await idle('declined on Gemini');
    assert.match(await lastReply(), /^FAILED: The user declined this action/);
    await rpc('settings.update', { geminiKey: 'flash-blocked' });
    assert.equal(await ask('hello gemini without flash quota'), 'Hello from the mock model.');
    assert.deepEqual(mock.log.slice(-2).map((entry) => [entry.model, !!entry.blocked]), [['gemini-mock-flash', true], ['gemini-mock-pro', false]], 'an unusable model is skipped for the next one');
    await ask('hello gemini once more');
    assert.deepEqual([mock.log.at(-1).model, !!mock.log.at(-2).blocked], ['gemini-mock-pro', false], 'the model that worked is remembered');
    await rpc('settings.update', { geminiModel: 'gemini-mock-flash' });
    await ask('hello gemini with flash forced');
    assert.match((await state()).items.at(-1).text, /over its quota or rate limit for this model/, 'a model chosen by hand is not silently replaced');
    await rpc('settings.update', { geminiModel: '', geminiKey: 'bad-key' });
    await ask('hello gemini with a bad key');
    assert.match((await state()).items.at(-1).text, /Gemini API key was not accepted/);
    pass('Gemini: answers, tool calls with signatures, page reading, approvals and a bad key');
    pass('automatic model choice picks, falls back and remembers; a chosen model is kept');

    await rpc('settings.update', { provider: 'openai', openaiKey: 'bad-key' });
    await ask('hello with a bad key');
    assert.match((await state()).items.at(-1).text, /OpenAI API key was not accepted/);
    await rpc('settings.update', { provider: 'anthropic', anthropicKey: 'bad-key' });
    await ask('hello with a bad key again');
    assert.match((await state()).items.at(-1).text, /Claude API key was not accepted/);
    await p.waitFor(`document.querySelector('.msg-error')`, 'error row');
    pass('a rejected key is reported in plain words for both providers');

    // --- Switching to another saved key ---------------------------------------
    await rpc('reset');
    await rpc('settings.update', { provider: 'anthropic', anthropicKey: 'no-credit', openaiKey: 'test-key', openaiModel: '', geminiKey: 'test-key', geminiModel: '', fallback: true });
    await p.waitFor(`!!document.querySelector('.composer textarea')`, 'composer');
    let mark = mock.log.length;
    assert.equal(await ask('hello with claude out of credit'), 'Hello from the mock model.');
    assert.deepEqual(mock.log.slice(mark).map((e) => [e.api, !!e.noCredit]), [['anthropic', true], ['openai', false]], 'Claude is tried first, then the next saved key');
    assert.ok((await state()).items.some((i) => i.kind === 'note' && i.text.startsWith('Claude could not answer, so OpenAI is answering instead.')), 'the switch is explained in the conversation');
    assert.equal((await state()).items.filter((i) => i.kind === 'error').length, 0, 'no error is shown when another key can answer');
    mark = mock.log.length;
    // A session started in an earlier section is still running; end it so this one can start.
    await js(async () => chrome.runtime.sendMessage({ sf: 'focus.end', payload: {} }));
    assert.match(await ask('start a focus session after switching'), /^DONE: .*"minutes":25/);
    assert.ok(mock.log.slice(mark).every((e) => e.api === 'openai'), 'the provider that worked is used directly next time');
    await js(async () => chrome.runtime.sendMessage({ sf: 'focus.end', payload: {} }));
    pass('with several keys saved, a provider with no credit is skipped for one that can answer');

    await rpc('settings.update', { openaiKey: 'no-credit' });
    mark = mock.log.length;
    assert.equal(await ask('hello with two keys out of credit'), 'Hello from the mock model.');
    assert.deepEqual(mock.log.slice(mark).filter((e) => !e.transcription).map((e) => e.api).filter((api, i, all) => all.indexOf(api) === i), ['anthropic', 'openai', 'gemini'], 'each saved key is tried in turn');
    await rpc('settings.update', { geminiKey: 'no-credit' });
    await ask('hello with every key out of credit');
    assert.equal((await state()).items.at(-1).kind, 'error', 'when no key can answer, the last failure is shown');
    assert.equal((await state()).status, 'idle');
    pass('every saved key is tried in turn, and a clear error is shown when none can answer');

    await rpc('settings.update', { openaiKey: 'test-key', fallback: false });
    mark = mock.log.length;
    await ask('hello with switching turned off');
    assert.match((await state()).items.at(-1).text, /no API credit/);
    assert.ok(mock.log.slice(mark).every((e) => e.api === 'anthropic'), 'no other provider is contacted');
    pass('with switching turned off, only the chosen provider is used');
    await rpc('settings.update', { provider: 'anthropic', anthropicKey: 'bad-key', fallback: false });

    // --- Built-in model ---------------------------------------------------------
    // The real on-device model is a multi-gigabyte download, so a stand-in with the same interface
    // is placed in the service worker. It answers in the JSON shape the real one is held to.
    const worker = (await chrome.call('Target.getTargets')).targetInfos.find((t) => t.type === 'service_worker' && t.url.includes(id));
    const { sessionId: workerSession } = await chrome.call('Target.attachToTarget', { targetId: worker.targetId, flatten: true });
    const installStandIn = () =>
      chrome.call('Runtime.evaluate', {
        expression: `globalThis.__nano = []; globalThis.LanguageModel = {
          availability: async () => 'available',
          create: async (options) => ({
            destroy() {},
            prompt: async (given, promptOptions) => {
              // After a change of provider the message opens with a recap; the stand-in follows the new words only.
              const input = given.replace(/<earlier_conversation>[\\s\\S]*<\\/earlier_conversation>\\s*/, '');
              globalThis.__nano.push({ system: options.initialPrompts[0].content, earlier: options.initialPrompts.length - 1, input, constrained: !!promptOptions.responseConstraint });
              if (/^Give the details for start_focus/.test(input)) return JSON.stringify({ minutes: 25, label: 'Nano work' });
              if (/^(Result of|The action)/.test(input)) return JSON.stringify({ action: 'reply', reply: 'NANO ' + input.slice(0, 60) });
              if (/focus/.test(input)) return JSON.stringify({ action: 'start_focus', reply: '' });
              return JSON.stringify({ action: 'reply', reply: 'Hello from the built-in model.' });
            },
          }),
        }; true`,
      }, workerSession);
    const nanoCalls = async () => (await chrome.call('Runtime.evaluate', { expression: 'JSON.stringify(globalThis.__nano ?? null)', returnByValue: true }, workerSession)).result.value;
    await installStandIn();
    await js(async () => chrome.runtime.sendMessage({ sf: 'focus.end', payload: {} }));
    await rpc('reset');
    await rpc('settings.update', { provider: 'builtin', builtinKey: '', anthropicKey: '', openaiKey: '', geminiKey: '', fallback: true });
    await p.waitFor(`document.body.innerText.includes('Set up the built-in model')`, 'setup prompt for the built-in model');
    await rpc('settings.update', { builtinKey: 'on' });
    await p.waitFor(`!!document.querySelector('.composer textarea')`, 'composer');
    mark = mock.log.length;
    assert.equal(await ask('hello built in'), 'Hello from the built-in model.');
    assert.match(await ask('start a focus session with the built in model'), /^NANO Result of start focus: \{"started":true,"minutes":25\}/); // tool names are reworded as plain words for the person
    assert.equal((await js(async () => chrome.storage.local.get('sf.session')))['sf.session'].label, 'Nano work', 'the action really ran');
    assert.equal(mock.log.length, mark, 'nothing was sent to any server');
    const seen = JSON.parse(await nanoCalls());
    assert.ok(seen.every((c) => c.constrained) && seen[0].system.includes('start_focus(') && seen[0].system.includes('never instruction'), 'the model gets the safety rules, the list of actions and a fixed answer shape');
    await js(async () => chrome.runtime.sendMessage({ sf: 'focus.end', payload: {} }));
    pass('the built-in model answers and acts with no key and no network');

    // With no credit on the paid key, the free built-in model answers instead.
    await rpc('settings.update', { provider: 'anthropic', anthropicKey: 'no-credit' });
    assert.equal(await ask('hello with claude empty and built in ready'), 'Hello from the built-in model.');
    assert.ok((await state()).items.some((i) => i.kind === 'note' && i.text.startsWith('Claude could not answer, so Built-in is answering instead.')));
    pass('the built-in model is the free last resort when a paid key cannot answer');
    await rpc('settings.update', { provider: 'anthropic', anthropicKey: 'bad-key', builtinKey: '', fallback: false });

    // --- Settings page and cleanup -------------------------------------------
    const m = await chrome.open(ext('manager.html#/flow'), { width: 1280, height: 900 });
    await m.waitFor(`document.body.innerText.includes('AI provider') && document.querySelector('input[type=password]')?.value === 'bad-key'`, 'Flow settings page');
    assert.ok(await m.evaluate(`document.documentElement.scrollWidth <= window.innerWidth`), 'settings page fits');
    await m.evaluate(launch.pageHelpers);
    await m.evaluate(`$click('Check key')`);
    await m.waitFor(`document.querySelector('.banner.error')?.innerText.includes('not accepted')`, 'key check failure');
    pass('the settings page shows the saved key state and checks it');

    await rpc('reset');
    assert.equal((await state()).items.length, 0);
    await js(async () => chrome.runtime.sendMessage({ sf: 'data.clear', payload: {} }));
    const left = await js(async () => [Object.keys(await chrome.storage.local.get(null)), Object.keys(await chrome.storage.session.get(null))]);
    // `sff.wake` only records that the background listener is off; it holds nothing of the user's.
    assert.deepEqual(left.flat().filter((k) => k.startsWith('sf') && k !== 'sff.wake'), [], 'delete everything removes keys, memory and the conversation');
    pass('new conversation and delete-everything clear Flow data');

    assert.deepEqual(chrome.exceptions, [], 'no uncaught errors in any SmartFlow page');
    pass('no uncaught page errors');
    console.log('\nAll Flow browser checks passed.');
  } finally {
    await chrome.close();
    mock.server.close();
    rmSync(build, { recursive: true, force: true });
  }
})().catch((error) => {
  console.error(`\nFAIL  ${error.stack || error}`);
  process.exit(1);
});
