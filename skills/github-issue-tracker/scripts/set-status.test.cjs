'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const script = path.join(__dirname, 'set-status.cjs');

// Fake gh: answers `gh api graphql --input -` from a scenario file and logs every request.
const fakeGh = `'use strict';
const fs = require('node:fs');
const scenario = JSON.parse(fs.readFileSync(process.env.FAKE_GH_SCENARIO, 'utf8'));
if (process.argv[2] === 'repo') {
  if (!scenario.repo) { process.stderr.write('not a git repository'); process.exit(1); }
  process.stdout.write(JSON.stringify({ nameWithOwner: scenario.repo })); process.exit(0);
}
const body = JSON.parse(fs.readFileSync(0, 'utf8'));
const log = process.env.FAKE_GH_LOG;
const calls = fs.existsSync(log) ? JSON.parse(fs.readFileSync(log, 'utf8')) : [];
calls.push({ args: process.argv.slice(2), body });
fs.writeFileSync(log, JSON.stringify(calls));
const out = value => { process.stdout.write(JSON.stringify({ data: value })); process.exit(0); };
if (body.query.includes('mutation')) {
  if (scenario.failWrite) { process.stderr.write('HTTP 403: write denied'); process.exit(1); }
  out({ updateProjectV2ItemFieldValue: { projectV2Item: { id: body.variables.item } } });
}
if (body.query.includes('node(id')) {
  if (scenario.failReadback) { process.stderr.write('HTTP 502'); process.exit(1); }
  const written = calls.find(c => c.body.query.includes('mutation'));
  const item = scenario.items.find(i => i.id === body.variables.item);
  const option = item.project.field.options.find(o => o.id === written.body.variables.option);
  const name = scenario.readbackStatus ?? option.name;
  out({ node: { fieldValueByName: name ? { name } : null } });
}
if (scenario.failQuery) { process.stderr.write('gh: not logged in'); process.exit(4); }
out({ repository: { issue: { projectItems: { nodes: scenario.items, pageInfo: { hasNextPage: !!scenario.hasNextPage } } } } });
`;

const OPTIONS_NEW = ['Todo', 'Reviewing', 'Reviewed', 'Handling', 'Done', 'Canceled', 'Handled'];
const OPTIONS_OLD = ['Todo', 'Reviewing', 'Handling', 'Done', 'Canceled'];

function item(number, title, current, names, owner = 'octo-org') {
  return {
    id: `ITEM_${number}`,
    project: {
      id: `PROJ_${number}`,
      number,
      title,
      url: `https://github.com/orgs/${owner}/projects/${number}`,
      owner: { login: owner },
      field: { id: `FIELD_${number}`, options: names.map((name, i) => ({ id: `opt_${number}_${i}`, name })) },
    },
    fieldValueByName: current ? { name: current } : null,
  };
}

function today() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function run(t, scenario, args, { personal, shared } = {}) {
  scenario = { repo: 'octo-org/demo-app', ...scenario };
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'set-status-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const gh = path.join(root, 'fake-gh.cjs');
  const log = path.join(root, 'calls.json');
  fs.writeFileSync(gh, fakeGh);
  fs.writeFileSync(path.join(root, 'scenario.json'), JSON.stringify(scenario));
  const home = path.join(root, 'home');
  const work = path.join(root, 'work');
  fs.mkdirSync(path.join(home, '.config', 'issue-tracker', 'octo-org'), { recursive: true });
  fs.mkdirSync(path.join(work, '.github'), { recursive: true });
  spawnSync('git', ['init', '-q'], { cwd: work });
  if (personal) fs.writeFileSync(path.join(home, '.config', 'issue-tracker', 'octo-org', 'demo-app.json'), JSON.stringify(personal));
  if (shared) fs.writeFileSync(path.join(work, '.github', 'issue-tracker.json'), JSON.stringify(shared));
  const result = spawnSync(process.execPath, [script, ...args], {
    encoding: 'utf8',
    cwd: work,
    env: { ...process.env, HOME: home, USERPROFILE: home, ISSUE_TRACKER_GH: gh, FAKE_GH_SCENARIO: path.join(root, 'scenario.json'), FAKE_GH_LOG: log },
  });
  const calls = fs.existsSync(log) ? JSON.parse(fs.readFileSync(log, 'utf8')) : [];
  const writes = calls.filter(c => c.body.query.includes('mutation'));
  return { code: result.status, stdout: result.stdout, stderr: result.stderr, calls, writes };
}

test('V1 writes the option, reads it back, and prints the readback line', t => {
  const r = run(t, { items: [item(82, 'Skills', 'Reviewed', OPTIONS_NEW)] }, ['4896', 'Handling']);
  assert.equal(r.code, 0, r.stderr);
  assert.equal(r.writes.length, 1);
  assert.deepEqual(r.writes[0].body.variables, { project: 'PROJ_82', item: 'ITEM_82', field: 'FIELD_82', option: 'opt_82_3' });
  assert.equal(r.stdout.trim(), `Project: [Skills #82](https://github.com/orgs/octo-org/projects/82) — Handling（${today()} 已從 GitHub 讀回）`);
  const query = r.calls[0].body;
  assert.deepEqual(query.variables, { owner: 'octo-org', name: 'demo-app', number: 4896 });
  assert.deepEqual(r.calls[0].args, ['api', 'graphql', '--input', '-']);
});

test('V1 honors --repo', t => {
  const r = run(t, { items: [item(82, 'P', 'Todo', OPTIONS_NEW)] }, ['12', 'Done', '--repo', 'octo/demo']);
  assert.equal(r.code, 0, r.stderr);
  assert.deepEqual(r.calls[0].body.variables, { owner: 'octo', name: 'demo', number: 12 });
});

test('V2 missing option: exit 3, no write, prints the actual status', t => {
  const r = run(t, { items: [item(61, 'Board A', 'Reviewing', OPTIONS_OLD)] }, ['100', 'Reviewed']);
  assert.equal(r.code, 3);
  assert.equal(r.writes.length, 0);
  assert.equal(r.stdout.trim(), `Project: [Board A #61](https://github.com/orgs/octo-org/projects/61) — Reviewing（${today()} 已從 GitHub 讀回；此 Project 沒有 Reviewed 選項，狀態維持不變）`);
});

test('V2 missing option on an item with no status yet', t => {
  const r = run(t, { items: [item(61, 'P', null, OPTIONS_OLD)] }, ['100', 'Reviewed']);
  assert.equal(r.code, 3);
  assert.equal(r.writes.length, 0);
  assert.match(r.stdout, /— No Status（/);
});

test('V3 several Projects without --project: exit 2 and lists them; with --project: exit 0', t => {
  const scenario = { items: [item(61, 'Iris', 'Todo', OPTIONS_NEW), item(82, 'Skills', 'Todo', OPTIONS_NEW)] };
  const first = run(t, scenario, ['100', 'Done']);
  assert.equal(first.code, 2);
  assert.equal(first.writes.length, 0);
  assert.match(first.stderr, /#61 Iris/);
  assert.match(first.stderr, /#82 Skills/);
  assert.match(first.stderr, /--project/);
  const second = run(t, scenario, ['100', 'Done', '--project', '82']);
  assert.equal(second.code, 0, second.stderr);
  assert.equal(second.writes.length, 1);
  assert.equal(second.writes[0].body.variables.project, 'PROJ_82');
});

test('V3 issue in no Project, or --project not among its Projects: exit 2, no write', t => {
  const none = run(t, { items: [] }, ['100', 'Done']);
  assert.equal(none.code, 2);
  assert.match(none.stderr, /not in any Project/);
  const wrong = run(t, { items: [item(82, 'Skills', 'Todo', OPTIONS_NEW)] }, ['100', 'Done', '--project', '7']);
  assert.equal(wrong.code, 2);
  assert.equal(wrong.writes.length, 0);
  assert.match(wrong.stderr, /#82 Skills/);
});

test('usage errors exit 2 without calling gh', t => {
  for (const args of [[], ['abc', 'Done'], ['12'], ['12', 'Done', '--project'], ['12', 'Done', '--repo', 'bad'], ['12', 'Done', '--bogus', 'x']]) {
    const r = run(t, { items: [] }, args);
    assert.equal(r.code, 2, `args ${JSON.stringify(args)}`);
    assert.equal(r.calls.length, 0);
    assert.match(r.stderr, /usage/i);
  }
});

test('V4 gh query failure: exit 1, names the step, no write', t => {
  const r = run(t, { failQuery: true, items: [] }, ['100', 'Done']);
  assert.equal(r.code, 1);
  assert.equal(r.writes.length, 0);
  assert.match(r.stderr, /read Project items/);
  assert.match(r.stderr, /not logged in/);
});

test('V4 write failure: exit 1, one write attempt only', t => {
  const r = run(t, { failWrite: true, items: [item(82, 'P', 'Todo', OPTIONS_NEW)] }, ['100', 'Done']);
  assert.equal(r.code, 1);
  assert.equal(r.writes.length, 1);
  assert.match(r.stderr, /write Status/);
  assert.match(r.stderr, /reread before retrying/i);
});

test('V4 readback failure after write: exit 1', t => {
  const r = run(t, { failReadback: true, items: [item(82, 'P', 'Todo', OPTIONS_NEW)] }, ['100', 'Done']);
  assert.equal(r.code, 1);
  assert.equal(r.writes.length, 1);
  assert.match(r.stderr, /read back/);
});

test('V4 readback differs from the write: exit 1 with the actual value, no retry', t => {
  const r = run(t, { readbackStatus: 'Todo', items: [item(82, 'P', 'Todo', OPTIONS_NEW)] }, ['100', 'Done']);
  assert.equal(r.code, 1);
  assert.equal(r.writes.length, 1);
  assert.match(r.stderr, /Todo/);
  assert.equal(r.stdout, '');
});

test('V4b already at the target: exit 0, no write', t => {
  const r = run(t, { items: [item(82, 'Skills', 'Handling', OPTIONS_NEW)] }, ['4896', 'Handling']);
  assert.equal(r.code, 0, r.stderr);
  assert.equal(r.writes.length, 0);
  assert.equal(r.stdout.trim(), `Project: [Skills #82](https://github.com/orgs/octo-org/projects/82) — Handling（${today()} 已從 GitHub 讀回）`);
});

const BOARD_URL = 'https://github.com/orgs/octo-org/projects/64?pane=issue&itemId=292972930&issue=octo-org%7Cdemo-app%7C4949';
const TWO = () => ({ items: [item(64, 'Board', 'Todo', OPTIONS_NEW), item(82, 'Skills', 'Todo', OPTIONS_NEW)] });

test('truncated Project list: exit 1, no write, asks for a manual change', t => {
  const r = run(t, { hasNextPage: true, items: [item(82, 'Skills', 'Todo', OPTIONS_NEW)] }, ['100', 'Done']);
  assert.equal(r.code, 1);
  assert.equal(r.writes.length, 0);
  assert.match(r.stderr, /more than 100 Projects/);
  assert.match(r.stderr, /by hand/);
  assert.match(r.calls[0].body.query, /projectItems\(first: 100/);
});

test('board URL with issue= gives repo, issue, and Project', t => {
  const r = run(t, TWO(), [BOARD_URL, 'Handling']);
  assert.equal(r.code, 0, r.stderr);
  assert.deepEqual(r.calls[0].body.variables, { owner: 'octo-org', name: 'demo-app', number: 4949 });
  assert.equal(r.writes.length, 1);
  assert.equal(r.writes[0].body.variables.project, 'PROJ_64');
});

test('--project accepts a Project URL, with or without query string', t => {
  for (const url of [BOARD_URL, 'https://github.com/orgs/octo-org/projects/64', 'https://github.com/orgs/octo-org/projects/64/views/2']) {
    const r = run(t, TWO(), ['4949', 'Done', '--project', url]);
    assert.equal(r.code, 0, `${url}: ${r.stderr}`);
    assert.equal(r.writes[0].body.variables.project, 'PROJ_64');
  }
});

test('Project URL owner must match the Project owner', t => {
  const r = run(t, { items: [item(64, 'Other', 'Todo', OPTIONS_NEW, 'someone')] }, ['4949', 'Done', '--project', 'https://github.com/orgs/octo-org/projects/64']);
  assert.equal(r.code, 2);
  assert.equal(r.writes.length, 0);
  assert.match(r.stderr, /octo-org#64/);
});

test('user-owned Project URL is accepted', t => {
  const r = run(t, { items: [item(3, 'Mine', 'Todo', OPTIONS_NEW, 'octo')] }, ['5', 'Done', '--project', 'https://github.com/users/octo/projects/3']);
  assert.equal(r.code, 0, r.stderr);
  assert.equal(r.writes.length, 1);
});

test('issue URL gives repo and issue number', t => {
  const r = run(t, { items: [item(82, 'Skills', 'Todo', OPTIONS_NEW)] }, ['https://github.com/octo/demo/issues/12#issuecomment-1', 'Done']);
  assert.equal(r.code, 0, r.stderr);
  assert.deepEqual(r.calls[0].body.variables, { owner: 'octo', name: 'demo', number: 12 });
});

test('conflicting or incomplete URLs are usage errors without calling gh', t => {
  const cases = [
    ['https://github.com/orgs/octo-org/projects/64', 'Done'],
    [BOARD_URL, 'Done', '--project', '82'],
    ['https://github.com/octo/demo/issues/12', 'Done', '--repo', 'octo-org/demo-app'],
    ['12', 'Done', '--project', 'https://github.com/octo-org/demo-app/issues/12'],
    ['https://example.com/octo/demo/issues/12', 'Done'],
  ];
  for (const args of cases) {
    const r = run(t, TWO(), args);
    assert.equal(r.code, 2, `args ${JSON.stringify(args)}`);
    assert.equal(r.calls.length, 0, `args ${JSON.stringify(args)}`);
  }
});

test('matching --project alongside a board URL is accepted', t => {
  const r = run(t, TWO(), [BOARD_URL, 'Done', '--project', '64']);
  assert.equal(r.code, 0, r.stderr);
  assert.equal(r.writes[0].body.variables.project, 'PROJ_64');
});

test('missing option lists the Project options on stderr so typos show', t => {
  const r = run(t, { items: [item(82, 'Skills', 'Todo', OPTIONS_NEW)] }, ['100', 'handling']);
  assert.equal(r.code, 3);
  assert.equal(r.writes.length, 0);
  assert.match(r.stderr, /Todo, Reviewing, Reviewed, Handling, Done, Canceled/);
});

test('accepts #<number> and --name=value forms', t => {
  const r = run(t, TWO(), ['#4949', 'Done', '--project=64', '--repo=octo/demo']);
  assert.equal(r.code, 0, r.stderr);
  assert.deepEqual(r.calls[0].body.variables, { owner: 'octo', name: 'demo', number: 4949 });
  assert.equal(r.writes[0].body.variables.project, 'PROJ_64');
});


test('Handled handoff writes its exact option and reads back the delivered state', t => {
  const r = run(t, { items: [item(82, 'Skills', 'Handling', OPTIONS_NEW)] }, ['100', 'Handled']);
  assert.equal(r.code, 0, r.stderr);
  assert.equal(r.writes.length, 1);
  assert.equal(r.writes[0].body.variables.option, 'opt_82_6');
  assert.match(r.stdout, /— Handled（/);
  assert.equal(r.calls.filter(c => c.body.query.includes('node(id')).length, 1);
});

test('missing Handled never substitutes Reviewing or HITL', t => {
  const r = run(t, { items: [item(82, 'Skills', 'Handling', [...OPTIONS_OLD, 'HITL'])] }, ['100', 'Handled']);
  assert.equal(r.code, 3);
  assert.equal(r.writes.length, 0);
  assert.match(r.stdout, /— Handling（/);
  assert.match(r.stderr, /Handled/);
});

test('Handled is idempotent and can return to Handling for fixes', t => {
  const same = run(t, { items: [item(82, 'Skills', 'Handled', OPTIONS_NEW)] }, ['100', 'Handled']);
  assert.equal(same.code, 0, same.stderr);
  assert.equal(same.writes.length, 0);
  const fixes = run(t, { items: [item(82, 'Skills', 'Handled', OPTIONS_NEW)] }, ['100', 'Handling']);
  assert.equal(fixes.code, 0, fixes.stderr);
  assert.equal(fixes.writes[0].body.variables.option, 'opt_82_3');
});

test('legacy In Progress is observed without treating it as Handling', t => {
  const legacyOptions = ['Todo', 'Reviewing', 'Reviewed', 'In Progress', 'Handled', 'Done', 'Canceled'];
  const r = run(t, { items: [item(82, 'Skills', 'In Progress', legacyOptions)] }, ['100', 'Handling']);
  assert.equal(r.code, 3);
  assert.equal(r.writes.length, 0);
  assert.match(r.stdout, /— In Progress（/);
  assert.match(r.stderr, /Handling/);
});

test('outside a repository without --repo: fails without writing', t => {
  const r = run(t, { repo: null, items: [item(82, 'P', 'Todo', OPTIONS_NEW)] }, ['12', 'Done']);
  assert.equal(r.code, 1);
  assert.equal(r.calls.length, 0);
  assert.match(r.stderr, /--repo/);
});

test('statuses maps a standard name to the Project option; personal wins over shared', t => {
  const names = ['Todo', 'In Progress', 'Doing', 'Done'];
  const scenario = { items: [item(82, 'P', 'Todo', names)] };
  const shared = run(t, scenario, ['12', 'Handling'], { shared: { statuses: { Handling: 'In Progress' } } });
  assert.equal(shared.code, 0, shared.stderr);
  assert.equal(shared.writes[0].body.variables.option, 'opt_82_1');
  const both = run(t, scenario, ['12', 'Handling'], { shared: { statuses: { Handling: 'In Progress' } }, personal: { statuses: { Handling: 'Doing' } } });
  assert.equal(both.writes[0].body.variables.option, 'opt_82_2');
});

test('the shared config of this folder is ignored for an issue in another repository', t => {
  const r = run(t, { items: [item(82, 'P', 'Todo', ['Todo', 'Doing'])] }, ['https://github.com/octo/other/issues/3', 'Handling'], { shared: { statuses: { Handling: 'Doing' } } });
  assert.equal(r.code, 3);
  assert.equal(r.writes.length, 0);
});

test('the configured Project decides between several, unless the issue is not in it', t => {
  const url = n => ({ personal: { project: `https://github.com/orgs/octo-org/projects/${n}` } });
  const hit = run(t, TWO(), ['12', 'Done'], url(82));
  assert.equal(hit.code, 0, hit.stderr);
  assert.equal(hit.writes[0].body.variables.project, 'PROJ_82');
  const miss = run(t, TWO(), ['12', 'Done'], url(7));
  assert.equal(miss.code, 2);
  assert.equal(miss.writes.length, 0);
});
