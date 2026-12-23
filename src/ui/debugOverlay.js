import { tuning } from '../config/tuning.js';
import { words } from '../config/words.js';
import { revealRegions } from '../config/revealRegions.js';
import { classifyHandPose } from './handPose.js';
import { createHandGlyphSprites } from './handGlyphs.js';

const MIN_CUTOFF = 1.0;
const FILTER_BETA = 0.007;
const DERIVATIVE_CUTOFF = 1.0;
const CURSOR_CTX_DESYNCHRONIZED = true;
const CURSOR_DEBUG_STATS = false;
const TRAIL_MAX_AGE_MS = 300;
const TRAIL_CAPACITY = 192;
const TRAIL_STAMP_SPACING_PX = 4;
const TRAIL_MAX_EMIT_PER_FRAME = 40;
const TRAIL_SPEED_ON = 110;
const TRAIL_SPEED_OFF = 55;
const TRAIL_SPEED_SMOOTH = 0.35;
const TRAIL_ANCHOR_TAU_SLOW_MS = 45;
const TRAIL_ANCHOR_TAU_FAST_MS = 6;
const TRAIL_ANCHOR_SPEED_LO = 150;
const TRAIL_ANCHOR_SPEED_HI = 700;
const TAIL_PEAK_SIZE_PX = 36;
const TAIL_NECK_RATIO = 0.78;
const TAIL_PEAK_AGE = 0.25;
const TAIL_TIP_RATIO = 0.45;
const TRAIL_START_ALPHA = 0.22;
const TRAIL_ALPHA_POWER = 1.6;
const HEAD_FADE_DURATION_MS = 150;
const TAIL_SPRITE_SIZE_PX = 64;
const JUMP_MAX_SPEED_DIAG_PER_S = 7;
const JUMP_MIN_ALLOW_DIAG = 0.08;
const JUMP_DT_CAP_MS = 66;
const JUMP_RELOCK_MS = 120;
const RESUME_GAP_MS = 200;
const SPRITE_SIZE_PX = 96;
const SPRITE_CENTER_PX = SPRITE_SIZE_PX / 2;
const SPRITE_COUNT = 3;
const SPRITE_LAYER_COUNT = 5;
const SPRITE_OFFSET_MIN_PX = 5;
const SPRITE_OFFSET_MAX_PX = 12;
const SPRITE_BLOB_RADIUS_MIN_PX = 16;
const SPRITE_BLOB_RADIUS_MAX_PX = 30;
const SPRITE_BLOB_EDGE_LIMIT_PX = 46;
const SPRITE_ALPHA_MIN = 0.08;
const SPRITE_ALPHA_MAX = 0.09;
const SPRITE_INNER_STOP = 0.35;
const SPRITE_INNER_ALPHA_RATIO = 0.72;
const SPRITE_MIDDLE_STOP = 0.72;
const SPRITE_MIDDLE_ALPHA_RATIO = 0.24;
const PARTICLE_MIN_COUNT = 20;
const PARTICLE_COUNT_VARIATION = 11;
const PARTICLE_DISTANCE_MIN_PX = 31;
const PARTICLE_DISTANCE_MAX_PX = 45;
const PARTICLE_RADIUS_MIN_PX = 0.5;
const PARTICLE_RADIUS_MAX_PX = 1.2;
const PARTICLE_ALPHA_MIN = 0.02;
const PARTICLE_ALPHA_MAX = 0.06;
const PAPER_HALO_ALPHA = 0.18;
const PAPER_HALO_RADIUS_PX = 29;
const PAPER_HALO_MIDDLE_STOP = 0.7;
const PAPER_HALO_MIDDLE_ALPHA_RATIO = 0.35;
const SECONDARY_HEAD_SIZE_PX = 60;
const SECONDARY_HEAD_ALPHA = 0.55;
const SECONDARY_ROTATION_RAD_PER_SECOND = -0.035;
const HAND_GLYPH_SIZE_PX = 64;
const POSE_STABLE_MS = 80;
const POSE_FADE_MS = 160;
const POSE_POP_SCALE = 0.14;
const BREATH_SCALE_AMPLITUDE = 0.025;
const BREATH_ANGULAR_SPEED = 0.7;
const MIN_FILTER_DELTA_SECONDS = 0.001;
const MILLISECONDS_PER_SECOND = 1000;
const STATS_INTERVAL_MS = 2000;

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const smooth01 = (value) => {
  const t = clamp(value, 0, 1);
  return t * t * (3 - 2 * t);
};
const smoothingAlpha = (cutoff, deltaSeconds) => {
  const tau = 1 / (2 * Math.PI * cutoff);
  return 1 / (1 + tau / deltaSeconds);
};

function createCursorSprites() {
  const createSprite = (seed) => {
    const canvas = document.createElement('canvas');
    canvas.width = SPRITE_SIZE_PX;
    canvas.height = SPRITE_SIZE_PX;
    const context = canvas.getContext('2d');
    const random = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    const paper = context.createRadialGradient(
      SPRITE_CENTER_PX,
      SPRITE_CENTER_PX,
      0,
      SPRITE_CENTER_PX,
      SPRITE_CENTER_PX,
      PAPER_HALO_RADIUS_PX,
    );
    paper.addColorStop(0, `rgba(232, 226, 214, ${PAPER_HALO_ALPHA})`);
    paper.addColorStop(
      PAPER_HALO_MIDDLE_STOP,
      `rgba(232, 226, 214, ${PAPER_HALO_ALPHA * PAPER_HALO_MIDDLE_ALPHA_RATIO})`,
    );
    paper.addColorStop(1, 'rgba(232, 226, 214, 0)');
    context.fillStyle = paper;
    context.fillRect(0, 0, SPRITE_SIZE_PX, SPRITE_SIZE_PX);

    for (let layer = 0; layer < SPRITE_LAYER_COUNT; layer += 1) {
      const angle = random() * Math.PI * 2;
      const offset = SPRITE_OFFSET_MIN_PX + random() * (SPRITE_OFFSET_MAX_PX - SPRITE_OFFSET_MIN_PX);
      const radius = SPRITE_BLOB_RADIUS_MIN_PX + random() * Math.min(
        SPRITE_BLOB_RADIUS_MAX_PX - SPRITE_BLOB_RADIUS_MIN_PX,
        SPRITE_BLOB_EDGE_LIMIT_PX - offset - SPRITE_BLOB_RADIUS_MIN_PX,
      );
      const centerX = SPRITE_CENTER_PX + Math.cos(angle) * offset;
      const centerY = SPRITE_CENTER_PX + Math.sin(angle) * offset;
      const alpha = SPRITE_ALPHA_MIN + random() * (SPRITE_ALPHA_MAX - SPRITE_ALPHA_MIN);
      const ink = context.createRadialGradient(centerX, centerY, 0, centerX, centerY, radius);
      ink.addColorStop(0, `rgba(42, 39, 36, ${alpha})`);
      ink.addColorStop(SPRITE_INNER_STOP, `rgba(42, 39, 36, ${alpha * SPRITE_INNER_ALPHA_RATIO})`);
      ink.addColorStop(SPRITE_MIDDLE_STOP, `rgba(42, 39, 36, ${alpha * SPRITE_MIDDLE_ALPHA_RATIO})`);
      ink.addColorStop(1, 'rgba(42, 39, 36, 0)');
      context.fillStyle = ink;
      context.fillRect(0, 0, SPRITE_SIZE_PX, SPRITE_SIZE_PX);
    }

    const particleCount = PARTICLE_MIN_COUNT + Math.floor(random() * PARTICLE_COUNT_VARIATION);
    for (let particle = 0; particle < particleCount; particle += 1) {
      const angle = random() * Math.PI * 2;
      const distance = PARTICLE_DISTANCE_MIN_PX
        + random() * (PARTICLE_DISTANCE_MAX_PX - PARTICLE_DISTANCE_MIN_PX);
      const radius = PARTICLE_RADIUS_MIN_PX
        + random() * (PARTICLE_RADIUS_MAX_PX - PARTICLE_RADIUS_MIN_PX);
      const x = SPRITE_CENTER_PX + Math.cos(angle) * distance;
      const y = SPRITE_CENTER_PX + Math.sin(angle) * distance;
      context.fillStyle = `rgba(42, 39, 36, ${PARTICLE_ALPHA_MIN
        + random() * (PARTICLE_ALPHA_MAX - PARTICLE_ALPHA_MIN)})`;
      context.beginPath();
      context.arc(x, y, radius, 0, Math.PI * 2);
      context.fill();
    }
    return canvas;
  };
  return Array.from({ length: SPRITE_COUNT }, (_, index) => createSprite(1201 + index * 7919));
}

function createTailSprite() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = TAIL_SPRITE_SIZE_PX;
  const context = canvas.getContext('2d');
  const center = TAIL_SPRITE_SIZE_PX / 2;
  const gradient = context.createRadialGradient(center, center, 0, center, center, center - 1);
  gradient.addColorStop(0, 'rgba(42, 39, 36, 0.50)');
  gradient.addColorStop(0.4, 'rgba(42, 39, 36, 0.30)');
  gradient.addColorStop(0.75, 'rgba(42, 39, 36, 0.08)');
  gradient.addColorStop(1, 'rgba(42, 39, 36, 0)');
  context.fillStyle = gradient;
  context.fillRect(0, 0, TAIL_SPRITE_SIZE_PX, TAIL_SPRITE_SIZE_PX);
  return canvas;
}

function createCursorState(hand, now) {
  const trailX = new Float32Array(TRAIL_CAPACITY);
  const trailY = new Float32Array(TRAIL_CAPACITY);
  const trailT = new Float64Array(TRAIL_CAPACITY);
  const trailAngle = new Float32Array(TRAIL_CAPACITY);
  const trailSpriteIndex = new Uint8Array(TRAIL_CAPACITY);
  return {
    x: hand.x,
    y: hand.y,
    rawX: hand.x,
    rawY: hand.y,
    derivativeX: 0,
    derivativeY: 0,
    lastFilterTime: now,
    lastSeenTime: now,
    candSince: null,
    candX: 0,
    candY: 0,
    prevX: hand.x,
    prevY: hand.y,
    prevT: now,
    anchorX: hand.x,
    anchorY: hand.y,
    lastEmitX: hand.x,
    lastEmitY: hand.y,
    lastEmitT: now,
    nextSpriteIndex: 0,
    speed: 0,
    moving: false,
    trailX,
    trailY,
    trailT,
    trailAngle,
    trailSpriteIndex,
    trailStart: 0,
    trailCount: 0,
    missingAt: null,
    seenFrame: 0,
    position: { x: hand.x, y: hand.y },
    pose: 'open',
    previousPose: null,
    poseChangedAt: -Infinity,
    candidatePose: 'open',
    candidatePoseSince: now,
  };
}

function updatePose(state, hand, now) {
  const pose = classifyHandPose(hand, state.pose);
  if (pose !== state.candidatePose) {
    state.candidatePose = pose;
    state.candidatePoseSince = now;
  }
  if (pose !== state.pose && now - state.candidatePoseSince >= POSE_STABLE_MS) {
    state.previousPose = state.pose;
    state.pose = pose;
    state.poseChangedAt = now;
  }
}

function relockCursor(state, hand, now) {
  state.x = hand.x;
  state.y = hand.y;
  state.rawX = hand.x;
  state.rawY = hand.y;
  state.derivativeX = 0;
  state.derivativeY = 0;
  state.lastFilterTime = now;
  state.lastSeenTime = now;
  state.candSince = null;
  state.speed = 0;
  state.moving = false;
  state.prevX = state.anchorX = state.lastEmitX = hand.x;
  state.prevY = state.anchorY = state.lastEmitY = hand.y;
  state.prevT = state.lastEmitT = now;
  state.trailCount = 0;
  state.trailStart = 0;
  state.missingAt = null;
  state.position.x = hand.x;
  state.position.y = hand.y;
}

function classifyHand(state, hand, now, viewportDiagonal) {
  const gap = now - state.lastSeenTime;
  if (gap > RESUME_GAP_MS) {
    relockCursor(state, hand, now);
    return 'relock';
  }

  const deltaMs = clamp(gap, 0, JUMP_DT_CAP_MS);
  const maxDistance = Math.max(
    viewportDiagonal * JUMP_MIN_ALLOW_DIAG,
    viewportDiagonal * JUMP_MAX_SPEED_DIAG_PER_S * deltaMs / MILLISECONDS_PER_SECOND,
  );
  const distance = Math.hypot(hand.x - state.rawX, hand.y - state.rawY);
  if (distance <= maxDistance) {
    updateFilteredPosition(state, hand, now);
    state.lastSeenTime = now;
    state.candSince = null;
    state.missingAt = null;
    return 'accept';
  }

  const candidateDeltaMs = clamp(now - state.lastSeenTime, 0, JUMP_DT_CAP_MS);
  const candidateMaxDistance = Math.max(
    viewportDiagonal * JUMP_MIN_ALLOW_DIAG,
    viewportDiagonal * JUMP_MAX_SPEED_DIAG_PER_S * candidateDeltaMs / MILLISECONDS_PER_SECOND,
  );
  if (state.candSince === null
    || Math.hypot(hand.x - state.candX, hand.y - state.candY) > candidateMaxDistance) {
    state.candSince = now;
  } else if (now - state.candSince >= JUMP_RELOCK_MS) {
    relockCursor(state, hand, now);
    return 'relock';
  }
  state.candX = hand.x;
  state.candY = hand.y;
  state.lastSeenTime = now;
  return 'reject';
}

function emitTrail(state, now) {
  const deltaMs = Math.max(now - state.prevT, 0);
  if (deltaMs > 0) {
    const distance = Math.hypot(state.x - state.prevX, state.y - state.prevY);
    const measuredSpeed = distance * MILLISECONDS_PER_SECOND / deltaMs;
    state.speed += TRAIL_SPEED_SMOOTH * (measuredSpeed - state.speed);
    const speedProgress = smooth01(
      (state.speed - TRAIL_ANCHOR_SPEED_LO) / (TRAIL_ANCHOR_SPEED_HI - TRAIL_ANCHOR_SPEED_LO),
    );
    const tau = TRAIL_ANCHOR_TAU_SLOW_MS
      + (TRAIL_ANCHOR_TAU_FAST_MS - TRAIL_ANCHOR_TAU_SLOW_MS) * speedProgress;
    const anchorAlpha = 1 - Math.exp(-deltaMs / tau);
    state.anchorX += (state.x - state.anchorX) * anchorAlpha;
    state.anchorY += (state.y - state.anchorY) * anchorAlpha;
  }

  if (!state.moving && state.speed >= TRAIL_SPEED_ON) state.moving = true;
  else if (state.moving && state.speed <= TRAIL_SPEED_OFF) state.moving = false;

  if (!state.moving) {
    state.lastEmitX = state.anchorX;
    state.lastEmitY = state.anchorY;
    state.lastEmitT = now;
  } else {
    let remainingX = state.anchorX - state.lastEmitX;
    let remainingY = state.anchorY - state.lastEmitY;
    let remainingDistance = Math.hypot(remainingX, remainingY);
    let emitted = 0;
    while (remainingDistance >= TRAIL_STAMP_SPACING_PX && emitted < TRAIL_MAX_EMIT_PER_FRAME) {
      const progress = TRAIL_STAMP_SPACING_PX / remainingDistance;
      state.lastEmitX += remainingX * progress;
      state.lastEmitY += remainingY * progress;
      state.lastEmitT += (now - state.lastEmitT) * progress;

      const index = (state.trailStart + state.trailCount) % TRAIL_CAPACITY;
      if (state.trailCount === TRAIL_CAPACITY) state.trailStart = (state.trailStart + 1) % TRAIL_CAPACITY;
      else state.trailCount += 1;
      state.trailX[index] = state.lastEmitX;
      state.trailY[index] = state.lastEmitY;
      state.trailT[index] = state.lastEmitT;
      state.trailAngle[index] = Math.random() * Math.PI * 2;
      state.trailSpriteIndex[index] = state.nextSpriteIndex;
      state.nextSpriteIndex = (state.nextSpriteIndex + 1) % SPRITE_COUNT;
      emitted += 1;

      remainingX = state.anchorX - state.lastEmitX;
      remainingY = state.anchorY - state.lastEmitY;
      remainingDistance = Math.hypot(remainingX, remainingY);
    }
  }

  state.prevX = state.x;
  state.prevY = state.y;
  state.prevT = now;
}

function expireTrailPoints(state, now) {
  while (state.trailCount > 0) {
    const oldest = state.trailStart;
    if (now - state.trailT[oldest] <= TRAIL_MAX_AGE_MS) break;
    state.trailStart = (state.trailStart + 1) % TRAIL_CAPACITY;
    state.trailCount -= 1;
  }
}

function updateFilteredPosition(state, hand, now) {
  const deltaSeconds = Math.max(
    (now - state.lastFilterTime) / MILLISECONDS_PER_SECOND,
    MIN_FILTER_DELTA_SECONDS,
  );
  const rawDerivativeX = (hand.x - state.rawX) / deltaSeconds;
  const rawDerivativeY = (hand.y - state.rawY) / deltaSeconds;
  const derivativeAlpha = smoothingAlpha(DERIVATIVE_CUTOFF, deltaSeconds);
  state.derivativeX += derivativeAlpha * (rawDerivativeX - state.derivativeX);
  state.derivativeY += derivativeAlpha * (rawDerivativeY - state.derivativeY);

  const cutoffX = MIN_CUTOFF + FILTER_BETA * Math.abs(state.derivativeX);
  const cutoffY = MIN_CUTOFF + FILTER_BETA * Math.abs(state.derivativeY);
  const alphaX = smoothingAlpha(cutoffX, deltaSeconds);
  const alphaY = smoothingAlpha(cutoffY, deltaSeconds);
  state.x += alphaX * (hand.x - state.x);
  state.y += alphaY * (hand.y - state.y);
  state.rawX = hand.x;
  state.rawY = hand.y;
  state.lastFilterTime = now;
}

function drawStamp(context, sprite, x, y, size, angle, alpha) {
  const scale = size / sprite.width;
  const cosine = Math.cos(angle) * scale;
  const sine = Math.sin(angle) * scale;
  const center = sprite.width * 0.5;
  context.globalAlpha = alpha;
  context.setTransform(cosine, sine, -sine, cosine, x, y);
  context.drawImage(sprite, -center, -center);
}

function tailSize(age) {
  if (age <= TAIL_PEAK_AGE) {
    const progress = smooth01(age / TAIL_PEAK_AGE);
    const neckSize = TAIL_PEAK_SIZE_PX * TAIL_NECK_RATIO;
    return neckSize + (TAIL_PEAK_SIZE_PX - neckSize) * progress;
  }
  const progress = smooth01((age - TAIL_PEAK_AGE) / (1 - TAIL_PEAK_AGE));
  const tipSize = TAIL_PEAK_SIZE_PX * TAIL_TIP_RATIO;
  return TAIL_PEAK_SIZE_PX + (tipSize - TAIL_PEAK_SIZE_PX) * progress;
}

function drawTrail(context, state, sprite, now, fadeAlpha) {
  for (let point = 0; point < state.trailCount; point += 1) {
    const index = (state.trailStart + point) % TRAIL_CAPACITY;
    const age = clamp((now - state.trailT[index]) / TRAIL_MAX_AGE_MS, 0, 1);
    const size = tailSize(age);
    const alpha = TRAIL_START_ALPHA * Math.pow(1 - age, TRAIL_ALPHA_POWER) * fadeAlpha;
    drawStamp(
      context,
      sprite,
      state.trailX[index],
      state.trailY[index],
      size,
      state.trailAngle[index],
      alpha,
    );
  }
}

export class DebugOverlay {
  constructor({ canvas, cursorCanvas, frame, verses }) {
    this.canvas = canvas;
    this.cursorCanvas = cursorCanvas;
    this.frame = frame;
    this.verses = verses;
    this.context = canvas.getContext('2d');
    this.cursorContext = cursorCanvas.getContext('2d', {
      desynchronized: CURSOR_CTX_DESYNCHRONIZED,
    });
    this.cursorSprites = createCursorSprites();
    this.handSprites = createHandGlyphSprites();
    this.tailSprite = createTailSprite();
    this.debug = tuning.debug.enabled;
    this.debugDirty = false;
    this.latestHands = [];
    this.cursorPositions = new Map();
    this.cursorStates = new Map();
    this.rafId = null;
    this.frameSequence = 0;
    this.statsFrameCount = 0;
    this.statsDurationMs = 0;
    this.latestState = null;
    this.fps = 0;
    this.statsStartedAt = performance.now();
    this.viewportWidth = 0;
    this.viewportHeight = 0;
    this.viewportDiagonal = 0;
    this.cursorFrameCallback = (now) => this.renderCursors(now);
    this.resizeCursorCanvas();
    window.addEventListener('resize', () => this.resizeCursorCanvas());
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
    this.draw();
  }

  updateCursors(hands) {
    const now = performance.now();
    this.frameSequence += 1;
    for (const hand of hands) {
      let state = this.cursorStates.get(hand.id);
      let verdict = 'accept';
      if (!state) {
        state = createCursorState(hand, now);
        this.cursorStates.set(hand.id, state);
        this.cursorPositions.set(hand.id, state.position);
      } else {
        state.missingAt = null;
        verdict = classifyHand(state, hand, now, this.viewportDiagonal);
        if (verdict !== 'accept' && CURSOR_DEBUG_STATS) {
          console.info('[hand cursor]', verdict);
        }
      }
      hand.x = state.x;
      hand.y = state.y;
      state.position.x = state.x;
      state.position.y = state.y;
      state.seenFrame = this.frameSequence;
      updatePose(state, hand, now);
      hand.pose = state.pose;
      if (verdict !== 'reject') emitTrail(state, now);
    }

    for (const handId of this.cursorStates.keys()) {
      const state = this.cursorStates.get(handId);
      if (state.seenFrame !== this.frameSequence && state.missingAt === null) state.missingAt = now;
    }
    this.ensureCursorAnimation();
  }

  resizeCursorCanvas() {
    const width = window.innerWidth;
    const height = window.innerHeight;
    const dimensionsChanged = this.cursorCanvas.width !== width || this.cursorCanvas.height !== height;
    if (dimensionsChanged) {
      this.cursorCanvas.width = width;
      this.cursorCanvas.height = height;
      this.cursorContext.setTransform(1, 0, 0, 1, 0, 0);
    }
    if (dimensionsChanged || !this.frameRect) {
      this.frameRect = this.frame.getBoundingClientRect();
    }
    this.viewportWidth = width;
    this.viewportHeight = height;
    this.viewportDiagonal = Math.hypot(width, height);
    this.cursorCanvas.style.width = `${window.innerWidth}px`;
    this.cursorCanvas.style.height = `${window.innerHeight}px`;
    this.ensureCursorAnimation();
  }

  ensureCursorAnimation() {
    if (this.rafId === null && this.cursorStates.size > 0) {
      this.rafId = requestAnimationFrame(this.cursorFrameCallback);
    }
  }

  renderCursors(now) {
    this.rafId = null;
    const renderStartedAt = CURSOR_DEBUG_STATS ? performance.now() : 0;
    const context = this.cursorContext;
    context.clearRect(0, 0, this.viewportWidth, this.viewportHeight);
    let keepAnimating = false;

    for (const handId of this.cursorStates.keys()) {
      const state = this.cursorStates.get(handId);
      expireTrailPoints(state, now);
      let headAlpha = 1;
      if (state.missingAt !== null) {
        headAlpha = clamp(1 - (now - state.missingAt) / HEAD_FADE_DURATION_MS, 0, 1);
      }

      if (headAlpha > 0 && state.trailCount > 0) {
        drawTrail(context, state, this.tailSprite, now, headAlpha);
      }
      if (headAlpha > 0) {
        const seconds = now / MILLISECONDS_PER_SECOND;
        const breath = 1 + Math.sin(seconds * BREATH_ANGULAR_SPEED) * BREATH_SCALE_AMPLITUDE;
        drawStamp(
          context,
          this.cursorSprites[1],
          state.x,
          state.y,
          SECONDARY_HEAD_SIZE_PX * breath,
          seconds * SECONDARY_ROTATION_RAD_PER_SECOND,
          SECONDARY_HEAD_ALPHA * headAlpha,
        );
        const poseProgress = smooth01((now - state.poseChangedAt) / POSE_FADE_MS);
        if (poseProgress < 1 && state.previousPose) {
          drawStamp(
            context,
            this.handSprites[state.previousPose],
            state.x,
            state.y,
            HAND_GLYPH_SIZE_PX * breath,
            0,
            (1 - poseProgress) * headAlpha,
          );
        }
        drawStamp(
          context,
          this.handSprites[state.pose],
          state.x,
          state.y,
          HAND_GLYPH_SIZE_PX * breath * (1 + POSE_POP_SCALE * (1 - poseProgress)),
          0,
          poseProgress * headAlpha,
        );
        keepAnimating = state.missingAt === null || headAlpha > 0;
      }

      if (state.trailCount > 0 && headAlpha > 0) keepAnimating = true;
      const missingFor = state.missingAt === null ? 0 : now - state.missingAt;
      if (state.missingAt !== null && missingFor >= RESUME_GAP_MS) {
        this.cursorStates.delete(handId);
        this.cursorPositions.delete(handId);
      } else if (state.missingAt !== null) {
        keepAnimating = true;
      }
    }
    context.globalAlpha = 1;
    context.setTransform(1, 0, 0, 1, 0, 0);
    if (CURSOR_DEBUG_STATS) {
      this.statsDurationMs += performance.now() - renderStartedAt;
      this.statsFrameCount += 1;
      if (now - this.statsStartedAt >= STATS_INTERVAL_MS) {
        const average = this.statsDurationMs / Math.max(this.statsFrameCount, 1);
        console.info(`[hand cursor] ${average.toFixed(3)} ms/frame`);
        this.statsStartedAt = now;
        this.statsFrameCount = 0;
        this.statsDurationMs = 0;
      }
    }
    if (keepAnimating) this.ensureCursorAnimation();
  }

  draw() {
    const context = this.context;
    if (!this.debug) {
      if (this.debugDirty) {
        context.clearRect(0, 0, this.canvas.width, this.canvas.height);
        this.debugDirty = false;
      }
      return;
    }
    this.debugDirty = true;
    const width = this.canvas.clientWidth;
    const height = this.canvas.clientHeight;
    context.clearRect(0, 0, width, height);
    context.save();

    {
      const rect = this.frameRect;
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
