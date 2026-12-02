import type { Api, ApiName } from './types';

export interface Request<K extends ApiName = ApiName> {
  sf: K;
  payload: Api[K]['req'];
}

export type Reply<K extends ApiName = ApiName> = { ok: true; value: Api[K]['res'] } | { ok: false; error: string };

/** Asks the background worker to do something and returns its answer, or throws its error message. */
export async function call<K extends ApiName>(name: K, payload: Api[K]['req']): Promise<Api[K]['res']> {
  const reply = (await chrome.runtime.sendMessage({ sf: name, payload } satisfies Request<K>)) as Reply<K> | undefined;
  if (!reply) throw new Error('SmartFlow did not respond. Try again.');
  if (!reply.ok) throw new Error(reply.error);
  return reply.value;
}
