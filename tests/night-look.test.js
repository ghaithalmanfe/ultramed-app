// The night look (v135): its block is the script's own output, and a track never has the colour of its fill.
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), path = require('path'), os = require('os'), { spawnSync } = require('child_process');
const root = path.join(__dirname, '..'), html = fs.readFileSync(path.join(root, 'www/index.html'), 'utf8');
const block = html.slice(html.indexOf('/* NIGHT-LOOK:BEGIN'), html.indexOf('/* NIGHT-LOOK:END */'));

test('a ring or a bar shows how much is reached: its track is never lime at night', () => {
  const rules = [...block.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter(m => /\.trk\b|\.bar-track|\.ms-hbar\s*$|\.ms-lb \.bar\s*$|\.fn-r i\s*$/m.test(m[1].trim()));
  assert.ok(rules.length >= 3);
  rules.filter(m => !/ i$| b$|\.val$/.test(m[1].trim())).forEach(m => assert.ok(!/BDEB62|brand-primary|p-g\d/i.test(m[2]), m[0].trim()));
});
test('the block is what scripts/night-look.py writes from the rules above it (run it after changing a colour)', t => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'night-'));
  fs.mkdirSync(d + '/www'); fs.mkdirSync(d + '/scripts');
  fs.copyFileSync(root + '/scripts/night-tokens.css', d + '/scripts/night-tokens.css'); fs.writeFileSync(d + '/www/index.html', html);
  const r = spawnSync('python3', [root + '/scripts/night-look.py'], { cwd: d, encoding: 'utf8' });
  if(r.error){ fs.rmSync(d, { recursive: true }); return t.skip('no python3 here'); }
  const now = fs.readFileSync(d + '/www/index.html', 'utf8'); fs.rmSync(d, { recursive: true });
  assert.equal(r.status, 0, r.stderr); assert.ok(now === html, 'run python3 scripts/night-look.py');
});
