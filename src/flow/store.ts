import type { FlowApi, FlowApiName, FlowSettings, FlowState, Memory, ProviderName } from './types';

export const SETTINGS_KEY = 'sff.settings';
export const MEMORY_KEY = 'sff.memory';
/** The conversation. It is kept until the user starts a new one, across panel closes and restarts. */
export const STATE_KEY = 'sff.state';
/** Session storage: the provider that last answered, so a failing one is not tried first every time. */
export const ROUTE_KEY = 'sff.route';
/** How long a fallback provider stays first choice before the preferred one is tried again. */
export const ROUTE_MINUTES = 30;
/** Session storage: the reply being written, kept apart so the saved conversation is not rewritten per word. */
export const STREAM_KEY = 'sff.stream';
export const MAX_MEMORIES = 50;
export const MAX_MEMORY_LENGTH = 300;

/** How each provider is named to the user, and which settings hold its key, model and address. */
export const PROVIDERS: Record<ProviderName, { label: string; company: string; key: 'anthropicKey' | 'openaiKey' | 'geminiKey' | 'builtinKey'; model: 'anthropicModel' | 'openaiModel' | 'geminiModel' | 'builtinModel'; baseUrl: 'anthropicBaseUrl' | 'openaiBaseUrl' | 'geminiBaseUrl' | 'builtinBaseUrl'; host: string; keyHint: string }> = {
  anthropic: { label: 'Claude', company: 'Anthropic', key: 'anthropicKey', model: 'anthropicModel', baseUrl: 'anthropicBaseUrl', host: 'https://api.anthropic.com', keyHint: 'sk-ant-…' },
  openai: { label: 'OpenAI', company: 'OpenAI', key: 'openaiKey', model: 'openaiModel', baseUrl: 'openaiBaseUrl', host: 'https://api.openai.com', keyHint: 'sk-…' },
  gemini: { label: 'Gemini', company: 'Google', key: 'geminiKey', model: 'geminiModel', baseUrl: 'geminiBaseUrl', host: 'https://generativelanguage.googleapis.com', keyHint: 'AIza…' },
  // Chrome's own model, running on this computer. It has no key, address or host.
  builtin: { label: 'Built-in', company: 'your computer', key: 'builtinKey', model: 'builtinModel', baseUrl: 'builtinBaseUrl', host: '', keyHint: '' },
};

export const ANTHROPIC_MODELS = ['claude-opus-5-5', 'claude-sonnet-5-5', 'claude-haiku-5-5', 'claude-fable-5-2'];

export const DEFAULT_FLOW_SETTINGS: FlowSettings = {
  provider: 'anthropic',
  anthropicKey: '',
  openaiKey: '',
  geminiKey: '',
  builtinKey: '',
  // An empty model means automatic: Flow picks one the key can use.
  anthropicModel: '',
  openaiModel: '',
  geminiModel: '',
  builtinModel: '',
  anthropicBaseUrl: '',
  openaiBaseUrl: '',
  geminiBaseUrl: '',
  builtinBaseUrl: '',
  speak: 'voice',
  listen: 'off',
  confirmAll: false,
  fallback: true,
  suggestions: true,
};

const text = (value: unknown, max: number, fallback = '') => (typeof value === 'string' ? value.trim().slice(0, max) : fallback);

function baseUrl(value: unknown): string {
  const raw = text(value, 300).replace(/\/+$/, '');
  if (!raw) return '';
  try {
    const url = new URL(raw);
    // The API key travels with every request, so plain http is only accepted for this computer.
    const local = url.hostname === 'localhost' || url.hostname === '127.0.0.1' || url.hostname === '[::1]';
    return url.protocol === 'https:' || (url.protocol === 'http:' && local) ? raw : '';
  } catch {
    return '';
  }
}

export function normalizeFlowSettings(raw: unknown): FlowSettings {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<Record<keyof FlowSettings, unknown>>;
  return {
    provider: r.provider === 'openai' || r.provider === 'gemini' || r.provider === 'builtin' ? r.provider : 'anthropic',
    anthropicKey: text(r.anthropicKey, 300),
    openaiKey: text(r.openaiKey, 300),
    geminiKey: text(r.geminiKey, 300),
    builtinKey: r.builtinKey === 'on' ? 'on' : '',
    builtinModel: '',
    builtinBaseUrl: '',
    anthropicModel: text(r.anthropicModel, 100),
    openaiModel: text(r.openaiModel, 100),
    geminiModel: text(r.geminiModel, 100),
    anthropicBaseUrl: baseUrl(r.anthropicBaseUrl),
    openaiBaseUrl: baseUrl(r.openaiBaseUrl),
    geminiBaseUrl: baseUrl(r.geminiBaseUrl),
    speak: r.speak === 'always' || r.speak === 'never' ? r.speak : 'voice',
    // `handsFree` is the earlier on/off form of this setting.
    listen: r.listen === 'panel' || r.listen === 'always' ? r.listen : (r as { handsFree?: unknown }).handsFree === true ? 'panel' : 'off',
    confirmAll: r.confirmAll === true,
    fallback: r.fallback !== false,
    suggestions: r.suggestions !== false,
  };
}

export function activeKey(settings: FlowSettings): string {
  return settings[PROVIDERS[settings.provider].key];
}

export function activeModel(settings: FlowSettings): string {
  return settings[PROVIDERS[settings.provider].model];
}

/** Why Flow cannot run yet, or an empty string when it is ready. */
/** Providers the user has saved a key for, the chosen one first. */
export function providersWithKeys(settings: FlowSettings): ProviderName[] {
  const all = Object.keys(PROVIDERS) as ProviderName[];
  return [settings.provider, ...all.filter((p) => p !== settings.provider)].filter((p) => settings[PROVIDERS[p].key] !== '');
}

/** The providers Flow may use for this user, in the order it will try them. */
export function usableProviders(settings: FlowSettings): ProviderName[] {
  const withKeys = providersWithKeys(settings);
  return settings.fallback ? withKeys : withKeys.filter((p) => p === settings.provider);
}

export function setupProblem(settings: FlowSettings): string {
  if (usableProviders(settings).length) return '';
  if (settings.provider === 'builtin') return 'Set up the built-in model in Flow settings.';
  return `Add your ${PROVIDERS[settings.provider].label} API key in Flow settings.`;
}

export function emptyState(provider: ProviderName): FlowState {
  return { provider, items: [], api: [], status: 'idle', pending: null, work: null, steps: 0, voiceTurn: false, tainted: false, closed: 0, followUps: 0 };
}

export async function readFlowSettings(): Promise<FlowSettings> {
  return normalizeFlowSettings((await chrome.storage.local.get(SETTINGS_KEY))[SETTINGS_KEY]);
}

export async function readMemories(): Promise<Memory[]> {
  const value = (await chrome.storage.local.get(MEMORY_KEY))[MEMORY_KEY];
  return Array.isArray(value) ? (value as Memory[]) : [];
}

export async function readState(provider: ProviderName): Promise<FlowState> {
  const value = (await chrome.storage.local.get(STATE_KEY))[STATE_KEY] as FlowState | undefined;
  return value && Array.isArray(value.items) ? value : emptyState(provider);
}

export interface FlowRequest<K extends FlowApiName = FlowApiName> {
  sff: K;
  payload: FlowApi[K]['req'];
}

export async function flowRpc<K extends FlowApiName>(name: K, payload: FlowApi[K]['req']): Promise<FlowApi[K]['res']> {
  const reply = (await chrome.runtime.sendMessage({ sff: name, payload } satisfies FlowRequest<K>)) as
    | { ok: true; value: FlowApi[K]['res'] }
    | { ok: false; error: string }
    | undefined;
  if (!reply) throw new Error('Flow did not respond. Try again.');
  if (!reply.ok) throw new Error(reply.error);
  return reply.value;
}
