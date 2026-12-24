'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { check } = require('./check-body.cjs');

const GOOD = `匯出失敗時原檔會消失。完成後，失敗時原檔保持不變。

**現況**：尚未開始。

## 為什麼要做
操作 → 結果。

## 範圍
- 要做：保留原檔
- 不做：重試

## 做法
先寫暫存檔再取代。

![流程](flow.svg)

### 1. 失敗時保留原檔
- 位置：\`a.js\` 的 \`save\`
- 現在：直接覆寫
- 改成：先寫暫存檔

\`\`\`js
// 提案
# not a heading
\`\`\`

### 已定決策
| 決定 | 原因與放棄的方案 | 誰／何時 |
|---|---|---|
| 用暫存檔 | 簡單 | 使用者 |

## 驗收
| # | 情境與前置條件 | 操作或指令 | 預期結果 | 執行者 | 結果與證據 |
|---|---|---|---|---|---|
| V1 | 磁碟已滿 | \`a \\| b\` | 原檔不變 | agent | 未執行 |
| V2 | 實機 | 匯出 | 成功 | 人工 | 通過（第二次） |

<details><summary>給 agent 的執行資訊</summary>

- 先讀：a.js
- 限制：無
- 驗證指令：node --test
- 停下來問：格式要改時

</details>
`;
const errors = (from, to) => {
  assert.ok(GOOD.includes(from), from);
  return check(GOOD.replace(from, to)).errors.join('\n');
};

test('a complete body passes, with either line ending', () => {
  assert.deepEqual(check(GOOD).errors, []);
  assert.deepEqual(check(GOOD).warnings, []);
  assert.deepEqual(check(GOOD.replace(/\n/g, '\r\n')).errors, []);
});

test('sections: missing, renamed, reordered, extra title', () => {
  assert.match(errors('**現況**：尚未開始。', ''), /現況/);
  assert.match(errors('## 範圍', '## 目標'), /unexpected section "## 目標"[\s\S]*missing section "## 範圍"/);
  assert.match(errors('## 為什麼要做', '# 標題\n## 為什麼要做'), /issue title/);
  const moved = GOOD.replace('## 範圍\n- 要做：保留原檔\n- 不做：重試\n', '').replace('<details>', '## 範圍\n- 要做：保留原檔\n- 不做：重試\n\n<details>');
  assert.match(check(moved).errors.join('\n'), /in this order/);
});

test('approach: labels, numbering, and the investigation form', () => {
  assert.match(errors('- 現在：直接覆寫\n', ''), /missing "- 現在/);
  assert.match(errors('### 1.', '### 2.'), /should be number 1/);
  assert.match(errors('### 1. 失敗時保留原檔', '### 失敗時保留原檔'), /at least one numbered/);
  assert.equal(errors('- 位置：`a.js` 的 `save`\n- 現在：直接覆寫\n- 改成：先寫暫存檔', '- 取得證據的方式：量測\n- 結果會導向：改寫法'), '');
});

test('acceptance: header, ids, empty cells, who, result', () => {
  assert.match(errors('| 執行者 |', '| 誰 |'), /table header must be/);
  assert.match(errors('| V2 |', '| A2 |'), /number it V2/);
  assert.match(errors('| 原檔不變 |', '| |'), /"預期結果" is empty/);
  assert.match(errors('| 人工 |', '| QA |'), /must be agent or 人工/);
  assert.match(errors('通過（第二次）', 'OK'), /result must start/);
});

test('agent block, placeholders, and unclosed details', () => {
  assert.match(errors('- 停下來問：格式要改時\n', ''), /missing "- 停下來問/);
  assert.match(errors('操作 → 結果。', '<一個具體例子>'), /placeholder left/);
  assert.match(errors('</details>', ''), /not closed/);
  assert.equal(errors('原檔不變', '票末 `<details>` 的指令通過'), '');
});

test('no figure, no code, and length only warn', () => {
  const bare = check(GOOD.replace('![流程](flow.svg)\n', '').replace(/```js[\s\S]*?```\n/, ''));
  assert.deepEqual(bare.errors, []);
  assert.equal(bare.warnings.length, 3);
  assert.match(bare.warnings.join(), /neither a figure nor code/);
  assert.match(check(GOOD.replace('操作 → 結果。', '字'.repeat(4100))).warnings.join(), /characters/);
});

test('one figure for an ordering problem warns, two do not', () => {
  const ordering = GOOD.replace('先寫暫存檔再取代。', '這兩步的順序不能對調。');
  assert.match(check(ordering).warnings.join(), /one figure/);
  assert.deepEqual(check(ordering.replace('操作 → 結果。', '![時間軸](problem.svg)')).warnings, []);
});

test('the skeleton in issue-format.md has the structure this script expects', () => {
  const doc = fs.readFileSync(path.join(__dirname, '..', 'references', 'issue-format.md'), 'utf8');
  const skeleton = /````markdown\n([\s\S]*?)\n````/.exec(doc)[1];
  const left = check(skeleton).errors.filter(e => !/placeholder|驗收 V1/.test(e));
  assert.deepEqual(left, []);
});

test('command line exit codes', () => {
  const run = (...a) => spawnSync(process.execPath, [path.join(__dirname, 'check-body.cjs'), ...a], { encoding: 'utf8' }).status;
  assert.equal(run(), 2);
  assert.equal(run('no-such-file.md'), 2);
  assert.equal(run(path.join(__dirname, '..', 'SKILL.md')), 1);
});
