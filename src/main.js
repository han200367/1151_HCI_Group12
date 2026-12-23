import { assets } from './config/assets.js';
import { EventBus } from './core/eventBus.js';
import { StateMachine } from './core/stateMachine.js';
import { GestureInterpreter } from './core/gestureInterpreter.js';
import { HandTracker } from './core/handTracker.js';
import { tuning } from './config/tuning.js';
import { DebugOverlay } from './ui/debugOverlay.js';
import { registerEffects } from './effects/registry.js';
import { triggerLocalVideo } from './effects/localVideos.js';
import './style.css';
import { setupAudioButton } from './effects/audio.js';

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
  audioToggle: byId('audio-toggle'),
};

const eventBus = new EventBus();
const machine = new StateMachine(eventBus, {
  getWordAtPoint: (x, y) => {
    const matches = [];
    for (const element of elements.verses.querySelectorAll('.interactive-word')) {
      const rect = element.getBoundingClientRect();
      const padding = tuning.wordHitPadding;
      if (x >= rect.left - padding && x <= rect.right + padding
        && y >= rect.top - padding && y <= rect.bottom + padding) {
        matches.push({
          word: element.dataset.interactiveWord,
          verse: Number(element.dataset.verseIndex),
          distance: Math.hypot(x - (rect.left + rect.width / 2), y - (rect.top + rect.height / 2)),
        });
      }
    }
    return matches.sort((left, right) => left.distance - right.distance)[0] ?? null;
  },
});
const interpreter = new GestureInterpreter((signal) => {
  machine.handle(signal);
}, () => machine.stage);
const debugOverlay = new DebugOverlay({
  canvas: elements.canvas,
  cursorCanvas: elements.handCursorCanvas,
  frame: elements.frame,
  verses: elements.verses,
});
setupAudioButton(elements.audioToggle);
registerEffects(eventBus, machine, elements);
eventBus.on('session:reset', () => interpreter.reset());

function resizeCanvas() {
  elements.canvas.width = window.innerWidth;
  elements.canvas.height = window.innerHeight;
  elements.canvas.style.width = '100vw';
  elements.canvas.style.height = '100vh';
  elements.canvas.getContext('2d').setTransform(1, 0, 0, 1, 0, 0);
  debugOverlay.draw();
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
        interpreter.observeFrame(hands, timestamp);
        frameCount += 1;
        if (timestamp - fpsStarted >= 1000) {
          fps = frameCount * 1000 / (timestamp - fpsStarted);
          frameCount = 0;
          fpsStarted = timestamp;
        }
        debugOverlay.update({ hands, fps, state: machine });
      },
    });
    await tracker.start();
  } catch (error) {
    tracker?.stop();
    tracker = null;
    console.error('Unable to start MediaPipe hand tracking:', error);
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
  if (event.key.toLowerCase() === 'd') debugOverlay.setEnabled(!debugOverlay.debug);
});

window.addEventListener('resize', resizeCanvas);
resizeCanvas();
startCamera();
requestAnimationFrame(animate);
