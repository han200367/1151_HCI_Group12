const gestureImages = {
  VERSE_1: 'gesture1.webp',
  VERSE_2: 'gesture2.webp',
  VERSE_3: 'gesture3.webp',
  VERSE_4: 'gesture4.webp',
};

const verseStages = new Set(['VERSE_1', 'VERSE_2', 'VERSE_3', 'VERSE_4']);
const dissipationFallbackMs = 1750;

export class GestureGuide {
  constructor({ element, bus, stateMachine }) {
    this.element = element;
    this.mark = element.querySelector('.scroll-gesture-guide__mark');
    this.bus = bus;
    this.stateMachine = stateMachine;
    this.pendingReveal = null;
    this.revealCleanups = [];
    this.revealTimers = new Set();
    this.cooldownTimer = null;
    this.dissipationTimer = null;
    this.isDissipating = false;
    this.dissipatedVerses = new Set();
    this.wordCooling = false;
    this.mark.addEventListener('animationend', (event) => {
      if (event.target === this.mark && event.animationName === 'gesture-guide-dissipate') {
        this.finishDissipation();
      }
    });

    this.bus.on('stage:change', () => this.changeStage());
    this.bus.on('verse:inscribed', ({ index }) => this.waitForVerseReveal(index));
    this.bus.on('verse:visuals-complete', ({ index }) => this.completeFinalReveal(index));
    this.bus.on('cooldown:start', () => {
      this.wordCooling = true;
      this.setVisible(false, true);
    });
    this.bus.on('cooldown:end', () => {
      this.wordCooling = false;
      this.refresh();
    });
    this.bus.on('session:ending', () => {
      this.clearGuideTimers();
      this.pendingReveal = null;
      this.hideGuide();
    });
    this.bus.on('session:reset', () => this.reset());
    this.refresh();
  }

  handleSignal(signal) {
    if (signal.type !== 'verse:complete' || this.pendingReveal?.index !== signal.index) return;
    if (this.dissipatedVerses.has(signal.index)) return;
    this.beginDissipation(signal.index);
  }

  changeStage() {
    const stage = this.stateMachine.stage;
    if (!verseStages.has(stage)) {
      this.clearGuideTimers();
      this.pendingReveal = null;
      this.hideGuide();
      return;
    }
    this.clearGuideTimers({ preserveReveal: true, preserveDissipation: true });
    if (this.pendingReveal) this.scheduleVerseCooldownCheck();
    this.refresh();
  }

  beginDissipation(index) {
    if (this.isDissipating || this.dissipatedVerses.has(index)) return;
    this.dissipatedVerses.add(index);
    this.clearGuideTimers({ preserveReveal: true, preserveDissipation: true });
    this.scheduleVerseCooldownCheck();
    const markStyle = window.getComputedStyle(this.mark);
    const transform = new DOMMatrixReadOnly(markStyle.transform);
    const scale = Math.hypot(transform.a, transform.b);
    this.mark.style.setProperty('--gesture-guide-dissipate-start-opacity', markStyle.opacity);
    this.mark.style.setProperty('--gesture-guide-dissipate-start-scale', String(scale));
    this.isDissipating = true;
    this.element.classList.remove('is-visible', 'is-urgent');
    this.element.classList.add('is-dissipating');
    this.dissipationTimer = window.setTimeout(() => {
      this.finishDissipation();
    }, dissipationFallbackMs);
  }

  finishDissipation() {
    if (!this.isDissipating) return;
    window.clearTimeout(this.dissipationTimer);
    this.dissipationTimer = null;
    this.isDissipating = false;
    this.element.classList.remove('is-dissipating');
    this.mark.style.removeProperty('--gesture-guide-dissipate-start-opacity');
    this.mark.style.removeProperty('--gesture-guide-dissipate-start-scale');
    this.refresh();
  }

  clearDissipation() {
    window.clearTimeout(this.dissipationTimer);
    this.dissipationTimer = null;
    this.isDissipating = false;
    this.element.classList.remove('is-dissipating');
    this.mark.style.removeProperty('--gesture-guide-dissipate-start-opacity');
    this.mark.style.removeProperty('--gesture-guide-dissipate-start-scale');
  }

  hideGuide() {
    this.element.classList.remove('is-visible', 'is-urgent');
    this.clearDissipation();
    this.mark.style.removeProperty('--gesture-guide-mask');
  }

  clearGuideTimers({ preserveReveal = false, preserveDissipation = false } = {}) {
    window.clearTimeout(this.cooldownTimer);
    this.cooldownTimer = null;
    if (!preserveReveal) this.clearRevealWait();
    if (!preserveDissipation) this.clearDissipation();
  }

  waitForVerseReveal(index) {
    const stage = this.stateMachine.stage;
    const stageIndex = Number(stage.replace('VERSE_', '')) - 1;
    if (!verseStages.has(stage) || index !== stageIndex) return;
    this.clearRevealWait();
    const pending = { index, textDone: false, inkDone: false, final: index === 3 };
    this.pendingReveal = pending;
    this.scheduleVerseCooldownCheck();
    if (pending.final) return;

    const verse = document.querySelector(`#verses .verse-line[data-index="${index}"]`);
    if (!verse || verse.classList.contains('is-entered')) {
      pending.textDone = true;
    } else {
      const onAnimationEnd = (event) => {
        if (event.target !== verse || event.animationName !== 'verseFadeIn') return;
        this.markRevealPart(pending, 'textDone');
      };
      verse.addEventListener('animationend', onAnimationEnd);
      this.revealCleanups.push(() => verse.removeEventListener('animationend', onAnimationEnd));
      this.addRevealTimer(() => this.markRevealPart(pending, 'textDone'), 1600);
    }

    const layer = document.querySelector(`#ink-mask-layers .ink-region[data-verse-index="${index}"]`);
    const blobs = layer ? [...layer.querySelectorAll('.ink-blob')] : [];
    if (!layer || blobs.length === 0) {
      pending.inkDone = true;
    } else {
      const remaining = new Set(blobs);
      const onTransitionEnd = (event) => {
        if (event.propertyName !== 'transform' || !remaining.delete(event.target)) return;
        if (remaining.size === 0) this.markRevealPart(pending, 'inkDone');
      };
      layer.addEventListener('transitionend', onTransitionEnd);
      this.revealCleanups.push(() => layer.removeEventListener('transitionend', onTransitionEnd));
      this.addRevealTimer(() => this.markRevealPart(pending, 'inkDone'), 3300);
    }
    this.finishRevealIfReady(pending);
  }

  completeFinalReveal(index) {
    if (index !== 3 || this.pendingReveal?.index !== index) return;
    this.clearRevealWait();
    this.pendingReveal = null;
    this.refresh();
  }

  markRevealPart(pending, part) {
    if (this.pendingReveal !== pending) return;
    pending[part] = true;
    this.finishRevealIfReady(pending);
  }

  finishRevealIfReady(pending) {
    if (this.pendingReveal !== pending || pending.final || !pending.textDone || !pending.inkDone) return;
    this.clearRevealWait();
    this.pendingReveal = null;
    this.refresh();
  }

  addRevealTimer(callback, delay) {
    const timer = window.setTimeout(() => {
      this.revealTimers.delete(timer);
      callback();
    }, delay);
    this.revealTimers.add(timer);
  }

  scheduleVerseCooldownCheck() {
    window.clearTimeout(this.cooldownTimer);
    const remaining = Math.max(0, this.stateMachine.verseGate.endsAt - performance.now());
    if (remaining === 0) {
      this.refresh();
      return;
    }
    this.cooldownTimer = window.setTimeout(() => {
      this.cooldownTimer = null;
      this.refresh();
    }, remaining + 16);
  }

  refresh() {
    const stage = this.stateMachine.stage;
    if (!verseStages.has(stage)) {
      this.clearGuideTimers();
      this.pendingReveal = null;
      this.hideGuide();
      return;
    }
    if (this.pendingReveal || this.isDissipating) return;
    const image = gestureImages[stage];
    if (image) {
      if (this.stateMachine.stage !== stage) return;
      const imageUrl = new URL(`${import.meta.env.BASE_URL}assets/gestures/${image}`, document.baseURI);
      this.mark.style.setProperty('--gesture-guide-mask', `url("${imageUrl.href}")`);
    }
    const waitingForVerse = this.stateMachine.verseGate.isCooling();
    const visible = Boolean(image)
      && !waitingForVerse
      && !this.wordCooling;
    if (visible && this.stateMachine.stage !== stage) return;
    this.setVisible(visible, !visible);
  }

  setVisible(visible, urgent = false) {
    this.element.classList.toggle('is-urgent', !visible && urgent);
    this.element.classList.toggle('is-visible', visible);
  }

  clearRevealWait() {
    for (const cleanup of this.revealCleanups) cleanup();
    this.revealCleanups.length = 0;
    for (const timer of this.revealTimers) window.clearTimeout(timer);
    this.revealTimers.clear();
  }

  reset() {
    this.clearGuideTimers();
    this.pendingReveal = null;
    this.dissipatedVerses.clear();
    this.wordCooling = false;
    this.hideGuide();
  }
}
