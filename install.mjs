#!/usr/bin/env node
// Links every skill in this repo into Claude Code (~/.claude/skills) and Codex (~/.agents/skills).
// Nothing is deleted: a skill of the same name that is already there moves to ~/.skills-backup/<time>/.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const USAGE = `usage: node install.mjs [--update | --uninstall] [--dry-run]
  (none)       install, or repair the links
  --update     git pull, then install
  --uninstall  remove the links to this repo
  --dry-run    show what would change`;
const args = process.argv.slice(2);
const flag = name => args.includes(name);
if (args.some(a => !['--update', '--uninstall', '--dry-run'].includes(a)) || (flag('--update') && flag('--uninstall'))) {
  console.error(USAGE);
  process.exit(2);
}

const repo = path.dirname(fileURLToPath(import.meta.url));
const source = path.join(repo, 'skills');
const home = os.homedir();
const dry = flag('--dry-run');
let failed = false;

if (flag('--update') && !dry) {
  const pull = spawnSync('git', ['-C', repo, 'pull', '--ff-only'], { stdio: 'inherit' });
  if (pull.status !== 0) {
    console.error('git pull failed; nothing was changed.');
    process.exit(1);
  }
  // Start again so that a newer version of this script does the installing.
  process.exit(spawnSync(process.execPath, [fileURLToPath(import.meta.url)], { stdio: 'inherit' }).status ?? 1);
}

const exists = p => fs.lstatSync(p, { throwIfNoEntry: false });
const real = p => { try { return fs.realpathSync.native(p); } catch { return null; } };
const inside = (child, parent) => {
  const rel = path.relative(parent, child);
  return rel !== '' && !rel.startsWith('..') && !path.isAbsolute(rel);
};
// Absolute target of a link, whether or not it still exists; null when p is not a link.
function linkTarget(p) {
  if (!exists(p)?.isSymbolicLink()) return null;
  return path.resolve(path.dirname(p), fs.readlinkSync(p).replace(/^\\\\\?\\/, ''));
}
const isOurs = p => {
  const target = linkTarget(p);
  return target !== null && (inside(target, source) || inside(target, real(source)));
};

function step(label, action) {
  try {
    if (!dry) action();
    console.log(`  ${dry ? '[dry run] ' : ''}${label}`);
  } catch (error) {
    failed = true;
    console.error(`  FAILED ${label}: ${error.message}`);
  }
}

const stamp = new Date().toISOString().replace(/\D/g, '').slice(0, 14);
function backUp(tool, name, from) {
  const to = path.join(home, '.skills-backup', stamp, tool, name);
  step(`${name}: moved the existing copy to ${to}`, () => {
    fs.mkdirSync(path.dirname(to), { recursive: true });
    fs.renameSync(from, to);
  });
}

const names = fs.readdirSync(source).filter(n => fs.existsSync(path.join(source, n, 'SKILL.md')));
const usesCodex = fs.existsSync(path.join(home, '.codex')) || fs.existsSync(path.join(home, '.agents'));
const targets = [['claude', path.join(home, '.claude', 'skills')]];
if (usesCodex) targets.push(['agents', path.join(home, '.agents', 'skills')]);

for (const [tool, dir] of targets) {
  console.log(dir);
  if (!dry) fs.mkdirSync(dir, { recursive: true });
  // Links left behind by a skill that was renamed or removed from the repo, or everything on uninstall.
  for (const entry of fs.existsSync(dir) ? fs.readdirSync(dir) : []) {
    const at = path.join(dir, entry);
    if (isOurs(at) && (flag('--uninstall') || !names.includes(entry))) step(`${entry}: link removed`, () => fs.unlinkSync(at));
  }
  if (flag('--uninstall')) continue;
  for (const name of names) {
    const at = path.join(dir, name);
    const wanted = path.join(source, name);
    if (exists(at)) {
      if (exists(at).isSymbolicLink() && real(at) !== null && real(at) === real(wanted)) {
        console.log(`  ${name}: ok`);
        continue;
      }
      backUp(tool, name, at);
      if (!dry && exists(at)) continue;
    }
    step(`${name}: linked`, () => fs.symlinkSync(wanted, at, 'junction'));
  }
}

// Codex also reads ~/.codex/skills, so an old copy there would show up twice.
const codex = path.join(home, '.codex', 'skills');
if (!flag('--uninstall')) for (const name of names) if (exists(path.join(codex, name))) backUp('codex', name, path.join(codex, name));

if (!flag('--uninstall')) {
  const gh = spawnSync(process.env.ISSUE_TRACKER_GH || 'gh', ['--version'], { encoding: 'utf8' });
  const version = /(\d+)\.(\d+)\.\d+/.exec(gh.stdout ?? '');
  if (!version) console.log('\nNote: GitHub CLI (gh) was not found. The issue skills need it: https://cli.github.com');
  else if (Number(version[1]) < 2 || (Number(version[1]) === 2 && Number(version[2]) < 99)) console.log(`\nNote: gh ${version[0]} cannot upload images. Update to 2.99 or later.`);
}
console.log(failed ? '\nFinished with errors. Close programs that have those folders open, then run this again.' : '\nDone. Start a new session to pick up the changes.');
process.exitCode = failed ? 1 : 0;
