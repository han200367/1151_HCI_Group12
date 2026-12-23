import { verseLines } from '../config/verses.js';
import { words } from '../config/words.js';
import { revealRegions } from '../config/revealRegions.js';
import { playWordSound } from './audio.js';
import { resetLocalVideos, triggerLocalVideo } from './localVideos.js';

const svgNamespace = 'http://www.w3.org/2000/svg';
const MIST_BLUR_PX = 3.5;
const stageAppearance = {
  IDLE: { mist: 0.6, saturation: 0.35, contrast: 0.92 },
  VERSE_1: { mist: 0.45, saturation: 0.48, contrast: 0.94 },
  VERSE_2: { mist: 0.3, saturation: 0.62, contrast: 0.96 },
  VERSE_3: { mist: 0.15, saturation: 0.78, contrast: 0.98 },
  VERSE_4: { mist: 0.05, saturation: 0.9, contrast: 0.99 },
  INTERACT: { mist: 0, saturation: 1, contrast: 1 },
  SEALING: { mist: 0, saturation: 1, contrast: 1 },
  STAMPED: { mist: 0, saturation: 1, contrast: 1 },
};

export const effects = {
  onVerseInscribed() { },
  onWordPinched() { },
  onSealProgress() { },
  onSealStamped() { },
  onReset() { },
};

export function registerEffects(bus, stateMachine, elements) {
  elements.mistOverlay.style.setProperty('--mist-blur', `${MIST_BLUR_PX}px`);
  const renderedVerses = new Map();
  const highlightTimeouts = new Map();
  const inkLayers = new Map();
  const inkEntranceFrames = new Set();
  const inkExpansionTimeouts = new Map();
  const wordEffectElements = new Map();
  const inkGuideCanvas = elements.inkGuideCanvas;
  const inkGuideContext = inkGuideCanvas.getContext('2d');
  const inkGuideBrushes = Array.from({ length: 3 }, (_, index) => {
    const brushCanvas = document.createElement('canvas');
    brushCanvas.width = 64;
    brushCanvas.height = 64;
    const brushContext = brushCanvas.getContext('2d');
    if (!brushContext) {
      console.error('Unable to initialize an ink guide brush texture.');
      return null;
    }

    const centerX = 32 + (index - 1) * 2;
    const centerY = 32 + (1 - index) * 1.5;
    const baseGradient = brushContext.createRadialGradient(centerX, centerY, 1, 32, 32, 30);
    baseGradient.addColorStop(0, 'rgba(48, 43, 37, 0.76)');
    baseGradient.addColorStop(0.38, 'rgba(48, 43, 37, 0.38)');
    baseGradient.addColorStop(0.78, 'rgba(48, 43, 37, 0.09)');
    baseGradient.addColorStop(1, 'rgba(48, 43, 37, 0)');
    brushContext.fillStyle = baseGradient;
    brushContext.fillRect(0, 0, 64, 64);

    const washGradient = brushContext.createRadialGradient(
      24 + index * 6, 27 + (index % 2) * 5, 0, 31, 32, 23,
    );
    washGradient.addColorStop(0, 'rgba(48, 43, 37, 0.24)');
    washGradient.addColorStop(0.72, 'rgba(48, 43, 37, 0.08)');
    washGradient.addColorStop(1, 'rgba(48, 43, 37, 0)');
    brushContext.fillStyle = washGradient;
    brushContext.fillRect(0, 0, 64, 64);

    for (let grain = 0; grain < 48; grain += 1) {
      const angle = Math.random() * Math.PI * 2;
      const radius = 13 + Math.random() * 17;
      const grainX = 32 + Math.cos(angle) * radius;
      const grainY = 32 + Math.sin(angle) * radius;
      brushContext.fillStyle = `rgba(48, 43, 37, ${0.025 + Math.random() * 0.055})`;
      brushContext.beginPath();
      brushContext.arc(grainX, grainY, 0.35 + Math.random() * 1.15, 0, Math.PI * 2);
      brushContext.fill();
    }
    return brushCanvas;
  }).filter(Boolean);
  const inkGuideParticles = [];
  const inkGuideBristles = [];
  const inkGuideGuides = [];
  const inkGuideBlooms = [];
  const INK = {
    stampSpacing: 2,
    bristleSpacing: 4,
    bristleCount: 6,
    maxParticles: 1500,
    maxBristles: 1200,
    dustPerGuide: 70,
  };
  const smoothstep = (a, b, x) => {
    const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
  };
  const pressureAt = (t) => 0.4 + 0.6 * Math.sin(Math.PI * Math.min(1, Math.max(0, t))) ** 0.6;
  const hash1 = (n) => {
    const s = Math.sin(n * 127.1) * 43758.5453;
    return s - Math.floor(s);
  };
  const noise1 = (x) => {
    const i = Math.floor(x);
    const f = x - i;
    const u = f * f * (3 - 2 * f);
    return hash1(i) * (1 - u) + hash1(i + 1) * u;
  };
  let inkGuideFrame = null;
  let pineColorHoldTimeout;
  let pineColorFadeInFallback;
  let pineColorTransitionEnd;
  const wordEffectStyles = {
    '雲': { className: 'cloud' },
  };

  if (!inkGuideContext) console.error('Unable to initialize the ink guide canvas.');

  const fitInkGuideCanvas = () => {
    const rect = elements.painting.getBoundingClientRect();
    const pixelRatio = window.devicePixelRatio || 1;
    const width = Math.max(1, Math.round(rect.width * pixelRatio));
    const height = Math.max(1, Math.round(rect.height * pixelRatio));
    if (inkGuideCanvas.width !== width) inkGuideCanvas.width = width;
    if (inkGuideCanvas.height !== height) inkGuideCanvas.height = height;
    inkGuideContext.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
    return rect;
  };

  const clearInkGuide = () => {
    if (inkGuideFrame !== null) cancelAnimationFrame(inkGuideFrame);
    inkGuideFrame = null;
    inkGuideParticles.length = 0;
    inkGuideBristles.length = 0;
    inkGuideGuides.length = 0;
    inkGuideBlooms.length = 0;
    if (!inkGuideContext) return;
    inkGuideContext.setTransform(1, 0, 0, 1, 0, 0);
    inkGuideContext.clearRect(0, 0, inkGuideCanvas.width, inkGuideCanvas.height);
  };

  const pointOnInkGuide = (samples, distance) => {
    let low = 0;
    let high = samples.length - 1;
    while (low < high) {
      const middle = Math.floor((low + high) / 2);
      if (samples[middle].distance < distance) low = middle + 1;
      else high = middle;
    }
    const after = samples[low];
    const before = samples[Math.max(0, low - 1)];
    const segmentLength = after.distance - before.distance;
    const ratio = segmentLength ? (distance - before.distance) / segmentLength : 0;
    const dx = after.x - before.x;
    const dy = after.y - before.y;
    return {
      x: before.x + dx * ratio,
      y: before.y + dy * ratio,
      angle: Math.atan2(dy, dx),
    };
  };

  const addInkDab = (guide, distance, bornAt, isHead = false) => {
    if (inkGuideParticles.length >= INK.maxParticles || (!isHead && Math.random() < 0.045)) return;
    const point = pointOnInkGuide(guide.samples, distance);
    const jitter = isHead ? 0.8 : 1.5;
    const t = distance / guide.length;
    const wet = 1 - 0.65 * smoothstep(0.4, 1, t);
    const lifetime = 440 + Math.random() * 180;
    const size = guide.baseSize * pressureAt(t) * (0.85 + Math.random() * 0.3);
    const particle = {
      x: point.x + (Math.random() - 0.5) * jitter,
      y: point.y + (Math.random() - 0.5) * jitter,
      angle: point.angle + (Math.random() - 0.5) * 0.45,
      bornAt,
      lifetime,
      size,
      alpha: (0.09 + Math.random() * 0.06) * wet,
      brushIndex: Math.floor(Math.random() * inkGuideBrushes.length),
    };
    inkGuideParticles.push(particle);
    if (Math.random() < 0.33 && inkGuideParticles.length < INK.maxParticles) {
      inkGuideParticles.push({
        ...particle,
        lifetime: lifetime + 180,
        size: size * 2.4,
        alpha: 0.022 + Math.random() * 0.02,
        isWaterHalo: true,
      });
    }
  };

  const addInkDust = (guide, distance, bornAt) => {
    if (guide.dustEmitted >= INK.dustPerGuide
      || inkGuideParticles.length >= INK.maxParticles) return;
    guide.dustEmitted += 1;
    const point = pointOnInkGuide(guide.samples, distance);
    const drift = (Math.random() - 0.5) * 16;
    inkGuideParticles.push({
      x: point.x + Math.cos(point.angle + Math.PI / 2) * drift,
      y: point.y + Math.sin(point.angle + Math.PI / 2) * drift,
      angle: Math.random() * Math.PI * 2,
      bornAt,
      lifetime: 900 + Math.random() * 800,
      size: 12 + Math.random() * 16,
      alpha: 0.03 + Math.random() * 0.04,
      brushIndex: Math.floor(Math.random() * inkGuideBrushes.length),
      driftX: (Math.random() - 0.5) * 36,
      driftY: -6 - Math.random() * 18,
      curlAmplitude: 10 + Math.random() * 18,
      curlPhase: Math.random() * Math.PI * 2,
      isDust: true,
    });
  };

  const addDryBristles = (guide, distance, bornAt) => {
    if (inkGuideBristles.length >= INK.maxBristles) return;
    const t = distance / guide.length;
    const dryness = 0.2 + 0.4 * t;
    const point = pointOnInkGuide(guide.samples, distance);
    const normalX = -Math.sin(point.angle);
    const normalY = Math.cos(point.angle);

    for (let index = 0; index < INK.bristleCount; index += 1) {
      if (inkGuideBristles.length >= INK.maxBristles) break;
      const ink = noise1(guide.seed + distance * 0.13 + index * 2.71);
      if (ink < dryness) continue;
      const sideOffset = (index - (INK.bristleCount - 1) / 2) * 2.1;
      const alongJitter = (Math.random() - 0.5) * 8;
      inkGuideBristles.push({
        x: point.x + normalX * sideOffset + Math.cos(point.angle) * alongJitter,
        y: point.y + normalY * sideOffset + Math.sin(point.angle) * alongJitter,
        angle: point.angle + (Math.random() - 0.5) * 0.18,
        length: 6 + Math.random() * 5,
        width: 0.8 + Math.random() * 1.5,
        alpha: 0.28 + ink * 0.3,
        bornAt,
        lifetime: 380 + Math.random() * 160,
      });
    }
  };
  const drawInkGuide = (timestamp) => {
    inkGuideFrame = null;
    if (!inkGuideContext || !inkGuideBrushes.length) return;

    const paintingRect = fitInkGuideCanvas();
    if (!paintingRect.width || !paintingRect.height) {
      inkGuideParticles.length = 0;
      inkGuideBristles.length = 0;
      inkGuideGuides.length = 0;
      inkGuideBlooms.length = 0;
      inkGuideContext.clearRect(0, 0, inkGuideCanvas.width, inkGuideCanvas.height);
      return;
    }

    inkGuideContext.clearRect(0, 0, paintingRect.width, paintingRect.height);

    for (let index = inkGuideParticles.length - 1; index >= 0; index -= 1) {
      if (timestamp - inkGuideParticles[index].bornAt >= inkGuideParticles[index].lifetime) {
        inkGuideParticles.splice(index, 1);
      }
    }
    for (let index = inkGuideBristles.length - 1; index >= 0; index -= 1) {
      if (timestamp - inkGuideBristles[index].bornAt >= inkGuideBristles[index].lifetime) {
        inkGuideBristles.splice(index, 1);
      }
    }

    for (let index = inkGuideGuides.length - 1; index >= 0; index -= 1) {
      const guide = inkGuideGuides[index];
      const elapsed = timestamp - guide.startedAt;
      const progress = Math.min(1, Math.max(0, elapsed / guide.duration));
      const easedProgress = progress * progress * (3 - 2 * progress);
      const headDistance = guide.length * easedProgress;
      const previousHeadDistance = guide.lastHeadDistance;
      const headDistanceDelta = headDistance - previousHeadDistance;
      const previousFrameTimestamp = guide.lastFrameTimestamp;
      const frameDuration = timestamp - previousFrameTimestamp;
      const stampTimeAt = (distance) => {
        const ratio = headDistanceDelta > 0
          ? Math.min(1, Math.max(0, (distance - previousHeadDistance) / headDistanceDelta))
          : 1;
        return previousFrameTimestamp + frameDuration * ratio;
      };

      while (guide.nextStampDistance <= headDistance) {
        const stampDistance = guide.nextStampDistance;
        addInkDab(guide, stampDistance, stampTimeAt(stampDistance));
        guide.lastStampDistance = guide.nextStampDistance;
        guide.nextStampDistance += INK.stampSpacing;
      }
      while (guide.nextBristleDistance <= headDistance) {
        const bristleDistance = guide.nextBristleDistance;
        addDryBristles(guide, bristleDistance, stampTimeAt(bristleDistance));
        guide.nextBristleDistance += INK.bristleSpacing;
      }
      while (guide.nextDustDistance <= headDistance
        && guide.dustEmitted < INK.dustPerGuide) {
        const dustDistance = guide.nextDustDistance;
        addInkDust(guide, dustDistance, stampTimeAt(dustDistance));
        guide.nextDustDistance += guide.length / INK.dustPerGuide;
      }

      if (progress >= 1) {
        if (guide.length - guide.lastStampDistance > 0.5) {
          addInkDab(guide, guide.length, stampTimeAt(guide.length), true);
        }
        for (let bloomIndex = 0; bloomIndex < 3; bloomIndex += 1) {
          inkGuideBlooms.push({
            x: guide.x2,
            y: guide.y2,
            startedAt: timestamp + bloomIndex * 80,
            lifetime: 700 + bloomIndex * 220,
            size: Math.max(90, guide.bloomSize) * (0.85 + bloomIndex * 0.3),
            brushIndex: Math.floor(Math.random() * inkGuideBrushes.length),
          });
        }
        guide.onArrival();
        inkGuideGuides.splice(index, 1);
      } else {
        guide.lastHeadDistance = headDistance;
        guide.lastFrameTimestamp = timestamp;
      }
    }

    const pr = window.devicePixelRatio || 1;
    let remaining = 0;
    for (const particle of inkGuideParticles) {
      const age = timestamp - particle.bornAt;
      const lifeProgress = Math.min(1, age / particle.lifetime);
      const fade = (1 - lifeProgress * lifeProgress) * Math.min(1, age / 90);
      const size = particle.isDust ? particle.size * (0.7 + 0.9 * lifeProgress) : particle.size;
      const drift = particle.isDust ? lifeProgress : 0;
      const curl = particle.isDust
        ? Math.sin(drift * 4 + particle.curlPhase) * particle.curlAmplitude * drift
        : 0;
      const x = particle.x + (particle.driftX ?? 0) * drift - curl * Math.sin(particle.angle);
      const y = particle.y + (particle.driftY ?? 0) * drift + curl * Math.cos(particle.angle);
      const c = Math.cos(particle.angle);
      const s = Math.sin(particle.angle);
      inkGuideContext.setTransform(pr * c, pr * s, -pr * s, pr * c, pr * x, pr * y);
      inkGuideContext.globalAlpha = particle.alpha * fade;
      inkGuideContext.drawImage(
        inkGuideBrushes[particle.brushIndex],
        -size / 2,
        -size / 2,
        size,
        size,
      );
      inkGuideParticles[remaining++] = particle;
    }
    inkGuideParticles.length = remaining;

    inkGuideContext.setTransform(pr, 0, 0, pr, 0, 0);
    inkGuideContext.lineCap = 'round';
    let remainingBristles = 0;
    for (const bristle of inkGuideBristles) {
      const lifeProgress = Math.min(1, (timestamp - bristle.bornAt) / bristle.lifetime);
      inkGuideContext.globalAlpha = bristle.alpha * (1 - lifeProgress * lifeProgress);
      inkGuideContext.strokeStyle = 'rgb(48, 43, 37)';
      inkGuideContext.lineWidth = bristle.width;
      inkGuideContext.beginPath();
      inkGuideContext.moveTo(bristle.x, bristle.y);
      inkGuideContext.lineTo(
        bristle.x + Math.cos(bristle.angle) * bristle.length,
        bristle.y + Math.sin(bristle.angle) * bristle.length,
      );
      inkGuideContext.stroke();
      inkGuideBristles[remainingBristles++] = bristle;
    }
    inkGuideBristles.length = remainingBristles;

    let bloomRemaining = 0;
    for (const bloom of inkGuideBlooms) {
      if (timestamp < bloom.startedAt) {
        inkGuideBlooms[bloomRemaining++] = bloom;
        continue;
      }
      const progress = (timestamp - bloom.startedAt) / bloom.lifetime;
      if (progress >= 1) continue;
      const easedProgress = progress * progress * (3 - 2 * progress);
      const size = bloom.size * (0.25 + easedProgress * 0.9);
      inkGuideContext.globalAlpha = 0.26 * (1 - easedProgress);
      inkGuideContext.drawImage(
        inkGuideBrushes[bloom.brushIndex],
        bloom.x - size / 2,
        bloom.y - size / 2,
        size,
        size,
      );
      inkGuideBlooms[bloomRemaining++] = bloom;
    }
    inkGuideBlooms.length = bloomRemaining;
    inkGuideContext.globalAlpha = 1;

    if (inkGuideParticles.length || inkGuideBristles.length
      || inkGuideGuides.length || inkGuideBlooms.length) {
      inkGuideFrame = requestAnimationFrame(drawInkGuide);
    } else {
      inkGuideContext.clearRect(0, 0, paintingRect.width, paintingRect.height);
    }
  };

  const appendInkGuide = (wordElement, targetElement, onArrival) => {
    if (!wordElement || !targetElement || !inkGuideContext || !inkGuideBrushes.length) return false;

    const paintingRect = elements.painting.getBoundingClientRect();
    const sourceRect = wordElement.getBoundingClientRect();
    const targetRect = targetElement.getBoundingClientRect();
    if (!paintingRect.width || !paintingRect.height
      || !sourceRect.width || !sourceRect.height
      || !targetRect.width || !targetRect.height) return false;

    const x1 = sourceRect.left + sourceRect.width / 2 - paintingRect.left;
    const y1 = sourceRect.top + sourceRect.height / 2 - paintingRect.top;
    const x2 = targetRect.left + targetRect.width / 2 - paintingRect.left;
    const y2 = targetRect.top + targetRect.height / 2 - paintingRect.top;
    const dx = x2 - x1;
    const dy = y2 - y1;
    const distance = Math.hypot(dx, dy);
    if (!distance) return false;
    const normalX = -dy / distance;
    const normalY = dx / distance;
    const bend = Math.min(95, distance * 0.18);
    const control1 = { x: x1 + dx / 3 + normalX * bend, y: y1 + dy / 3 + normalY * bend };
    const control2 = { x: x1 + dx * 2 / 3 - normalX * bend, y: y1 + dy * 2 / 3 - normalY * bend };
    const phase = Math.random() * Math.PI * 2;
    const pointAt = (t) => {
      const inverse = 1 - t;
      const x = inverse ** 3 * x1
        + 3 * inverse ** 2 * t * control1.x
        + 3 * inverse * t ** 2 * control2.x
        + t ** 3 * x2;
      const y = inverse ** 3 * y1
        + 3 * inverse ** 2 * t * control1.y
        + 3 * inverse * t ** 2 * control2.y
        + t ** 3 * y2;
      const wave = 22 * Math.sin(Math.PI * t) * (
        Math.sin(2 * Math.PI * t + phase)
        + 0.35 * Math.sin(4 * Math.PI * t + phase * 1.7)
      );
      return { x: x + normalX * wave, y: y + normalY * wave };
    };
    const samples = [];
    let length = 0;
    for (let index = 0; index <= 240; index += 1) {
      const point = pointAt(index / 240);
      if (index > 0) {
        const previous = samples[index - 1];
        length += Math.hypot(point.x - previous.x, point.y - previous.y);
      }
      samples.push({ ...point, distance: length });
    }
    const startedAt = performance.now();
    const guide = {
      samples,
      length,
      x2,
      y2,
      startedAt,
      duration: 1500,
      seed: Math.random() * 1000,
      baseSize: 30,
      nextStampDistance: INK.stampSpacing,
      nextBristleDistance: 0,
      lastStampDistance: 0,
      nextDustDistance: Math.max(8, length / INK.dustPerGuide),
      dustEmitted: 0,
      lastHeadDistance: 0,
      lastFrameTimestamp: startedAt,
      bloomSize: Math.max(targetRect.width, targetRect.height) * 1.15,
      onArrival,
    };
    inkGuideGuides.push(guide);
    fitInkGuideCanvas();
    if (inkGuideFrame === null) inkGuideFrame = requestAnimationFrame(drawInkGuide);
    return true;
  };

  const schedulePineColorFadeOut = () => {
    window.clearTimeout(pineColorHoldTimeout);
    pineColorHoldTimeout = window.setTimeout(() => {
      elements.pineColorLayer.classList.remove('is-coloring');
      elements.pineColorLayer.classList.add('is-fading');
      pineColorHoldTimeout = null;
    }, 3000);
  };
  const finishPineColorFadeIn = () => {
    if (!pineColorTransitionEnd) return;
    elements.pineColorLayer.removeEventListener('transitionend', pineColorTransitionEnd);
    pineColorTransitionEnd = null;
    window.clearTimeout(pineColorFadeInFallback);
    pineColorFadeInFallback = null;
    schedulePineColorFadeOut();
  };
  const triggerPineColor = () => {
    const layer = elements.pineColorLayer;
    if (!layer) return;

    window.clearTimeout(pineColorHoldTimeout);
    const alreadyColored = !pineColorTransitionEnd
      && layer.classList.contains('is-coloring')
      && Number.parseFloat(window.getComputedStyle(layer).opacity) >= 0.45;
    layer.classList.remove('is-fading');
    layer.classList.add('is-coloring');

    if (pineColorTransitionEnd) return;
    if (alreadyColored) {
      schedulePineColorFadeOut();
      return;
    }

    pineColorTransitionEnd = (event) => {
      if (event.target === layer && event.propertyName === 'opacity') finishPineColorFadeIn();
    };
    layer.addEventListener('transitionend', pineColorTransitionEnd);
    const fadeInDuration = window.getComputedStyle(layer)
      .getPropertyValue('--pine-color-fade-in-duration').trim();
    const durationValue = Number.parseFloat(fadeInDuration);
    const fallbackDuration = fadeInDuration.endsWith('ms')
      ? durationValue
      : durationValue * 1000;
    pineColorFadeInFallback = window.setTimeout(
      finishPineColorFadeIn,
      fallbackDuration + 100,
    );
  };

  const triggerWordEffect = (word, verseIndex, wordElement) => {
    if (word === '松') {
      triggerPineColor();
      playWordSound(word);
      return;
    }

    const localVideo = {
      '幽人': elements.talkingMen,
      '奚僮': elements.sleepingKid,
    }[word];
    if (localVideo) {
      const playLocalVideo = () => {
        triggerLocalVideo(localVideo).catch((error) => {
          console.error(`Unable to play local animation for "${word}":`, error);
        });
      };
      if (!appendInkGuide(wordElement, localVideo, playLocalVideo)) playLocalVideo();
      playWordSound(word);
      return;
    }

    const config = wordEffectStyles[word];
    if (!config) {
      playWordSound(word);
      return;
    }
    const effectContainer = config.className === 'cloud'
      ? elements.cloudEffects
      : elements.wordEffects;
    if (!effectContainer) return;

    let effect = wordEffectElements.get(word);

    if (!effect) {
      const wordConfig = words.find(
        (item) => item.word === word && item.verse === verseIndex
      );
      if (!wordConfig) return;

      effect = document.createElement('div');
      effect.className = `word-effect word-effect--${config.className}`;

      if (config.className === 'cloud') {
        for (const layer of ['primary', 'secondary']) {
          const cloud = document.createElement('div');
          cloud.className = `cloud-mist cloud-mist--${layer}`;
          effect.append(cloud);
        }
      }

      const left = `${wordConfig.paintingPoint.x * 100}%`;
      const top = `${wordConfig.paintingPoint.y * 100}%`;
      if (config.className === 'cloud') {
        effect.style.left = `calc(${left} + var(--cloud-offset-left))`;
        effect.style.top = `calc(${top} + var(--cloud-offset-top))`;
      } else {
        effect.style.left = left;
        effect.style.top = top;
      }

      effectContainer.append(effect);
      wordEffectElements.set(word, effect);
    }

    // 強制取消舊動畫，再重新播放
    effect.classList.remove('is-replaying');
    effect.style.animation = 'none';
    void effect.offsetHeight;
    effect.style.animation = '';
    effect.classList.add('is-replaying');

    playWordSound(word);
  };

  let hoveredWordElement = null;
  const scheduleEntrance = (element) => {
    requestAnimationFrame(() => requestAnimationFrame(() => element.classList.add('is-entering')));
  };
  const clearHighlights = () => {
    for (const timeout of highlightTimeouts.values()) window.clearTimeout(timeout);
    highlightTimeouts.clear();
    for (const element of [
      ...elements.verses.querySelectorAll('.interactive-word'),
      ...elements.paintingPoints.querySelectorAll('.painting-point'),
    ]) {
      element.classList.remove('is-highlighted');
      element.classList.remove('is-hovered');
      element.classList.remove('is-cooling');
      element.classList.remove('is-active-word');
    }
    hoveredWordElement = null;
  };
  const findWordElement = (word, verseIndex) => [...elements.verses.querySelectorAll('.interactive-word')]
    .find((element) => element.dataset.interactiveWord === word
      && Number(element.dataset.verseIndex) === verseIndex);
  const highlight = (element) => {
    if (!element) return;
    const previousTimeout = highlightTimeouts.get(element);
    if (previousTimeout !== undefined) window.clearTimeout(previousTimeout);
    element.classList.remove('is-highlighted');
    void element.offsetWidth;
    element.classList.add('is-highlighted');
    const timeout = window.setTimeout(() => {
      element.classList.remove('is-highlighted');
      highlightTimeouts.delete(element);
    }, element.classList.contains('painting-point') ? 1800 : 1400);
    highlightTimeouts.set(element, timeout);
  };
  const appendInkRegion = (index) => {
    if (inkLayers.has(index)) return;
    const region = revealRegions[index];
    if (!region) return;

    const layer = document.createElementNS(svgNamespace, 'g');
    layer.classList.add('ink-region');
    layer.dataset.verseIndex = String(index);
    const appendBlob = (blob) => {
      const inkBlob = document.createElementNS(svgNamespace, 'g');
      inkBlob.classList.add('ink-blob');
      inkBlob.style.setProperty('--ink-delay', `${blob.delay}ms`);
      inkBlob.style.setProperty('--ink-duration', `${blob.duration}ms`);
      inkBlob.style.setProperty('--ink-start-scale', String(blob.scale));
      inkBlob.setAttribute('transform', `rotate(${blob.rotation} ${blob.x} ${blob.y})`);

      const filteredInk = document.createElementNS(svgNamespace, 'g');
      filteredInk.setAttribute('filter', 'url(#ink-displacement)');
      const ellipse = document.createElementNS(svgNamespace, 'ellipse');
      ellipse.setAttribute('cx', String(blob.x));
      ellipse.setAttribute('cy', String(blob.y));
      ellipse.setAttribute('rx', String(blob.rx));
      ellipse.setAttribute('ry', String(blob.ry));
      ellipse.setAttribute('fill', 'white');
      filteredInk.append(ellipse);
      inkBlob.append(filteredInk);
      layer.append(inkBlob);
    };

    for (const blob of region.blobs) appendBlob(blob);
    for (const blob of region.finishBlobs ?? []) appendBlob(blob);

    elements.inkMaskLayers.append(layer);
    inkLayers.set(index, layer);
    if (region.expansionDelay !== undefined) {
      const timeout = window.setTimeout(() => {
        inkExpansionTimeouts.delete(index);
        elements.mistOverlay.style.visibility = 'hidden';
        layer.style.setProperty('--ink-expansion-duration', `${region.expansionDuration}ms`);
        layer.style.setProperty('--ink-expand-scale', String(region.expansionScale));
        layer.classList.add('is-expanding');
      }, region.expansionDelay);
      inkExpansionTimeouts.set(index, timeout);
    }
    const frame = requestAnimationFrame(() => {
      inkEntranceFrames.delete(frame);
      if (layer.isConnected) layer.classList.add('is-visible');
    });
    inkEntranceFrames.add(frame);
  };
  const clearInkRegions = () => {
    for (const frame of inkEntranceFrames) cancelAnimationFrame(frame);
    inkEntranceFrames.clear();
    for (const timeout of inkExpansionTimeouts.values()) window.clearTimeout(timeout);
    inkExpansionTimeouts.clear();
    inkLayers.clear();
    elements.inkMaskLayers.replaceChildren();
  };
  const renderState = () => {
    const appearance = stageAppearance[stateMachine.stage] ?? stageAppearance.IDLE;
    elements.mistOverlay.style.opacity = String(appearance.mist);
    elements.paintingReveal.style.filter = `saturate(${appearance.saturation}) contrast(${appearance.contrast})`;
    elements.pineLayer.style.filter = `saturate(${appearance.saturation}) contrast(${appearance.contrast})`;

    const sealOpacity = stateMachine.stage === 'STAMPED'
      ? '1'
      : stateMachine.stage === 'SEALING'
        ? String(stateMachine.fistProgress)
        : '0';
    elements.seal.style.transition = sealOpacity === '0' ? 'none' : 'opacity 160ms linear';
    elements.seal.style.opacity = sealOpacity;
  };

  elements.mistOverlay.addEventListener('transitionend', (event) => {
    if (event.target !== elements.mistOverlay || event.propertyName !== 'opacity') return;
    if (Number.parseFloat(elements.mistOverlay.style.opacity) === 0) {
      elements.mistOverlay.style.visibility = 'hidden';
    }
  });

  bus.on('stage:change', renderState);
  bus.on('verse:inscribed', ({ index }) => {
    if (renderedVerses.has(index)) return;
    effects.onVerseInscribed(index);
    const isFinalVerse = index === 3;
    let verseAnimationComplete = !isFinalVerse;
    let inkExpansionComplete = !isFinalVerse;
    let finalVerseCompletionSent = false;
    const completeFinalVerseWhenReady = () => {
      if (!isFinalVerse || !verseAnimationComplete || !inkExpansionComplete
        || finalVerseCompletionSent) return;
      finalVerseCompletionSent = true;
      bus.emit('verse:visuals-complete', { index });
    };
    const verse = document.createElement('div');
    verse.className = 'verse-line';
    verse.dataset.index = String(index);
    if (isFinalVerse) {
      verse.addEventListener('animationend', (event) => {
        if (event.target !== verse || event.animationName !== 'verseFadeIn') return;
        verse.classList.remove('is-entering');
        verse.classList.add('is-entered');
        verseAnimationComplete = true;
        completeFinalVerseWhenReady();
      }, { once: true });
    }
    const line = verseLines[index];
    const lineWords = words
      .filter((item) => item.verse === index)
      .sort((left, right) => right.word.length - left.word.length);
    for (let cursor = 0; cursor < line.length;) {
      const match = lineWords.find((item) => line.startsWith(item.word, cursor));
      if (match) {
        const target = document.createElement('span');
        target.className = 'interactive-word';
        target.textContent = match.word;
        target.dataset.interactiveWord = match.word;
        target.dataset.verseIndex = String(match.verse);
        verse.append(target);
        cursor += match.word.length;
      } else {
        verse.append(document.createTextNode(line[cursor]));
        cursor += 1;
      }
    }
    elements.verses.append(verse);
    renderedVerses.set(index, verse);
    scheduleEntrance(verse);
    appendInkRegion(index);
    if (isFinalVerse) {
      const finalInkLayer = inkLayers.get(index);
      const expansionBlobs = [...finalInkLayer.querySelectorAll('.ink-blob')];
      const completedBlobs = new Set();
      finalInkLayer.addEventListener('transitionend', (event) => {
        if (!finalInkLayer.classList.contains('is-expanding')
          || event.propertyName !== 'transform'
          || !expansionBlobs.includes(event.target)) return;
        completedBlobs.add(event.target);
        if (completedBlobs.size !== expansionBlobs.length) return;
        inkExpansionComplete = true;
        completeFinalVerseWhenReady();
      });
    }
    renderState();
  });
  bus.on('word:pinched', ({ verseIndex, word }) => {
    const wordElement = findWordElement(word, verseIndex);
    effects.onWordPinched(verseIndex, word);
    triggerWordEffect(word, verseIndex, wordElement);
    const point = [...elements.paintingPoints.querySelectorAll('.painting-point')]
      .find((element) => element.dataset.paintingWord === word
        && Number(element.dataset.verseIndex) === verseIndex);
    if (word !== '幽人' && word !== '奚僮') {
      highlight(point);
    } else {
      point?.classList.remove('is-highlighted');
    }
    renderState();
  });
  bus.on('cooldown:start', ({ word, verseIndex }) => {
    for (const element of elements.verses.querySelectorAll('.interactive-word')) {
      const activeWord = element.dataset.interactiveWord === word
        && Number(element.dataset.verseIndex) === verseIndex;
      element.classList.toggle('is-active-word', activeWord);
      element.classList.toggle('is-cooling', !activeWord);
    }
  });
  const clearCooldownClasses = () => {
    for (const element of elements.verses.querySelectorAll('.interactive-word')) {
      element.classList.remove('is-cooling', 'is-active-word');
    }
  };
  bus.on('cooldown:end', clearCooldownClasses);
  bus.on('word:hover', ({ word }) => {
    const nextElement = word
      ? [...elements.verses.querySelectorAll('.interactive-word')]
        .find((element) => element.dataset.interactiveWord === word) ?? null
      : null;
    if (nextElement === hoveredWordElement) return;
    hoveredWordElement?.classList.remove('is-hovered');
    hoveredWordElement = nextElement;
    hoveredWordElement?.classList.add('is-hovered');
  });
  bus.on('seal:progress', ({ progress }) => {
    effects.onSealProgress(progress);
    renderState();
  });
  bus.on('seal:stamped', () => {
    effects.onSealStamped();
    renderState();
  });
  bus.on('session:ending', ({ durationMs }) => {
    elements.endingOverlay.style.setProperty('--ending-fade-duration', `${durationMs}ms`);
    elements.endingOverlay.classList.add('is-ending');
  });
  bus.on('session:reset', () => {
    elements.mistOverlay.style.visibility = 'visible';
    effects.onReset();
    clearCooldownClasses();
    clearHighlights();
    clearInkRegions();
    wordEffectElements.clear();
    elements.wordEffects.replaceChildren();
    elements.cloudEffects.replaceChildren();
    clearInkGuide();
    resetLocalVideos([elements.talkingMen, elements.sleepingKid]);
    window.clearTimeout(pineColorHoldTimeout);
    window.clearTimeout(pineColorFadeInFallback);
    if (pineColorTransitionEnd) {
      elements.pineColorLayer.removeEventListener('transitionend', pineColorTransitionEnd);
      pineColorTransitionEnd = null;
    }
    elements.pineColorLayer.classList.remove('is-coloring', 'is-fading');
    for (const verse of renderedVerses.values()) verse.remove();
    renderedVerses.clear();
    elements.seal.style.transition = 'none';
    elements.seal.style.opacity = '0';
    if (elements.endingOverlay.classList.contains('is-ending')) {
      elements.endingOverlay.addEventListener('transitionend', () => {
        elements.endingOverlay.classList.remove('is-returning');
      }, { once: true });
      elements.endingOverlay.classList.add('is-returning');
      elements.endingOverlay.classList.remove('is-ending');
    }
  });

  for (const item of words) {
    if (item.word === '雲' || !item.paintingPoint) continue;
    const point = document.createElement('span');
    point.className = 'painting-point';
    point.dataset.paintingWord = item.word;
    point.dataset.verseIndex = String(item.verse);
    point.style.left = `${item.paintingPoint.x * 100}%`;
    point.style.top = `${item.paintingPoint.y * 100}%`;
    elements.paintingPoints.append(point);
  }

  renderState();
}
