// CI check (npm run check): the game's script parses, the desktop page builds, and the built page loads nothing
// from the network (fonts must come from app/fonts so the desktop apps work offline).
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync, execFileSync } = require('child_process');

function fail(msg) { console.error('check failed: ' + msg); process.exit(1); }

// Every <script> element, as [element, body]. Browsers also end a script at </SCRIPT>, </script > and
// </script foo="bar">, so the pattern takes any case, attributes and spacing (CodeQL js/bad-tag-filter).
const SCRIPT_TAG = /<script\b[^>]*>([\s\S]*?)<\/script\b[^>]*>/gi;
const scriptsIn = page => [...page.matchAll(SCRIPT_TAG)];
// The game's code: the page's one script, written exactly <script>…</script> with the code inline. A src (it runs
// a file that node --check never sees), any other attribute or spelling, or a blank body fails, so every page the
// old /<script>…<\/script>/ check failed still fails. Returns { body } or { error } and never exits.
function gameScript(page) {
  const found = scriptsIn(page);
  if (found.length !== 1) return { error: `expected one inline <script>, found ${found.length}` };
  const [[element, body]] = found;
  if (element !== '<script>' + body + '</script>') return { error: 'the <script> must be a plain <script>…</script> with the code inline' };
  if (!body.trim()) return { error: 'the <script> is empty' };
  return { body };
}
// Self-test, run first: the old pattern, /<script>…<\/script>/, found only the first of these.
for (const page of ['<script>a</script>', '<SCRIPT>a</SCRIPT>', '<script type="module">a</script>',
  '<script>a</script >', '<script>a</script\n foo="bar">']) {
  const found = scriptsIn(page);
  if (found.length !== 1 || found[0][1] !== 'a') fail('the script pattern misses ' + JSON.stringify(page));
}
// The one-script check passes one plain, non-blank inline script, and nothing else.
for (const page of ['<script src="game.js"></script>', '<script src="game.js">a</script>', '<SCRIPT>a</SCRIPT>',
  '<script>a</SCRIPT </script>', '<script>\n</script>', '<script>a</script><SCRIPT>b</SCRIPT>']) {
  if (!gameScript(page).error) fail('the one-script check passes ' + JSON.stringify(page));
}
if (gameScript('<script>a</script>').body !== 'a') fail('the one-script check refuses "<script>a</script>"');

const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const game = gameScript(html);
if (game.error) fail('index.html: ' + game.error);

const tmp = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'keystone-')), 'game.js');
fs.writeFileSync(tmp, game.body);
const parsed = spawnSync(process.execPath, ['--check', tmp], { encoding: 'utf8' });
if (parsed.status !== 0) fail('the game script does not parse:\n' + parsed.stderr);

execFileSync(process.execPath, [path.join(__dirname, 'build-app.js')], { stdio: 'inherit' });
const app = fs.readFileSync(path.join(root, 'app', 'index.html'), 'utf8');
const remote = app.match(/(?:src|href)=["']https?:\/\/[^"']+/g);
if (remote) fail('the desktop page still loads from the network: ' + remote.join(', '));
const fonts = fs.readdirSync(path.join(root, 'app', 'fonts'));
for (const f of [...app.matchAll(/url\("fonts\/([^"]+)"\)/g)].map(m => m[1])) if (!fonts.includes(f)) fail('missing bundled font ' + f);

console.log('check passed: script parses, desktop page builds offline with', fonts.length, 'fonts');
