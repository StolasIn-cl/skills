---
name: paper-introduction
description: 讀取學術論文（PDF、標題、arXiv、DOI、文字），或依主題搜尋並挑選論文，產生可直接在瀏覽器開啟的單一繁體中文 HTML 技術導讀。適用於論文導讀、模型架構解析、訓練方法、實驗解讀與週期性研究報告；預設只輸出 HTML，無需建置，預設需網路載入既有渲染 runtime。
---

# Paper Introduction

把一篇論文轉成由淺入深、可查證、可直接閱讀的繁體中文技術導讀。預設交付只有 HTML；除非使用者明確要求，不另外建立 Markdown、PDF 或簡報。

生成前完整讀取 `assets/research-casebook.html`，以它作為唯一 HTML 起點。不得把模板重新內嵌回本檔。

## 1. 取得論文

接受 PDF 路徑、論文標題、arXiv URL/ID、DOI、頁面 URL 或使用者貼上的內容。

若只提供主題或學習目標，進入自主搜尋模式：

1. 搜尋 3–5 篇候選，優先原始論文、會議頁、OpenReview、作者專案與官方程式碼。
2. 依主題吻合度、影響力、可取得性、是否有足夠實驗與實作資訊排序。
3. 選 1 篇並在 HTML 說明選擇原因；不要停下要求 PDF。
4. 若同名版本不同，以正式發表版優先，並揭露版本差異。

只有完全沒有論文、主題、領域或學習目標時才詢問使用者。

## 2. 建立來源地圖

先記錄論文元資料與可追溯來源：

- 標題、作者、年份、venue、論文 URL/DOI；
- 官方專案或程式碼；
- 主要表格、圖、公式與頁碼；
- 關鍵 baseline 與相關工作原始來源；
- 無法確認的資訊與信心限制。

事實、數值與結論必須能回到原始來源。不要把摘要、部落格或搜尋 snippet 當作實驗數字的唯一依據。

## 3. 規劃閱讀階梯

每份報告同時服務三種讀者：

- 30 秒：Hero、TL;DR、貢獻與 verdict；
- 5 分鐘：背景、問題、核心創新、主要實驗；
- 深讀：公式、演算法、程式碼、消融、限制與術語。

先用直覺解釋，再給正式定義；每個設計決策回答「為什麼不用更簡單的方法」。縮寫第一次出現時寫全名與一句行內解釋。

## 4. 內容契約

HTML 依序包含：

1. TL;DR 與閱讀指南；
2. 前置背景與技術演進；
3. 問題定義、既有方法瓶頸與比較；
4. 核心創新、日常類比與完整架構圖；
5. 技術深度：公式、符號、資料流、訓練/推論流程；
6. 最小可執行或忠實 pseudo-Python 範例；
7. 實驗、benchmark、消融與數字解讀；
8. 侷限性、失敗模式、倫理/成本與未來方向；
9. 術語表與來源。

若論文沒有程式碼或實驗，章節仍保留並誠實說明「論文未提供」，不得虛構。

## 5. 教學與技術規則

- 背景：介紹前代方法、它解決什麼、為何仍不足、與本文的關係。
- 創新：先類比與一句話，再用 Mermaid 畫輸入→組件→輸出，最後解釋每條邊。
- 公式：使用 KaTeX；緊接符號表、tensor shape、直覺與邊界條件。
- 程式碼：短而可執行；若省略訓練細節，明確標為 pseudo-code。不得宣稱未驗證程式可執行。
- 實驗：每張圖都附精確表格；區分論文數值、重算值與推論。不要只說「更好」。
- 對比：固定回答 baseline、改善幅度、交換成本、失效條件。
- 圖表：流程/架構用 Mermaid；數量比較可用 `xychart-beta`，但必須另附 HTML table。

## 6. HTML 生成

輸出路徑：`docs/papers/<safe-paper-slug>.html`。

- slug 使用完整標題的安全檔名字元；寫入前檢查 candidate 的 resolved path 仍位於 resolved `docs/papers/` 之下。若檔案已存在，加入年份或短 hash，除非使用者明確要求覆蓋。
- 複製 `assets/research-casebook.html` 後替換所有 placeholders。
- 內容值先做 HTML escaping；只有經設計的 HTML rows/cards、Mermaid、KaTeX 與 code placeholders 可插入 markup。Rows/cards 只使用模板既有的 `div/p/ul/li/table/tr/td/th/strong/em/code/a`，所有葉節點先 escape。
- `PAPER_URL` 與 `CODE_URL` 只接受可查證的 `https://` URL；連結文字獨立 escape。沒有官方程式碼時使用論文官方頁並將 label 寫成「論文未提供官方程式碼」。
- 保留模板既有 Mermaid、highlight.js、KaTeX CDN；不得新增第四種 CDN。
- 成品是單一 HTML、無需建置；Mermaid、highlight.js、KaTeX 初次載入需要網路。若使用者要求完全離線，再將這三套 runtime 與 CSS inline，並揭露檔案大小成本。
- 保留明暗切換、responsive layout、print 樣式與 sidebar anchors。
- 視覺系統以本 skill 的範本為準：暖米白背景、墨綠主色、292px sticky sidebar、28px hero、20px section card、低對比陰影與 14px gap。只對齊呈現；論文的公式、程式碼、實驗與來源內容契約不變。
- Hero 的 `HERO_CHIPS` 產生 2–4 個 `<span class="badge ok|info|warn">…</span>`，用來標示論文狀態、閱讀目的或注意事項；`READING_GUIDE_CARDS` 產生三個 `<div class="panel">`，對應 30 秒、5 分鐘與深讀三種入口。所有文字先 escape。
- 不因視覺對齊而移除論文專用的明暗切換、KaTeX、highlight.js 或 Mermaid；深色主題須沿用同一色彩語意。
- 圖片若非必要不下載；優先重畫 Mermaid。引用論文圖時標明圖號、來源與版權狀態。

## 7. 驗證

儲存前執行機械檢查：

- HTML 是唯一預設交付，副檔名為 `.html`；
- 無 `{{PLACEHOLDER}}`、模板示例、空白必填表格或 HTML 注解殘留；
- section ID 唯一，sidebar anchors 全部存在；
- Mermaid 節點文字避免未加引號的括號與特殊符號；
- KaTeX delimiter、code fence 與 HTML tag 成對；
- 表格數值與正文一致；來源連結可追溯；
- light/dark 初始化與切換程式仍存在；
- 不覆蓋既有報告。

最後執行：

```powershell
python <skill-directory>/scripts/validate_report.py <generated-report.html>
```

非零 exit code 代表不可交付；修正後重跑。

若可使用瀏覽器，打開成品檢查 desktop 與窄螢幕：首屏、長標題、表格 overflow、Mermaid、公式、程式碼、暗色切換與最後來源區。瀏覽器受限時，明確回報只完成靜態驗證。

## 8. 交付

回覆只需要：完成狀態、論文標題、HTML 絕對路徑，以及任何資料/渲染限制。不要在聊天中重貼整篇內容，也不要額外建立摘要 Markdown。

## 禁止事項

- 不虛構作者、數字、公式、baseline、程式碼結果或引用。
- 不以 ASCII art 取代 Mermaid。
- 不輸出簡體中文，除非使用者要求。
- 不把 workflow diary、token 分析或內部 checklist 寫進報告。
- 不把外觀樣式散落回 SKILL.md；視覺變更只修改 asset。
