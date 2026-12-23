# 詩中有畫
DEMO: https://han200367.github.io/1151_HCI_Group12/

以明 唐寅《山水》軸為背景的手勢互動網頁。畫面模擬橫版美術館展牆：左側是固定的 Museum Label 展牌，中間偏右為直式畫作，題詩會依體驗進度顯示在畫作左上區域。

## 體驗流程

1. 開啟頁面後會立即請求相機權限並啟動 MediaPipe 手勢追蹤。
2. 偵測到手後依序進入四句題詩階段：
   - 第一句：掌心朝下並緩緩下移。
   - 第二句：四指併攏、輕捏拇指，維持約 350 ms。
   - 第三句：在空中以食指畫出 Z 字，須於 4 秒內完成。
   - 第四句：虎口朝上，拇指與食指形成類「7」的 Smile-L 姿勢，維持約 300 ms。
3. 四句題詩完成後可用拇指與食指捏合畫作左上詩句中的詞彙。
4. 握拳進入蓋章階段，維持 3 秒完成鈐印；中途放開會清除進度並可重新握拳。
5. 蓋章後畫面顯示約 3 秒，接著淡出並自動回到待機。

完整手勢導覽與提示文字位於 `index.html` 左側展牌。

## 互動規則

- 題詩每完成一句，畫作對應景物區域會出現多組不規則 SVG 潑墨暈染；霧氣與彩色濾鏡也會逐句減少／恢復。
- 第四句完成後會再以一組較大的墨暈補滿畫作角落與邊緣。
- 詞彙可捏合區域由詞彙 DOM 的 `getBoundingClientRect()` 決定，並加上配置中的 32 px 容差。
- 重疊命中只選距離食指捏合後鎖定目標最近的詞彙；每隻手需要放開後才可再次觸發。
- 同一詞彙冷卻 1.5 秒；單次畫面預期只觸發一個最近詞彙。
- 左上角有小型相機預覽（鏡像畫面＋手部骨架），下方顯示目前手型；相機無法開啟時顯示「無法開啟相機」。按 `C` 可隱藏／顯示。
- 手部游標會依手型切換水墨手勢圖示：張掌、食指、捏合、比 7、握拳（`src/ui/handPose.js`、`src/ui/handGlyphs.js`）。
- 按 `D` 可切換除錯疊圖。
- 狀態與互動事件只輸出到瀏覽器開發者工具 console，不顯示 toast、進度條或畫面通知。

## 題詩與詞彙

| 階段 | 詩句 | 可捏合詞彙 |
| --- | --- | --- |
| VERSE_1 | 雲低松暗影蒼蒼 | 雲、松 |
| VERSE_2 | 對語幽人夜閣涼 | 幽人、夜閣 |
| VERSE_3 | 抱膝奚僮權假寐 | 奚僮 |
| VERSE_4 | 黑甜鄉裡趣偏長 | 黑甜鄉 |

詞彙文字與詩句一起由 `src/effects/registry.js` 動態建立。若詞彙有畫中對應圓點，其相對座標位於 `src/config/words.js` 的 `paintingPoint`（畫幅座標範圍為 0–1）。

## 狀態與事件

狀態流程：

```text
IDLE → VERSE_1 → VERSE_2 → VERSE_3 → VERSE_4
     → INTERACT → SEALING → STAMPED → IDLE
```

主要 `EventBus` 事件：

| 事件 | payload | 時機 |
| --- | --- | --- |
| `stage:change` | `{ from, to }` | 狀態階段切換 |
| `hand:enter` / `hand:leave` | `{ count }` | 偵測到手進入或離開 |
| `verse:inscribed` | `{ index }` | 題詩手勢完成 |
| `word:hover` | `{ word }` | 捏合游標目前所在詞彙變更 |
| `word:pinched` | `{ verseIndex, word }` | 捏合詞彙且冷卻結束 |
| `seal:progress` | `{ progress }` | 握拳蓋章進度，範圍 0–1 |
| `seal:stamped` | `{}` | 印章蓋章完成 |
| `session:ending` | `{ durationMs }` | 完成蓋章後進入淡出 |
| `session:reset` | `{}` | 體驗重置回待機 |

console 格式為 `[Event] 事件名稱`，並附上 payload。

## 專案結構

- `src/main.js`：啟動相機、建立狀態機與效果註冊
- `src/core/`：MediaPipe 手勢追蹤、手勢解讀、狀態機及 EventBus
- `src/effects/registry.js`：訂閱事件並建立詩句、墨暈、詞彙命中與印章效果
- `src/config/`：素材、手勢、閾值、詩句、詞彙與墨暈區域
- `src/ui/debugOverlay.js`：D 鍵除錯疊圖
- `public/assets/`：畫作、印章、四張手勢示意圖與字型
- `public/models/`：本地 MediaPipe gesture recognizer
- `public/wasm/`：本地 MediaPipe WASM 執行檔

## 安裝與開發

需要 Node.js 與 npm。相機權限通常需要 `localhost` 或 HTTPS。

```sh
npm install
npm run dev
npm test
npm run build
npm run preview
```

`npm install` / `npm run postinstall` 會執行 `scripts/prepare-mediapipe.mjs`，將套件附帶的 WASM 檔複製到 `public/wasm/`。

## 素材與授權

素材路徑集中於 `src/config/assets.js`：

- 畫作：原檔 `assets-src/painting.png`，網頁使用 `public/assets/painting.webp`（松樹圖層同理）。替換圖片後請執行 `pip install pillow && python scripts/optimize_images.py` 重新產生 WebP。
- 印章：原檔 `assets-src/seal.png`，網頁使用 `public/assets/seal.webp`
- 書法字型：`public/assets/fonts/calligraphy.subset.woff2`、楷體：`public/assets/fonts/kai.subset.woff2`。為了加快載入，只保留頁面用到的字；原始字型在 `fonts-src/`，修改詩句、詞彙或展牌文字後請執行 `pip install fonttools brotli && python scripts/subset_fonts.py` 重新產生。
- 手勢模型：`public/models/gesture_recognizer.task`
- 載入順序：手勢模型與 WASM 會先從 CDN 下載（模型：Google `storage.googleapis.com`，WASM：jsDelivr，版本跟著 `node_modules` 裡的 `@mediapipe/tasks-vision`），因為 GitHub Pages 在台灣常只有幾十 KB/s。CDN 失敗或 20 秒逾時才改用 `public/models/`、`public/wasm/`，所以離線展出時仍可運作。相機畫面會先開啟，模型載入期間相機視窗顯示「手勢模型載入中…」。

畫作圖檔來源：國立故宮博物院典藏《山水》軸（唐寅）：
<https://digitalarchive.npm.gov.tw/Collection/Detail/5844?dep=P>

展場部署前請確認實際使用解析度對應的授權標示（故宮資料頁可能提供 100 萬像素 CC0 與 600 萬像素 CC BY 4.0 等不同選項）。
