// End-to-end check of the always-on wake phrase in a real Chrome, with a recording played
// into a fake microphone and the mock model server standing in for speech-to-text.
//
// The recording is not kept in the repository. To run this, put a 16 kHz mono WAV at
// tests/fixtures/wake/local/mic.wav containing: about 4 s of silence, the installed wake phrase
// followed by a request ("hey smart flow, save this window"), about 4.5 s of silence, any other
// sentence, then at least a minute of silence. Without it the test is skipped.
//
// If no wake model is installed in public/wake, the test-only "hey jarvis" stand-in is used
// instead, with the recording at tests/fixtures/wake/local/mic-standin.wav.
const path = require('node:path');
const assert = require('node:assert/strict');
const { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } = require('node:fs');
const { tmpdir } = require('node:os');
const launch = require('./chrome.cjs');
const startMock = require('./mock-llm.cjs');

const root = path.resolve(__dirname, '..');
const installed = JSON.parse(readFileSync(path.join(root, 'dist/wake/models.json'), 'utf8')).models ?? [];
const mic = path.join(root, `tests/fixtures/wake/local/${installed.length ? 'mic' : 'mic-standin'}.wav`);
const pass = (name) => console.log(`PASS  ${name}`);

if (!existsSync(mic)) {
  console.log(`SKIP  wake-phrase browser test: no recording at ${path.relative(root, mic)}`);
  process.exit(0);
}

(async () => {
  const mock = await startMock();
  // The test runs on a copy of the build, so it can be given access to the mock server.
  const build = mkdtempSync(path.join(tmpdir(), 'smartflow-wake-'));
  cpSync(path.join(root, 'dist'), build, { recursive: true });
  if (!installed.length) {
    cpSync(path.join(root, 'tests/fixtures/wake/hey_jarvis_v0.1.onnx'), path.join(build, 'wake/hey_jarvis_v0.1.onnx'));
    writeFileSync(path.join(build, 'wake/models.json'), JSON.stringify({ models: [{ file: 'hey_jarvis_v0.1.onnx', phrase: 'Hey Jarvis' }] }));
  }
  console.log(`Wake phrase under test: ${installed.length ? installed.map((m) => m.phrase).join(', ') : 'Hey Jarvis (stand-in)'}`);
  const manifest = JSON.parse(readFileSync(path.join(build, 'manifest.json'), 'utf8'));
  manifest.host_permissions.push('http://127.0.0.1/*');
  writeFileSync(path.join(build, 'manifest.json'), JSON.stringify(manifest));

  const chrome = launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', `--use-file-for-fake-audio-capture=${mic}`] });
  try {
    const { id } = await chrome.call('Extensions.loadUnpacked', { path: build });
    await chrome.sleep(1000);
    const m = await chrome.open(`chrome-extension://${id}/manager.html#/flow`, { width: 1280, height: 900 });
    await m.waitFor(`document.body.innerText.includes('AI provider')`, 'Flow settings page');
    await m.evaluate(launch.pageHelpers);
    const js = (fn, ...args) => m.evaluate(`(${fn})(${args.map((a) => JSON.stringify(a)).join(',')})`);
    const rpc = (name, payload = {}) =>
      js(async (n, pl) => {
        const reply = await chrome.runtime.sendMessage({ sff: n, payload: pl });
        if (!reply.ok) throw new Error(reply.error);
        return reply.value;
      }, name, payload);
    const state = () => js(async () => (await chrome.storage.local.get('sff.state'))['sff.state']);
    const wake = () => js(async () => (await chrome.storage.session.get('sff.wake'))['sff.wake']);
    const listeners = () => js(async () => (await chrome.runtime.getContexts({ contextTypes: ['OFFSCREEN_DOCUMENT'] })).length);
    const until = async (check, what, tries = 250) => {
      for (let i = 0; i < tries; i++) {
        if (await check()) return;
        await chrome.sleep(100);
      }
      throw new Error(`Timed out waiting for: ${what}\nwake: ${JSON.stringify(await wake())}\nstate: ${JSON.stringify((await state())?.items)}`);
    };
    const users = async () => ((await state())?.items ?? []).filter((i) => i.kind === 'user');

    await js(async (b) => {
      for (const p of ['/shop', '/about']) await chrome.tabs.create({ url: b + p, active: false });
    }, mock.url);
    await m.waitFor(`[...document.querySelectorAll('.seg button')].some((b) => b.textContent === 'Always')`, 'the Always option when a wake model is installed');
    assert.equal(await listeners(), 0, 'nothing listens until it is turned on');

    // Claude cannot turn speech into text, so always-on listening explains what is missing.
    await rpc('settings.update', { provider: 'anthropic', anthropicKey: 'test-key', anthropicBaseUrl: mock.url, listen: 'always', speak: 'never' });
    await until(async () => (await wake())?.state === 'problem', 'a clear message with a Claude-only setup');
    assert.match((await wake()).message, /needs a Gemini or OpenAI key/);
    assert.equal(await listeners(), 0);
    pass('always-on listening is off by default and explains when it cannot run');

    await rpc('settings.update', { provider: 'gemini', geminiKey: 'test-key', geminiBaseUrl: mock.url });
    await until(async () => (await wake())?.state === 'listening', 'the listener to start');
    assert.equal(await listeners(), 1, 'one hidden listening page is running');
    assert.equal(mock.log.filter((e) => e.transcription).length, 0, 'nothing is sent anywhere while only waiting for the wake phrase');
    pass('the listener starts in the background with no SmartFlow page needed');

    await until(async () => (await users()).length >= 1, 'the spoken request to arrive');
    const first = mock.log.find((e) => e.transcription);
    assert.equal(first.mimeType, 'audio/wav');
    assert.ok(first.bytes > 20000 && first.bytes < 400000, `one short recording was sent for transcription (${first.bytes} bytes)`);
    assert.deepEqual([(await users())[0].text, (await users())[0].viaVoice], ['save my tabs', true]);
    await until(async () => ((await js(async () => chrome.storage.local.get('sf.workspaces')))['sf.workspaces'] ?? []).some((w) => w.name === 'Mock Project'), 'the workspace to be saved');
    pass('the wake phrase is heard on this device, then the request is recorded, transcribed and carried out');

    // The next sentence in the recording has no wake phrase; it counts because a conversation is under way.
    await until(async () => (await users()).length >= 2, 'the follow-up to arrive without the wake phrase');
    assert.equal((await users())[1].text, 'start a focus session');
    await until(async () => !!(await js(async () => chrome.storage.local.get('sf.session')))['sf.session'], 'the focus session to start');
    pass('a follow-up is understood without repeating the wake phrase');

    // Nothing more is said: the follow-up window passes and it returns to waiting for the wake phrase.
    await until(async () => mock.log.filter((e) => e.transcription).length === 2 && (await wake())?.state === 'listening' && (await state()).status === 'idle', 'a return to waiting');
    await chrome.sleep(9000);
    assert.equal(mock.log.filter((e) => e.transcription).length, 2, 'silence is not recorded or sent');
    assert.equal((await users()).length, 2);
    pass('after a silent pause it goes back to waiting, and silence is never sent');

    await rpc('settings.update', { listen: 'off' });
    await until(async () => (await listeners()) === 0 && (await wake())?.state === 'off', 'the listener to stop');
    pass('turning it off closes the listening page');

    assert.deepEqual(chrome.exceptions, [], 'no uncaught errors');
    console.log('\nAll wake-phrase browser checks passed.');
  } finally {
    await chrome.close();
    mock.server.close();
    rmSync(build, { recursive: true, force: true });
  }
})().catch((error) => {
  console.error(`\nFAIL  ${error.stack || error}`);
  process.exit(1);
});
