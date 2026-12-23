import { HAND_POSE_LABELS } from './handPose.js';

const CONNECTIONS = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [17, 18], [18, 19], [19, 20],
  [0, 17],
];
const FINGERTIPS = new Set([4, 8, 12, 16, 20]);

// 左上角的小相機視窗：鏡像畫面 + 手部骨架 + 目前手型。
export class CameraPreview {
  constructor({ container, video, canvas, label }) {
    this.container = container;
    this.video = video;
    this.canvas = canvas;
    this.label = label;
    this.context = canvas.getContext('2d');
    this.visible = true;
    this.lastLabel = '';
    video.addEventListener('loadedmetadata', () => {
      if (video.videoWidth && video.videoHeight) {
        container.style.setProperty('--camera-aspect', `${video.videoWidth} / ${video.videoHeight}`);
      }
    });
    this.setStatus('相機啟動中…');
  }

  setVisible(visible) {
    this.visible = visible;
    this.container.hidden = !visible;
  }

  setStatus(text, { error = false } = {}) {
    this.container.classList.toggle('is-error', error);
    this.setLabel(text);
  }

  setLabel(text) {
    if (text === this.lastLabel) return;
    this.lastLabel = text;
    this.label.textContent = text;
  }

  update(hands) {
    if (!this.visible) return;
    const ratio = window.devicePixelRatio || 1;
    const width = Math.round(this.canvas.clientWidth * ratio);
    const height = Math.round(this.canvas.clientHeight * ratio);
    if (this.canvas.width !== width || this.canvas.height !== height) {
      this.canvas.width = width;
      this.canvas.height = height;
    }
    const context = this.context;
    context.clearRect(0, 0, width, height);
    context.lineCap = 'round';

    for (const hand of hands) {
      const points = (hand.rawLandmarks ?? []).map(({ x, y }) => ({ x: (1 - x) * width, y: y * height }));
      if (points.length < 21) continue;
      context.strokeStyle = 'rgba(248, 241, 225, 0.9)';
      context.lineWidth = 2 * ratio;
      context.beginPath();
      for (const [from, to] of CONNECTIONS) {
        context.moveTo(points[from].x, points[from].y);
        context.lineTo(points[to].x, points[to].y);
      }
      context.stroke();
      points.forEach((point, index) => {
        context.fillStyle = FINGERTIPS.has(index) ? 'rgba(178, 52, 38, 0.95)' : 'rgba(42, 39, 36, 0.85)';
        context.beginPath();
        context.arc(point.x, point.y, (FINGERTIPS.has(index) ? 3 : 2) * ratio, 0, Math.PI * 2);
        context.fill();
      });
    }

    if (hands.length === 0) {
      this.setLabel('請將手舉到鏡頭前');
    } else {
      this.setLabel(`手勢：${hands.map((hand) => HAND_POSE_LABELS[hand.pose] ?? '—').join('／')}`);
    }
  }
}
