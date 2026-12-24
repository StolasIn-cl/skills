#!/usr/bin/env node
'use strict';
// Checks that a drafted issue body has the structure of references/issue-format.md, whichever model wrote it.
// It cannot judge whether the content is right. Prints ERROR lines (fix them) and WARN lines (fix or justify).
// Exit: 0 no errors; 1 errors; 2 usage error.
const fs = require('node:fs');
const path = require('node:path');
const { Exit, parseOptions, runMain } = require('./lib.cjs');

const USAGE = 'usage: node check-body.cjs <body.md>';
const SECTIONS = ['為什麼要做', '範圍', '做法', '驗收', '待決定'];
const OPTIONAL = ['待決定'];
const COLUMNS = ['#', '情境與前置條件', '操作或指令', '預期結果', '執行者', '結果與證據'];
const CHANGE = ['位置', '現在', '改成'];
const QUESTION = ['取得證據的方式', '結果會導向'];
const AGENT_INFO = ['先讀', '限制', '驗證指令', '停下來問'];
const RESULT = /^(通過|失敗|部分通過|未執行)/;
const MAX_LENGTH = 4000; // issue-format.md suggests about 3,000; warn only well past it, so nobody trims substance to fit
const ORDERING = /競態|race condition|順序|對調|排隊|逾時/i;

const FIGURE = /!\[[^\]\n]*\]\(/;
const CODE = '\u0000code'; // withoutCode leaves this where a fence opened

const plain = s => s.replace(/[*`]/g, '').trim();
const cells = row => row.trim().replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map(c => c.trim());
const hasLabel = (lines, label) => lines.some(l => new RegExp(`^\\s*[-*]\\s+${label}\\s*[：:]`).test(l.replace(/\*\*/g, '')));

// Blanks fenced code so that headings, tables and placeholders inside samples do not count.
function withoutCode(lines) {
  let fence = null;
  return lines.map(line => {
    const mark = /^\s*(`{3,}|~{3,})(.*)$/.exec(line);
    if (!fence && mark) { fence = mark[1]; return CODE; }
    if (fence && mark && mark[1][0] === fence[0] && mark[1].length >= fence.length && !mark[2].trim()) { fence = null; return ''; }
    return fence ? '' : line;
  });
}

function split(lines, heading) {
  const parts = [{ title: null, lines: [] }];
  for (const line of lines) {
    const match = heading.exec(line);
    if (match) parts.push({ title: plain(match[1]), lines: [] });
    else parts.at(-1).lines.push(line);
  }
  return parts;
}

function checkApproach(lines, errors, warnings) {
  const parts = split(lines, /^###\s+(.+?)\s*$/).slice(1);
  const steps = parts.filter(p => /^\d+\./.test(p.title));
  if (!steps.length) errors.push('做法: needs at least one numbered subsection, "### 1. ..."');
  steps.forEach((step, i) => {
    if (!step.title.startsWith(`${i + 1}.`)) errors.push(`做法: "${step.title}" should be number ${i + 1}`);
    const labels = QUESTION.some(l => hasLabel(step.lines, l)) ? QUESTION : CHANGE;
    const missing = labels.filter(l => !hasLabel(step.lines, l));
    if (missing.length) errors.push(`做法 "${step.title}": missing "- ${missing.join('：", "- ')}："`);
    if (labels === CHANGE && !step.lines.some(l => l === CODE || FIGURE.test(l))) warnings.push(`做法 "${step.title}": neither a figure nor code; fine only for a change of wording or a value`);
  });
  for (const part of parts) {
    if (!steps.includes(part) && part.title !== '已定決策') errors.push(`做法: unexpected subsection "${part.title}"; only numbered ones and 已定決策`);
  }
  if (parts.some((p, i) => p.title === '已定決策' && i !== parts.length - 1)) errors.push('做法: 已定決策 must be the last subsection');
}

function checkAcceptance(lines, errors) {
  const rows = lines.filter(l => /^\s*\|/.test(l)).map(cells);
  if (!rows.length || rows[0].join('|') !== COLUMNS.join('|')) {
    errors.push(`驗收: the table header must be | ${COLUMNS.join(' | ')} |`);
    return;
  }
  const items = rows.slice(2);
  if (!items.length) errors.push('驗收: the table has no rows');
  items.forEach((row, i) => {
    const id = `V${i + 1}`;
    if (row.length !== COLUMNS.length) { errors.push(`驗收 ${id}: ${row.length} cells instead of ${COLUMNS.length} (write a literal | as \\|)`); return; }
    if (plain(row[0]) !== id) errors.push(`驗收 row ${i + 1}: number it ${id}, not "${row[0]}"`);
    row.forEach((cell, c) => { if (!cell) errors.push(`驗收 ${id}: "${COLUMNS[c]}" is empty`); });
    if (!['agent', '人工'].includes(plain(row[4]))) errors.push(`驗收 ${id}: 執行者 must be agent or 人工`);
    if (!RESULT.test(plain(row[5]))) errors.push(`驗收 ${id}: the result must start with 通過, 失敗, 部分通過 or 未執行`);
  });
}

function check(text) {
  const errors = [];
  const warnings = [];
  const raw = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  const lines = withoutCode(raw.split('\n'));
  const clean = lines.join('\n').replace(/`[^`\n]*`/g, code => code.replace(/</g, '\u2039')); // a tag inside inline code is text
  const main = clean.replace(/<details>[\s\S]*?<\/details>/g, '');
  const parts = split(main.split('\n'), /^##\s+(.+?)\s*$/);
  const titles = parts.slice(1).map(p => p.title);

  if (/^#\s/m.test(main)) errors.push('remove the "# " heading: GitHub already shows the issue title');
  for (const title of titles) if (!SECTIONS.includes(title)) errors.push(`unexpected section "## ${title}"; use only ${SECTIONS.join(', ')}`);
  for (const title of SECTIONS) if (!OPTIONAL.includes(title) && !titles.includes(title)) errors.push(`missing section "## ${title}"`);
  const known = titles.filter(t => SECTIONS.includes(t));
  if (new Set(known).size !== known.length) errors.push('a section appears twice');
  else if (known.join() !== SECTIONS.filter(t => known.includes(t)).join()) errors.push(`sections must be in this order: ${SECTIONS.join(', ')}`);

  const intro = parts[0].lines.filter(l => l.trim());
  const status = intro.findIndex(l => /^\*\*現況\*\*[：:]\s*\S/.test(l));
  if (status === -1) errors.push('missing the "**現況**：..." line before the first section');
  if (status === 0 || !intro.length) errors.push('start with the two-sentence summary, before 現況');

  const section = title => parts.find(p => p.title === title)?.lines;
  if (section('範圍')) for (const label of ['要做', '不做']) if (!hasLabel(section('範圍'), label)) errors.push(`範圍: missing "- ${label}："`);
  if (section('做法')) checkApproach(section('做法'), errors, warnings);
  if (section('驗收')) checkAcceptance(section('驗收'), errors);

  if ((clean.match(/<details>/g) ?? []).length !== (clean.match(/<\/details>/g) ?? []).length) errors.push('<details> is not closed');
  const agentInfo = [...clean.matchAll(/<details>\s*<summary>([\s\S]*?)<\/summary>([\s\S]*?)<\/details>/g)].filter(m => plain(m[1]) === '給 agent 的執行資訊');
  if (agentInfo.length !== 1) errors.push('needs exactly one <details><summary>給 agent 的執行資訊</summary> block');
  else for (const label of AGENT_INFO) if (!hasLabel(agentInfo[0][2].split('\n'), label)) errors.push(`給 agent 的執行資訊: missing "- ${label}："`);
  for (const m of clean.replace(/`[^`\n]*`/g, '').matchAll(/<[^<>\n]*[\u4e00-\u9fff][^<>\n]*>/g)) errors.push(`template placeholder left: ${m[0]}`);

  if (!lines.includes(CODE)) warnings.push('no code block; fine only when the change takes a line or two to describe');
  const figures = (main.match(/!\[[^\]\n]*\]\(/g) ?? []).length;
  if (!figures) warnings.push('no figure; fine only when no flow or component relationship changes');
  else if (figures === 1 && ORDERING.test(main)) warnings.push('mentions ordering, waiting or a race but has one figure; check the figure table in issue-format.md');
  const length = main.replaceAll(CODE, '').replace(/\]\([^)\n]*\)/g, ']').replace(/\s/g, '').length;
  if (length > MAX_LENGTH) warnings.push(`${length} characters outside code and <details>; remove repetition or split the issue, but keep approach, risks, acceptance and figures`);
  return { errors, warnings, length };
}

function main(argv) {
  const { positional } = parseOptions(argv, [], USAGE);
  if (positional.length !== 1) throw new Exit(2, USAGE);
  let text;
  try {
    text = fs.readFileSync(positional[0], 'utf8');
  } catch (error) {
    throw new Exit(2, `cannot read ${positional[0]}: ${error.message}`);
  }
  const { errors, warnings, length } = check(text);
  const report = [...errors.map(e => `ERROR ${e}`), ...warnings.map(w => `WARN  ${w}`)];
  report.push(`${path.basename(positional[0])}: ${errors.length} error(s), ${warnings.length} warning(s), ${length} characters`);
  return { code: errors.length ? 1 : 0, out: report.join('\n') };
}

module.exports = { check };
if (require.main === module) runMain(main);
