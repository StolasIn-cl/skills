---
name: github-issue-tracker
description: Use when the user wants to draft, publish, update, review, discuss, work on, accept, close, or supersede GitHub issues, or check the tickets in a GitHub Project (for example the Handled or Reviewed ones). Works in any GitHub repository, taken from the working folder. 開票、review 票、討論決議事項、更新票面、驗收、結案。
---

# GitHub Issue Tracker

**GitHub issue 是唯一來源。** 現在有效的約定寫在正文，過程與證據寫在留言，圖用附件上傳。討論期間的修改先放在本機草稿，談完再一次寫回；草稿放系統暫存目錄，不進 repo，也不為它 commit。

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
3. **查證做法。** 讀相關程式到能指出要改的檔案與 symbol。搜尋要包含隱藏資料夾（例如 `.github/`）。查不到的寫成待決定，不猜。
4. **寫草稿**到草稿資料夾（見「草稿與寫回」），依 `issue-format.md` 自我檢查內容，再執行 `node <skill>/scripts/check-body.cjs body.md` 檢查結構（`<skill>` 是本 skill 的資料夾）。`ERROR` 全部修到 0；`WARN` 修正，或在下一步說明為什麼保留。
5. **給使用者看**標題、目標 repo、Project、草稿與圖檔的路徑（不在對話重貼全文），並附上「改動 → 驗收列」的對應、「要畫哪些圖」每一列畫了或不需要的理由、你最沒把握的實作細節與驗收缺口，同一則訊息接著列出全部待決事項，並從第一個重要項目開始問。
6. **和 RD 談完待決事項**，依 `lifecycle.md` Review 的第 4–9 步，修改只寫進草稿。沒有待決事項就跳過，直接問第 7 步。
7. **主動問一次**：「要發布並設為 `Reviewed` 嗎？」同意就發布、讀回（見下節）、加入 Project、設 `Reviewed`。不放 Project 的票只問要不要發布。

RD 表示晚點再談，就問要不要先以 `Todo` 發布，未談的項目留在「待決定」。使用者一開始就說直接開，則先以 `Todo` 發布，再列出待決事項，問要不要現在談。

## 草稿與寫回

草稿資料夾是 `<系統暫存目錄>/issue-tracker/<owner>-<repo>-<票號>/`，新票的票號用簡短英文名稱代替。寫回並讀回通過後刪掉這個資料夾，所以資料夾還在就代表有沒寫回的草稿：先讀它，問使用者要接著改還是重來。

1. **開始時**存一份遠端原文，讀這份就好，再複製成 `body.md` 來改：`node <skill>/scripts/read-back.cjs <issue> --save base.md [--repo owner/name]`。留言與 Project 另外用 `gh issue view <n> --json comments,projectItems` 讀。新票沒有 `base.md`，第 4 步略過。
2. **討論中**只改 `body.md` 和本機的圖，每次只動相關段落，不重印整份正文。
3. **寫回只有一次**，時機如下：

| 模式 | 何時寫回正文 |
|---|---|
| 開票 | RD 同意發布時 |
| Review | 全部談完，RD 同意更新時 |
| 更新 | 使用者要求的修改全部改好時 |
| 執行 | 交付，或受阻要交給別人時 |

4. **寫回前**做兩項檢查，保住別人寫的內容：
   - **刪掉了什麼**（徵求同意之前做）：執行 `git diff --no-index base.md body.md`，逐行看 `-` 開頭的內容。每一行都要已改寫進新內容或移到別處；真的要拿掉的，列在徵求同意的訊息裡。別人的補充、註記與要求一律保留。
   - **遠端變了沒**：由 `update-body.cjs` 檢查，既有票的正文一律用它寫回，不直接用 `gh issue edit --body-file`。遠端有變時它不寫入（exit 4），並把最新版存成 `remote.md`：把對方的修改併進 `body.md`，改用 `--base remote.md` 重跑。對方的修改會影響範圍、做法或驗收，就先更新相關段落並再問一次使用者；否則寫回後在回報中說明。
5. **中途暫停**時，把沒談的項目寫進草稿的「待決定」，狀態設回 `Todo`，告訴使用者哪些已談定、草稿在哪。使用者沒表示過要不要更新票面，才建議先寫回已談定的部分，同意才寫。

狀態欄位不受這個限制，依 lifecycle 的時機立刻更新，讓別人看得到這張票正在討論。

```bash
gh issue create -R <owner/repo> --title "<標題>" --body-file body.md --attach "flow.svg#<替代文字>"
node <skill>/scripts/update-body.cjs <n> --base base.md --body-file body.md [--repo owner/name]
gh issue comment <n> -R <owner/repo> --body-file result.md
```

正文寫 `![替代文字](flow.svg)`，圖檔放在 `body.md` 旁邊。開新票時在那個資料夾執行，並用 `--attach` 列出每張圖；`update-body.cjs` 會自己上傳正文引用的本機圖。沒重畫的圖保留原網址。`--attach` 需 gh ≥ 2.99，只收圖片與影片；程式碼直接寫在正文，長 log 摘錄關鍵段落到留言。

`update-body.cjs` 寫入後會自己讀回；開新票則用 `read-back.cjs` 讀回。通過即完成，不需要開網頁檢查；留言以 gh 回傳的留言網址為準：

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
| 4 | 遠端正文已被別人改過，未寫入 | 合併 `remote.md` 後重跑（見上方第 4 步） |

`gh` 失敗但回傳了 issue URL 時，票可能已建立；先查再重試，避免重複開票。

## 授權

- 使用者要求開票、更新、review 或執行，即授權對應狀態；正文依「草稿與寫回」的時機寫回，開票與 Review 要先取得同意。
- 關票、撤銷、改 Project 設定、改指派，要使用者明確要求或已授權。
- Review 核准的是做法，不是開始實作；產品 commit、push、PR 依使用者與 repo 的規則。
- 公開 repo 的票任何人都看得到：發布前移除 token、帳號、客戶資料與內部網址，不確定就先問。

最後回報：改了什麼、issue 連結、讀回結果、還要使用者決定什麼。
