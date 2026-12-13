/** Messages between the service worker and the hidden page that listens to the microphone. */

/** Worker → listener. */
export type ListenerCommand =
  /** Stop reacting to sound, e.g. while the assistant is speaking, so it does not hear itself. */
  | { sfw: 'mute' }
  /** Go back to waiting for the wake phrase. */
  | { sfw: 'idle' }
  /** Record the next thing said without needing the wake phrase: a follow-up in a conversation. */
  | { sfw: 'follow-up' };

/** Listener → worker. */
export type ListenerEvent =
  | { sfw: 'ready' }
  | { sfw: 'error'; message: string }
  /** The wake phrase was heard; recording of the request has begun. */
  | { sfw: 'wake'; score: number }
  /** A finished recording: 16 kHz, 16-bit, mono, base64. `afterWake` is false for a follow-up. */
  | { sfw: 'utterance'; pcm: string; seconds: number; afterWake: boolean }
  /** Recording started but nobody spoke. */
  | { sfw: 'silence'; afterWake: boolean };

export const OFFSCREEN_PATH = 'offscreen.html';

/** A wake-phrase model shipped with the extension, listed in public/wake/models.json. */
export interface WakeModel {
  /** File name inside the wake folder. */
  file: string;
  /** The words that trigger it, as shown to the user, e.g. "Hey SmartFlow". */
  phrase: string;
  /** The score, from 0 to 1, at which this model counts as having heard its phrase. Defaults to 0.5. */
  threshold?: number;
}

/** What the listener is doing, kept in session storage for the panel and settings page to show. */
export const WAKE_STATUS_KEY = 'sff.wake';
export type WakeStatus =
  | { state: 'off' }
  | { state: 'starting' }
  | { state: 'listening' }
  | { state: 'recording' }
  | { state: 'problem'; message: string };

/** The wake-phrase models installed in this build. An empty list means the feature is not available. */
export async function installedWakeModels(): Promise<WakeModel[]> {
  try {
    const body = (await (await fetch(chrome.runtime.getURL('wake/models.json'))).json()) as { models?: WakeModel[] };
    return (body.models ?? []).filter((m) => typeof m.file === 'string' && typeof m.phrase === 'string');
  } catch {
    return [];
  }
}
