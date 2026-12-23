# 美術與效果交接

## 目前實作

主畫面為橫版美術館展牆：左側 Museum Label 展牌固定不變，中間偏右為直式畫作機台，詩句會依題詩進度顯示在畫作左上區域。

目前手勢、辨識、事件與視覺效果已串接完成：

- 相機啟動與 MediaPipe 追蹤：`src/core/handTracker.js`
- 題詩手勢解讀：`src/core/gestureInterpreter.js`
- 狀態與詞彙／蓋章規則：`src/core/stateMachine.js`
- 詩句、墨暈、印章與淡出效果：`src/effects/registry.js`
- 除錯疊圖：`src/ui/debugOverlay.js`

體驗入口為 `index.html`；啟動邏輯集中在 `src/main.js`。

## 素材交接

素材路徑集中於 `src/config/assets.js`：

| 用途 | 預期檔案 |
| --- | --- |
| 畫作 | `assets-src/painting.png` → `public/assets/painting.webp` |
| 印章 | `assets-src/seal.png` → `public/assets/seal.webp` |
| 書法字型 | `public/assets/fonts/calligraphy.subset.woff2`（由 `fonts-src/calligraphy.ttf` 經 `scripts/subset_fonts.py` 產生） |
| 手勢示意圖 | `assets-src/gestures/gesture1.png` 至 `gesture4.png` → `public/assets/gestures/*.webp` |
| 手勢模型 | `public/models/gesture_recognizer.task` |
| WASM | `public/wasm/` |

缺少畫作時會顯示文字提示；缺少字型時會退回系統襯線字。缺少印章時 `seal` 元素會隱藏，不會產生替代紅框或背景。印章本身只由握拳進度切換透明度。

手勢模型與 WASM 會先從 CDN 載入（見 `src/config/assets.js` 的 `cdnModel`／`cdnWasm`），失敗或逾時才使用上表的本機檔案。相機啟動會優先嘗試 GPU，失敗後退回 CPU。相機需在 localhost 或 HTTPS 環境取得權限；開啟失敗時會在 console 顯示錯誤，目前不包含無相機模擬模式。

## 手勢與閾值

`src/config/tuning.js` 集中調整手勢與互動參數。重要值包括：

- 題詩手勢冷卻：`cooldownMs`
- 握拳蓋章時間：`fistHoldMs`
- 握拳放開後回復時間：`fistReleaseRecoveryMs`
- 蓋章後顯示／淡出時間：`stampedDurationMs`、`stampedFadeOutMs`
- 捏合進入／離開／預捏合比例：`pinchEnterRatio`、`pinchLeaveRatio`、`pinchPrepareRatio`
- 詞彙命中容差與冷卻：`wordHitPadding`、`wordCooldownMs`
- 游標 comfort zone：`cursorComfortZone`

四個題詩階段實際判定方式：

1. `VERSE_1`：掌心朝下後持續約 200 ms，再偵測手掌向下移動。
2. `VERSE_2`：拇指與四指尖距離、指尖聚合與伸展條件符合，維持約 350 ms。
3. `VERSE_3`：食指軌跡依序完成向右、向左下、向右的 Z 筆畫；限時 4 秒。
4. `VERSE_4`：拇指與食指保持伸直，其他三指捲曲並符合 Smile-L 角度與張開比例，維持約 300 ms。

模型類別、手勢階段名稱位於 `src/config/gestures.js`；這組配置目前供測試與解讀層使用，不應直接替換成舊版手勢名稱而未同步修改 `gestureInterpreter.js` 判定。

## 詞彙與畫中位置

在 `src/config/verses.js` 修改四句詩。

在 `src/config/words.js` 修改：

- 詞彙文字與所屬詩句
- 畫中圓點的相對座標 `paintingPoint: { x, y }`

文字與詞彙 DOM 由詩句渲染邏輯自動配對，不需手動設定詞彙命中半徑。游標位置目前來自鏡像後的掌心基準點 MediaPipe landmark 9，而不是已鎖定的食指指尖 8；捏合比例另使用拇指與食指距離。

重疊詞彙採距離判定：會在全視窗座標計算指尖／游標落入的詞彙方框，再選 DOM 中心距離最近者。

## 潑墨與霧氣

墨暈區域位於 `src/config/revealRegions.js`。每個階段可設定：

- `blobs`：主墨暈位置、半徑、旋轉、延遲、持續時間與起始比例
- `finishBlobs`：第四句後補入的墨暈
- `expansionDelay`／`expansionDuration`／`expansionScale`：大面積補色遮罩

霧氣與濾鏡外觀位於 `src/effects/registry.js` 的 `stageAppearance`：

```js
IDLE → 每句依序
mist 0.60 → 0.45 → 0.30 → 0.15 → 0.05
saturation 0.35 → ... → 1
contrast 0.92 → ... → 1
```

墨暈採 `feTurbulence` + `feDisplacementMap` 製作不規則邊緣，使用 `mask` 裁切畫作揭示層。重置時會移除所有墨暈、詩句與詞彙高亮。

## 事件交接

主要事件如下：

| 事件 | Payload | 交接用途 |
| --- | --- | --- |
| `stage:change` | `{ from, to }` | 切換介面或驅動展演燈光 |
| `hand:enter` / `hand:leave` | `{ count }` | 人數／相機互動狀態 |
| `verse:inscribed` | `{ index }` | 題詩完成時觸發視覺或音效 |
| `word:hover` | `{ word }` | 詩詞 hover 高亮 |
| `word:pinched` | `{ verseIndex, word }` | 詞彙捏合事件 |
| `seal:progress` | `{ progress }` | 印章透明度／蓋章進度 |
| `seal:stamped` | `{}` | 完成蓋章 |
| `session:ending` | `{ durationMs }` | 結束淡出 |
| `session:reset` | `{}` | 重置 |

事件由 `registerEffects(bus, stateMachine, elements)` 統一訂閱。若要接正式視覺或音效，可保留 state machine 與 EventBus，只修改：

- `src/effects/registry.js` 的 `effects` 掛點與視覺函式
- `src/config/` 中的素材與參數
- `index.html` 的展牌文案或示意圖

狀態流程為：

```text
IDLE → VERSE_1 → VERSE_2 → VERSE_3 → VERSE_4
     → INTERACT → SEALING → STAMPED → IDLE
```

## 除錯

- 按 `D` 顯示／隱藏除錯疊圖。
- 除錯疊圖會顯示手部游標、手勢名稱、狀態與 FPS。
- 題詩、捏合、蓋章與狀態事件記錄在 console；格式為 `[Event] 事件名稱`。
- `src/config/tuning.js` 的 `debug.showHitAreas` 可保留詞彙／游標除錯設定，但目前主要除錯切換由 `DebugOverlay` 控制。

## 驗證方式

```sh
npm install
npm test
npm run build
npm run dev
```

針對實機驗證至少確認：

1. Chrome 使用 localhost 或 HTTPS，並允許相機權限。
2. GPU MediaPipe 失敗時能自動退回 CPU。
3. 四個題詩手勢依序觸發且不會跨階段誤觸發。
4. 詩句詞彙捏合只觸發一次，放開後才能再次觸發。
5. 握拳進度維持到 3 秒後蓋章；放開後進度立即歸零。
6. 蓋章後印章保持約 3 秒，再淡出約 1.5 秒回待機。
7. 重置後不殘留墨暈、詩句、印章或詞彙冷卻。
8. `D` 除錯模式不影響正式互動流程。
