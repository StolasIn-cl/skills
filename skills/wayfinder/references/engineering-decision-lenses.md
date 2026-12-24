# Engineering decision lenses

Read this reference while resolving an engineering ticket when the decision has multiple viable architecture or behavior options, or when it involves persistence, concurrency, external dependencies, performance, memory, UX, reliability, security, testability, I/O, state changes, or asynchronous work.

This is a working guide for the discussion and resolution comment. Use the parts this decision needs and drop the rest; a small decision does not fill the whole template. Keep the ticket body as a single `## Question`; do not paste the answer into the body.

## Required decision shape

Explain the decision in plain Traditional Chinese and use this order:

1. **問題** — what must be decided and why it matters now.
2. **可行方案** — present 2–3 realistic options. For each, explain how it works, implementation complexity, benefits, costs, and when it fits.
3. **相關取捨** — compare only relevant dimensions: maintainability, latency or throughput, memory or storage, infrastructure cost, UX and accessibility, reliability, security, observability, and testability.
4. **建議** — choose one option and explain why it fits the current scope and evidence. Do not hide the main cost.
5. **假設與證據** — separate confirmed facts, assumptions, and unknowns. Turn an important unknown into a research, prototype, grilling, or task ticket when it blocks a safe decision.
6. **重新檢討條件** — state the measurable signal or requirement that would justify changing the decision later.

When there is no meaningful alternative, state that briefly and give the reason. Do not create artificial choices just to fill the template.

## Error-handling pass

Run this pass when the design can fail because of input, state, timing, I/O, a dependency, resource limits, permissions, or a process restart. Cover the relevant rows rather than inventing irrelevant edge cases:

| 面向 | 要回答的問題 |
|---|---|
| Failure scenarios | 什麼可能失敗？例如 timeout、權限不足、資料不存在、重複提交、磁碟已滿、程序中斷。 |
| Detection | 系統如何知道失敗？哪些錯誤可以區分？ |
| Recovery | 哪些錯誤可 retry？是否需要 timeout、backoff、fallback 或人工介入？ |
| Safety | 重試會不會造成重複寫入、部分資料或不一致？是否需要 idempotency 或 transaction？ |
| User result | 使用者看到什麼狀態與訊息？不要暴露 stack trace、token 或敏感 URL。 |
| Observability | 需要哪些 structured logs、metrics、traces 或告警？避免記錄 secrets。 |
| Verification | 如何用測試覆蓋成功、可恢復失敗、不可恢復失敗與中斷後恢復？ |

Use a clear policy instead of saying only “handle errors gracefully”:

- Transient network failures may retry with a bounded attempt count, backoff, and overall deadline.
- Validation, permission, not-found, unsupported-format, and disk-space failures normally need a clear result rather than blind retry.
- Any operation that can be repeated must define its idempotency key or duplicate-prevention rule.
- A pre-check does not remove the need to handle failure during the actual write or external call.
- Error handling includes cleanup and recovery after partial progress, not only the first thrown exception.

## Compact example

**問題：**背景匯入流程如何避免重複下載與半成品檔案？

**方案比較：**

- 直接下載到正式檔案：最簡單，但中斷後可能留下看似完整的半成品。
- 下載到暫存檔，驗證後 atomic rename：多一個步驟，但可把「未驗證」與「可使用」分開，較容易清理與恢復。
- 使用持久化工作佇列：恢復能力最好，但增加部署、監控與維護成本。

**建議：**若目前是單機工具，先採用暫存檔、checksum 驗證、成功後 atomic rename，再以素材版本建立唯一工作。timeout 可有限次 retry；磁碟已滿、權限錯誤與 checksum 不符則停止 retry，清理暫存檔並顯示可行動的訊息。

**重新檢討條件：**若程序重啟後不能遺失工作、需要多程序共享，或匯入量超過單機佇列能承受的範圍，再評估持久化工作佇列。

## Resolution comment template

```markdown
## Decision

<用白話繁體中文寫選擇的方案>

## Options and trade-offs

<2–3 個方案，以及和本題相關的複雜度、效能、記憶體、UX、可靠性等取捨>

## Error handling

<失敗情境、偵測、retry/fallback、idempotency、使用者結果、觀測與測試>

## Assumptions and evidence

<已知事實、假設、未知；必要時建立後續 ticket>

## Revisit when

<可觀測的重新檢討條件>
```
