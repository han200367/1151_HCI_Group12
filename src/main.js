import { assets } from './config/assets.js';
import { EventBus } from './core/eventBus.js';
import { StateMachine } from './core/stateMachine.js';
import { GestureInterpreter } from './core/gestureInterpreter.js';
import { HandTracker } from './core/handTracker.js';
import { tuning } from './config/tuning.js';
import { DebugOverlay } from './ui/debugOverlay.js';
import { GestureGuide } from './ui/gestureGuide.js';
import { CameraPreview } from './ui/cameraPreview.js';
import { registerEffects } from './effects/registry.js';
import { triggerLocalVideo } from './effects/localVideos.js';
import './style.css';
import {
  playStampSound,
  playVerseSound,
  setupBackgroundMusic,
  unlockAudio,
} from './effects/audio.js';

const byId = (id) => document.getElementById(id);
const elements = {
  frame: byId('painting-frame'),
  painting: byId('painting'),
  paintingBase: byId('painting-base'),
  paintingReveal: byId('painting-reveal'),
  pineLayer: byId('layer-pine'),
  pineColorLayer: byId('layer-pine-color'),
  talkingMen: byId('anim-talking-men'),
  sleepingKid: byId('anim-sleeping-kid'),
  cloudEffects: byId('cloud-effects'),
  inkGuideCanvas: byId('ink-guide-canvas'),
  mistOverlay: byId('mist-overlay'),
  canvas: byId('gesture-canvas'),
  video: byId('camera-video'),
  paintingPoints: byId('painting-points'),
  endingOverlay: byId('ending-overlay'),
  handCursorCanvas: byId('hand-cursor-canvas'),
  seal: byId('seal'),
  verses: byId('verses'),
  inkMaskLayers: byId('ink-mask-layers'),
  wordEffects: byId('word-effects'),
  gestureGuide: byId('scroll-gesture-guide'),
  cameraPreview: byId('camera-preview'),
  cameraPreviewCanvas: byId('camera-preview-canvas'),
  cameraPreviewLabel: byId('camera-preview-label'),
};

const cachedWordRects = [];
const eventBus = new EventBus();
const machine = new StateMachine(eventBus, {
  getWordAtPoint: (x, y) => {
    const matches = [];
    for (const rect of cachedWordRects) {
      if (x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom) {
        matches.push({
          word: rect.word,
          verse: rect.verseIndex,
          distance: Math.hypot(x - (rect.left + rect.right) / 2, y - (rect.top + rect.bottom) / 2),
        });
      }
    }
    return matches.sort((left, right) => left.distance - right.distance)[0] ?? null;
  },
});

let wordRectMeasurementFrame = null;
let audioUnlockAttempted = false;
function clearCachedWordRects() {
  cachedWordRects.length = 0;
  if (wordRectMeasurementFrame !== null) {
    cancelAnimationFrame(wordRectMeasurementFrame);
    wordRectMeasurementFrame = null;
  }
}

function measureWordRects() {
  if (machine.stage !== 'INTERACT') {
    cachedWordRects.length = 0;
    return;
  }

  const padding = tuning.wordHitPadding;
  const rects = [...elements.verses.querySelectorAll('.interactive-word')].map((element) => {
    const rect = element.getBoundingClientRect();
    const transform = window.getComputedStyle(element).transform;
    const matrix = transform === 'none' ? null : new DOMMatrixReadOnly(transform);
    const scaleX = matrix ? Math.hypot(matrix.a, matrix.b) || 1 : 1;
    const scaleY = matrix ? Math.hypot(matrix.c, matrix.d) || 1 : 1;
    const width = rect.width / scaleX;
    const height = rect.height / scaleY;
    const left = rect.left - (matrix?.e ?? 0) + (rect.width - width) / 2;
    const top = rect.top - (matrix?.f ?? 0) + (rect.height - height) / 2;

    return {
      word: element.dataset.interactiveWord,
      verseIndex: Number(element.dataset.verseIndex),
      left: left - padding,
      right: left + width + padding,
      top: top - padding,
      bottom: top + height + padding,
    };
  });
  cachedWordRects.splice(0, cachedWordRects.length, ...rects);
}

function scheduleWordRectMeasurement() {
  if (machine.stage !== 'INTERACT' || wordRectMeasurementFrame !== null) return;
  wordRectMeasurementFrame = requestAnimationFrame(() => {
    wordRectMeasurementFrame = null;
    measureWordRects();
  });
}

let gestureGuide;
const interpreter = new GestureInterpreter((signal) => {
  if (!audioUnlockAttempted) {
    audioUnlockAttempted = true;
    unlockAudio();
  }
  machine.handle(signal);
  gestureGuide?.handleSignal(signal);
}, () => machine.stage);
const debugOverlay = new DebugOverlay({
  canvas: elements.canvas,
  cursorCanvas: elements.handCursorCanvas,
  frame: elements.frame,
  verses: elements.verses,
});
const cameraPreview = new CameraPreview({
  container: elements.cameraPreview,
  video: elements.video,
  canvas: elements.cameraPreviewCanvas,
  label: elements.cameraPreviewLabel,
});
setupBackgroundMusic();
registerEffects(eventBus, machine, elements);
const playedVerseSounds = new Set();
eventBus.on('verse:inscribed', ({ index }) => {
  if (playedVerseSounds.has(index)) return;
  playedVerseSounds.add(index);
  playVerseSound(index);
});
eventBus.on('session:reset', () => playedVerseSounds.clear());
eventBus.on('stage:change', ({ to }) => {
  if (to === 'STAMPED') playStampSound();
});
gestureGuide = new GestureGuide({
  element: elements.gestureGuide,
  bus: eventBus,
  stateMachine: machine,
});
eventBus.on('stage:change', ({ to }) => {
  if (to === 'INTERACT') scheduleWordRectMeasurement();
  else clearCachedWordRects();
});
eventBus.on('session:reset', clearCachedWordRects);
window.addEventListener('resize', scheduleWordRectMeasurement);
const wordRectObserver = new ResizeObserver(scheduleWordRectMeasurement);
wordRectObserver.observe(elements.painting);
wordRectObserver.observe(elements.verses);
document.fonts.ready.then(scheduleWordRectMeasurement);
eventBus.on('session:reset', () => interpreter.reset());

function resizeCanvas() {
  elements.canvas.width = window.innerWidth;
  elements.canvas.height = window.innerHeight;
  elements.canvas.style.width = '100vw';
  elements.canvas.style.height = '100vh';
  elements.canvas.getContext('2d').setTransform(1, 0, 0, 1, 0, 0);
  debugOverlay.draw();
}

// 互動影片等手勢模型載完才下載，避免開頁時跟模型搶頻寬。
let deferredVideosLoaded = false;
function loadDeferredVideos() {
  if (deferredVideosLoaded) return;
  deferredVideosLoaded = true;
  for (const video of [elements.talkingMen, elements.sleepingKid]) {
    video.preload = 'auto';
    video.load();
  }
}

let tracker;
let frameCount = 0;
let fpsStarted = performance.now();
let fps = 0;

async function startCamera() {
  try {
    tracker = new HandTracker({
      video: elements.video,
      onFrame: (hands, timestamp) => {
        debugOverlay.updateCursors(hands);
        cameraPreview.update(hands);
        interpreter.observeFrame(hands, timestamp);
        frameCount += 1;
        if (timestamp - fpsStarted >= 1000) {
          fps = frameCount * 1000 / (timestamp - fpsStarted);
          frameCount = 0;
          fpsStarted = timestamp;
        }
        debugOverlay.update({ hands, fps, state: machine });
      },
      onStatus: (status) => {
        if (status === 'camera-ready') cameraPreview.setStatus('手勢模型載入中…');
        if (status === 'tracking-ready') loadDeferredVideos();
      },
    });
    await tracker.start();
  } catch (error) {
    tracker?.stop();
    tracker = null;
    console.error('Unable to start MediaPipe hand tracking:', error);
    cameraPreview.setStatus('無法開啟相機', { error: true });
    loadDeferredVideos();
  }
}

function animate(now) {
  machine.tick(now);
  if (!tracker) {
    debugOverlay.updateCursors([]);
    debugOverlay.update({ hands: [], fps: 0, state: machine });
  }
  requestAnimationFrame(animate);
}

async function decodePaintingImages(images) {
  try {
    await Promise.all(images.map((image) => image.decode()));
    elements.painting.querySelector('.fallback-painting').hidden = true;
  } catch (error) {
    elements.painting.querySelector('.fallback-painting').hidden = false;
    console.warn(`Unable to decode painting asset: ${assets.painting}`, error);
  }
}

async function decodePineImages(images) {
  try {
    await Promise.all(images.map((image) => image.decode()));
  } catch (error) {
    console.warn(`Unable to decode pine layer assets: ${assets.pine}, ${assets.pineColor}`, error);
  }
}

async function loadPainting() {
  const paintingImages = [elements.paintingBase, elements.paintingReveal];
  const pineImages = [elements.pineLayer, elements.pineColorLayer];
  for (const image of paintingImages) image.src = assets.painting;
  elements.pineLayer.src = assets.pine;
  elements.pineColorLayer.src = assets.pineColor;
  await Promise.all([decodePaintingImages(paintingImages), decodePineImages(pineImages)]);
}
loadPainting();

const sealImage = new Image();
sealImage.onload = () => { elements.seal.src = assets.seal; };
sealImage.onerror = () => {
  elements.seal.hidden = true;
  console.warn(`Seal asset is missing: ${assets.seal}`);
};
sealImage.src = assets.seal;

const font = new FontFace('Calligraphy', `url("${assets.calligraphy}")`);
font.load().then((loadedFont) => document.fonts.add(loadedFont)).catch((error) => {
  console.warn('Calligraphy font unavailable; using the system serif font.', error);
});

window.addEventListener('keydown', (event) => {
  const key = event.key.toLowerCase();
  if (key === 'd') debugOverlay.setEnabled(!debugOverlay.debug);
  if (key === 'c') cameraPreview.setVisible(!cameraPreview.visible);
});

window.addEventListener('resize', resizeCanvas);
resizeCanvas();
startCamera();
requestAnimationFrame(animate);
