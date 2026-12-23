// 由 vite.config.js 在建置時帶入，確保 CDN 上的 WASM 與打包進來的 JS 同版本。
const mediapipeVersion = typeof __MEDIAPIPE_VERSION__ === 'undefined' ? null : __MEDIAPIPE_VERSION__;

export const assets = {
  painting: './assets/painting.webp',
  pine: './assets/pine.webp',
  pineColor: './assets/pine_color.webp',
  seal: './assets/seal.webp',
  calligraphy: './assets/fonts/calligraphy.subset.woff2',
  model: './models/gesture_recognizer.task',
  wasm: './wasm',
  // 優先使用的 CDN 來源；載入失敗會自動退回上面兩個本機路徑。
  cdnModel: 'https://storage.googleapis.com/mediapipe-models/gesture_recognizer/gesture_recognizer/float16/1/gesture_recognizer.task',
  cdnWasm: mediapipeVersion ? `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${mediapipeVersion}/wasm` : null,
};
