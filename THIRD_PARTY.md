# Third-party components

## Shipped with the extension

| Component | Where | Licence |
| --- | --- | --- |
| React, React DOM | bundled | MIT |
| lucide-react (icons) | bundled | ISC |
| Anthropic TypeScript SDK | bundled | MIT |
| ONNX Runtime Web | `public/wake/ort-wasm-*` (copied from `node_modules` at build time) | MIT |
| openWakeWord feature models: `melspectrogram.onnx`, `embedding_model.onnx` | `public/wake/` | From [openWakeWord](https://github.com/dscripka/openWakeWord) release v0.5.1. The project's code is Apache-2.0, and the embedding model is a re-implementation of Google's speech-embedding model, published under Apache-2.0. The project states no separate licence for the melspectrogram model. |

| Wake-phrase model: `hey_smartflow.onnx` | `public/wake/` | Trained for SmartFlow with openWakeWord's training code (Apache-2.0), using speech synthesised with Piper (LibriTTS-R voice) and background audio from AudioSet, the Free Music Archive, MIT room impulse responses and openWakeWord's published negative features. It is not one of openWakeWord's pre-trained models, so their non-commercial licence does not attach to it, but the terms of those training sources still matter: review them before any commercial use. |

The wake-phrase listener, and with it ONNX Runtime and the feature models, is only included in a store package when a trained wake-phrase model is installed.

## Used for tests only, never shipped

| Component | Where | Licence |
| --- | --- | --- |
| openWakeWord pre-trained models: `hey_jarvis_v0.1.onnx`, `alexa_v0.1.onnx` | `tests/fixtures/wake/` | Creative Commons Attribution-NonCommercial-ShareAlike 4.0 International, by David Scripka. Used unmodified, as stand-ins to test the listening pipeline. |
| openWakeWord test recordings: `alexa_test.wav`, `hey_mycroft_test.wav` | `tests/fixtures/wake/` | From the openWakeWord repository (Apache-2.0). |
