# 美術與效果交接

主畫面為橫版模擬美術館展牆：左側 Museum Label 展牌，中間偏右為 90vh 直式機台；詩句直接題寫在機台畫作左上區域。

## 素材

將畫作、印章與書法字體放進 `public/assets/`，檔名分別使用 `painting.png`、`seal.png`、`calligraphy.ttf`。素材位置集中在 `src/config/assets.js`。缺少畫作或字體時會退回底色提示或系統襯線字；缺少印章時不會顯示替代紅框。`seal.png` 本身不加背景或外框，只依握拳蓋章進度調整透明度。

相機辨識另需本機 `public/models/gesture_recognizer.task`；`npm install` 會把 MediaPipe 套件附帶的 WASM 複製到 `public/wasm/`。頁面載入後會立即請求相機權限並啟動追蹤，請使用 localhost 或 HTTPS。

## 事件與效果替換

| 事件 | 時機 | Payload |
| --- | --- | --- |
| `stage:change` | 狀態機切換階段 | `{ from, to }` |
| `hand:enter` / `hand:leave` | 手部數量由 0 變為非 0／回到 0 | `{ count }` |
| `verse:inscribed` | 題詩手勢成功 | `{ index }`（0–3） |
| `word:pinched` | 捏合命中詞彙且冷卻結束 | `{ verseIndex, word }` |
| `seal:progress` | 握拳進度更新 | `{ progress }`（0–1） |
| `seal:stamped` | 蓋章成功 | `{}` |
| `session:reset` | 重置或收尾計時完成 | `{}` |

`src/effects/registry.js` 訂閱事件並呼叫 `effects` 掛點。目前為模擬效果；正式視覺或聲音可替換這些函式，不需改動手勢判定。例如：

```js
export const effects = {
  onVerseInscribed(index) {
    window.visuals?.showVerse(index);
  },
  onWordPinched(verseIndex, word) {
    window.audio?.playWord(verseIndex, word);
  },
  onSealProgress(progress) {},
  onSealStamped() {},
  onReset() {},
};
```

實際接入時把掛點內的範例呼叫換成團隊的視覺／音效實作，事件由 `registerEffects` 統一訂閱。

## 互動與除錯

展牌固定顯示完整互動導覽。依序做出四種題詩手勢後，畫作左上依序顯示四句直行；詩句容器固定預留四行位置，印章置於第四句下方留白處。每句題詩觸發不同景物區域的多組 SVG 潑墨斑塊，分別以大小、旋轉、暈染速度及延遲差呈現不規則擴散；第四句後以超出畫布邊界的柔和滿版遮罩補齊角落。霧氣與彩色層的飽和度／對比度依階段平滑遞減／提升。重置會移除所有墨暈遮罩並還原初始畫面。捏合左上放大的詩句詞彙，可讓畫作對應位置的圓點發光；命中區由詞彙 DOM 的 `getBoundingClientRect()` 決定，使用全視窗座標並加上命中容差，觸發冷卻為 1.5 秒。握拳未完成便放開時，印章進度立即歸零。按 `D` 可切換畫面除錯疊圖；狀態及互動事件記錄在瀏覽器開發者工具 console，不顯示 toast 或進度條。

## 調整詞彙與圓點位置

在 `src/config/words.js` 修改詞彙與詩句的對應，以及 `paintingPoint` 的畫幅 0–1 相對座標。捏合命中區隨詩句詞彙 DOM 排版，不需要手動配置畫作座標或半徑。手勢穩定時間、捏合遲滯、冷卻與握拳蓋章時間位於 `src/config/tuning.js`。
