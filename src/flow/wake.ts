import { installedWakeModels, OFFSCREEN_PATH, WAKE_STATUS_KEY } from '../wake/protocol';
import type { ListenerCommand, ListenerEvent, WakeStatus } from '../wake/protocol';
import { autoProvider } from './auto';
import { isGoodbye, pcmToWav, yesOrNo } from './speech';
import { readFlowSettings, readState, setupProblem } from './store';
import type { FlowSettings, Provider } from './types';

/**
 * Runs the always-on wake phrase from the service worker's side: starts and stops the hidden
 * listening page, turns each recording into text, and passes it on as a request or an answer.
 */

export interface WakeActions {
  /** `followUp` is true when the request was said without the wake phrase, in a conversation under way. */
  send: (text: string, followUp: boolean) => Promise<unknown>;
  confirm: (id: string, approve: boolean) => Promise<unknown>;
  say: (text: string, then: 'follow-up' | 'idle') => void;
  /** Stops any spoken reply without that being taken as the reply finishing. */
  hush: () => void;
}

let actions: WakeActions;

const setStatus = (status: WakeStatus) => chrome.storage.session.set({ [WAKE_STATUS_KEY]: status });
const report = (error: unknown) => console.error('SmartFlow wake:', error);

async function hasListener(): Promise<boolean> {
  const contexts = await chrome.runtime.getContexts({ contextTypes: ['OFFSCREEN_DOCUMENT' as chrome.runtime.ContextType] });
  return contexts.length > 0;
}

export function tellListener(command: ListenerCommand): void {
  void hasListener()
    .then((running) => {
      if (!running) return;
      void setStatus({ state: command.sfw === 'follow-up' ? 'recording' : 'listening' });
      return chrome.runtime.sendMessage(command);
    })
    .catch(() => undefined);
}

/**
 * The provider that turns recordings into text. Claude cannot take audio, so with Claude
 * selected a saved Gemini or OpenAI key is used for this one step instead.
 */
function transcriber(settings: FlowSettings): Provider | null {
  const own = autoProvider(settings);
  if (own.transcribe) return own;
  if (settings.geminiKey) return autoProvider({ ...settings, provider: 'gemini' });
  if (settings.openaiKey) return autoProvider({ ...settings, provider: 'openai' });
  return null;
}

/** Why always-on listening cannot run, or '' when it can. */
export async function wakeProblem(settings: FlowSettings): Promise<string> {
  if (!(await installedWakeModels()).length) return 'This build has no wake-phrase model installed.';
  const setup = setupProblem(settings);
  if (setup) return setup;
  if (!transcriber(settings)) return 'Listening in the background needs a Gemini or OpenAI key to turn speech into text. Add one in Flow settings; Claude can still answer.';
  return '';
}

// Starting and stopping run one at a time, so two triggers close together cannot create the page twice
// or leave one running after it was turned off.
let syncing: Promise<void> = Promise.resolve();

/**
 * Starts or stops the listening page to match the settings. Safe to call at any time.
 * After a failure such as a blocked microphone it stays off until `retry` is set, which happens
 * when the user changes a setting or allows the microphone. Otherwise every wake-up of the
 * service worker would load the models again only to fail again.
 */
export function syncListener(retry = false): Promise<void> {
  const next = syncing.then(() => sync(retry));
  syncing = next.catch(() => undefined);
  return next;
}

async function sync(retry: boolean): Promise<void> {
  const settings = await readFlowSettings();
  const running = await hasListener();
  if (settings.listen !== 'always') {
    if (running) await chrome.offscreen.closeDocument();
    await setStatus({ state: 'off' });
    return;
  }
  const problem = await wakeProblem(settings);
  if (problem) {
    if (running) await chrome.offscreen.closeDocument();
    await setStatus({ state: 'problem', message: problem });
    return;
  }
  if (running) return;
  const last = (await chrome.storage.session.get(WAKE_STATUS_KEY))[WAKE_STATUS_KEY] as WakeStatus | undefined;
  if (last?.state === 'problem' && !retry) return;
  await setStatus({ state: 'starting' });
  await chrome.offscreen.createDocument({
    url: OFFSCREEN_PATH,
    reasons: ['USER_MEDIA' as chrome.offscreen.Reason],
    justification: 'Listen on this device for the wake phrase so the assistant can be used hands-free.',
  });
}

async function heard(pcm: string, afterWake: boolean): Promise<void> {
  const settings = await readFlowSettings();
  const provider = transcriber(settings);
  if (!provider?.transcribe) return tellListener({ sfw: 'idle' });
  let text: string;
  try {
    text = (await provider.transcribe(pcmToWav(pcm))).trim();
  } catch (error) {
    actions.say(`I could not make out what you said. ${error instanceof Error ? error.message : ''}`, 'idle');
    return;
  }
  if (!text) return tellListener({ sfw: 'idle' });

  const state = await readState(settings.provider);
  if (state.pending) {
    const answer = yesOrNo(text);
    if (answer === false) return void (await actions.confirm(state.pending.id, false));
    // A yes that anyone in the room, or a video, could have said is not enough for these.
    if (state.pending.clickOnly) return actions.say('Please answer that one in the Flow panel.', 'idle');
    if (answer === null) return actions.say('I did not catch a yes or a no. Please answer in the Flow panel.', 'idle');
    await actions.confirm(state.pending.id, true);
    return;
  }
  if (isGoodbye(text)) {
    if (afterWake) tellListener({ sfw: 'idle' });
    else actions.say('Okay.', 'idle');
    return;
  }
  try {
    await actions.send(text, !afterWake);
  } catch {
    // Already busy with something else; go back to waiting.
    tellListener({ sfw: 'idle' });
  }
}

/** Wires the wake phrase into the service worker. Must be called synchronously at worker start. */
export function initWake(wakeActions: WakeActions): void {
  actions = wakeActions;

  chrome.runtime.onMessage.addListener((event: ListenerEvent | undefined, sender) => {
    if (sender.id !== chrome.runtime.id || !event || typeof event.sfw !== 'string') return false;
    if (!sender.url?.endsWith(OFFSCREEN_PATH)) return false;
    switch (event.sfw) {
      case 'ready':
        void setStatus({ state: 'listening' });
        break;
      case 'wake':
        // Stops a reply that is being read out, without that sending the listener back to waiting.
        actions.hush();
        void setStatus({ state: 'recording' });
        break;
      case 'silence':
        tellListener({ sfw: 'idle' });
        break;
      case 'utterance':
        void setStatus({ state: 'listening' });
        heard(event.pcm, event.afterWake).catch(report);
        break;
      case 'error': {
        const message =
          event.message === 'microphone-blocked'
            ? 'Chrome has not allowed the microphone for SmartFlow. Allow it in Flow settings.'
            : event.message === 'no-microphone'
              ? 'No microphone was found.'
              : `The listener stopped: ${event.message}`;
        syncing = syncing
          .then(async () => {
            if (await hasListener()) await chrome.offscreen.closeDocument();
            await setStatus({ state: 'problem', message });
          })
          .catch(() => undefined);
        break;
      }
    }
    return false;
  });

  chrome.runtime.onStartup.addListener(() => void syncListener().catch(report));
  void syncListener().catch(report);
}
