'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

// A fake gh that keeps one issue body in remote.txt and logs every call with its working folder.
const FAKE = `const fs = require('fs'); const path = require('path');
const a = process.argv.slice(2); const at = f => path.join(__dirname, f);
fs.appendFileSync(at('log'), JSON.stringify([process.cwd(), ...a]) + '\\n');
if (a[0] === 'repo') console.log(JSON.stringify({ nameWithOwner: 'octo/demo' }));
else if (a[1] === 'view') console.log(JSON.stringify({ title: 'T', state: 'OPEN', url: 'https://github.com/octo/demo/issues/1', body: fs.readFileSync(at('remote.txt'), 'utf8') }));
else if (fs.existsSync(at('fail'))) { console.error('upload failed'); process.exit(1); }
else { let b = fs.readFileSync(a[a.indexOf('--body-file') + 1], 'utf8');
  a.forEach((x, i) => { if (x === '--attach') b = b.replace('](' + a[i + 1] + ')', '](https://github.com/user-attachments/assets/' + i + ')'); });
  fs.writeFileSync(at('remote.txt'), fs.existsSync(at('garble')) ? b + '\\nextra' : b); }`;

function setup(t, { remote = 'old\n', base = 'old\r\n', body = 'new\n' } = {}) {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'update-body-')));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const file = name => path.join(root, name);
  const draft = path.join(root, 'draft');
  fs.mkdirSync(draft);
  fs.writeFileSync(file('gh.cjs'), FAKE);
  fs.writeFileSync(file('remote.txt'), remote);
  fs.writeFileSync(path.join(draft, 'base.md'), base);
  fs.writeFileSync(path.join(draft, 'body.md'), body);
  const run = (baseName = 'base.md') => spawnSync(process.execPath,
    [path.join(__dirname, 'update-body.cjs'), '1', '--base', path.join(draft, baseName), '--body-file', path.join(draft, 'body.md')],
    { encoding: 'utf8', cwd: root, env: { ...process.env, ISSUE_TRACKER_GH: file('gh.cjs') } });
  const edits = () => fs.readFileSync(file('log'), 'utf8').trim().split('\n').map(l => JSON.parse(l)).filter(c => c[2] === 'edit');
  return { file, draft, run, edits, remote: () => fs.readFileSync(file('remote.txt'), 'utf8') };
}

test('an unchanged issue is written once and read back', t => {
  const s = setup(t);
  const result = s.run();
  assert.equal(result.status, 0, result.stderr);
  assert.equal(s.remote(), 'new\n');
  assert.equal(s.edits().length, 1);
});

test('a changed issue is not written; merging against remote.md then works', t => {
  const s = setup(t, { remote: 'old\n\n> note from a colleague\n' });
  const result = s.run();
  assert.equal(result.status, 4);
  assert.match(result.stderr, /nothing was written/);
  assert.equal(s.edits().length, 0);
  assert.equal(fs.readFileSync(path.join(s.draft, 'remote.md'), 'utf8'), s.remote());
  fs.writeFileSync(path.join(s.draft, 'body.md'), 'new\n\n> note from a colleague\n');
  assert.equal(s.run('remote.md').status, 0);
  assert.equal(s.remote(), 'new\n\n> note from a colleague\n');
});

test('local images are uploaded from the draft folder; remote and sample ones are not', t => {
  const s = setup(t, { body: '![流程](flow.svg)\n![舊](https://github.com/user-attachments/assets/9)\n```md\n![x](sample.svg)\n```\n' });
  assert.equal(s.run().status, 2, 'missing image');
  assert.ok(!fs.existsSync(s.file('log')), 'gh is not called');
  fs.writeFileSync(path.join(s.draft, 'flow.svg'), '<svg/>');
  const result = s.run();
  assert.equal(result.status, 0, result.stderr);
  const [call] = s.edits();
  assert.equal(call[0], s.draft);
  assert.deepEqual(call.filter((_, i) => call[i - 1] === '--attach'), ['flow.svg']);
});

test('failures: gh error, different read-back, empty draft', t => {
  const s = setup(t);
  fs.writeFileSync(s.file('fail'), '');
  const failed = s.run();
  assert.equal(failed.status, 1);
  assert.match(failed.stderr, /upload failed[\s\S]*may have been written/);
  fs.rmSync(s.file('fail'));
  fs.writeFileSync(s.file('garble'), '');
  assert.equal(s.run().status, 1);
  fs.writeFileSync(path.join(s.draft, 'body.md'), '\n');
  assert.equal(s.run().status, 2);
});
