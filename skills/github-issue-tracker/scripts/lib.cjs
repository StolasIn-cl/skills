'use strict';
// Shared by the scripts in this folder: gh calls, issue/Project parsing, repo and config lookup.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const PROJECT_URL = /^https?:\/\/github\.com\/(?:orgs|users)\/([^/?#]+)\/projects\/(\d+)(?:[/?#].*)?$/i;
const ISSUE_URL = /^https?:\/\/github\.com\/([^/?#]+)\/([^/?#]+)\/issues\/(\d+)(?:[/?#].*)?$/i;
const REPO = /^[^/\s]+\/[^/\s]+$/;

class Exit extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

// ISSUE_TRACKER_GH points at gh when it is not on PATH; a .js/.cjs path runs under node (tests).
function gh(step, args, input, cwd) {
  const bin = process.env.ISSUE_TRACKER_GH || 'gh';
  const [command, prefix] = /\.c?js$/i.test(bin) ? [process.execPath, [bin]] : [bin, []];
  const result = spawnSync(command, [...prefix, ...args], {
    input, cwd, encoding: 'utf8', windowsHide: true, maxBuffer: 64 * 1024 * 1024,
  });
  if (result.error) throw new Exit(1, `${step} failed: cannot run gh (${result.error.message})`);
  if (result.status !== 0) throw new Exit(1, `${step} failed: ${(result.stderr || result.stdout).trim()}`);
  return result.stdout;
}

function ghJson(step, args, input) {
  const text = gh(step, args, input);
  try {
    return JSON.parse(text);
  } catch {
    throw new Exit(1, `${step} failed: gh returned non-JSON output`);
  }
}

function parseProject(value, usage) {
  if (/^\d+$/.test(value)) return { number: Number(value), owner: null };
  const match = PROJECT_URL.exec(value);
  if (match) return { number: Number(match[2]), owner: match[1] };
  throw new Exit(2, `--project must be a Project number or Project URL\n${usage}`);
}

// Issue number, issue URL, or Project board URL whose issue= parameter is "<owner>|<repo>|<number>".
function parseIssue(value, usage) {
  if (/^#?\d+$/.test(value)) return { number: Number(value.replace('#', '')), repo: null, project: null };
  const url = ISSUE_URL.exec(value);
  if (url) return { number: Number(url[3]), repo: `${url[1]}/${url[2]}`, project: null };
  if (PROJECT_URL.test(value)) {
    const parts = (new URL(value).searchParams.get('issue') ?? '').split('|');
    if (parts.length !== 3 || !/^\d+$/.test(parts[2])) {
      throw new Exit(2, `Project URL has no issue=<owner>|<repo>|<number> parameter; pass the issue number and use --project\n${usage}`);
    }
    return { number: Number(parts[2]), repo: `${parts[0]}/${parts[1]}`, project: parseProject(value, usage) };
  }
  throw new Exit(2, `cannot read an issue from ${value}\n${usage}`);
}

// Splits argv into positionals and the named value options (--name value or --name=value).
function parseOptions(argv, names, usage) {
  const positional = [];
  const options = Object.fromEntries(names.map(n => [n, null]));
  for (let i = 0; i < argv.length; i++) {
    const [arg, inline] = argv[i].startsWith('--') ? argv[i].split(/=(.*)/s) : [argv[i]];
    if (!arg.startsWith('--')) { positional.push(arg); continue; }
    const name = arg.slice(2);
    if (!names.includes(name)) throw new Exit(2, `unknown option ${arg}\n${usage}`);
    const value = inline ?? argv[++i];
    if (value === undefined || value === '') throw new Exit(2, `${arg} needs a value\n${usage}`);
    options[name] = value;
  }
  if (options.repo && !REPO.test(options.repo)) throw new Exit(2, `--repo must be owner/name\n${usage}`);
  return { positional, options };
}

function checkRepoConflict(issueRepo, flagRepo, usage) {
  if (issueRepo && flagRepo && issueRepo.toLowerCase() !== flagRepo.toLowerCase()) {
    throw new Exit(2, `--repo ${flagRepo} conflicts with the URL's ${issueRepo}\n${usage}`);
  }
}

function currentRepo() {
  const repo = ghJson('find the repository of this folder (or pass --repo)', ['repo', 'view', '--json', 'nameWithOwner']).nameWithOwner;
  if (!REPO.test(repo ?? '')) throw new Exit(2, 'this folder is not a GitHub repository; pass --repo owner/name');
  return repo;
}

function readConfig(file) {
  let text;
  try {
    text = fs.readFileSync(file, 'utf8');
  } catch (error) {
    if (error.code === 'ENOENT') return {};
    throw new Exit(2, `cannot read ${file}: ${error.message}`);
  }
  try {
    return JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch (error) {
    throw new Exit(2, `${file} is not valid JSON: ${error.message}`);
  }
}

// Personal settings win over the repository's, field by field. The repository file only counts when
// this folder is a checkout of the repository the issue belongs to.
function loadConfig(repo) {
  const personal = readConfig(path.join(os.homedir(), '.config', 'issue-tracker', ...repo.split('/')) + '.json');
  const git = spawnSync('git', ['rev-parse', '--show-toplevel'], { encoding: 'utf8', windowsHide: true });
  const file = git.status === 0 ? path.join(git.stdout.trim(), '.github', 'issue-tracker.json') : null;
  const shared = file && fs.existsSync(file) && currentRepo().toLowerCase() === repo.toLowerCase() ? readConfig(file) : {};
  return { ...shared, ...personal, statuses: { ...shared.statuses, ...personal.statuses } };
}

function runMain(main) {
  try {
    const { code, out, note } = main(process.argv.slice(2));
    if (out) process.stdout.write(`${out}\n`);
    if (note) process.stderr.write(`${note}\n`);
    process.exitCode = code;
  } catch (error) {
    if (!(error instanceof Exit)) throw error;
    process.stderr.write(`${error.message}\n`);
    process.exitCode = error.code;
  }
}

module.exports = { Exit, gh, ghJson, parseIssue, parseProject, parseOptions, checkRepoConflict, currentRepo, loadConfig, runMain };
