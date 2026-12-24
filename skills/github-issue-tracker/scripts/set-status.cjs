#!/usr/bin/env node
'use strict';
// Sets one issue's Project Status and reads it back; prints the dated readback line.
// Exit: 0 written or already there; 1 gh error, readback mismatch, or Project list truncated;
// 2 usage error or issue/Project not resolvable; 3 the Project has no such option (nothing written).
const { Exit, ghJson, parseIssue, parseProject, parseOptions, checkRepoConflict, currentRepo, loadConfig, runMain } = require('./lib.cjs');

const USAGE = [
  'usage: node set-status.cjs <issue> <status> [--project <project>] [--repo <owner/name>]',
  '  <issue>   issue number (12 or #12), issue URL, or Project board URL carrying issue=<owner>|<repo>|<number>',
  '  <status>  standard status name; the "statuses" setting maps it to the Project\'s own option name',
  '  <project> Project number or Project URL (orgs/<owner>/projects/<n> or users/<owner>/projects/<n>)',
].join('\n');
const PAGE_SIZE = 100;

const ITEMS_QUERY = `query($owner: String!, $name: String!, $number: Int!) {
  repository(owner: $owner, name: $name) {
    issue(number: $number) {
      projectItems(first: ${PAGE_SIZE}, includeArchived: false) {
        nodes {
          id
          project {
            id number title url
            owner { ... on Organization { login } ... on User { login } }
            field(name: "Status") { ... on ProjectV2SingleSelectField { id options { id name } } }
          }
          fieldValueByName(name: "Status") { ... on ProjectV2ItemFieldSingleSelectValue { name } }
        }
        pageInfo { hasNextPage }
      }
    }
  }
}`;

const WRITE_MUTATION = `mutation($project: ID!, $item: ID!, $field: ID!, $option: String!) {
  updateProjectV2ItemFieldValue(input: {projectId: $project, itemId: $item, fieldId: $field, value: {singleSelectOptionId: $option}}) {
    projectV2Item { id }
  }
}`;

const READBACK_QUERY = `query($item: ID!) {
  node(id: $item) {
    ... on ProjectV2Item { fieldValueByName(name: "Status") { ... on ProjectV2ItemFieldSingleSelectValue { name } } }
  }
}`;

function parseArgs(argv) {
  const { positional, options } = parseOptions(argv, ['project', 'repo'], USAGE);
  if (positional.length !== 2) throw new Exit(2, USAGE);
  const issue = parseIssue(positional[0], USAGE);
  const flag = options.project === null ? null : parseProject(options.project, USAGE);
  checkRepoConflict(issue.repo, options.repo, USAGE);
  if (issue.project && flag && !sameProject(issue.project, flag)) {
    throw new Exit(2, `--project ${options.project} conflicts with the URL's Project #${issue.project.number}\n${USAGE}`);
  }
  const project = issue.project && flag
    ? { number: issue.project.number, owner: issue.project.owner ?? flag.owner }
    : issue.project ?? flag;
  return { issue: issue.number, repo: issue.repo ?? options.repo, status: positional[1], project };
}

function sameProject(a, b) {
  return a.number === b.number && (!a.owner || !b.owner || a.owner.toLowerCase() === b.owner.toLowerCase());
}

function graphql(step, query, variables) {
  const parsed = ghJson(step, ['api', 'graphql', '--input', '-'], JSON.stringify({ query, variables }));
  if (parsed.errors?.length) throw new Exit(1, `${step} failed: ${parsed.errors.map(e => e.message).join('; ')}`);
  return parsed.data;
}

function today() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function readbackLine(project, status, note = '') {
  return `Project: [${project.title} #${project.number}](${project.url}) — ${status ?? 'No Status'}（${today()} 已從 GitHub 讀回${note}）`;
}

function ownerOf(project) {
  return project.owner?.login ?? null;
}

function describe(items) {
  return items.map(i => `  ${ownerOf(i.project) ?? ''}#${i.project.number} ${i.project.title} — ${i.fieldValueByName?.name ?? 'No Status'}`).join('\n');
}

function main(argv) {
  const args = parseArgs(argv);
  const repo = args.repo ?? currentRepo();
  const [owner, name] = repo.split('/');
  const config = loadConfig(repo);
  const status = config.statuses[args.status] ?? args.status;
  const data = graphql('read Project items', ITEMS_QUERY, { owner, name, number: args.issue });
  const issue = data?.repository?.issue;
  if (!issue) throw new Exit(2, `issue #${args.issue} not found in ${repo}`);
  if (issue.projectItems.pageInfo?.hasNextPage) {
    throw new Exit(1, `issue #${args.issue} is in more than ${PAGE_SIZE} Projects; the list is incomplete, so nothing was written. Set the status by hand in the Project.`);
  }
  const items = issue.projectItems.nodes.filter(i => i?.project);
  if (items.length === 0) throw new Exit(2, `issue #${args.issue} is not in any Project`);

  let target;
  if (args.project !== null) {
    const wanted = { number: args.project.number, owner: args.project.owner };
    target = items.find(i => sameProject(wanted, { number: i.project.number, owner: ownerOf(i.project) }));
    const label = `${wanted.owner ? wanted.owner : ''}#${wanted.number}`;
    if (!target) throw new Exit(2, `issue #${args.issue} is not in Project ${label}; its Projects:\n${describe(items)}`);
  } else if (items.length === 1) {
    target = items[0];
  } else {
    // Several Projects: the configured default decides, but only when the issue is actually in it.
    const preferred = config.project ? parseProject(String(config.project), USAGE) : null;
    target = preferred && items.find(i => sameProject(preferred, { number: i.project.number, owner: ownerOf(i.project) }));
    if (!target) throw new Exit(2, `issue #${args.issue} is in several Projects; rerun with --project <number>:\n${describe(items)}`);
  }

  const { project } = target;
  const current = target.fieldValueByName?.name ?? null;
  const option = project.field?.options?.find(o => o.name === status);
  if (!option) {
    const names = (project.field?.options ?? []).map(o => o.name).join(', ') || '(no Status field)';
    return {
      code: 3,
      out: readbackLine(project, current, `；此 Project 沒有 ${status} 選項，狀態維持不變`),
      note: `"${status}" is not an option of this Project. Its options: ${names}`,
    };
  }
  if (current === status) return { code: 0, out: readbackLine(project, current) };

  try {
    graphql('write Status', WRITE_MUTATION, { project: project.id, item: target.id, field: project.field.id, option: option.id });
  } catch (error) {
    throw new Exit(1, `${error.message}\nThe write may or may not have landed; reread before retrying.`);
  }
  const readback = graphql('read back Status', READBACK_QUERY, { item: target.id });
  const actual = readback?.node?.fieldValueByName?.name ?? null;
  if (actual !== status) {
    throw new Exit(1, `readback mismatch: wrote ${status}, GitHub shows ${actual ?? 'No Status'}\n${readbackLine(project, actual)}`);
  }
  return { code: 0, out: readbackLine(project, actual) };
}

if (require.main === module) runMain(main);
