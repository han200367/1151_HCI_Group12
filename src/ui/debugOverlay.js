import { tuning } from '../config/tuning.js';
import { words } from '../config/words.js';
import { revealRegions } from '../config/revealRegions.js';

const CURSOR_SMOOTHING_ALPHA = 0.65;
const CURSOR_DEADZONE_PX = 0.5;

export class DebugOverlay {
  constructor({ canvas, cursorLayer, frame, verses }) {
    this.canvas = canvas;
    this.cursorLayer = cursorLayer;
    this.frame = frame;
    this.verses = verses;
    this.context = canvas.getContext('2d');
    this.debug = tuning.debug.enabled;
    this.latestHands = [];
    this.cursorPositions = new Map();
    this.cursorElements = new Map();
    this.latestState = null;
    this.fps = 0;
    this.setEnabled(this.debug);
  }

  setEnabled(enabled) {
    this.debug = enabled;
    this.canvas.classList.toggle('debug-on', enabled);
    this.draw();
  }

  update({ hands, fps, state }) {
    this.latestHands = hands;
    this.latestState = state;
    this.fps = fps;
    this.updateCursors(hands);
    this.draw();
  }

  updateCursors(hands) {
    const visibleHands = new Set();
    for (const hand of hands) {
      visibleHands.add(hand.id);
      let cursor = this.cursorElements.get(hand.id);
      if (!cursor) {
        cursor = document.createElement('div');
        cursor.className = 'hand-cursor';
        this.cursorElements.set(hand.id, cursor);
        this.cursorLayer.append(cursor);
      }

      let position = this.cursorPositions.get(hand.id);
      if (!position) {
        position = { x: hand.x, y: hand.y };
        this.cursorPositions.set(hand.id, position);
      } else if (Math.hypot(hand.x - position.x, hand.y - position.y) >= CURSOR_DEADZONE_PX) {
        position.x += (hand.x - position.x) * CURSOR_SMOOTHING_ALPHA;
        position.y += (hand.y - position.y) * CURSOR_SMOOTHING_ALPHA;
      }

      cursor.style.transform = `translate3d(${position.x}px, ${position.y}px, 0) translate(-50%, -50%)`;
      cursor.classList.toggle('is-prepinching', this.latestState?.prePinchingHands.has(hand.id) ?? false);
      cursor.classList.toggle('is-pinching', this.latestState?.pinchingHands.has(hand.id) ?? false);
    }

    for (const [handId, cursor] of this.cursorElements) {
      if (visibleHands.has(handId)) continue;
      cursor.remove();
      this.cursorElements.delete(handId);
      this.cursorPositions.delete(handId);
    }
  }

  draw() {
    const width = this.canvas.clientWidth;
    const height = this.canvas.clientHeight;
    const context = this.context;
    context.clearRect(0, 0, width, height);
    context.save();

    if (this.debug) {
      const rect = this.frame.getBoundingClientRect();
      const toViewportX = (x) => rect.left + x * rect.width;
      const toViewportY = (y) => rect.top + y * rect.height;
      context.strokeStyle = 'rgba(122, 91, 48, 0.72)';
      context.fillStyle = 'rgba(122, 91, 48, 0.08)';
      context.lineWidth = 1.5;
      revealRegions.forEach((region, index) => {
        for (const blob of region.blobs) {
          context.beginPath();
          context.ellipse(
            toViewportX(blob.x),
            toViewportY(blob.y),
            blob.rx * rect.width,
            blob.ry * rect.height,
            0,
            0,
            Math.PI * 2,
          );
          context.fill();
          context.stroke();
        }
        context.fillStyle = 'rgba(58, 50, 40, 0.9)';
        const labelBlob = region.blobs[0];
        context.fillText(
          `顯影 ${index + 1}`,
          toViewportX(labelBlob.x - labelBlob.rx) + 4,
          toViewportY(labelBlob.y - labelBlob.ry) + 14,
        );
        context.fillStyle = 'rgba(122, 91, 48, 0.08)';
      });

      if (this.latestState?.stage === 'INTERACT' || this.latestState?.stage === 'SEALING') {
        for (const word of words) {
          const pointX = rect.left + word.paintingPoint.x * rect.width;
          const pointY = rect.top + word.paintingPoint.y * rect.height;
          context.beginPath();
          context.arc(pointX, pointY, 12, 0, Math.PI * 2);
          context.stroke();
          const element = tuning.debug.showHitAreas
            ? [...this.verses.querySelectorAll('.interactive-word')]
              .find((item) => item.dataset.interactiveWord === word.word)
            : null;
          if (element) {
            const wordRect = element.getBoundingClientRect();
            const padding = tuning.wordHitPadding;
            context.strokeRect(
              wordRect.left - padding,
              wordRect.top - padding,
              wordRect.width + padding * 2,
              wordRect.height + padding * 2,
            );
          }
        }
      }

      context.fillStyle = 'rgba(58, 50, 40, 0.85)';
      context.fillText(`${this.latestState?.stage ?? 'IDLE'} · ${this.fps.toFixed(0)} FPS`, 16, 24);
    }

    if (!this.debug) {
      context.restore();
      return;
    }

    context.strokeStyle = 'rgba(230, 72, 48, 0.75)';
    context.fillStyle = 'rgba(58, 50, 40, 0.85)';
    context.lineWidth = 2;
    for (const hand of this.latestHands) {
      for (const landmark of hand.landmarks ?? []) {
        context.beginPath();
        context.arc(landmark.x, landmark.y, 2.5, 0, Math.PI * 2);
        context.fill();
      }
      const position = this.cursorPositions.get(hand.id);
      if (position) context.fillText(hand.gesture || '手部', position.x + 10, position.y - 10);
    }
    context.restore();
  }
}
