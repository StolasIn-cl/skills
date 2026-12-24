'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { compare } = require('./read-back.cjs');

const URL_A = 'https://github.com/user-attachments/assets/11111111-2222';

test('identical bodies match across line endings and trailing blank lines', () => {
  assert.deepEqual(compare('a\r\n\r\nb  \r\n', 'a\n\nb'), []);
});

test('a local image must become an attachment URL with the same alt text', () => {
  assert.deepEqual(compare('x\n![流程 (新)](flow.svg)', `x\n![流程 (新)](${URL_A})`), []);
  assert.match(compare('![a](flow.svg)', `![b](${URL_A})`)[0], /line 1 differs/);
  assert.match(compare('![a](flow.svg)', '![a](https://example.com/flow.svg)')[0], /line 1 differs/);
});

test('an image left local is reported even though the text matches', () => {
  assert.match(compare('![a](flow.svg)', '![a](flow.svg)')[0], /not uploaded: flow\.svg/);
});

test('an unchanged remote image must stay the same', () => {
  assert.deepEqual(compare(`![a](${URL_A})`, `![a](${URL_A})`), []);
  assert.equal(compare(`![a](${URL_A})`, `![a](${URL_A}9)`).length, 1);
});

test('image syntax inside a code fence is sample text', () => {
  const body = '````md\n```js\nx\n```\n![a](flow.svg)\n````';
  assert.deepEqual(compare(body, body), []);
});

test('missing, changed, and extra lines are reported', () => {
  assert.match(compare('a\nb', 'a')[0], /line 2 differs[\s\S]*\(missing\)/);
  assert.match(compare('a\n| V1 | 通過 |', 'a\n| V1 | 失敗 |')[0], /line 2 differs/);
  assert.match(compare('a', `a\n\n![a](${URL_A})`)[0], /extra line/);
});

test('command line: match, mismatch, gh failure, usage', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'read-back-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const gh = path.join(root, 'gh.cjs');
  const draft = path.join(root, 'body.md');
  fs.writeFileSync(draft, 'hello');
  fs.writeFileSync(gh, `const a = process.argv.slice(2);
if (a[0] === 'repo') { console.log(JSON.stringify({ nameWithOwner: 'octo/demo' })); process.exit(0); }
if (a[2] === '9') { console.error('not found'); process.exit(1); }
if (a.join(' ') !== 'issue view ' + a[2] + ' -R octo/demo --json title,body,state,url') process.exit(7);
console.log(JSON.stringify({ title: 'T', state: 'OPEN', url: 'https://github.com/octo/demo/issues/' + a[2], body: a[2] === '1' ? 'hello' : 'other' }));`);
  const run = (...args) => spawnSync(process.execPath, [path.join(__dirname, 'read-back.cjs'), ...args], { encoding: 'utf8', env: { ...process.env, ISSUE_TRACKER_GH: gh } });
  const ok = run('1', '--body-file', draft);
  assert.equal(ok.status, 0, ok.stderr);
  assert.match(ok.stdout, /body matches/);
  assert.equal(run('https://github.com/octo/demo/issues/1', '--body-file', draft).status, 0);
  assert.equal(run('2', '--body-file', draft).status, 1);
  assert.equal(run('9', '--body-file', draft).status, 1);
  const base = path.join(root, 'base.md');
  assert.equal(run('1', '--save', base).status, 0);
  assert.equal(fs.readFileSync(base, 'utf8'), 'hello');
  assert.equal(run('1', '--body-file', base).status, 0);
  assert.equal(run('2', '--save', base).status, 2, 'never overwrites a file');
  assert.equal(fs.readFileSync(base, 'utf8'), 'hello');
  assert.equal(run('1', '--save', path.join(root, 'new.md'), '--body-file', draft).status, 2);
  assert.equal(run('1').status, 2);
  assert.equal(run('1', '--body-file', path.join(root, 'none.md')).status, 2);
});
