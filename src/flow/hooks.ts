import { useEffect, useState } from 'react';
import { AUTO_KEY } from './auto';
import type { AutoModels } from './auto';
import { WAKE_STATUS_KEY } from '../wake/protocol';
import type { WakeStatus } from '../wake/protocol';
import { emptyState, MEMORY_KEY, normalizeFlowSettings, SETTINGS_KEY, STATE_KEY, STREAM_KEY } from './store';
import type { FlowSettings, FlowState, Memory } from './types';

function useStored<T>(area: 'local' | 'session', key: string, shape: (raw: unknown) => T): T | null {
  const [value, setValue] = useState<T | null>(null);
  useEffect(() => {
    let alive = true;
    void chrome.storage[area].get(key).then((stored) => alive && setValue(shape(stored[key])));
    const onChange = (changes: Record<string, chrome.storage.StorageChange>, changed: string) => {
      if (changed === area && changes[key]) setValue(shape(changes[key].newValue));
    };
    chrome.storage.onChanged.addListener(onChange);
    return () => {
      alive = false;
      chrome.storage.onChanged.removeListener(onChange);
    };
    // `shape` is a stable module-level function at every call site.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [area, key]);
  return value;
}

type AutoRecords = Partial<Record<string, AutoModels>>;
const asAuto = (raw: unknown): AutoRecords => (raw as AutoRecords | undefined) ?? {};
/** The models automatic selection found for each provider's key, best first. */
export const useAutoModels = (): AutoRecords | null => useStored('session', AUTO_KEY, asAuto);

const asText = (raw: unknown): string => (typeof raw === 'string' ? raw : '');
/** The reply being written right now, before it joins the conversation. */
export const usePartialReply = (): string | null => useStored('session', STREAM_KEY, asText);

export const useFlowSettings = (): FlowSettings | null => useStored('local', SETTINGS_KEY, normalizeFlowSettings);

const asMemories = (raw: unknown): Memory[] => (Array.isArray(raw) ? (raw as Memory[]) : []);
export const useMemories = (): Memory[] | null => useStored('local', MEMORY_KEY, asMemories);

const asState = (raw: unknown): FlowState => {
  const state = raw as FlowState | undefined;
  return state && Array.isArray(state.items) ? state : emptyState('anthropic');
};
/** The conversation as the background worker last wrote it, including the reply being streamed. */
export const useFlowState = (): FlowState | null => useStored('local', STATE_KEY, asState);

const asWake = (raw: unknown): WakeStatus => (raw as WakeStatus | undefined) ?? { state: 'off' };
/** What the always-on listener is doing. */
export const useWakeStatus = (): WakeStatus | null => useStored('session', WAKE_STATUS_KEY, asWake);
