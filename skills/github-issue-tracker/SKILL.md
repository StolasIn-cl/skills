---
name: github-issue-tracker
description: Use when the user wants to draft, publish, update, review, discuss, work on, accept, close, or supersede GitHub issues, or check the tickets in a GitHub Project (for example the Handled or Reviewed ones). Works in any GitHub repository, taken from the working folder. 開票、review 票、討論決議事項、更新票面、驗收、結案。
---

# GitHub Issue Tracker

**GitHub issue 是唯一來源。** 現在有效的約定寫在正文，過程與證據寫在留言，圖用附件上傳。本機只有上傳前的暫存檔，放系統暫存目錄；票務紀錄不進 repo，也不為它 commit。

票有兩種讀者：RD 讀前半就能判斷做法對不對，agent 讀完就能動手並知道何時算完成。**做法的實作細節與驗收的完整性是票的核心**，時間優先花在這兩段。

## 開始：確認 repo 與設定

1. 使用者給了 issue／Project URL 就以 URL 的 repo 為準；否則在 working folder 執行 `gh repo view --json nameWithOwner,url`。沒有 URL、資料夾也不是 GitHub repo 時才問。
2. 讀設定檔（沒有就用預設值，不必建立）。同一欄位以個人設定優先：
   - 個人：`~/.config/issue-tracker/<owner>/<repo>.json`
   - 專案：`<repo 根目錄>/.github/issue-tracker.json`
3. 讀 repo 的 `AGENTS.md`／`CLAUDE.md`（根目錄，以及相關程式所在的子資料夾）。專案規則和本 skill 衝突時，專案規則優先。

| 設定欄位 | 用途 | 沒設定時 |
|---|---|---|
| `project` | 預設 Project 的 URL | 沿用同系列票的 Project；找不到就問，或只開一般 issue |
| `statuses` | 狀態對照，例如 `{"Handling": "In Progress"}` | 使用下方標準名稱 |
| `rules` | 專案額外規則（字串陣列），每次都要遵守 | 無 |

票面語言跟隨使用者，預設繁體中文。

## 模式

| 使用者要什麼 | 模式 | 讀 |
|---|---|---|
| 開新票 | 開票 | [references/issue-format.md](references/issue-format.md) |
| 更新或重整既有票面 | 更新 | [references/issue-format.md](references/issue-format.md) 的「更新既有票」；不走開票流程，不改狀態與 Project |
| review 票、討論待決事項 | Review | [references/lifecycle.md](references/lifecycle.md)；要改正文時加讀 issue-format |
| 執行某張票 | 執行 | [references/lifecycle.md](references/lifecycle.md) |
| 查 Handled 票、驗收、結案、撤銷 | 收尾 | [references/lifecycle.md](references/lifecycle.md) |

只是詢問票的內容或狀態時，讀票後直接回答，不改狀態。

標準狀態：`Todo` → `Reviewing` → `Reviewed` → `Handling` → `Handled` → `Done`，撤銷用 `Canceled`。

## 開票流程

1. **查重。** 用關鍵字搜尋 open 與 closed 票；已有同一件事就更新原票。
2. **定範圍。** 一張票是一個能獨立驗收的成果。拿掉某部分後成果就不完整，那部分留在同一張；能各自交付的才拆開。
3. **查證做法。** 讀相關程式到能指出要改的檔案與 symbol。查不到的寫成待決定，不猜。
4. **寫草稿**到暫存目錄，依 `issue-format.md` 自我檢查內容，再執行 `node <skill>/scripts/check-body.cjs body.md` 檢查結構（`<skill>` 是本 skill 的資料夾）。`ERROR` 全部修到 0；`WARN` 修正，或在下一步說明為什麼保留。
5. **給使用者看**標題、目標 repo、Project、正文與圖檔，並附上「改動 → 驗收列」的對應、「要畫哪些圖」每一列畫了或不需要的理由、你最沒把握的實作細節與驗收缺口，確認後發布。使用者已說直接開或直接發布，就不再問。
6. **發布並讀回**（見下節），加入 Project，狀態設 `Todo`。

## 寫入與讀回

每次改正文前先重讀遠端，以最新版為底修改，保留別人剛加的內容。

```bash
gh issue create -R <owner/repo> --title "<標題>" --body-file body.md --attach "flow.svg#<替代文字>"
gh issue edit <n> -R <owner/repo> --body-file body.md --attach "flow.svg#<替代文字>"
gh issue comment <n> -R <owner/repo> --body-file result.md
```

正文寫 `![替代文字](flow.svg)`，並在含圖檔的資料夾執行；gh 會把引用換成附件網址。更新既有票時，沒重畫的圖保留原網址，只附新圖。`--attach` 需 gh ≥ 2.99，只收圖片與影片；程式碼直接寫在正文，長 log 摘錄關鍵段落到留言。

改正文後用腳本讀回，通過即完成，不需要開網頁檢查；留言則以 gh 回傳的留言網址為準：

```bash
node <skill>/scripts/read-back.cjs <issue> --body-file body.md [--repo owner/name]
node <skill>/scripts/set-status.cjs <issue> <狀態> [--project <編號或 URL>] [--repo owner/name]
```

| Exit | 意思 | 怎麼做 |
|---|---|---|
| 0 | 寫入與讀回一致 | 繼續 |
| 1 | gh 失敗，或讀回內容不同 | 看輸出的差異；先重讀遠端再決定是否重送 |
| 2 | 參數不對，或找不到 issue／Project | 依輸出修正；同時在多個 Project 時加 `--project` |
| 3 | Project 沒有這個狀態選項，未寫入 | 依 lifecycle 的「狀態選項不符」處理 |

`gh` 失敗但回傳了 issue URL 時，票可能已建立；先查再重試，避免重複開票。

## 授權

- 使用者要求開票、更新或 review，即授權該票的正文、留言與對應狀態。
- 關票、撤銷、改 Project 設定、改指派，要使用者明確要求或已授權。
- Review 核准的是做法，不是開始實作；產品 commit、push、PR 依使用者與 repo 的規則。
- 公開 repo 的票任何人都看得到：發布前移除 token、帳號、客戶資料與內部網址，不確定就先問。

最後回報：改了什麼、issue 連結、讀回結果、還要使用者決定什麼。
