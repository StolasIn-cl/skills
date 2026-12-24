# skills

日常使用的 agent skills，適用 Claude Code 與 Codex。

## 安裝

需要 [Git](https://git-scm.com)、[Node.js](https://nodejs.org) 18 以上；和 GitHub issue 有關的 skill 另外需要 [GitHub CLI](https://cli.github.com) 2.99 以上（`gh auth login`，要改 Project 狀態時再執行 `gh auth refresh -s project`）。

```
git clone https://github.com/StolasIn-cl/skills.git
cd skills
node install.mjs
```

安裝會把 `~/.claude/skills` 和 `~/.agents/skills` 連結到這個資料夾，所以 clone 之後不要搬動它；搬動後重跑一次 `node install.mjs` 即可。原本的同名 skill 會移到 `~/.skills-backup/`，不會刪除。

## 更新

```
node install.mjs --update
```

會執行 `git pull`，連結新增的 skill，並移除已下架的連結。更新後開新的 session 生效。

其他選項：`--dry-run` 只列出會做什麼，`--uninstall` 移除連結。

## Skills

| Skill | 用途 |
|---|---|
| [wayfinder](skills/wayfinder/SKILL.md) | 把大型工作拆成決策票，逐張談定後交接成實作票。只在手動呼叫時啟動 |
| [github-issue-tracker](skills/github-issue-tracker/SKILL.md) | 在目前的 repo 開票、review、追蹤執行、驗收與結案 |
| [issue-autopilot](skills/issue-autopilot/SKILL.md) | 離線期間執行多張票，每票有獨立 reviewer 並核對決策紀錄；事後先談重要決策 |
| [architecture-report](skills/architecture-report/SKILL.md) | 產生讓其他 RD 快速看懂的 HTML 報告：架構、crash、交接、分析 |
| [paper-introduction](skills/paper-introduction/SKILL.md) | 把論文寫成繁體中文 HTML 導讀 |
| [generate-learning-note](skills/generate-learning-note/SKILL.md) | 把技術材料整理成中文學習筆記 |

大型工作的順序：`wayfinder` 談定決策 → `github-issue-tracker` 開票與 review → `issue-autopilot` 執行 → `issue-autopilot` review 決策。

## 專案設定（選用）

`github-issue-tracker` 不設定也能用。需要固定 Project 或狀態名稱不同時，放一份 JSON 到 `~/.config/issue-tracker/<owner>/<repo>.json`（只給自己）或專案的 `.github/issue-tracker.json`（團隊共用）：

```json
{
  "project": "https://github.com/orgs/<owner>/projects/<number>",
  "statuses": { "Handling": "In Progress" },
  "rules": ["標題加上子系統前綴，例如 [CI]"]
}
```

## 開發

改 `skills/` 內的檔案會直接生效。測試：

```
node --test tests/install.test.mjs skills/github-issue-tracker/scripts/set-status.test.cjs skills/github-issue-tracker/scripts/read-back.test.cjs skills/github-issue-tracker/scripts/check-body.test.cjs skills/github-issue-tracker/scripts/update-body.test.cjs
```

## 第三方內容

`wayfinder` 修改自 [mattpocock/skills](https://github.com/mattpocock/skills)（MIT，見 [LICENSE](skills/wayfinder/LICENSE)）。
