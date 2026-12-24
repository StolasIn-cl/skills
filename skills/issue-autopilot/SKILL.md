---
name: issue-autopilot
description: Use when a user wants unattended execution of a GitHub Project's Reviewed issues or selected issues, with an implementer and an independent reviewer per issue who also audits the decision log, or wants to review the resulting decisions, important ones first. Pairs with github-issue-tracker.
---

# Issue Autopilot

讓使用者離線期間，每票由一位獨立實作 subagent 與一位獨立 review subagent 完成工作，將決策留在 GitHub，事後逐項與使用者 review。此 skill 負責編排與自主決策契約；`github-issue-tracker` 負責票面、發布、驗證、Project 與結案規則。

## 模式與依賴

- **Run**：使用者要求執行 Project 的 Reviewed 票，或明確指定票號／URL 執行。讀 [references/run.md](references/run.md)。
- **Decision Review**：使用者要 review 本 skill 產生的決策彙整票。讀 [references/decision-review.md](references/decision-review.md)。這是事後決策審閱，不是再次執行原票。
- 單純查看票或討論自動化構想，不構成 Run 授權。

兩種模式都先讀已安裝的 `github-issue-tracker/SKILL.md`、`references/lifecycle.md` 與 `references/issue-format.md`，並套用該 repo 的設定檔。票面格式、狀態、發布與讀回都以它為準。找不到時停止遠端寫入並指出缺少的依賴。

## 共用契約

1. **啟動即是該次範圍的授權。** 明確要求 Run 已授權所選票的實作、必要驗證、範圍內自主決策、票面與 Project 更新、重要決策追蹤票、驗收交接、實作交付後 Open + Handled、符合 tracker 完成條件才 Closed/completed + Done，以及最後一張 Open + Handled 決策彙整票。重用授權，不逐票或逐決策重問。skill 的存在或單純 Reviewed 狀態本身都不是執行授權。
2. **自主決策與事後確認分開。** 執行者選擇符合既有契約、影響較小且可逆的方案，標示「agent 自主決策，待事後 review」與重要程度，不寫成使用者已同意。每個決策都要留下紀錄，由獨立 reviewer 對照 diff 核對有沒有漏記。範圍外工作、不可逆操作與權限不足保留真正停點；只阻擋受影響票，其他可執行票繼續。
3. **GitHub issue 是交接契約。** 現行做法與驗收結果更新在原票正文，決策紀錄、每輪 review 與證據寫成留言；subagent 最終回覆不能代替票面。保留舊票結構，只有使用者要求才重排。寫入後用 tracker 的腳本讀回，不需要開網頁檢查。
4. **完成是可驗證的事實。** 必要實作、必要驗證、約定交付及獨立 review 全部完成才關票。每票最多三輪「review → 原實作者修正 → reviewer 核對」；仍未通過，由原實作者在原 issue 留下風險 comment 並保持未結案，詳見 Run reference。整體人工驗收可交給驗收票；失敗測試、未完成實作、欠缺必要驗證或未解決 review 問題不能靠移到別票冒充完成。狀態寫入後讀回。
5. **狀態沿用 tracker。** 使用 `Todo / Reviewing / Reviewed / Handling / Handled / Done / Canceled`，不另增設狀態或改 triage 值。實作已交付、只剩開發者 review、自主決策確認、人工驗收或環境受限的必要驗證，保持 Open + Handled，列明缺口、接手者與重跑方式。未完成實作、已知正確性測試失敗或待修正 review 問題保持 Handling。獨立 review 通過與另開追蹤／驗收票都不代替人類確認。Project 選項與所需狀態不符時，依 tracker 的「狀態選項不符」先呈現差異與具體設定修改，詢問由使用者修改或授權 agent 代改；已有相同 Project／修改授權則直接沿用。未獲授權或尚未成功前保留實際遠端狀態，不改用 Reviewing/HITL。離線新發現的差異記錄待使用者返回，繼續不受影響工作。
6. **權限分開。** 票務紀錄只在 GitHub，不需要 commit；產品 commit/push、PR、merge、部署沿用使用者與 repo 的既有授權。Run 不自行擴張這些權限。

與 tracker 合用時，這次明確的 Run 委派就是執行確認，並將票內決策與追蹤票內容交由執行者決定，不用逐項等待人類確認。這只適用本批授權範圍；tracker 的讀回與完成證據規則仍完整適用。獨立程式 review 與事後使用者決策 review 是兩道不同流程，兩者都不能冒充使用者的事前 Reviewed 批准。

## 主 session 的邊界

Run 時主 session 只讀取範圍、排程、派工、傳訊與維護執行索引；產品調查、方案、實作、測試、票面寫入與結案由各票實作者負責，獨立 review 由各票 reviewer 負責，修正始終交回原實作者。最後彙整票由另外委派的彙整者建立。主 session 不接手失敗票的產品工作，也不自行裁定 review 通過。

**等待採事件驅動：派工後只等待執行者主動回報。** 不定時 polling、不反覆呼叫 `list_agents`、`read_thread` 或查日誌，也不建立查狀態的 sleep/timer 迴圈。使用通知／事件等待；只有收到回報、工具明確失敗事件、使用者要求查詢，或中斷後恢復時，才做必要的單次查核。等待工具 timeout 不是執行者失敗，也不是查狀態或重派的理由。沒有事件等待能力時使用平台正常交還控制權的方式並明示等回報，不以輪詢模擬事件。

Decision Review 時主 session 可以直接逐項討論並維護審閱紀錄，不開始產品實作。

## 使用例

```text
使用 $issue-autopilot 跑 Project <URL> 目前的 Reviewed 票。
每票的實作者與 reviewer 使用與你相同模型；我離線時由實作者決定。

使用 $issue-autopilot 執行 #123、#128，即使它們是 Todo 或 Reviewing。
執行者用 <模型／agent 類型>，最多同時兩張票；整體驗收交給 #150。

使用 $issue-autopilot review #160 的自主決策，先談重要的。
```
