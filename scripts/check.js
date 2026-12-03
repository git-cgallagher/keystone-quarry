// CI check (npm run check): the game's script parses, the desktop page builds, and the built page loads nothing
// from the network (fonts must come from app/fonts so the desktop apps work offline).
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync, execFileSync } = require('child_process');

function fail(msg) { console.error('check failed: ' + msg); process.exit(1); }

// Every <script> element and its body. Browsers also end a script at </SCRIPT>, </script > and
// </script foo="bar">, so the pattern takes any case, attributes and spacing (CodeQL js/bad-tag-filter).
const SCRIPT_TAG = /<script\b[^>]*>([\s\S]*?)<\/script\b[^>]*>/gi;
const scriptBodies = page => [...page.matchAll(SCRIPT_TAG)].map(m => m[1]);
// Self-test, run first: the old pattern, /<script>…<\/script>/, found only the first of these.
for (const page of ['<script>a</script>', '<SCRIPT>a</SCRIPT>', '<script type="module">a</script>',
  '<script>a</script >', '<script>a</script\n foo="bar">']) {
  const found = scriptBodies(page);
  if (found.length !== 1 || found[0] !== 'a') fail('the script pattern misses ' + JSON.stringify(page));
}

const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const scripts = scriptBodies(html);
if (scripts.length !== 1) fail(`expected one inline <script> in index.html, found ${scripts.length}`);

const tmp = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'keystone-')), 'game.js');
fs.writeFileSync(tmp, scripts[0]);
const parsed = spawnSync(process.execPath, ['--check', tmp], { encoding: 'utf8' });
if (parsed.status !== 0) fail('the game script does not parse:\n' + parsed.stderr);

execFileSync(process.execPath, [path.join(__dirname, 'build-app.js')], { stdio: 'inherit' });
const app = fs.readFileSync(path.join(root, 'app', 'index.html'), 'utf8');
const remote = app.match(/(?:src|href)=["']https?:\/\/[^"']+/g);
if (remote) fail('the desktop page still loads from the network: ' + remote.join(', '));
const fonts = fs.readdirSync(path.join(root, 'app', 'fonts'));
for (const f of [...app.matchAll(/url\("fonts\/([^"]+)"\)/g)].map(m => m[1])) if (!fonts.includes(f)) fail('missing bundled font ' + f);

console.log('check passed: script parses, desktop page builds offline with', fonts.length, 'fonts');
