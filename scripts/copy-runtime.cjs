// Copies the speech-model runtime from node_modules into public/wake before a build.
// The files are large and come from a package, so they are not kept in the repository.
const { copyFileSync, mkdirSync } = require('node:fs');
const path = require('node:path');

const from = path.resolve(__dirname, '../node_modules/onnxruntime-web/dist');
const to = path.resolve(__dirname, '../public/wake');
mkdirSync(to, { recursive: true });
for (const file of ['ort-wasm-simd-threaded.wasm', 'ort-wasm-simd-threaded.mjs']) copyFileSync(path.join(from, file), path.join(to, file));
