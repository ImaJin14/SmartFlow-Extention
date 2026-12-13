import * as ort from 'onnxruntime-web/wasm';
import { CHUNK, resample, SAMPLE_RATE, WakeDetector, WakeTrigger } from './detector';
import type { Run } from './detector';
import { installedWakeModels } from './protocol';
import type { ListenerCommand, ListenerEvent } from './protocol';

/**
 * The hidden page that listens for the wake phrase. Audio is analysed here, on this device.
 * Nothing is recorded or sent anywhere until the wake phrase is heard; then only the request
 * that follows is recorded and handed to the service worker.
 */

/** Loudness (RMS of 16-bit samples) above which a chunk counts as speech. */
const SPEECH_LEVEL = 500;
/** This much quiet after speech ends the recording. */
const END_SILENCE_CHUNKS = Math.round(1.1 / 0.08);
/** Give up if nobody starts speaking within this long. */
const START_TIMEOUT_CHUNKS = Math.round(6 / 0.08);
const MAX_CHUNKS = Math.round(15 / 0.08);
/** Chunks at the start of a recording that hold the confirmation tone, not speech. */
const TONE_CHUNKS = 3;
/** If the worker never says to resume (it was restarted mid-reply), start listening again after this long. */
const MUTE_TIMEOUT_MS = 90_000;

type Mode = 'wake' | 'recording' | 'muted';

const send = (event: ListenerEvent) => void chrome.runtime.sendMessage(event).catch(() => undefined);

async function model(file: string): Promise<Run> {
  const session = await ort.InferenceSession.create(chrome.runtime.getURL(`wake/${file}`));
  const input = session.inputNames[0]!;
  const output = session.outputNames[0]!;
  return async (data, dims) => (await session.run({ [input]: new ort.Tensor('float32', data, dims) }))[output]!.data as Float32Array;
}

function toBase64(samples: Int16Array): string {
  const bytes = new Uint8Array(samples.buffer, samples.byteOffset, samples.byteLength);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

async function main(): Promise<void> {
  ort.env.wasm.wasmPaths = chrome.runtime.getURL('wake/');
  // Threads need cross-origin isolation, which an extension page does not have.
  ort.env.wasm.numThreads = 1;

  const installed = await installedWakeModels();
  if (!installed.length) throw new Error('no-wake-model');
  const phrases = await Promise.all(installed.map((m) => model(m.file)));
  // Several phrases can be installed; the highest score among them counts.
  const anyPhrase: Run = async (data, dims) => {
    // Each model's score is rescaled so that its own threshold lands on the shared trigger level of 0.5.
    const scores = await Promise.all(
      phrases.map(async (run, i) => {
        const threshold = Math.min(0.95, Math.max(0.05, installed[i]?.threshold ?? 0.5));
        return Math.min(1, (((await run(data, dims))[0] ?? 0) * 0.5) / threshold);
      }),
    );
    return Float32Array.of(Math.max(...scores));
  };
  const detector = new WakeDetector(await model('melspectrogram.onnx'), await model('embedding_model.onnx'), anyPhrase);
  await detector.start();
  let trigger = new WakeTrigger();

  const stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
  const context = new AudioContext({ sampleRate: SAMPLE_RATE });
  await context.audioWorklet.addModule(chrome.runtime.getURL('wake/capture-worklet.js'));
  const capture = new AudioWorkletNode(context, 'sf-capture');
  context.createMediaStreamSource(stream).connect(capture);

  let mode: Mode = 'wake';
  let afterWake = true;
  let recorded: Float32Array[] = [];
  let mutedAt = 0;
  let heardSpeech = false;
  let quiet = 0;
  let pending = new Float32Array(0);
  let busy = Promise.resolve();

  /** A short, quiet tone: the only sign, with no panel open, that recording has started. */
  const tone = () => {
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.frequency.value = 880;
    gain.gain.setValueAtTime(0.06, context.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, context.currentTime + 0.12);
    oscillator.connect(gain).connect(context.destination);
    oscillator.start();
    oscillator.stop(context.currentTime + 0.12);
  };

  const mute = () => {
    mode = 'muted';
    mutedAt = Date.now();
  };

  const startRecording = (fromWake: boolean) => {
    mode = 'recording';
    afterWake = fromWake;
    recorded = [];
    heardSpeech = false;
    quiet = 0;
    tone();
  };

  const finishRecording = () => {
    mute();
    if (!heardSpeech) {
      send({ sfw: 'silence', afterWake });
      return;
    }
    const total = recorded.reduce((sum, c) => sum + c.length, 0);
    const pcm = new Int16Array(total);
    let offset = 0;
    for (const chunk of recorded) {
      for (let i = 0; i < chunk.length; i++) pcm[offset + i] = chunk[i]!;
      offset += chunk.length;
    }
    send({ sfw: 'utterance', pcm: toBase64(pcm), seconds: total / SAMPLE_RATE, afterWake });
  };

  async function handle(chunk: Float32Array): Promise<void> {
    if (mode === 'muted') {
      if (Date.now() - mutedAt < MUTE_TIMEOUT_MS) return;
      await detector.start();
      trigger = new WakeTrigger();
      mode = 'wake';
      return;
    }
    if (mode === 'wake') {
      const [score = 0] = await detector.feed(chunk);
      if (trigger.push(score)) {
        send({ sfw: 'wake', score });
        startRecording(true);
      }
      return;
    }
    let energy = 0;
    for (let i = 0; i < chunk.length; i++) energy += chunk[i]! * chunk[i]!;
    // Everything from the wake phrase on is kept, so a request said in the same breath is not clipped.
    recorded.push(chunk);
    const loud = recorded.length > TONE_CHUNKS && Math.sqrt(energy / chunk.length) > SPEECH_LEVEL;
    if (loud) heardSpeech = true;
    quiet = loud ? 0 : quiet + 1;
    const ended = heardSpeech ? quiet >= END_SILENCE_CHUNKS : quiet > START_TIMEOUT_CHUNKS;
    if (ended || recorded.length >= MAX_CHUNKS) finishRecording();
  }

  capture.port.onmessage = (event: MessageEvent<Float32Array>) => {
    const block = context.sampleRate === SAMPLE_RATE ? event.data.map((v) => Math.max(-32768, Math.min(32767, v * 32767))) : resample(event.data, context.sampleRate);
    const joined = new Float32Array(pending.length + block.length);
    joined.set(pending);
    joined.set(block, pending.length);
    let offset = 0;
    for (; offset + CHUNK <= joined.length; offset += CHUNK) {
      const chunk = joined.slice(offset, offset + CHUNK);
      // Chunks are handled strictly in order; the models are far faster than real time.
      busy = busy.then(() => handle(chunk)).catch((error: unknown) => send({ sfw: 'error', message: String(error) }));
    }
    pending = joined.slice(offset);
  };

  chrome.runtime.onMessage.addListener((command: ListenerCommand) => {
    if (typeof command?.sfw !== 'string') return false;
    // Commands take their turn behind the audio already being handled, so they apply in the order sent.
    busy = busy
      .then(async () => {
        if (command.sfw === 'mute') mute();
        else if (command.sfw === 'follow-up') startRecording(false);
        else if (command.sfw === 'idle') {
          // Start the detector afresh so sound heard while muted cannot trigger it.
          await detector.start();
          trigger = new WakeTrigger();
          mode = 'wake';
        }
      })
      .catch((error: unknown) => send({ sfw: 'error', message: String(error) }));
    return false;
  });

  send({ sfw: 'ready' });
}

main().catch((error: unknown) => {
  const name = error instanceof DOMException ? error.name : '';
  send({ sfw: 'error', message: name === 'NotAllowedError' ? 'microphone-blocked' : name === 'NotFoundError' ? 'no-microphone' : String(error) });
});
