import { assets } from '../config/assets.js';
import { tuning } from '../config/tuning.js';

const CDN_TIMEOUT_MS = 20000;

const withTimeout = (promise, ms, label) => new Promise((resolve, reject) => {
  const timer = setTimeout(() => reject(new Error(`${label} timed out after ${ms} ms`)), ms);
  promise.then(
    (value) => { clearTimeout(timer); resolve(value); },
    (error) => { clearTimeout(timer); reject(error); },
  );
});

async function createRecognizer(vision, wasmBase, modelAssetPath) {
  const fileset = await vision.FilesetResolver.forVisionTasks(wasmBase);
  const options = (delegate) => ({
    baseOptions: { modelAssetPath, delegate },
    runningMode: 'VIDEO',
    numHands: 2,
  });
  return vision.GestureRecognizer.createFromOptions(fileset, options('GPU')).catch((error) => {
    console.warn('GPU gesture recognition unavailable; retrying on CPU.', error);
    return vision.GestureRecognizer.createFromOptions(fileset, options('CPU'));
  });
}

// 模型與 WASM 先從 CDN 載入（GitHub Pages 對台灣的速度常只有幾十 KB/s），
// CDN 連不上或逾時才改用網站本身的 public/models、public/wasm（離線展出也能用）。
async function createRecognizerWithFallback(vision) {
  const sources = [
    assets.cdnWasm && { name: 'CDN', wasm: assets.cdnWasm, model: assets.cdnModel, timeoutMs: CDN_TIMEOUT_MS },
    { name: 'local', wasm: assets.wasm, model: assets.model },
  ].filter(Boolean);
  let lastError;
  for (const source of sources) {
    const attempt = createRecognizer(vision, source.wasm, source.model);
    try {
      return source.timeoutMs ? await withTimeout(attempt, source.timeoutMs, source.name) : await attempt;
    } catch (error) {
      lastError = error;
      attempt.then((late) => late?.close(), () => {});
      console.warn(`MediaPipe assets from ${source.name} unavailable; trying next source.`, error);
    }
  }
  throw lastError;
}

const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const clampUnit = (value) => Math.min(1, Math.max(0, value));

export class HandTracker {
  constructor({ video, onFrame, onStatus }) {
    this.video = video;
    this.onFrame = onFrame;
    this.onStatus = onStatus;
    this.running = false;
    this.lastVideoTime = -1;
    this.lastInferenceTime = -Infinity;
  }

  async start() {
    if (!navigator.mediaDevices?.getUserMedia) throw new Error('此瀏覽器不支援相機，請使用 Chrome 與 localhost 或 HTTPS。');
    try {
      // 相機先開、MediaPipe 同時在背景下載：網路慢時相機畫面不必等模型。
      const visionModule = import('@mediapipe/tasks-vision');
      visionModule.catch(() => {});
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user' }, audio: false });
      this.video.srcObject = stream;
      await this.video.play();
      this.onStatus?.('camera-ready');
      const vision = await visionModule;
      this.recognizer = await createRecognizerWithFallback(vision);
      this.running = true;
      this.onStatus?.('tracking-ready');
      this.loop();
    } catch (error) {
      this.stop();
      throw error;
    }
  }

  loop() {
    if (!this.running) return;
    const now = performance.now();
    if (this.video.currentTime !== this.lastVideoTime && now - this.lastInferenceTime >= 33) {
      this.lastVideoTime = this.video.currentTime;
      this.lastInferenceTime = now;
      const result = this.recognizer.recognizeForVideo(this.video, now);
      const landmarkAspect = this.video.videoWidth > 0
        ? this.video.videoHeight / this.video.videoWidth
        : 1;
      const hands = (result.landmarks ?? []).map((landmarks, index) => {
        const thumb = landmarks[4];
        const indexTip = landmarks[8];
        const cursorAnchor = landmarks[9];
        const palmSize = distance(landmarks[0], landmarks[9]) || 1;
        const comfortZone = tuning.cursorComfortZone;
        const mirroredAnchorX = 1 - cursorAnchor.x;
        return {
          id: `camera-${index}`,
          x: clampUnit((mirroredAnchorX - comfortZone.minX) / (comfortZone.maxX - comfortZone.minX))
            * window.innerWidth,
          y: clampUnit((cursorAnchor.y - comfortZone.minY) / (comfortZone.maxY - comfortZone.minY))
            * window.innerHeight,
          landmarks: landmarks.map(({ x, y }) => ({
            x: (1 - x) * window.innerWidth,
            y: y * window.innerHeight,
          })),
          rawLandmarks: landmarks.map(({ x, y }) => ({ x, y })),
          gestureLandmarks: landmarks.map(({ x, y, z = 0 }) => ({
            x,
            y: y * landmarkAspect,
            z,
          })),
          pinchRatio: distance(thumb, indexTip) / palmSize,
          gesture: result.gestures?.[index]?.[0]?.categoryName ?? 'None',
        };
      });
      this.onFrame(hands, now);
    }
    this.animationFrame = requestAnimationFrame(() => this.loop());
  }

  stop() {
    this.running = false;
    cancelAnimationFrame(this.animationFrame);
    this.recognizer?.close();
    for (const track of this.video.srcObject?.getTracks() ?? []) track.stop();
    this.video.srcObject = null;
  }
}
