import { tuning } from '../config/tuning.js';
import { GLOBAL_WORD_COOLDOWN_MS, words } from '../config/words.js';
import { createInteractionGate } from './interactionGate.js';

export const stages = ['IDLE', 'VERSE_1', 'VERSE_2', 'VERSE_3', 'VERSE_4', 'INTERACT', 'SEALING', 'STAMPED'];

export class StateMachine {
  constructor(eventBus, { now = () => performance.now(), getWordAtPoint = () => null } = {}) {
    this.bus = eventBus;
    this.now = now;
    this.getWordAtPoint = getWordAtPoint;
    this.verseGate = createInteractionGate({ cooldownMs: 2300 });
    this.wordGate = createInteractionGate({ cooldownMs: GLOBAL_WORD_COOLDOWN_MS });
    this.confirmedVersePoses = new Set();
    this.wordPoseIds = new Set();
    this.stage = 'IDLE';
    this.completedVerses = new Set();
    this.globalWordCooldownEnd = 0;
    this.wordCooldownTimeout = null;
    this.pinchingHands = new Set();
    this.prePinchingHands = new Set();
    this.lastHoverTargets = new Map();
    this.pinchedTargets = new Map();
    this.hoveredWord = null;
    this.handCount = 0;
    this.fistHandId = null;
    this.fistProgress = 0;
    this.lastFistSignalAt = null;
    this.lastUpdate = this.now();
    this.stampedAt = null;
    this.resetFadeStartedAt = null;
    this.awaitingFinalReveal = false;
    this.bus.on('verse:visuals-complete', ({ index }) => {
      if (index !== 3 || this.stage !== 'VERSE_4' || !this.awaitingFinalReveal) return;
      this.awaitingFinalReveal = false;
      this.changeStage('INTERACT');
    });
  }

  handle(signal) {
    switch (signal.type) {
      case 'hands':
        this.updateHands(signal.count);
        break;
      case 'verse':
        this.inscribeVerse(signal.index);
        break;
      case 'verse:pose':
        this.updateVersePose(signal);
        break;
      case 'verse:complete':
        if (this.confirmedVersePoses.has(signal.poseId)) {
          this.verseGate.start(this.now());
          this.confirmedVersePoses.delete(signal.poseId);
          this.inscribeVerse(signal.index);
        }
        break;
      case 'pointers':
        this.handlePointers(signal);
        break;
      case 'fist':
        this.handleFist(signal);
        break;
      default:
        console.warn('Ignoring unknown input signal:', signal.type);
    }
  }

  updateHands(count) {
    const previous = this.handCount;
    this.handCount = count;
    if (previous === 0 && count > 0) this.bus.emit('hand:enter', { count });
    if (previous > 0 && count === 0) this.bus.emit('hand:leave', { count });
    if (this.stage === 'IDLE' && count > 0) this.changeStage('VERSE_1');
  }

  inscribeVerse(index) {
    const match = /^VERSE_([1-4])$/.exec(this.stage);
    if (!match || index !== Number(match[1]) - 1) return;
    this.completedVerses.add(index);
    this.bus.emit('verse:inscribed', { index });
    if (index === 3) {
      this.awaitingFinalReveal = true;
      return;
    }
    this.changeStage(`VERSE_${index + 2}`);
  }

  canInteractWithWords() {
    return this.stage === 'INTERACT';
  }

  updateVersePose({ poseId, isActive }) {
    const now = this.now();
    if (this.verseGate.update(poseId, isActive, now)) {
      this.confirmedVersePoses.add(poseId);
    }
    if (!isActive) this.confirmedVersePoses.delete(poseId);
  }

  handlePointers({ hands }) {
    const now = this.now();
    const currentHands = new Set(hands.map(({ handId }) => handId));
    const newPinches = [];
    const targetsByHand = new Map();
    const interactive = this.canInteractWithWords();

    for (const hand of hands) {
      const wasPinching = this.pinchingHands.has(hand.handId);
      if (hand.pinching && !wasPinching) newPinches.push(hand);
      if (hand.pinching) this.pinchingHands.add(hand.handId);
      else this.pinchingHands.delete(hand.handId);

      const target = interactive ? this.getWordAtPoint(hand.x, hand.y) : null;
      targetsByHand.set(hand.handId, target);

      const isPrePinching = interactive && hand.prePinching === true;
      if (isPrePinching && !this.prePinchingHands.has(hand.handId)) {
        const lastHover = this.lastHoverTargets.get(hand.handId);
        if (lastHover && now - lastHover.at <= tuning.hoverLatchMs) {
          this.pinchedTargets.set(hand.handId, lastHover.target);
        } else if (target) {
          this.pinchedTargets.set(hand.handId, target);
        }
      }
      if (target) this.lastHoverTargets.set(hand.handId, { target, at: now });
      if (isPrePinching) {
        this.prePinchingHands.add(hand.handId);
      } else {
        this.prePinchingHands.delete(hand.handId);
        if (!hand.pinching) this.pinchedTargets.delete(hand.handId);
      }
    }
    for (const handId of this.pinchingHands) {
      if (!currentHands.has(handId)) this.pinchingHands.delete(handId);
    }
    for (const handId of this.prePinchingHands) {
      if (!currentHands.has(handId)) this.prePinchingHands.delete(handId);
    }
    for (const handId of this.lastHoverTargets.keys()) {
      if (!currentHands.has(handId) || now - this.lastHoverTargets.get(handId).at > tuning.hoverLatchMs) {
        this.lastHoverTargets.delete(handId);
      }
    }
    for (const handId of this.pinchedTargets.keys()) {
      if (!currentHands.has(handId)) this.pinchedTargets.delete(handId);
    }

    const candidates = interactive
      ? hands.map((hand) => ({ hand, target: targetsByHand.get(hand.handId) }))
        .filter(({ target }) => target)
        .sort((left, right) => (left.target.distance ?? Infinity) - (right.target.distance ?? Infinity))
      : [];
    const nextHoveredWord = candidates[0]?.target.word ?? null;
    if (nextHoveredWord !== this.hoveredWord) {
      this.hoveredWord = nextHoveredWord;
      this.bus.emit('word:hover', { word: nextHoveredWord });
    }

    if (!interactive || this.stage !== 'INTERACT') return;

    const pinchCandidates = newPinches
      .filter((hand) => !(this.stage === 'SEALING' && hand.handId === this.fistHandId))
      .map((hand) => {
        const lastHover = this.lastHoverTargets.get(hand.handId);
        const recentTarget = lastHover && now - lastHover.at <= tuning.hoverLatchMs
          ? lastHover.target
          : null;
        const target = this.pinchedTargets.get(hand.handId) ?? recentTarget ?? targetsByHand.get(hand.handId);
        if (target) this.pinchedTargets.set(hand.handId, target);
        return { hand, target };
      })
      .filter(({ target }) => target)
      .sort((left, right) => (left.target.distance ?? Infinity) - (right.target.distance ?? Infinity));
    const activePinches = hands
      .filter((hand) => hand.pinching)
      .map((hand) => {
        const lastHover = this.lastHoverTargets.get(hand.handId);
        const recentTarget = lastHover && now - lastHover.at <= tuning.hoverLatchMs
          ? lastHover.target
          : null;
        const target = this.pinchedTargets.get(hand.handId) ?? recentTarget ?? targetsByHand.get(hand.handId);
        if (target) this.pinchedTargets.set(hand.handId, target);
        return { hand, target };
      })
      .filter(({ target }) => target
        && words.some((item) => item.word === target.word && item.verse === target.verse))
      .sort((left, right) => (left.target.distance ?? Infinity) - (right.target.distance ?? Infinity));
    const pinchCandidate = activePinches[0] ?? pinchCandidates[0];
    const activePoseId = pinchCandidate
      && words.some((item) => item.word === pinchCandidate.target.word
        && item.verse === pinchCandidate.target.verse)
      ? `${pinchCandidate.target.verse}:${pinchCandidate.target.word}`
      : null;
    if (activePoseId !== null) this.wordPoseIds.add(activePoseId);
    for (const poseId of this.wordPoseIds) {
      const triggered = this.wordGate.update(poseId, poseId === activePoseId, now);
      if (!triggered) continue;

      const { target } = pinchCandidate;
      this.startWordCooldown();
      this.bus.emit('word:pinched', { verseIndex: target.verse, word: target.word });
      this.bus.emit('cooldown:start', {
        word: target.word,
        verseIndex: target.verse,
        endsAt: this.globalWordCooldownEnd,
      });
    }
  }

  startWordCooldown() {
    if (this.wordCooldownTimeout !== null) clearTimeout(this.wordCooldownTimeout);
    const endsAt = this.wordGate.endsAt;
    this.globalWordCooldownEnd = endsAt;
    this.wordCooldownTimeout = setTimeout(() => {
      if (this.globalWordCooldownEnd !== endsAt) return;
      this.globalWordCooldownEnd = 0;
      this.wordCooldownTimeout = null;
      this.bus.emit('cooldown:end', {});
    }, GLOBAL_WORD_COOLDOWN_MS);
  }

  clearWordCooldown() {
    const hadCooldown = this.globalWordCooldownEnd !== 0 || this.wordCooldownTimeout !== null;
    if (this.wordCooldownTimeout !== null) clearTimeout(this.wordCooldownTimeout);
    this.wordCooldownTimeout = null;
    this.globalWordCooldownEnd = 0;
    if (hadCooldown) this.bus.emit('cooldown:end', {});
  }

  handleFist({ handId, active, deltaMs = 0 }) {
    if (this.stage === 'INTERACT' && active) {
      this.fistHandId = handId;
      this.changeStage('SEALING');
    }
    if (this.stage !== 'SEALING') return;

    if (handId !== this.fistHandId) return;
    this.lastFistSignalAt = this.now();
    if (active) {
      this.fistProgress = Math.min(1, this.fistProgress + deltaMs / tuning.fistHoldMs);
    } else {
      this.fistProgress = 0;
      this.fistHandId = null;
      this.lastFistSignalAt = null;
      this.changeStage('INTERACT');
    }
    this.bus.emit('seal:progress', { progress: this.fistProgress });

    if (this.fistProgress >= 1) this.completeStamp();
  }

  completeStamp() {
    if (this.stage !== 'SEALING') return;
    this.fistProgress = 1;
    this.bus.emit('seal:progress', { progress: 1 });
    this.bus.emit('seal:stamped', {});
    this.stampedAt = this.now();
    this.changeStage('STAMPED');
  }

  tick(now = this.now()) {
    if (this.stage === 'SEALING') {
      const elapsed = Math.max(0, now - this.lastUpdate);
      if (this.lastFistSignalAt === null || now - this.lastFistSignalAt > 100) {
        this.fistProgress = Math.max(0, this.fistProgress - elapsed / tuning.fistReleaseRecoveryMs);
        this.bus.emit('seal:progress', { progress: this.fistProgress });
      }
    }
    if (this.stage === 'STAMPED'
      && this.resetFadeStartedAt === null
      && now - this.stampedAt >= tuning.stampedDurationMs) {
      this.resetFadeStartedAt = now;
      this.bus.emit('session:ending', { durationMs: tuning.stampedFadeOutMs });
    }
    if (this.resetFadeStartedAt !== null
      && now - this.resetFadeStartedAt >= tuning.stampedFadeOutMs) {
      this.reset();
    }
    this.lastUpdate = now;
  }

  changeStage(next) {
    if (this.stage === next) return;
    const from = this.stage;
    this.stage = next;
    if (from === 'INTERACT' && next !== 'INTERACT') {
      this.wordGate.reset();
      this.wordPoseIds.clear();
      this.clearWordCooldown();
    }
    if (next !== 'INTERACT' && this.hoveredWord !== null) {
      this.hoveredWord = null;
      this.bus.emit('word:hover', { word: null });
    }
    if (next !== 'INTERACT') {
      this.prePinchingHands.clear();
      this.lastHoverTargets.clear();
      this.pinchedTargets.clear();
    }
    this.lastUpdate = this.now();
    this.bus.emit('stage:change', { from, to: next });
  }

  reset() {
    this.completedVerses.clear();
    this.verseGate.reset();
    this.wordGate.reset();
    this.confirmedVersePoses.clear();
    this.wordPoseIds.clear();
    this.clearWordCooldown();
    this.pinchingHands.clear();
    this.prePinchingHands.clear();
    this.lastHoverTargets.clear();
    this.pinchedTargets.clear();
    this.hoveredWord = null;
    this.fistHandId = null;
    this.fistProgress = 0;
    this.lastFistSignalAt = null;
    this.stampedAt = null;
    this.resetFadeStartedAt = null;
    this.awaitingFinalReveal = false;
    this.bus.emit('session:reset', {});
    this.changeStage('IDLE');
  }
}
