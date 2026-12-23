# 冬日家庭之旅：行程網站

2027/1/26–2/1 日本家庭旅行的互動行程地圖，家人用手機看，也在手機上改。
正式網站：https://brian0927.github.io/2027_JP_Trip/（GitHub Pages，從 `main` 的 `/(root)` 發佈，合併後幾分鐘內更新）

## 和 Brian 合作的方式

- 用繁體中文、台灣用語，先講結論。
- 改動開新 branch 並開 PR 給 Brian 審。他說「合併」才合併，不要直接推 `main`。
- 視覺或行為有多種合理做法時，先問 Brian 再做。
- 班次、票價、營業時間會變，修改前先查官方來源，並附上網址。

## 這個 repo 是公開的

- 不要提交編輯密碼、護照號碼、訂位代號、家人個資或行程計劃書 PDF。
- 私人資料放 `private/` 或 `CLAUDE.local.md`，兩者都已列入 `.gitignore`。
- `index.html` 裡的 Apps Script 網址本來就是公開的，寫入由密碼保護。

## 檔案

| 路徑 | 用途 |
|---|---|
| `index.html` | 整個網站：CSS、JS、頁內備份都在這一檔，沒有建置步驟，也沒有 npm 套件 |
| `data/places.csv`、`days.csv`、`itinerary.csv` | 行程備份，也是試算表的匯入範本 |
| `manifest.json`、`sw.js`、`icons/` | 加入主畫面與離線使用 |
| `docs/apps-script.gs` | 試算表後端程式的副本，改了要手動部署 |
| `docs/google-sheet.md` | 家人使用說明、設定步驟、每個欄位的意義 |

## 行程資料

正式資料在 Google 試算表「冬日家庭之旅 行程表」，分頁是 `places`、`days`、`itinerary`。試算表與 Apps Script 都已設定並上線，`docs/google-sheet.md` 的安裝步驟不用重做。

網頁依序嘗試，第一個讀得到的就用：

1. Apps Script 網址（`SHEET.script`，可讀寫，目前使用中）
2. 發佈的 CSV（`SHEET.pubId`，目前沒設定）
3. 這支手機的快取（localStorage `trip27_cache`，每次讀到試算表就更新）
4. `data/*.csv`
5. `index.html` 裡的 `FALLBACK`

有快取時會先顯示快取，再於背景讀試算表。每次連線最多等 8 秒。

頁面最下方會顯示目前用的來源。

- **改行程內容要改試算表**，或在網站按「✎ 編輯」。只改 CSV 或 `FALLBACK`，正式網站不會變。
- 家人會直接改試算表，所以備份可能比較舊。不要用 `data/*.csv` 覆蓋試算表。
- 更新備份時，`data/*.csv` 和 `FALLBACK` 要一起改，內容保持相同。
- 「航班、住宿與票券」和「搶票日曆」不在試算表，分別寫在 `index.html` 的 `OVERVIEW` 和 `BOOKING`。
- 地點的 `id` 被行程列引用，改 `id` 要連同 `itinerary` 的 `place`、`from`、`to` 一起改。
- 搶票的勾選、備註和指定席次數存在各自手機的 localStorage（`trip27_booking`），以 `BOOKING` 的 `id` 對應，不要改 `id`。
- 天氣方案代號（`A`／`B`／`B1`／`B2`、`S`／`R`）的規則見 `docs/google-sheet.md`。

## Apps Script

- 專案名稱「冬日家庭之旅 網站連線」，綁在試算表上（擴充功能 → Apps Script）。
- 密碼存在指令碼屬性 `EDIT_PASSWORD`，由 Brian 自己設定，不要請他貼出來。
- 改 `docs/apps-script.gs` 不會自動上線。要把內容貼到 Apps Script，再按「部署 → 管理部署作業 → 編輯 → 版本選新版本」，網址才會維持不變。
- 前端 POST 用 `Content-Type: text/plain`，避開 CORS 預檢（Apps Script 不處理 `OPTIONS`），不要改成 `application/json`。
- 更新和刪除會帶 `expect` 比對原本內容，避免蓋掉別人剛改的列。`KEY_COLS`（後端）和 `keyOf`（前端）要一起維護。
- 找地點用 `Maps.newGeocoder()`，不需要 Google Maps API 金鑰。

## 離線與快取

- `sw.js` 對自己網站的檔案是先抓網路、失敗才用快取，更新網站不用改版本號。改了 `sw.js` 裡的快取清單，或升級 MapLibre 時，要把 `CACHE` 版本號加 1，`CDN` 清單的網址也要和 `index.html` 一致。
- `sw.js` 不可以快取 Apps Script、天氣和地圖圖磚。
- `brian0927.github.io` 底下的專案共用同一個 localStorage 和快取空間，key 一律用 `trip27` 開頭。

## 介面上已定案的事

- 真實地圖（MapLibre 4.7.1＋OpenFreeMap 底圖＋AWS terrarium 地形），建築以白色 3D 量體顯示，像建築胚模。
- 字體是粉圓體 Huninn，英數用 Fredoka，走輕鬆活潑的風格。
- 每段移動都要標交通方式與時間。計劃書沒寫、自行估算的時間設 `est=Y`，畫面會標「估」。
- 有疑慮的安排寫在 `warn`，畫面以橘色提醒。
- 手機版行程列表是底部抽屜，**只有上方把手和標題區能改變高度**，在列表內滑動只能捲動內容。

- 天氣用 Open-Meteo 的 `jma_seamless`。這個模型沒有降雨機率，所以同一次請求另外取 `best_match` 補上。

## 預覽與檢查

在 repo 根目錄執行 `python -m http.server 8000`，再開 http://localhost:8000/ 。不要直接點兩下開檔，`file://` 讀不到 `data/*.csv`。

**本機預覽連的也是正式試算表**，在編輯模式按儲存或刪除會真的改到家人的行程。測試編輯功能時，先暫時把 `SHEET.script` 換成測試用的部署網址或本機模擬，提交前改回來。

沒有自動測試。改完至少檢查桌機寬度與手機寬度（820px 以下是手機版）、瀏覽器主控台沒有錯誤，以及頁尾的資料來源正確。
