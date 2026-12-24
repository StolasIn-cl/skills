#!/usr/bin/env node
'use strict';
// Writes a draft to an issue only if nobody changed the issue since --base was saved, then reads it back.
// Local images in the draft are uploaded with it. When the issue did change, nothing is written and the
// current body is saved as remote.md beside the draft, to merge from and to use as the next --base.
// Exit: 0 written and read back; 1 gh error or mismatch; 2 usage error; 4 the issue changed, nothing written.
const fs = require('node:fs');
const path = require('node:path');
const { Exit, gh, ghJson, parseIssue, parseOptions, checkRepoConflict, currentRepo, runMain } = require('./lib.cjs');
const { compare, lines, localImages } = require('./read-back.cjs');

const USAGE = 'usage: node update-body.cjs <issue number or URL> --base <base.md> --body-file <body.md> [--repo <owner/name>]';

function read(file) {
  try {
    return fs.readFileSync(file, 'utf8');
  } catch (error) {
    throw new Exit(2, `cannot read ${file}: ${error.message}`);
  }
}

function main(argv) {
  const { positional, options } = parseOptions(argv, ['base', 'body-file', 'repo'], USAGE);
  if (positional.length !== 1 || !options.base || !options['body-file']) throw new Exit(2, USAGE);
  const issue = parseIssue(positional[0], USAGE);
  checkRepoConflict(issue.repo, options.repo, USAGE);
  const base = read(options.base);
  const draft = read(options['body-file']);
  if (!draft.trim()) throw new Exit(2, `${options['body-file']} is empty`);
  const folder = path.dirname(path.resolve(options['body-file']));
  const images = localImages(draft);
  const missing = images.filter(image => !fs.existsSync(path.resolve(folder, image)));
  if (missing.length) throw new Exit(2, `image not found beside the draft: ${missing.join(', ')}`);

  const repo = issue.repo ?? options.repo ?? currentRepo();
  const view = step => ghJson(step, ['issue', 'view', String(issue.number), '-R', repo, '--json', 'title,body,state,url']);
  const before = view('read the issue');
  if (lines(before.body).join('\n') !== lines(base).join('\n')) {
    const remote = path.join(folder, 'remote.md');
    fs.writeFileSync(remote, before.body);
    return { code: 4, note: `${before.url} changed since ${options.base} was saved; nothing was written.\nThe current body is in ${remote}. Merge its changes into the draft, then run again with --base ${remote}` };
  }

  // gh runs in the draft's folder so that the image paths in the body match the attached files.
  try {
    gh('write the issue body', ['issue', 'edit', String(issue.number), '-R', repo, '--body-file', path.resolve(options['body-file']),
      ...images.flatMap(image => ['--attach', image])], undefined, folder);
  } catch (error) {
    if (error instanceof Exit) error.message += '\nThe body may have been written anyway; run read-back.cjs before trying again.';
    throw error;
  }
  const after = view('read the issue back');
  const head = `${after.url} [${after.state}] ${after.title}`;
  const problems = compare(draft, after.body);
  if (problems.length) return { code: 1, note: `${head}\nwritten, but the read-back differs:\n${problems.join('\n')}` };
  return { code: 0, out: `${head}\nwritten; body matches the draft${images.length ? `; ${images.length} image(s) uploaded` : ''}` };
}

if (require.main === module) runMain(main);
