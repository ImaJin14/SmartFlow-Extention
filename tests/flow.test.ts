import { describe, expect, it } from 'vitest';
import { classify } from '../src/flow/safety';
import type { ElementInfo } from '../src/flow/safety';
import { forSpeech, interpret, isGoodbye, pcmToWav, yesOrNo } from '../src/flow/speech';
import { rankModels } from '../src/flow/models';
import { claimsWithoutActing } from '../src/flow/providers/builtin';
import { createSseParser } from '../src/flow/sse';
import { normalizeFlowSettings, providersWithKeys, setupProblem, usableProviders } from '../src/flow/store';
import { TOOLS } from '../src/flow/tools';
import { validateInput } from '../src/flow/validate';

const element = (over: Partial<ElementInfo> = {}): ElementInfo => ({
  tag: 'button', type: 'button', role: '', inForm: false, name: '', autocomplete: '', label: 'Show more', href: '', secret: false, ...over,
});
const link = (label: string, over: Partial<ElementInfo> = {}) => element({ tag: 'a', type: '', href: 'https://example.com/next', label, ...over });
const base = { risk: 'sensitive' as const, input: {}, confirmAll: false, tainted: false, closedSoFar: 0 };

describe('safety rules', () => {
  it('follows an ordinary link without asking', () => {
    expect(classify({ ...base, tool: 'click_element', element: link('Read more') })).toEqual({ level: 'allow' });
    expect(classify({ ...base, tool: 'click_element', element: link('Next page') })).toEqual({ level: 'allow' });
  });

  it('asks before pressing any button, whatever it says or in whatever language', () => {
    for (const label of ['Show more', 'OK', 'Continue', 'Kaufen', 'Enviar', '', 'Save', 'Next']) {
      expect(classify({ ...base, tool: 'click_element', element: element({ label }) }).level, label).toBe('confirm');
    }
    expect(classify({ ...base, tool: 'click_element', element: element({ tag: 'div', type: '', role: 'button', label: 'Menu' }) }).level).toBe('confirm');
    expect(classify({ ...base, tool: 'click_element', element: element({ tag: 'input', type: 'image', inForm: true, label: '' }) }).level).toBe('confirm');
  });

  it('asks before a link that looks like it does something, or is not a real link', () => {
    for (const label of ['Delete account', 'Buy now', 'Continue to payment', 'Sending…', 'Log out', 'Authorize app', 'Unsubscribe']) {
      expect(classify({ ...base, tool: 'click_element', element: link(label) }).level, label).toBe('confirm');
    }
    expect(classify({ ...base, tool: 'click_element', element: link('Open', { href: 'javascript:void(0)' }) }).level).toBe('confirm');
    expect(classify({ ...base, tool: 'click_element', element: link('Open', { role: 'button' }) }).level).toBe('confirm');
    expect(classify({ ...base, tool: 'click_element', element: link('Read more'), confirmAll: true }).level).toBe('confirm');
  });

  it('refuses to act on an element it cannot find', () => {
    expect(classify({ ...base, tool: 'click_element' }).level).toBe('block');
    expect(classify({ ...base, tool: 'type_text', input: { text: 'x' } }).level).toBe('block');
  });

  it('always asks before typing, and refuses secret fields outright', () => {
    const field = element({ tag: 'input', type: 'text', label: 'Search' });
    expect(classify({ ...base, tool: 'type_text', input: { text: 'x' }, element: field }).level).toBe('confirm');
    expect(classify({ ...base, tool: 'type_text', input: { text: 'x', submit: true }, element: field }).level).toBe('confirm');
    expect(classify({ ...base, tool: 'type_text', input: { text: 'x' }, element: { ...field, secret: true } }).level).toBe('block');
    expect(classify({ ...base, tool: 'type_text', input: { text: 'x', submit: true }, element: { ...field, secret: true } }).level).toBe('block');
  });

  it('counts closed tabs across a whole request', () => {
    const ids = (n: number) => ({ tab_ids: Array.from({ length: n }, (_, i) => i) });
    expect(classify({ ...base, tool: 'close_tabs', input: ids(10) }).level).toBe('allow');
    expect(classify({ ...base, tool: 'close_tabs', input: ids(11) }).level).toBe('confirm');
    expect(classify({ ...base, tool: 'close_tabs', input: ids(4), closedSoFar: 8 }).level).toBe('confirm');
    expect(classify({ ...base, tool: 'close_tabs', input: ids(2), closedSoFar: 8 }).level).toBe('allow');
  });

  it('asks before anything that could leak or destroy once a web page has been read', () => {
    const tainted = { ...base, tainted: true };
    for (const tool of ['open_url', 'remember', 'close_tabs', 'close_duplicate_tabs', 'delete_workspace']) {
      expect(classify({ ...tainted, tool, input: { tab_ids: [1] } }).level, tool).toBe('confirm');
      expect(classify({ ...base, tool, risk: 'safe', input: { tab_ids: [1] } }).level, `${tool} before any page was read`).toBe('allow');
    }
    // Looking is still free.
    for (const tool of ['list_tabs', 'read_page', 'scroll_page', 'focus_status', 'list_workspaces']) {
      expect(classify({ ...tainted, tool, risk: 'safe' }).level, tool).toBe('allow');
    }
  });

  it('raises every sensitive action to a confirmation when the user asks for that', () => {
    expect(classify({ ...base, tool: 'close_tabs', input: { tab_ids: [1] }, confirmAll: true }).level).toBe('confirm');
    expect(classify({ ...base, tool: 'list_tabs', risk: 'safe', confirmAll: true }).level).toBe('allow');
    expect(classify({ ...base, tool: 'anything', risk: 'irreversible' }).level).toBe('confirm');
  });
});

describe('tool definitions', () => {
  it('are well formed and uniquely named', () => {
    const names = TOOLS.map((t) => t.spec.name);
    expect(new Set(names).size).toBe(names.length);
    for (const tool of TOOLS) {
      expect(tool.spec.description.length, tool.spec.name).toBeGreaterThan(20);
      expect(tool.spec.input_schema.type).toBe('object');
      for (const key of tool.spec.input_schema.required) expect(tool.spec.input_schema.properties, `${tool.spec.name}.${key}`).toHaveProperty(key);
      expect(typeof tool.summary({})).toBe('string');
    }
  });

  it('mark every tool that touches a page', () => {
    expect(TOOLS.filter((t) => t.page).map((t) => t.spec.name).sort()).toEqual(['click_element', 'read_page', 'scroll_page', 'type_text']);
  });
});

describe('tool input validation', () => {
  const schema = TOOLS.find((t) => t.spec.name === 'group_tabs')!.spec.input_schema;

  it('accepts valid input', () => {
    expect(validateInput(schema, { tab_ids: [1, 2], title: 'Work', color: 'blue' })).toBe('');
    expect(validateInput(schema, { tab_ids: [], title: 'Work' })).toBe('');
  });

  it('rejects missing, mistyped, unknown and out-of-range fields', () => {
    expect(validateInput(schema, { title: 'Work' })).toContain('Missing required field "tab_ids"');
    expect(validateInput(schema, { tab_ids: 'all', title: 'Work' })).toContain('must be a list');
    expect(validateInput(schema, { tab_ids: [1, 'two'], title: 'Work' })).toContain('must be an integer');
    expect(validateInput(schema, { tab_ids: [1.5], title: 'Work' })).toContain('must be an integer');
    expect(validateInput(schema, { tab_ids: [1], title: 7 })).toContain('"title" must be a string');
    expect(validateInput(schema, { tab_ids: [1], title: 'Work', color: 'mauve' })).toContain('must be one of');
    expect(validateInput(schema, { tab_ids: [1], title: 'Work', extra: true })).toContain('Unknown field "extra"');
    expect(validateInput(schema, null)).toContain('must be an object');
    expect(validateInput(schema, [1])).toContain('must be an object');
  });
});

describe('voice', () => {
  it('ignores speech without the wake word', () => {
    expect(interpret('what a nice day', false)).toEqual({ kind: 'ignored' });
    expect(interpret('   ', true)).toEqual({ kind: 'ignored' });
  });

  it('hears the wake word alone, or with a request', () => {
    expect(interpret('Hey Flow', false)).toEqual({ kind: 'wake' });
    expect(interpret('Hey SmartFlow', false)).toEqual({ kind: 'wake' });
    expect(interpret('smart flow.', false)).toEqual({ kind: 'wake' });
    expect(interpret('Hey Flow, save this window', false)).toEqual({ kind: 'command', text: 'save this window' });
    expect(interpret('okay flow start a focus session', false)).toEqual({ kind: 'command', text: 'start a focus session' });
    expect(interpret('um so hey smartflow close the duplicates', false)).toEqual({ kind: 'command', text: 'close the duplicates' });
  });

  it('does not treat the everyday word "flow" as the wake word without a greeting', () => {
    expect(interpret('the flow of traffic was slow', false)).toEqual({ kind: 'ignored' });
    expect(interpret('flow', false)).toEqual({ kind: 'ignored' });
    expect(interpret('go with the flow', false)).toEqual({ kind: 'ignored' });
  });

  it('recognises the phrases that end a spoken conversation', () => {
    for (const bye of ['Goodbye', "that's all", 'Thanks, that is all', 'never mind', 'stop listening', 'Thank you.', 'bye for now']) expect(isGoodbye(bye), bye).toBe(true);
    for (const more of ['thanks, now close the duplicates', 'stop the focus session', 'nothing is open in this window, right?', 'bye bye tabs please']) expect(isGoodbye(more), more).toBe(false);
  });

  it('wraps a recording as a WAV file', () => {
    const wav = Uint8Array.from(atob(pcmToWav(btoa('\x01\x00\x02\x00'))), (c) => c.charCodeAt(0));
    expect(wav.length).toBe(48);
    expect(String.fromCharCode(...wav.slice(0, 4), ...wav.slice(8, 12))).toBe('RIFFWAVE');
    expect(new DataView(wav.buffer).getUint32(24, true)).toBe(16000);
    expect([...wav.slice(44)]).toEqual([1, 0, 2, 0]);
  });

  it('takes the next utterance as the request once awake', () => {
    expect(interpret('save this window', true)).toEqual({ kind: 'command', text: 'save this window' });
  });

  it('understands a spoken yes or no and leaves anything unclear to the buttons', () => {
    for (const yes of ['Yes', 'yeah', 'Go ahead.', 'do it', 'OK', 'yes please', 'Confirm']) expect(yesOrNo(yes), yes).toBe(true);
    for (const no of ['No', 'nope', 'Cancel', "don't", 'never mind', 'no thanks']) expect(yesOrNo(no), no).toBe(false);
    for (const unclear of ['yes but only the first one', 'not sure', 'no wait yes', '']) expect(yesOrNo(unclear), unclear).toBeNull();
  });

  it('cleans a reply for reading aloud', () => {
    expect(forSpeech('**Saved** `Client Portal` — see [the manager](https://x.test/a) or https://y.test.\n\n- one\n- two')).toBe('Saved Client Portal — see the manager or a link one two');
    expect(forSpeech('```js\ncode\n```')).toBe('');
  });
});

describe('stream parsing', () => {
  it('joins events split across chunks and ignores other fields', () => {
    const parse = createSseParser();
    expect(parse('event: a\ndata: {"x"')).toEqual([]);
    expect(parse(':1}\n\ndata: second\n')).toEqual(['{"x":1}']);
    expect(parse('\r\n: comment\n\ndata: [DONE]\n\n')).toEqual(['second', '[DONE]']);
  });

  it('copes with a line ending split across two chunks', () => {
    const parse = createSseParser();
    expect(parse('data: one\r\n\r')).toEqual([]);
    expect(parse('\ndata: two\r\n\r\n')).toEqual(['one', 'two']);
  });
});

describe('automatic model choice', () => {
  it('prefers the most capable current Claude model and passes over dated snapshots', () => {
    expect(rankModels('anthropic', ['claude-haiku-5-5', 'claude-sonnet-5-5', 'claude-opus-4-8', 'claude-opus-5-5', 'claude-opus-5-5-20260401', 'claude-fable-5-2'])).toEqual([
      'claude-opus-5-5', 'claude-opus-4-8', 'claude-opus-5-5-20260401', 'claude-sonnet-5-5', 'claude-haiku-5-5', 'claude-fable-5-2',
    ]);
  });

  it('prefers everyday Gemini models, newest first, over lite, pro and preview ones', () => {
    const ranked = rankModels('gemini', ['gemini-3.1-pro-preview', 'gemini-3.5-flash-lite', 'gemini-3.6-flash', 'gemini-4-carbon', 'gemini-3.8-flash', 'gemini-4-hydrogen', 'gemma-3']);
    expect(ranked.slice(0, 3)).toEqual(['gemini-4-hydrogen', 'gemini-3.8-flash', 'gemini-3.6-flash']);
    expect(ranked.indexOf('gemini-4-carbon')).toBeLessThan(ranked.indexOf('gemini-3.5-flash-lite'));
    expect(ranked.at(-1)).toBe('gemma-3');
  });

  it('prefers the newest full-size GPT model over mini, nano and pro variants', () => {
    const ranked = rankModels('openai', ['gpt-4o', 'gpt-5-mini', 'gpt-5', 'gpt-5-nano', 'gpt-5-pro', 'o3', 'gpt-5-2025-08-07']);
    expect(ranked[0]).toBe('gpt-5');
    expect(ranked.indexOf('gpt-5-mini')).toBeLessThan(ranked.indexOf('gpt-5-nano'));
    expect(ranked.indexOf('gpt-4o')).toBeLessThan(ranked.indexOf('gpt-5-mini'));
  });

  it('keeps every model, so a proxy with its own names still works', () => {
    expect(rankModels('openai', ['mock-gpt', 'gpt-mock-mini']).sort()).toEqual(['gpt-mock-mini', 'mock-gpt']);
    expect(rankModels('gemini', [])).toEqual([]);
  });
});

describe('built-in model guard', () => {
  it('catches a reply that claims an action when none was taken', () => {
    for (const reply of ["Okay, I've paused your focus session.", 'I have saved the workspace.', 'The session has been started.', 'I closed the duplicate tabs.', 'Your session is now paused.']) {
      expect(claimsWithoutActing(reply, 'Pause my focus session'), reply).toBe(true);
    }
  });

  it('accepts the same words once an action really ran, and ordinary replies', () => {
    expect(claimsWithoutActing("I've paused your focus session.", 'Result of pause_focus: {"paused":true}')).toBe(false);
    expect(claimsWithoutActing('The action failed because no session is running.', 'The action pause_focus failed: no session')).toBe(false);
    for (const reply of ['You have 6 tabs open.', 'Which tabs should I close?', 'I can save, find and tidy tabs for you.', 'You paused it earlier today.']) {
      expect(claimsWithoutActing(reply, 'What tabs are open?'), reply).toBe(false);
    }
  });
});

describe('Flow settings', () => {
  it('fills defaults and repairs bad values', () => {
    const s = normalizeFlowSettings({ provider: 'bard', anthropicKey: '  sk-ant-x  ', speak: 'loud', handsFree: true, openaiBaseUrl: 'javascript:alert(1)', geminiBaseUrl: 'http://proxy.example.com', anthropicBaseUrl: 'https://proxy.test/api/' });
    // The key travels with each request, so plain http is refused except on this computer.
    expect(s.geminiBaseUrl).toBe('');
    expect(normalizeFlowSettings({ openaiBaseUrl: 'http://127.0.0.1:8080' }).openaiBaseUrl).toBe('http://127.0.0.1:8080');
    expect(s).toMatchObject({ provider: 'anthropic', anthropicKey: 'sk-ant-x', anthropicModel: '', speak: 'voice', listen: 'panel', openaiBaseUrl: '', anthropicBaseUrl: 'https://proxy.test/api', suggestions: true });
  });

  it('explains what is missing before Flow can run', () => {
    expect(setupProblem(normalizeFlowSettings({}))).toContain('Claude API key');
    expect(setupProblem(normalizeFlowSettings({ anthropicKey: 'k' }))).toBe('');
    expect(setupProblem(normalizeFlowSettings({ provider: 'openai' }))).toContain('OpenAI API key');
    // No model needs choosing: an empty model means automatic selection.
    expect(setupProblem(normalizeFlowSettings({ provider: 'openai', openaiKey: 'k' }))).toBe('');
    expect(setupProblem(normalizeFlowSettings({ provider: 'gemini' }))).toContain('Gemini API key');
    expect(setupProblem(normalizeFlowSettings({ provider: 'gemini', geminiKey: 'k' }))).toBe('');
  });

  it('orders saved keys with the chosen provider first, and uses the others only when allowed', () => {
    const settings = normalizeFlowSettings({ provider: 'openai', anthropicKey: 'a', openaiKey: 'o', geminiKey: 'g' });
    expect(providersWithKeys(settings)).toEqual(['openai', 'anthropic', 'gemini']);
    expect(usableProviders(settings)).toEqual(['openai', 'anthropic', 'gemini']);
    expect(usableProviders({ ...settings, fallback: false })).toEqual(['openai']);
    // The free built-in model, once set up, is tried after every paid key.
    expect(usableProviders(normalizeFlowSettings({ provider: 'openai', openaiKey: 'o', builtinKey: 'on', geminiKey: 'g' }))).toEqual(['openai', 'gemini', 'builtin']);
    expect(normalizeFlowSettings({ builtinKey: 'yes' }).builtinKey).toBe('');
    expect(setupProblem(normalizeFlowSettings({ provider: 'builtin' }))).toContain('built-in model');
    expect(setupProblem(normalizeFlowSettings({ provider: 'builtin', builtinKey: 'on' }))).toBe('');
    // A missing key for the chosen provider is not a problem when another key can answer.
    const onlyGemini = normalizeFlowSettings({ provider: 'anthropic', geminiKey: 'g' });
    expect(usableProviders(onlyGemini)).toEqual(['gemini']);
    expect(setupProblem(onlyGemini)).toBe('');
    expect(setupProblem({ ...onlyGemini, fallback: false })).toContain('Claude API key');
  });
});
