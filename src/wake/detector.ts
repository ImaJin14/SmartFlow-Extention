/**
 * Streaming wake-word detection, following the openWakeWord pipeline:
 * audio → mel spectrogram → speech embedding → wake-word score.
 * It works on 80 ms chunks and runs entirely on this device.
 *
 * This file knows nothing about the browser or the model runtime: it is given three
 * functions that run the three models, so it can be tested with plain files.
 */

/** Runs one model: a flat input with its shape in, the flat output back. */
export type Run = (input: Float32Array, dims: number[]) => Promise<Float32Array>;

export const SAMPLE_RATE = 16000;
/** Samples per step: 80 ms at 16 kHz. */
export const CHUNK = 1280;
const CONTEXT = 480;
const MEL_BINS = 32;
const MEL_WINDOW = 76;
const EMBEDDING = 96;
const EMBEDDINGS_PER_SCORE = 16;
const MAX_MEL_FRAMES = 970;
const MAX_EMBEDDINGS = 120;
/** Scores from the first steps are unreliable while the buffers still hold start-up filler. */
const WARM_UP_STEPS = 5;

export class WakeDetector {
  private pending = new Float32Array(0);
  private context = new Float32Array(CONTEXT);
  private mel: Float32Array[] = [];
  private embeddings: Float32Array[] = [];
  private steps = 0;

  constructor(
    private readonly melModel: Run,
    private readonly embeddingModel: Run,
    private readonly wakeModel: Run,
  ) {}

  /** Fills the buffers with quiet noise so the first real audio is judged against a normal background. */
  async start(): Promise<void> {
    this.pending = new Float32Array(0);
    this.context = new Float32Array(CONTEXT);
    this.mel = Array.from({ length: MEL_WINDOW }, () => new Float32Array(MEL_BINS).fill(1));
    this.embeddings = [];
    const noise = new Float32Array(CHUNK * EMBEDDINGS_PER_SCORE);
    for (let i = 0; i < noise.length; i++) noise[i] = Math.round(Math.random() * 2000 - 1000);
    await this.feed(noise);
    this.steps = 0;
  }

  /**
   * Takes audio at 16 kHz in 16-bit sample values (-32768 to 32767) and returns one score
   * between 0 and 1 for each complete 80 ms step. Leftover samples wait for the next call.
   */
  async feed(samples: Float32Array | Int16Array): Promise<number[]> {
    const joined = new Float32Array(this.pending.length + samples.length);
    joined.set(this.pending);
    joined.set(samples, this.pending.length);
    const scores: number[] = [];
    let offset = 0;
    for (; offset + CHUNK <= joined.length; offset += CHUNK) {
      scores.push(await this.step(joined.subarray(offset, offset + CHUNK)));
    }
    this.pending = joined.slice(offset);
    return scores;
  }

  private async step(chunk: Float32Array): Promise<number> {
    // The spectrogram of a chunk needs the tail of the previous one to cover the window overlap.
    const audio = new Float32Array(CONTEXT + CHUNK);
    audio.set(this.context);
    audio.set(chunk, CONTEXT);
    this.context = chunk.slice(CHUNK - CONTEXT);

    const spectrogram = await this.melModel(audio, [1, audio.length]);
    for (let frame = 0; frame + MEL_BINS <= spectrogram.length; frame += MEL_BINS) {
      const row = new Float32Array(MEL_BINS);
      // Rescales the model's output to match the spectrogram the embedding model was trained on.
      for (let bin = 0; bin < MEL_BINS; bin++) row[bin] = spectrogram[frame + bin]! / 10 + 2;
      this.mel.push(row);
    }
    if (this.mel.length > MAX_MEL_FRAMES) this.mel.splice(0, this.mel.length - MAX_MEL_FRAMES);

    const window = new Float32Array(MEL_WINDOW * MEL_BINS);
    this.mel.slice(-MEL_WINDOW).forEach((row, i) => window.set(row, i * MEL_BINS));
    const embedding = await this.embeddingModel(window, [1, MEL_WINDOW, MEL_BINS, 1]);
    this.embeddings.push(embedding.slice(0, EMBEDDING));
    if (this.embeddings.length > MAX_EMBEDDINGS) this.embeddings.splice(0, this.embeddings.length - MAX_EMBEDDINGS);

    this.steps += 1;
    if (this.embeddings.length < EMBEDDINGS_PER_SCORE) return 0;
    const features = new Float32Array(EMBEDDINGS_PER_SCORE * EMBEDDING);
    this.embeddings.slice(-EMBEDDINGS_PER_SCORE).forEach((e, i) => features.set(e, i * EMBEDDING));
    const [score = 0] = await this.wakeModel(features, [1, EMBEDDINGS_PER_SCORE, EMBEDDING]);
    return this.steps <= WARM_UP_STEPS ? 0 : score;
  }
}

/**
 * Turns a stream of scores into wake events: the score must stay at or above `threshold`
 * for `patience` steps in a row, and after firing nothing fires again for `refractory` steps.
 */
export class WakeTrigger {
  private run = 0;
  private quiet = 0;

  constructor(
    private readonly threshold = 0.5,
    private readonly patience = 2,
    private readonly refractory = 25,
  ) {}

  push(score: number): boolean {
    if (this.quiet > 0) {
      this.quiet -= 1;
      this.run = 0;
      return false;
    }
    this.run = score >= this.threshold ? this.run + 1 : 0;
    if (this.run < this.patience) return false;
    this.run = 0;
    this.quiet = this.refractory;
    return true;
  }
}

/** Converts microphone audio (any rate, values -1 to 1) to 16 kHz 16-bit sample values. */
export function resample(input: Float32Array, fromRate: number): Float32Array {
  const ratio = fromRate / SAMPLE_RATE;
  const length = Math.floor(input.length / ratio);
  const output = new Float32Array(length);
  for (let i = 0; i < length; i++) {
    // Average the source samples that fall in this output sample: a simple low-pass filter.
    const from = Math.floor(i * ratio);
    const to = Math.max(from + 1, Math.floor((i + 1) * ratio));
    let sum = 0;
    for (let j = from; j < to; j++) sum += input[j] ?? 0;
    output[i] = Math.max(-32768, Math.min(32767, (sum / (to - from)) * 32767));
  }
  return output;
}
