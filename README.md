# 機聯網資料解讀工具（網頁版）

GitHub Pages 網頁 + Apps Script + Google 表 + 雲端硬碟。網頁負責所有計算；Apps Script 只檢查密碼、存取資料。

- 改 `src/`，再跑 `node build.js` 產生 `index.html`、`config.js`、`gas/Code.gs`。
- `src/shared.js` 是計畫和對照表的修改規則，網頁和 Apps Script 共用。改了它，兩邊都要更新。
- 測試：`node tests/backend.test.js`；本機試用：`node tests/server.js`。
- 後端網址填在 `src/config.js`。
- 這個專案是公開的：密碼、生產資料、廠內問題都不要放進來，放 `private/`（不會上傳）。
