# 詩中有畫

以明 唐寅《山水》軸為背景的手勢互動網頁。橫版畫面模擬美術館展牆：左側為固定、靜態的 Museum Label 展牌，中間偏右為無黑框的直式畫作，詩句直接題寫在畫作左上區域。

## 互動介面

- 左側展牌模擬靜態展版，以霧面白灰底、細邊框與柔和呈現；展牌內容固定，不隨互動階段高亮、淡化或切換。
- 展牌列出四句題詩手勢：第 1 句張開手掌（`Open_Palm`）、第 2 句比 V 字／兩指（`Victory`）、第 3 句大拇指朝下（`Thumb_Down`）、第 4 句食指朝上（`Pointing_Up`），以及賞詩與蓋章步驟。
- 頁面載入後立即請求相機權限並啟動手勢追蹤；相機畫面不會顯示在主畫面，也沒有相機切換或無相機模擬模式。請以 `localhost` 或 HTTPS 開啟。
- 四句題詩依序在畫作左上由右至左以直行淡入；印章位於四句詩區下方，完成蓋章時顯現。
- 題詩每完成一句，畫作在不同景物區域以多組不同大小、旋轉角度與延遲／速度的 SVG 潑墨斑塊暈染顯影；`feTurbulence`／`feDisplacementMap` 形成不規則邊緣，第四句後再以超出畫布範圍的柔和滿版遮罩補滿四角。霧氣由 `0.60` 逐階降至 `0`，彩色層由 `saturate(0.35) contrast(0.92)` 漸進至 `saturate(1) contrast(1)`。
- 捏合判定與 hover 都使用鏡像後的食指指尖（MediaPipe `landmark[8]`）全視窗座標。食指移到詩句詞彙時立即顯示柔和光暈；若命中區重疊，只選離指尖最近的詞彙。每次捏合只觸發一次，必須放開後才能再次觸發。
- 捏合畫作左上詩句中的互動詞彙時，詞彙會短暫高亮，畫作對應圓點會發光脈衝；展牌不接受互動命中。
- 握拳進入蓋章階段時，持續握拳 3 秒即可完成蓋章；中途放開會取消並將進度歸零。`seal.png` 位於第四句下方的留白處，不加紅框或背景，只以透明度由 0 逐漸變深。
- 狀態和互動事件只輸出到瀏覽器開發者工具的 console，不顯示 toast、進度條或畫面通知。
- 按 `D` 可切換畫面除錯疊圖；這不會改變互動流程。

## 題詩與詞彙

| 句 | 詩句 | 可捏合詞彙 | 畫作圓點 |
| --- | --- | --- | --- |
| 1 | 雲低松暗影蒼蒼 | 雲、松 | 詞彙對應的畫中位置 |
| 2 | 對語幽人夜閣涼 | 幽人、夜閣 | 詞彙對應的畫中位置 |
| 3 | 抱膝奚僮權假寐 | 奚僮、假寐 | 詞彙對應的畫中位置 |
| 4 | 黑甜鄉裡趣偏長 | 黑甜鄉 | 詞彙對應的畫中位置 |

詞彙的文字和詩句一起呈現；命中判定使用詞彙 DOM 的 `getBoundingClientRect()`，以食指指尖全視窗座標比對，並加上 18px 命中容差。重疊命中以指尖到 DOM 中心的距離決定唯一目標。畫作圓點位置獨立設定在 `src/config/words.js` 的 `paintingPoint`。

## 事件與除錯

`EventBus` 事件統一記錄在 console，格式為 `[Event] 事件名稱`，並附上 payload。主要事件如下：

| 事件 | payload | 觸發時機 |
| --- | --- | --- |
| `stage:change` | `{ from, to }` | 狀態階段切換 |
| `hand:enter` / `hand:leave` | `{ count }` | 偵測到手進入或離開 |
| `verse:inscribed` | `{ index }`（0–3） | 該句題詩手勢成功 |
| `word:pinched` | `{ verseIndex, word }` | 捏合命中詩句詞彙且通過冷卻 |
| `seal:progress` | `{ progress }`（0–1） | 握拳蓋章進度更新 |
| `seal:stamped` | `{}` | 蓋章完成 |
| `session:reset` | `{}` | 完成後回到待機 |

狀態流程為 `IDLE → VERSE_1 → VERSE_2 → VERSE_3 → VERSE_4 → INTERACT → SEALING → STAMPED → IDLE`。題詩手勢需穩定約 400 ms；同一詞彙的捏合冷卻為 1.5 秒。`SEALING` 階段須持續握拳 3 秒完成蓋章，中途放開便取消進度。

## 專案結構

- `src/core/`: 手勢追蹤、手勢解讀、狀態機與事件匯流排
- `src/effects/registry.js`: 訂閱事件並更新詩句、畫作圓點、落款等視覺效果
- `src/config/`: 素材路徑、手勢、詩句、詞彙及畫作顯影位置
- `public/assets/`: 畫作、印章與書法字型
- `public/models/`、`public/wasm/`: MediaPipe 本地模型及執行檔

## 開發

```sh
npm install
npm run dev
npm test
npm run build
```

素材放在 `public/assets/`，檔案路徑設定於 `src/config/assets.js`。MediaPipe 模型與 WASM 使用本地檔案，以支援離線展場環境。

畫作圖檔來源：國立故宮博物院典藏 <https://digitalarchive.npm.gov.tw/Collection/Detail/5844?dep=P>。請依實際使用的圖檔授權標示（100 萬像素 CC0；600 萬像素 CC BY 4.0）。
