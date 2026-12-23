import { assets } from '../config/assets.js';
import { tuning } from '../config/tuning.js';

const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const clampUnit = (value) => Math.min(1, Math.max(0, value));

export class HandTracker {
  constructor({ video, onFrame }) {
    this.video = video;
    this.onFrame = onFrame;
    this.running = false;
    this.lastVideoTime = -1;
    this.lastInferenceTime = -Infinity;
  }

  async start() {
    if (!navigator.mediaDevices?.getUserMedia) throw new Error('此瀏覽器不支援相機，請使用 Chrome 與 localhost 或 HTTPS。');
    try {
      const vision = await import('@mediapipe/tasks-vision');
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user' }, audio: false });
      this.video.srcObject = stream;
      await this.video.play();
      const fileset = await vision.FilesetResolver.forVisionTasks(assets.wasm);
      this.recognizer = await vision.GestureRecognizer.createFromOptions(fileset, {
        baseOptions: { modelAssetPath: assets.model, delegate: 'GPU' },
        runningMode: 'VIDEO',
        numHands: 2,
      }).catch(async (error) => {
        console.warn('GPU gesture recognition unavailable; retrying on CPU.', error);
        return vision.GestureRecognizer.createFromOptions(fileset, {
          baseOptions: { modelAssetPath: assets.model, delegate: 'CPU' },
          runningMode: 'VIDEO',
          numHands: 2,
        });
      });
      this.running = true;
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
