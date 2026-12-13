import { rankModels } from './models';
import { createProvider } from './providers';
import { ModelUnavailableError } from './providers/errors';
import { activeKey, activeModel, PROVIDERS } from './store';
import type { FlowSettings, Provider, ProviderName } from './types';

/** Session storage: the models the current key can use, best first, so they are looked up once. */
export const AUTO_KEY = 'sff.auto';
/** How many models automatic selection will try for one request before giving up. */
const MAX_TRIES = 4;

export interface AutoModels {
  provider: ProviderName;
  fingerprint: string;
  models: string[];
}

/** Identifies a provider, key and address without storing the key a second time. */
function fingerprint(settings: FlowSettings): string {
  const text = `${settings.provider}|${settings[PROVIDERS[settings.provider].baseUrl]}|${activeKey(settings)}`;
  let hash = 5381;
  for (let i = 0; i < text.length; i++) hash = ((hash << 5) + hash + text.charCodeAt(i)) >>> 0;
  return hash.toString(36);
}

const withModel = (settings: FlowSettings, model: string): FlowSettings => ({ ...settings, [PROVIDERS[settings.provider].model]: model });

type Records = Partial<Record<ProviderName, AutoModels>>;

async function records(): Promise<Records> {
  return ((await chrome.storage.session.get(AUTO_KEY))[AUTO_KEY] as Records | undefined) ?? {};
}

/** One list is kept per provider, so using a second provider for speech-to-text does not displace the first. */
async function remember(settings: FlowSettings, models: string[]): Promise<void> {
  const record: AutoModels = { provider: settings.provider, fingerprint: fingerprint(settings), models };
  await chrome.storage.session.set({ [AUTO_KEY]: { ...(await records()), [settings.provider]: record } });
}

/** Ranks a freshly fetched model list and keeps it for automatic selection. */
export async function rememberModels(settings: FlowSettings, available: string[]): Promise<string[]> {
  const models = rankModels(settings.provider, available);
  await remember(settings, models);
  return models;
}

async function candidates(settings: FlowSettings): Promise<string[]> {
  const cached = (await records())[settings.provider];
  if (cached && cached.fingerprint === fingerprint(settings) && cached.models.length) return cached.models;
  const models = await rememberModels(settings, await createProvider(settings).listModels());
  if (!models.length) throw new Error(`Your ${PROVIDERS[settings.provider].label} key has no chat models available.`);
  return models;
}

/**
 * The provider Flow talks to. With a model chosen in settings it is used as is. With
 * automatic selection, the best model the key offers is used, and if that one turns out to be
 * unusable (no access, or out of quota) the next is tried and remembered for later requests.
 */
export function autoProvider(settings: FlowSettings): Provider {
  const base = createProvider(settings);
  if (activeModel(settings) || settings.provider === 'builtin') return base;
  return {
    ...base,
    ...(base.transcribe
      ? {
          // Speech-to-text goes to the same model that automatic selection settled on.
          async transcribe(wav: string) {
            const [model] = await candidates(settings);
            return createProvider(withModel(settings, model ?? '')).transcribe!(wav);
          },
        }
      : {}),
    async turn(request) {
      const models = await candidates(settings);
      let last: unknown;
      for (const model of models.slice(0, MAX_TRIES)) {
        try {
          const result = await createProvider(withModel(settings, model)).turn(request);
          if (model !== models[0]) await remember(settings, [model, ...models.filter((m) => m !== model)]);
          return result;
        } catch (error) {
          if (!(error instanceof ModelUnavailableError) || request.signal.aborted) throw error;
          last = error;
        }
      }
      throw last;
    },
  };
}
