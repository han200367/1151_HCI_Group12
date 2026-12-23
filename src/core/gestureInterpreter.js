import { tuning } from '../config/tuning.js';
import { verseGestures } from '../config/gestures.js';

const verseStageIndexes = {
  VERSE_1: 0,
  VERSE_2: 1,
  VERSE_3: 2,
  VERSE_4: 3,
};

const fingerJoints = [
  { mcp: 5, pip: 6, tip: 8 },
  { mcp: 9, pip: 10, tip: 12 },
  { mcp: 13, pip: 14, tip: 16 },
  { mcp: 17, pip: 18, tip: 20 },
];

const distance = (left, right) => Math.hypot(
  left.x - right.x,
  left.y - right.y,
  (left.z ?? 0) - (right.z ?? 0),
);

const vectorCosine = (first, second) => {
  const firstLength = Math.hypot(first.x, first.y, first.z);
  const secondLength = Math.hypot(second.x, second.y, second.z);
  if (!firstLength || !secondLength) return null;
  return (
    first.x * second.x
    + first.y * second.y
    + first.z * second.z
  ) / (firstLength * secondLength);
};

const palmSize = (landmarks) => distance(landmarks[0], landmarks[9]) || 1;

const isStraightFinger = (
  landmarks,
  { mcp, pip, tip },
  scale,
  {
    extensionRatio = tuning.verseGestures.fingerExtensionRatio,
    straightCosine = tuning.verseGestures.fingerStraightCosine,
  } = {},
) => {
  const joint = landmarks[pip];
  const towardBase = {
    x: landmarks[mcp].x - joint.x,
    y: landmarks[mcp].y - joint.y,
    z: (landmarks[mcp].z ?? 0) - (joint.z ?? 0),
  };
  const towardTip = {
    x: landmarks[tip].x - joint.x,
    y: landmarks[tip].y - joint.y,
    z: (landmarks[tip].z ?? 0) - (joint.z ?? 0),
  };
  const lengths = Math.hypot(towardBase.x, towardBase.y, towardBase.z)
    * Math.hypot(towardTip.x, towardTip.y, towardTip.z);
  if (!lengths || distance(landmarks[mcp], landmarks[tip]) / scale < extensionRatio) return false;
  const cosine = (
    towardBase.x * towardTip.x
    + towardBase.y * towardTip.y
    + towardBase.z * towardTip.z
  ) / lengths;
  return cosine <= straightCosine;
};

const isPalmDown = (landmarks, scale) => {
  const { verseGestures: limits } = tuning;
  const extended = fingerJoints.every((finger) => isStraightFinger(landmarks, finger, scale, {
    extensionRatio: limits.palmDownFingerExtensionRatio,
    straightCosine: limits.palmDownFingerStraightCosine,
  })) && isStraightFinger(landmarks, { mcp: 2, pip: 3, tip: 4 }, scale, {
    extensionRatio: limits.palmDownThumbExtensionRatio,
    straightCosine: limits.palmDownThumbStraightCosine,
  });
  if (!extended) return false;

  const wrist = landmarks[0];
  const indexBase = landmarks[5];
  const pinkyBase = landmarks[17];
  const first = {
    x: indexBase.x - wrist.x,
    y: indexBase.y - wrist.y,
    z: (indexBase.z ?? 0) - (wrist.z ?? 0),
  };
  const second = {
    x: pinkyBase.x - wrist.x,
    y: pinkyBase.y - wrist.y,
    z: (pinkyBase.z ?? 0) - (wrist.z ?? 0),
  };
  const normal = {
    x: first.y * second.z - first.z * second.y,
    y: first.z * second.x - first.x * second.z,
    z: first.x * second.y - first.y * second.x,
  };
  const normalLength = Math.hypot(normal.x, normal.y, normal.z);
  return normalLength > 0
    && Math.abs(normal.y) / normalLength >= limits.palmDownVerticalRatio;
};

const measureBeakGesture = (landmarks, scale) => {
  const tips = [8, 12, 16, 20];
  const thumbDistanceRatios = tips.map((tip) => distance(landmarks[tip], landmarks[4]) / scale);
  const clusterRatios = [];
  for (let first = 0; first < tips.length; first += 1) {
    for (let second = first + 1; second < tips.length; second += 1) {
      clusterRatios.push(distance(landmarks[tips[first]], landmarks[tips[second]]) / scale);
    }
  }
  const palmDistanceRatios = tips.map((tip) => distance(landmarks[tip], landmarks[9]) / scale);
  const extensionRatios = tips.map((tip, index) => (
    distance(landmarks[tip], landmarks[fingerJoints[index].mcp]) / scale
  ));
  const { verseGestures: limits } = tuning;
  const blockedBy = [];
  if (thumbDistanceRatios.some((ratio) => ratio > limits.beakThumbDistanceRatio)) {
    blockedBy.push('thumb-distance');
  }
  if (Math.max(...clusterRatios) > limits.beakClusterRatio) blockedBy.push('tip-cluster');
  if (palmDistanceRatios.some((ratio) => ratio < limits.beakMinPalmDistanceRatio)) {
    blockedBy.push('tips-near-palm');
  }
  if (extensionRatios.some((ratio) => ratio < limits.beakMinExtensionRatio)) {
    blockedBy.push('fingers-folded');
  }
  return {
    matched: blockedBy.length === 0,
    thumbTipToThumbMax: Math.max(...thumbDistanceRatios),
    tipClusterMax: Math.max(...clusterRatios),
    tipToPalmMin: Math.min(...palmDistanceRatios),
    tipToBaseMin: Math.min(...extensionRatios),
    blockedBy,
  };
};

const isSmileL = (landmarks, scale) => {
  const { verseGestures: limits } = tuning;
  const relaxedStraightness = {
    extensionRatio: limits.smileLFingerExtensionRatio,
    straightCosine: limits.smileLFingerStraightCosine,
  };
  const thumbIsStraight = isStraightFinger(
    landmarks,
    { mcp: 2, pip: 3, tip: 4 },
    scale,
    relaxedStraightness,
  );
  const indexIsStraight = isStraightFinger(
    landmarks,
    { mcp: 5, pip: 6, tip: 8 },
    scale,
    relaxedStraightness,
  );
  const otherFingersAreCurled = fingerJoints.slice(1)
    .every((finger) => !isStraightFinger(landmarks, finger, scale));
  const thumbTipToIndexBaseRatio = distance(landmarks[4], landmarks[5]) / scale;
  const openingRatio = distance(landmarks[4], landmarks[8]) / scale;
  const thumbVector = {
    x: landmarks[4].x - landmarks[2].x,
    y: landmarks[4].y - landmarks[2].y,
    z: (landmarks[4].z ?? 0) - (landmarks[2].z ?? 0),
  };
  const indexVector = {
    x: landmarks[8].x - landmarks[5].x,
    y: landmarks[8].y - landmarks[5].y,
    z: (landmarks[8].z ?? 0) - (landmarks[5].z ?? 0),
  };
  const angleCosine = vectorCosine(thumbVector, indexVector);
  const matched = thumbTipToIndexBaseRatio >= limits.smileLThumbBaseDistanceRatio
    && indexIsStraight
    && otherFingersAreCurled
    && openingRatio >= limits.smileLOpeningRatio
    && angleCosine !== null
    && angleCosine >= limits.smileLAngleCosineMin
    && angleCosine <= limits.smileLAngleCosineMax;

  return {
    matched,
    thumbIsStraight,
    thumbTipToIndexBaseRatio,
    openingRatio,
    angleCosine,
  };
};

export class GestureInterpreter {
  constructor(sendSignal, getStage = () => 'IDLE') {
    this.send = sendSignal;
    this.getStage = getStage;
    this.verseCandidates = new Map();
    this.zStroke = null;
    this.verseCooldownUntil = 0;
    this.lastGestureDebugAt = new Map();
    this.pinchingHands = new Set();
    this.versePoseIds = new Set();
    this.lastFrameTime = null;
    this.handCount = 0;
  }

  observeFrame(hands, timestamp) {
    const deltaMs = this.lastFrameTime === null ? 0 : Math.max(0, timestamp - this.lastFrameTime);
    this.lastFrameTime = timestamp;
    this.handCount = hands.length;
    this.send({ type: 'hands', count: hands.length });

    const pointers = [];
    for (const hand of hands) {
      const { id, gesture, x, y, pinchRatio } = hand;
      const wasPinching = this.pinchingHands.has(id);
      let isPinching = wasPinching;
      if (pinchRatio !== null && pinchRatio !== undefined) {
        if (!wasPinching && pinchRatio < tuning.pinchEnterRatio) isPinching = true;
        if (wasPinching && pinchRatio > tuning.pinchLeaveRatio) isPinching = false;
      }
      if (isPinching) {
        this.pinchingHands.add(id);
      } else {
        this.pinchingHands.delete(id);
      }

      pointers.push({
        handId: id,
        x,
        y,
        pinching: isPinching,
        prePinching: pinchRatio !== null
          && pinchRatio !== undefined
          && pinchRatio <= tuning.pinchPrepareRatio,
      });
      this.send({ type: 'fist', handId: id, active: gesture === 'Closed_Fist', deltaMs });
    }

    const visibleHands = new Set(hands.map(({ id }) => id));
    for (const id of [...this.pinchingHands]) {
      if (!visibleHands.has(id)) this.pinchingHands.delete(id);
    }
    this.observeVerseGesture(hands, timestamp);
    this.send({ type: 'pointers', hands: pointers, frameId: timestamp });
  }

  observeVerseGesture(hands, timestamp) {
    const stage = this.getStage();
    const index = verseStageIndexes[stage];
    if (index === undefined) {
      this.verseCandidates.clear();
      this.zStroke = null;
      this.reportVersePoses(new Set());
      return;
    }
    if (timestamp < this.verseCooldownUntil) {
      this.verseCandidates.clear();
      this.zStroke = null;
      this.reportVersePoses(new Set());
      return;
    }

    if (stage === 'VERSE_3') {
      const poseId = `${stage}:${verseGestures.zStroke}`;
      const completed = this.observeZStroke(hands, timestamp);
      const activePoseIds = this.zStroke || completed ? new Set([poseId]) : new Set();
      this.reportVersePoses(activePoseIds);
      if (completed) this.triggerVerse(verseGestures.zStroke, timestamp, poseId);
      return;
    }

    const matchingHands = new Set();
    const activePoseIds = new Set();
    const beakDiagnostics = [];
    let completedVerse = null;
    for (const hand of hands) {
      const landmarks = hand.gestureLandmarks;
      if (!landmarks || landmarks.length < 21) {
        if (stage === 'VERSE_2') {
          beakDiagnostics.push({ handId: hand.id, blockedBy: ['missing-landmarks'] });
        }
        continue;
      }
      const scale = palmSize(landmarks);
      let gesture;
      if (stage === 'VERSE_1' && isPalmDown(landmarks, scale)) gesture = 'palmPress';
      if (stage === 'VERSE_2') {
        const beak = measureBeakGesture(landmarks, scale);
        const candidate = this.verseCandidates.get(hand.id);
        beakDiagnostics.push({
          handId: hand.id,
          ...beak,
          stableForMs: candidate?.gesture === 'beak' ? timestamp - candidate.startedAt : 0,
        });
        if (beak.matched) gesture = 'beak';
      }
      if (stage === 'VERSE_4') {
        const smileL = isSmileL(landmarks, scale);
        this.logGestureDebug(stage, {
          handId: hand.id,
          ...smileL,
          thresholds: {
            thumbTipToIndexBaseMin: tuning.verseGestures.smileLThumbBaseDistanceRatio,
            thumbToIndexTipMin: tuning.verseGestures.smileLOpeningRatio,
            angleCosineMin: tuning.verseGestures.smileLAngleCosineMin,
            angleCosineMax: tuning.verseGestures.smileLAngleCosineMax,
          },
        }, timestamp);
        if (smileL.matched) gesture = 'smileL';
      }
      if (!gesture) continue;
      matchingHands.add(hand.id);
      const poseId = `${stage}:${gesture}`;
      activePoseIds.add(poseId);

      if (gesture === 'palmPress') {
        if (this.observePalmPress(hand.id, landmarks, scale, timestamp)) {
          completedVerse = { index: verseGestures.palmPress, poseId };
          break;
        }
      } else if (this.observeStableGesture(hand.id, gesture, timestamp, tuning.verseGestures[`${gesture}HoldMs`])) {
        if (stage === 'VERSE_2') {
          this.logGestureDebug(stage, this.beakDebugDetails(beakDiagnostics), timestamp);
        }
        completedVerse = { index: verseGestures[gesture], poseId };
        break;
      }
    }

    for (const id of this.verseCandidates.keys()) {
      if (!matchingHands.has(id)) this.verseCandidates.delete(id);
    }
    if (stage === 'VERSE_2') {
      this.logGestureDebug(stage, this.beakDebugDetails(beakDiagnostics), timestamp);
    }
    this.reportVersePoses(activePoseIds);
    if (completedVerse) {
      this.triggerVerse(completedVerse.index, timestamp, completedVerse.poseId);
    }
  }

  reportVersePoses(activePoseIds) {
    for (const poseId of activePoseIds) this.versePoseIds.add(poseId);
    for (const poseId of this.versePoseIds) {
      this.send({ type: 'verse:pose', poseId, isActive: activePoseIds.has(poseId) });
    }
  }

  beakDebugDetails(hands) {
    const { verseGestures: limits } = tuning;
    return {
      hands,
      thresholds: {
        beakThumbDistanceRatio: limits.beakThumbDistanceRatio,
        beakClusterRatio: limits.beakClusterRatio,
        beakMinPalmDistanceRatio: limits.beakMinPalmDistanceRatio,
        beakMinExtensionRatio: limits.beakMinExtensionRatio,
        beakHoldMs: limits.beakHoldMs,
      },
    };
  }

  logGestureDebug(stage, details, timestamp) {
    const previous = this.lastGestureDebugAt.get(stage) ?? -Infinity;
    if (timestamp - previous < 1000) return;
    this.lastGestureDebugAt.set(stage, timestamp);
    console.log(`[GestureDebug][${stage}]`, details);
  }

  observeZStroke(hands, timestamp) {
    const limits = tuning.verseGestures;
    let stroke = this.zStroke;
    if (stroke && timestamp - stroke.startedAt > limits.zStrokeMaxDurationMs) {
      stroke = null;
      this.zStroke = null;
    }
    if (stroke && timestamp - stroke.lastSeenAt > limits.zStrokeNoHandResetMs) {
      stroke = null;
      this.zStroke = null;
    }

    const hand = hands[0];
    const landmarks = hand?.gestureLandmarks;
    const point = landmarks?.[8];
    if (!hand || !point) {
      if (stroke) {
        if (stroke.missingSince === null) stroke.missingSince = timestamp;
        if (timestamp - stroke.missingSince > limits.zStrokeNoHandResetMs) {
          this.zStroke = null;
          stroke = null;
        }
      }
      this.logGestureDebug('VERSE_3', {
        phase: stroke?.phase ?? 'idle',
        handCount: hands.length,
        missingForMs: stroke?.missingSince === null || !stroke ? 0 : timestamp - stroke.missingSince,
        blockedBy: ['waiting-for-hand'],
      }, timestamp);
      return;
    }

    const currentPoint = { x: point.x, y: point.y };
    if (!stroke || stroke.handId !== hand.id) {
      this.zStroke = {
        handId: hand.id,
        phase: 'first-horizontal',
        startedAt: timestamp,
        lastSeenAt: timestamp,
        anchor: currentPoint,
        direction: 0,
        missingSince: null,
      };
      return;
    }

    if (stroke.missingSince !== null) {
      stroke.anchor = currentPoint;
      stroke.lastSeenAt = timestamp;
      stroke.missingSince = null;
      return;
    }

    stroke.lastSeenAt = timestamp;
    const dx = currentPoint.x - stroke.anchor.x;
    const dy = currentPoint.y - stroke.anchor.y;
    const movement = Math.hypot(dx, dy);
    if (movement < limits.zStrokeJitterRatio) return;

    if (stroke.phase === 'first-horizontal'
      && Math.abs(dx) >= limits.zStrokeHorizontalRatio
      && Math.abs(dx) >= Math.abs(dy)) {
      stroke.direction = Math.sign(dx);
      stroke.phase = 'second-down';
      stroke.anchor = currentPoint;
    } else if (stroke.phase === 'first-horizontal'
      && Math.abs(dy) >= limits.zStrokeDownRatio
      && Math.abs(dy) > Math.abs(dx)) {
      stroke.anchor = currentPoint;
    } else if (stroke.phase === 'second-down'
      && dy >= limits.zStrokeDownRatio
      && dx * stroke.direction <= -limits.zStrokeReverseRatio) {
      stroke.phase = 'third-horizontal';
      stroke.anchor = currentPoint;
    } else if (stroke.phase === 'third-horizontal'
      && dx * stroke.direction >= limits.zStrokeHorizontalRatio
      && Math.abs(dx) >= Math.abs(dy) * limits.zStrokeFinalSlopeRatio) {
      this.logGestureDebug('VERSE_3', {
        phase: 'complete',
        handId: hand.id,
        direction: stroke.direction,
        dx,
        dy,
        elapsedMs: timestamp - stroke.startedAt,
      }, timestamp);
      return true;
    }

    this.logGestureDebug('VERSE_3', {
      phase: stroke.phase,
      handId: hand.id,
      direction: stroke.direction,
      dx,
      dy,
      elapsedMs: timestamp - stroke.startedAt,
      thresholds: {
        zStrokeHorizontalRatio: limits.zStrokeHorizontalRatio,
        zStrokeDownRatio: limits.zStrokeDownRatio,
        zStrokeReverseRatio: limits.zStrokeReverseRatio,
        zStrokeMaxDurationMs: limits.zStrokeMaxDurationMs,
      },
    }, timestamp);
  }

  observePalmPress(id, landmarks, scale, timestamp) {
    let candidate = this.verseCandidates.get(id);
    if (!candidate || candidate.gesture !== 'palmPress') {
      this.verseCandidates.set(id, { gesture: 'palmPress', phase: 'hold', startedAt: timestamp });
      return false;
    }

    if (candidate.phase === 'hold') {
      if (timestamp - candidate.startedAt < tuning.verseGestures.palmDownHoldMs) return false;
      candidate.phase = 'press';
      candidate.anchorYs = [landmarks[0].y, landmarks[9].y];
      candidate.lastYs = [...candidate.anchorYs];
      candidate.maxYs = [...candidate.anchorYs];
      return false;
    }

    const currentYs = [landmarks[0].y, landmarks[9].y];
    for (let point = 0; point < currentYs.length; point += 1) {
      if (currentYs[point] < candidate.lastYs[point] - scale * tuning.verseGestures.pressJitterRatio) {
        candidate.anchorYs[point] = currentYs[point];
        candidate.maxYs[point] = currentYs[point];
      }
      candidate.lastYs[point] = currentYs[point];
      candidate.maxYs[point] = Math.max(candidate.maxYs[point], currentYs[point]);
    }
    return candidate.maxYs.some((maxY, point) => (
      maxY - candidate.anchorYs[point] >= scale * tuning.verseGestures.pressDistanceRatio
    ));
  }

  observeStableGesture(id, gesture, timestamp, holdMs) {
    const previous = this.verseCandidates.get(id);
    if (!previous || previous.gesture !== gesture) {
      this.verseCandidates.set(id, { gesture, startedAt: timestamp });
      return false;
    }
    return timestamp - previous.startedAt >= holdMs;
  }

  triggerVerse(index, timestamp, poseId) {
    this.send({ type: 'verse:complete', index, poseId });
    this.verseCandidates.clear();
    this.zStroke = null;
    this.verseCooldownUntil = timestamp + tuning.verseGestures.cooldownMs;
  }

  reset() {
    this.verseCandidates.clear();
    this.zStroke = null;
    this.verseCooldownUntil = 0;
    this.lastGestureDebugAt.clear();
    this.pinchingHands.clear();
    this.versePoseIds.clear();
    this.lastFrameTime = null;
  }
}
