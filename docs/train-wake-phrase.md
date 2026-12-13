# Training the "Hey SmartFlow" and "Hey Flow" wake phrases

Flow can listen for a wake phrase all the time, from any tab, without sending audio anywhere. That needs a small model trained for each phrase.

**Current state:** `hey_smartflow.onnx` is trained and installed. On independent synthesised voices it scores 0.61 to 0.88 on "hey smart flow" (four of five clips) and under 0.01 on other speech, including "hey flow" and sentences containing "smart" or "workflow". A "Hey Flow" model was trained twice (40,000 then 60,000 synthetic clips, the second time with gentler settings) and did not reach a usable score either time: it scores under 0.1 on "hey flow" said alone, and 0.5 on "hey flo, how are you". It is not installed; "Hey Flow" works while the panel is open, where words are matched rather than sounds. Neither has been tested yet with real voices in a real room, which matters more than any of these numbers.

If no model is listed in `public/wake/models.json`, the "Always" listening option stays hidden and the store package leaves the listener out.

Everything else is already built and tested: the listener, the recording of the request, speech-to-text, spoken replies and follow-ups. Training is the one step that needs a GPU, so it is done outside this repository.

## What you will produce

Two files, one per phrase:

- `hey_smartflow.onnx`
- `hey_flow.onnx`

They plug into the two shared models already in `public/wake/` (`melspectrogram.onnx` and `embedding_model.onnx`).

## How to train

SmartFlow uses the [openWakeWord](https://github.com/dscripka/openWakeWord) pipeline, and its models are trained with that project's own code. There are two ways to run it.

**On a Linux machine with an NVIDIA GPU.** `tools/wake-training/` holds the scripts and exact package versions that produced SmartFlow's models, with a README of the steps. It needs about 25 GB of disk and a few hours per phrase.

**In Google Colab.** The openWakeWord README links a notebook that trains a model from a phrase you type. Run it once per phrase and download the `.onnx` file each run produces.

Either way, spell the phrase the way it sounds: `hey smart flow` and `hey flow`.

Expect "Hey SmartFlow" to work clearly better than "Hey Flow". A wake phrase needs enough distinct sounds to stand apart from ordinary speech, and "flow" is a single common syllable, so "Hey Flow" will trigger by accident more often. Give "hey flow" more training clips and steps, and more near-miss phrases to learn from.

## How to install the models

1. Put both `.onnx` files in `public/wake/`.
2. List them in `public/wake/models.json`:

   ```json
   {
     "models": [
       { "file": "hey_smartflow.onnx", "phrase": "Hey SmartFlow" },
       { "file": "hey_flow.onnx", "phrase": "Hey Flow" }
     ]
   }
   ```

3. Build. The "Always" option now appears under Flow → Voice, and `npm run package` includes the listener and its `offscreen` permission.

## How to check them before shipping

Record yourself, and ideally two or three other people, as 16 kHz mono WAV files in one folder:

- files named `yes-….wav` saying the phrase, alone and followed by a request;
- files named `no-….wav` of ordinary talk, a podcast, music, typing.

Then point the unit test at the folder. It prints each file's score and fails if a `yes` file scores under 0.5 or a `no` file over it. Set `WAKE_MODEL` to the model you want scored.

```bash
WAKE_MODEL=public/wake/hey_smartflow.onnx WAKE_CLIPS=/path/to/recordings npx vitest run tests/wake.test.ts --reporter=verbose --silent=false
```

Listen for a full working day before publishing, with the model installed, and count false wake-ups. If there are more than one or two, retrain with more examples or raise the threshold in `WakeTrigger` (`src/wake/detector.ts`).

## Trying always-on listening today

A stand-in model that responds to "Hey Jarvis" is kept in `tests/fixtures/wake/` for the automated tests. To try the whole experience before your own models exist:

```bash
npm run start:chrome:wake
```

That stand-in is licensed for non-commercial use only and is never included in a store package. See `THIRD_PARTY.md`.

## Licensing of what you train

The shared embedding model is Apache-2.0. A model you train yourself is not covered by the non-commercial licence of openWakeWord's ready-made models, but it is still shaped by the data the notebook trains on. Read the licence notes in the notebook before using your models commercially.
