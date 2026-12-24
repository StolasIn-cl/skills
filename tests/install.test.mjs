import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const repo = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

function setup(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'skills-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const home = path.join(root, 'home');
  const work = path.join(root, 'repo');
  fs.mkdirSync(path.join(home, '.codex'), { recursive: true });
  fs.mkdirSync(work);
  fs.copyFileSync(path.join(repo, 'install.mjs'), path.join(work, 'install.mjs'));
  for (const n of ['one', 'two']) add(work, n);
  const run = (...args) => spawnSync(process.execPath, [path.join(work, 'install.mjs'), ...args], { encoding: 'utf8', env: { ...process.env, HOME: home, USERPROFILE: home } });
  return { root, home, work, run, claude: path.join(home, '.claude', 'skills'), agents: path.join(home, '.agents', 'skills') };
}
function add(work, name, text = name) {
  fs.mkdirSync(path.join(work, 'skills', name), { recursive: true });
  fs.writeFileSync(path.join(work, 'skills', name, 'SKILL.md'), text);
}
const read = (...p) => fs.readFileSync(path.join(...p), 'utf8');

test('installs into both tools, is repeatable, and edits show through', t => {
  const s = setup(t);
  assert.equal(s.run().status, 0);
  assert.equal(read(s.claude, 'one', 'SKILL.md'), 'one');
  assert.equal(read(s.agents, 'two', 'SKILL.md'), 'two');
  add(s.work, 'one', 'edited');
  assert.equal(read(s.claude, 'one', 'SKILL.md'), 'edited');
  const again = s.run();
  assert.equal(again.status, 0);
  assert.match(again.stdout, /one: ok/);
  assert.ok(!fs.existsSync(path.join(s.home, '.skills-backup')));
});

test('existing copies are backed up, unrelated skills stay', t => {
  const s = setup(t);
  for (const dir of [s.claude, path.join(s.home, '.codex', 'skills')]) {
    fs.mkdirSync(path.join(dir, 'one'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'one', 'SKILL.md'), 'mine');
    fs.mkdirSync(path.join(dir, 'other'));
  }
  assert.equal(s.run().status, 0);
  assert.equal(read(s.claude, 'one', 'SKILL.md'), 'one');
  assert.ok(fs.existsSync(path.join(s.claude, 'other')));
  const backup = path.join(s.home, '.skills-backup');
  const [stamp] = fs.readdirSync(backup);
  assert.equal(read(backup, stamp, 'claude', 'one', 'SKILL.md'), 'mine');
  assert.equal(read(backup, stamp, 'codex', 'one', 'SKILL.md'), 'mine');
  assert.ok(!fs.existsSync(path.join(s.home, '.codex', 'skills', 'one')));
});

test('a skill removed from the repo loses its link; a foreign link stays', t => {
  const s = setup(t);
  s.run();
  const foreign = path.join(s.root, 'foreign');
  fs.mkdirSync(foreign);
  fs.symlinkSync(foreign, path.join(s.claude, 'foreign'), 'junction');
  fs.rmSync(path.join(s.work, 'skills', 'two'), { recursive: true });
  assert.equal(s.run().status, 0);
  assert.deepEqual(fs.readdirSync(s.claude).sort(), ['foreign', 'one']);
});

test('uninstall removes only the links, never the skills', t => {
  const s = setup(t);
  s.run();
  assert.equal(s.run('--uninstall').status, 0);
  assert.deepEqual(fs.readdirSync(s.claude), []);
  assert.equal(read(s.work, 'skills', 'one', 'SKILL.md'), 'one');
});

test('dry run changes nothing; unknown option is refused', t => {
  const s = setup(t);
  assert.equal(s.run('--dry-run').status, 0);
  assert.ok(!fs.existsSync(s.claude));
  assert.equal(s.run('--nope').status, 2);
});

test('update pulls new skills and removes retired ones', t => {
  const s = setup(t);
  const git = (cwd, ...a) => { const r = spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', ...a], { cwd, encoding: 'utf8' }); assert.equal(r.status, 0, r.stderr); };
  git(s.work, 'init', '-q', '-b', 'main'); git(s.work, 'add', '.'); git(s.work, 'commit', '-qm', 'a');
  const clone = path.join(s.root, 'clone');
  git(s.root, 'clone', '-q', s.work, clone);
  const run = (...args) => spawnSync(process.execPath, [path.join(clone, 'install.mjs'), ...args], { encoding: 'utf8', env: { ...process.env, HOME: s.home, USERPROFILE: s.home } });
  assert.equal(run().status, 0);
  add(s.work, 'three'); fs.rmSync(path.join(s.work, 'skills', 'two'), { recursive: true });
  git(s.work, 'add', '-A'); git(s.work, 'commit', '-qm', 'b');
  const r = run('--update');
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(fs.readdirSync(s.claude).sort(), ['one', 'three']);
});
