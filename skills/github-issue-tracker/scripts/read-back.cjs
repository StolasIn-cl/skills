#!/usr/bin/env node
'use strict';
// Reads an issue body back from GitHub and compares it with the draft that was sent.
// Local image references in the draft must have become attachment URLs; everything else must match.
// With --save it only stores the current body in a new file, as the base to compare with before writing.
// Exit: 0 match or saved; 1 gh error or mismatch; 2 usage error.
const fs = require('node:fs');
const { Exit, ghJson, parseIssue, parseOptions, checkRepoConflict, currentRepo, runMain } = require('./lib.cjs');

const USAGE = 'usage: node read-back.cjs <issue number or URL> (--body-file <draft.md> | --save <new.md>) [--repo <owner/name>]';
const IMAGE = /(!\[[^\]\n]*\]\()([^)\s]+)((?:\s+"[^"\n]*")?\))/g;
const isRemote = target => /^https?:\/\//i.test(target);
const ATTACHMENT = String.raw`https://github\.com/[^\s)]*user-attachments/[^\s)]+`;
const escape = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const lines = s => s.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').trimEnd().split('\n').map(l => l.trimEnd());

// Marks lines inside fenced code, where an image reference is only sample text.
function fenced(list) {
  let fence = null;
  return list.map(line => {
    const mark = /^\s*(`{3,}|~{3,})(.*)$/.exec(line);
    if (!fence && mark) { fence = mark[1]; return true; }
    if (fence && mark && mark[1][0] === fence[0] && mark[1].length >= fence.length && !mark[2].trim()) { fence = null; return true; }
    return fence !== null;
  });
}

// The distinct local image files a body refers to.
function localImages(text) {
  const list = lines(text);
  const code = fenced(list);
  const found = list.flatMap((line, i) => code[i] ? [] : [...line.matchAll(IMAGE)].map(m => m[2]));
  return [...new Set(found.filter(target => !isRemote(target)))];
}

function sameLine(draft, remote, inCode) {
  if (draft === remote) return true;
  if (inCode) return false;
  let pattern = '';
  let last = 0;
  for (const m of draft.matchAll(IMAGE)) {
    if (isRemote(m[2])) continue;
    pattern += escape(draft.slice(last, m.index) + m[1]) + ATTACHMENT + escape(m[3]);
    last = m.index + m[0].length;
  }
  return last > 0 && new RegExp(`^${pattern}${escape(draft.slice(last))}$`).test(remote);
}

function compare(draftText, remoteText) {
  const draft = lines(draftText);
  const remote = lines(remoteText);
  const code = fenced(draft);
  const problems = [];
  const at = draft.findIndex((line, i) => !sameLine(line, remote[i], code[i]));
  if (at !== -1) problems.push(`line ${at + 1} differs\n  draft:  ${draft[at]}\n  GitHub: ${remote[at] ?? '(missing)'}`);
  else if (remote.length > draft.length) problems.push(`GitHub has ${remote.length - draft.length} extra line(s) from line ${draft.length + 1}:\n  ${remote.slice(draft.length).find(l => l) ?? ''}`);
  const remoteCode = fenced(remote);
  remote.forEach((line, i) => {
    if (remoteCode[i]) return;
    for (const m of line.matchAll(IMAGE)) if (!isRemote(m[2])) problems.push(`line ${i + 1}: image was not uploaded: ${m[2]}`);
  });
  return problems;
}

function main(argv) {
  const { positional, options } = parseOptions(argv, ['body-file', 'save', 'repo'], USAGE);
  if (positional.length !== 1 || !options['body-file'] === !options.save) throw new Exit(2, USAGE);
  const issue = parseIssue(positional[0], USAGE);
  checkRepoConflict(issue.repo, options.repo, USAGE);
  const saveTo = options.save;
  if (saveTo && fs.existsSync(saveTo)) throw new Exit(2, `${saveTo} already exists; choose a new name`);
  let draft;
  if (!saveTo) try {
    draft = fs.readFileSync(options['body-file'], 'utf8');
  } catch (error) {
    throw new Exit(2, `cannot read ${options['body-file']}: ${error.message}`);
  }
  const repo = issue.repo ?? options.repo ?? currentRepo();
  const data = ghJson('read the issue back', ['issue', 'view', String(issue.number), '-R', repo, '--json', 'title,body,state,url']);
  const head = `${data.url} [${data.state}] ${data.title}`;
  if (saveTo) {
    try {
      fs.writeFileSync(saveTo, data.body, { flag: 'wx' });
    } catch (error) {
      throw new Exit(2, `cannot write ${saveTo}: ${error.message}`);
    }
    return { code: 0, out: `${head}\nsaved to ${saveTo}` };
  }
  const problems = compare(draft, data.body);
  if (problems.length) return { code: 1, note: `${head}\nread-back mismatch:\n${problems.join('\n')}` };
  return { code: 0, out: `${head}\nbody matches the draft` };
}

module.exports = { compare, lines, localImages };
if (require.main === module) runMain(main);
