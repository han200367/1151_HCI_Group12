import { verseLines } from '../config/verses.js';
import { words } from '../config/words.js';
import { revealRegions } from '../config/revealRegions.js';
import { playWordSound } from './audio.js';

const svgNamespace = 'http://www.w3.org/2000/svg';
const stageAppearance = {
  IDLE: { mist: 0.6, blur: 3.5, saturation: 0.35, contrast: 0.92 },
  VERSE_1: { mist: 0.45, blur: 2.8, saturation: 0.48, contrast: 0.94 },
  VERSE_2: { mist: 0.3, blur: 2.1, saturation: 0.62, contrast: 0.96 },
  VERSE_3: { mist: 0.15, blur: 1.4, saturation: 0.78, contrast: 0.98 },
  VERSE_4: { mist: 0.05, blur: 0.7, saturation: 0.9, contrast: 0.99 },
  INTERACT: { mist: 0, blur: 0, saturation: 1, contrast: 1 },
  SEALING: { mist: 0, blur: 0, saturation: 1, contrast: 1 },
  STAMPED: { mist: 0, blur: 0, saturation: 1, contrast: 1 },
};

export const effects = {
  onVerseInscribed() { },
  onWordPinched() { },
  onSealProgress() { },
  onSealStamped() { },
  onReset() { },
};

export function registerEffects(bus, stateMachine, elements) {
  const renderedVerses = new Map();
  const highlightTimeouts = new Map();
  const inkLayers = new Map();
  const inkEntranceFrames = new Set();
  const inkExpansionTimeouts = new Map();
  const wordEffectElements = new Map();
  const wordEffectStyles = {
    '雲': { className: 'cloud' },
    '松': { className: 'pine' },
    '幽人': { className: 'hermit' },
    '夜閣': { className: 'pavilion' },
    '奚僮': { className: 'attendant' },
    '假寐': { className: 'sleep' },
    '黑甜鄉': { className: 'dream' },
  };


  const triggerWordEffect = (word, verseIndex) => {
    const config = wordEffectStyles[word];
    if (!config || !elements.wordEffects) return;

    let effect = wordEffectElements.get(word);

    if (!effect) {
      const wordConfig = words.find(
        (item) => item.word === word && item.verse === verseIndex
      );
      if (!wordConfig) return;

      effect = document.createElement('div');
      effect.className = `word-effect word-effect--${config.className}`;

      effect.style.left = `${wordConfig.paintingPoint.x * 100}%`;
      effect.style.top = `${wordConfig.paintingPoint.y * 100}%`;

      elements.wordEffects.append(effect);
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
    }
    hoveredWordElement = null;
  };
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
        for (const inkLayer of inkLayers.values()) {
          inkLayer.style.setProperty('--ink-expansion-duration', `${region.expansionDuration}ms`);
          inkLayer.style.setProperty('--ink-expand-scale', String(region.expansionScale));
          inkLayer.classList.add('is-expanding');
        }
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
    const blur = `blur(${appearance.blur}px)`;
    elements.mistOverlay.style.opacity = String(appearance.mist);
    elements.mistOverlay.style.backdropFilter = blur;
    elements.mistOverlay.style.webkitBackdropFilter = blur;
    elements.paintingReveal.style.filter = `saturate(${appearance.saturation}) contrast(${appearance.contrast})`;

    const sealOpacity = stateMachine.stage === 'STAMPED'
      ? '1'
      : stateMachine.stage === 'SEALING'
        ? String(stateMachine.fistProgress)
        : '0';
    elements.seal.style.transition = sealOpacity === '0' ? 'none' : 'opacity 160ms linear';
    elements.seal.style.opacity = sealOpacity;
  };

  bus.on('stage:change', renderState);
  bus.on('verse:inscribed', ({ index }) => {
    if (renderedVerses.has(index)) return;
    effects.onVerseInscribed(index);
    const verse = document.createElement('div');
    verse.className = 'verse-line';
    verse.dataset.index = String(index);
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
    renderState();
  });
  bus.on('word:pinched', ({ verseIndex, word }) => {
    effects.onWordPinched(verseIndex, word);
    triggerWordEffect(word, verseIndex);
    const wordElement = [...elements.verses.querySelectorAll('.interactive-word')]
      .find((element) => element.dataset.interactiveWord === word);
    const point = [...elements.paintingPoints.querySelectorAll('.painting-point')]
      .find((element) => element.dataset.paintingWord === word
        && Number(element.dataset.verseIndex) === verseIndex);
    highlight(wordElement);
    highlight(point);
    renderState();
  });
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
    effects.onReset();
    clearHighlights();
    clearInkRegions();
    wordEffectElements.clear();
    elements.wordEffects.replaceChildren();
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
