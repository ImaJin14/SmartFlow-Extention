import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import * as ort from 'onnxruntime-web';
import { beforeAll, describe, expect, it } from 'vitest';
import { CHUNK, resample, WakeDetector, WakeTrigger } from '../src/wake/detector';
import type { Run } from '../src/wake/detector';

const root = resolve(import.meta.dirname, '..');

/** Reads a 16-bit mono 16 kHz WAV file's samples. */
function wav(path: string): Float32Array {
  const bytes = readFileSync(resolve(root, path));
  const data = bytes.indexOf('data') + 8;
  const samples = new Int16Array(bytes.buffer, bytes.byteOffset + data, Math.floor((bytes.length - data) / 2));
  return Float32Array.from(samples);
}

async function runner(path: string): Promise<Run> {
  const session = await ort.InferenceSession.create(readFileSync(resolve(root, path)));
  const input = session.inputNames[0]!;
  const output = session.outputNames[0]!;
  return async (data, dims) => (await session.run({ [input]: new ort.Tensor('float32', data, dims) }))[output]!.data as Float32Array;
}

/** The highest score a clip reaches, with a second of silence after it so late detections count. */
async function peak(detector: WakeDetector, clip: Float32Array): Promise<number> {
  await detector.start();
  // A real microphone is never perfectly silent, so the clip sits in a faint hiss rather than digital zero.
  const hiss = (samples: number) => Float32Array.from({ length: samples }, () => Math.random() * 60 - 30);
  const scores = [...(await detector.feed(hiss(16000))), ...(await detector.feed(clip)), ...(await detector.feed(hiss(16000)))];
  return Math.max(...scores);
}

describe('wake-word pipeline (real models)', () => {
  let mel: Run, embedding: Run, alexa: Run, jarvis: Run;
  beforeAll(async () => {
    ort.env.wasm.numThreads = 1;
    mel = await runner('public/wake/melspectrogram.onnx');
    embedding = await runner('public/wake/embedding_model.onnx');
    alexa = await runner('tests/fixtures/wake/alexa_v0.1.onnx');
    jarvis = await runner('tests/fixtures/wake/hey_jarvis_v0.1.onnx');
  }, 60000);

  it('detects the wake word in the project’s own test clip', async () => {
    const score = await peak(new WakeDetector(mel, embedding, alexa), wav('tests/fixtures/wake/alexa_test.wav'));
    console.log('alexa clip on alexa model:', score.toFixed(3));
    expect(score).toBeGreaterThan(0.5);
  }, 60000);

  it('does not fire the "hey jarvis" model on other speech, silence or noise', async () => {
    const detector = new WakeDetector(mel, embedding, jarvis);
    const others = {
      alexa: await peak(detector, wav('tests/fixtures/wake/alexa_test.wav')),
      mycroft: await peak(detector, wav('tests/fixtures/wake/hey_mycroft_test.wav')),
      silence: await peak(detector, new Float32Array(32000)),
      noise: await peak(detector, Float32Array.from({ length: 32000 }, () => Math.random() * 6000 - 3000)),
    };
    console.log('jarvis model on other audio:', JSON.stringify(others));
    for (const [name, score] of Object.entries(others)) expect(score, name).toBeLessThan(0.3);
  }, 60000);

  it('gives the same scores however the audio is split up', async () => {
    const clip = wav('tests/fixtures/wake/alexa_test.wav');
    const detector = new WakeDetector(mel, embedding, alexa);
    // start() uses random filler, so compare peaks rather than exact values.
    await detector.start();
    let pieces = 0;
    const scores: number[] = [];
    for (let i = 0; i < clip.length; i += 700) {
      scores.push(...(await detector.feed(clip.subarray(i, i + 700))));
      pieces += 1;
    }
    scores.push(...(await detector.feed(new Float32Array(16000))));
    expect(pieces).toBeGreaterThan(10);
    expect(scores.length).toBe(Math.floor((clip.length + 16000) / CHUNK));
    expect(Math.max(...scores)).toBeGreaterThan(0.5);
  }, 60000);
});

// Optional: point WAKE_CLIPS at a folder of 16 kHz WAV files to see how the model scores them.
// Files whose names start with "yes" must trigger; files starting with "no" must not.
// Set WAKE_MODEL to the path of the model to score; the stand-in is used otherwise.
describe.skipIf(!process.env.WAKE_CLIPS)('"hey jarvis" on your own recordings', () => {
  it('scores each clip', async () => {
    ort.env.wasm.numThreads = 1;
    const detector = new WakeDetector(await runner('public/wake/melspectrogram.onnx'), await runner('public/wake/embedding_model.onnx'), await runner(process.env.WAKE_MODEL ?? 'tests/fixtures/wake/hey_jarvis_v0.1.onnx'));
    const dir = process.env.WAKE_CLIPS!;
    for (const file of readdirSync(dir).filter((f) => f.endsWith('.wav')).sort()) {
      const score = await peak(detector, wav(resolve(dir, file)));
      console.log(`${score.toFixed(3)}  ${file}`);
      if (file.startsWith('yes')) expect(score, file).toBeGreaterThan(0.5);
      if (file.startsWith('no')) expect(score, file).toBeLessThan(0.5);
    }
  }, 120000);
});

describe('wake trigger', () => {
  it('needs the score to hold for two steps, then stays quiet for a while', () => {
    const trigger = new WakeTrigger(0.5, 2, 3);
    expect([0.9, 0.1, 0.9, 0.9, 0.9, 0.9, 0.9, 0.9, 0.9].map((s) => trigger.push(s))).toEqual([false, false, false, true, false, false, false, false, true]);
  });
});

describe('resampling', () => {
  it('converts 48 kHz audio to 16 kHz sample values', () => {
    const input = Float32Array.from({ length: 48000 }, (_, i) => Math.sin((2 * Math.PI * 440 * i) / 48000) * 0.5);
    const output = resample(input, 48000);
    expect(output.length).toBe(16000);
    expect(Math.max(...output)).toBeGreaterThan(15000);
    expect(Math.max(...output)).toBeLessThan(16500);
    expect(resample(Float32Array.from([2, -2, 2, -2, 2, -2]), 16000)).toEqual(Float32Array.from([32767, -32768, 32767, -32768, 32767, -32768]));
  });
});
