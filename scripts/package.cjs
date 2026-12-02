// Checks the build and zips it for upload to the Chrome Web Store.
// Output: release/smartflow-<version>.zip
const { execFileSync } = require('node:child_process');
const { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync } = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const dist = path.join(root, 'dist');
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
if (manifest.host_permissions?.length || manifest.content_scripts?.length) {
  problems.push('This release should not ask for site access or inject content scripts.');
}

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
  console.error(`Not packaged:\n- ${problems.join('\n- ')}`);
  process.exit(1);
}

const out = path.join(root, 'release');
mkdirSync(out, { recursive: true });
const zip = path.join(out, `smartflow-${manifest.version}.zip`);
rmSync(zip, { force: true });
execFileSync('zip', ['-r', '-X', '-q', zip, '.'], { cwd: dist });
const bytes = statSync(zip).size;
console.log(`${path.relative(root, zip)}  ${(bytes / 1024).toFixed(0)} KB, ${files.length} files`);
console.log(`Permissions: ${manifest.permissions.join(', ')}`);
