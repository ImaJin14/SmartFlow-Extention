// Checks the build and zips it for upload to the Chrome Web Store.
// Output: release/smartflow-<version>.zip
const { execFileSync } = require('node:child_process');
const { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } = require('node:fs');
const { tmpdir } = require('node:os');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const built = path.join(root, 'dist');
// The package is assembled in a copy, so the build folder used for development is left alone.
const dist = mkdtempSync(path.join(tmpdir(), 'smartflow-package-'));
cpSync(built, dist, { recursive: true });

// Always-on listening only works with a trained wake-phrase model (see docs/train-wake-phrase.md).
// Without one, its 16 MB of runtime and the permission it needs are left out of the package,
// so the store is never asked to approve something the extension cannot use.
const wakeModels = JSON.parse(readFileSync(path.join(dist, 'wake/models.json'), 'utf8')).models ?? [];
if (!wakeModels.length) {
  rmSync(path.join(dist, 'wake'), { recursive: true });
  rmSync(path.join(dist, 'offscreen.html'));
  for (const name of readdirSync(path.join(dist, 'assets'))) if (name.startsWith('offscreen-')) rmSync(path.join(dist, 'assets', name));
  const trimmed = JSON.parse(readFileSync(path.join(dist, 'manifest.json'), 'utf8'));
  trimmed.permissions = trimmed.permissions.filter((p) => p !== 'offscreen');
  delete trimmed.content_security_policy;
  writeFileSync(path.join(dist, 'manifest.json'), `${JSON.stringify(trimmed, null, 2)}\n`);
}

// The bundler also emits its own copy of the model runtime; the one in wake/ is the one that is loaded.
for (const name of readdirSync(path.join(dist, 'assets'))) if (name.startsWith('ort-wasm')) rmSync(path.join(dist, 'assets', name));

const manifest = JSON.parse(readFileSync(path.join(dist, 'manifest.json'), 'utf8'));
const pkg = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8'));
const problems = [];
const need = (file, why) => existsSync(path.join(dist, file)) || problems.push(`Missing ${file} (${why})`);

if (manifest.manifest_version !== 3) problems.push('Manifest must be version 3.');
if (manifest.version !== pkg.version) problems.push(`manifest.json is ${manifest.version} but package.json is ${pkg.version}.`);
if (manifest.name.length > 75) problems.push('The name is longer than 75 characters.');
if (manifest.description.length > 132) problems.push('The description is longer than 132 characters.');
for (const [size, file] of Object.entries(manifest.icons)) need(file, `${size}px icon`);
for (const file of Object.values(manifest.action.default_icon)) need(file, 'toolbar icon');
need(manifest.action.default_popup, 'popup');
need(manifest.options_page, 'options page');
need(manifest.background.service_worker, 'service worker');
// Site access is requested per site at run time. The only fixed hosts are the AI providers.
for (const model of wakeModels) need(`wake/${model.file}`, `wake phrase “${model.phrase}”`);
const allowedHosts = ['https://api.anthropic.com/*', 'https://api.openai.com/*', 'https://generativelanguage.googleapis.com/*'];
for (const host of manifest.host_permissions ?? []) {
  if (!allowedHosts.includes(host)) problems.push(`Unexpected fixed site access: ${host}`);
}
if (manifest.content_scripts?.length) problems.push('This release should not declare content scripts.');

const files = [];
(function walk(dir) {
  for (const name of readdirSync(dir)) {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) walk(full);
    else files.push(path.relative(dist, full));
  }
})(dist);
for (const file of files) {
  if (file.endsWith('.map')) problems.push(`Source map in the build: ${file}. Run a production build.`);
  if (/\.(js|html)$/.test(file)) {
    const text = readFileSync(path.join(dist, file), 'utf8');
    // The store rejects extensions that load or evaluate code from elsewhere.
    if (/<script[^>]+src=["']https?:/i.test(text)) problems.push(`Remote script in ${file}.`);
    if (/\beval\(|new Function\(/.test(text)) problems.push(`Dynamic code evaluation in ${file}.`);
  }
}

if (problems.length) {
  rmSync(dist, { recursive: true, force: true });
  console.error(`Not packaged:\n- ${problems.join('\n- ')}`);
  process.exit(1);
}

const out = path.join(root, 'release');
mkdirSync(out, { recursive: true });
const zip = path.join(out, `smartflow-${manifest.version}.zip`);
rmSync(zip, { force: true });
execFileSync('zip', ['-r', '-X', '-q', zip, '.'], { cwd: dist });
rmSync(dist, { recursive: true, force: true });
const bytes = statSync(zip).size;
console.log(`${path.relative(root, zip)}  ${(bytes / 1024).toFixed(0)} KB, ${files.length} files`);
console.log(`Permissions: ${manifest.permissions.join(', ')}`);
console.log(wakeModels.length ? `Wake phrases: ${wakeModels.map((m) => m.phrase).join(', ')}` : 'Wake phrases: none installed, so always-on listening is left out of this package');
