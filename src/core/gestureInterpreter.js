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

const measurePalmFinger = (landmarks, finger, scale, extensionRatio, straightCosine) => {
  const joint = landmarks[finger.pip];
  const towardBase = {
    x: landmarks[finger.mcp].x - joint.x,
    y: landmarks[finger.mcp].y - joint.y,
    z: (landmarks[finger.mcp].z ?? 0) - (joint.z ?? 0),
  };
  const towardTip = {
    x: landmarks[finger.tip].x - joint.x,
    y: landmarks[finger.tip].y - joint.y,
    z: (landmarks[finger.tip].z ?? 0) - (joint.z ?? 0),
  };
  const lengths = Math.hypot(towardBase.x, towardBase.y, towardBase.z)
    * Math.hypot(towardTip.x, towardTip.y, towardTip.z);
  const measuredExtension = distance(landmarks[finger.mcp], landmarks[finger.tip]) / scale;
  const cosine = lengths
    ? (
      towardBase.x * towardTip.x
      + towardBase.y * towardTip.y
      + towardBase.z * towardTip.z
    ) / lengths
    : null;
  const blockedBy = [];
  if (measuredExtension < extensionRatio) blockedBy.push('finger-extension');
  if (cosine === null || cosine > straightCosine) blockedBy.push('finger-bend');
  return { matched: blockedBy.length === 0, measuredExtension, cosine, blockedBy };
};

const measurePalmDown = (landmarks, scale, maintaining = false) => {
  const { verseGestures: limits } = tuning;
  if (!landmarks || landmarks.length < 21) {
    return { matched: false, blockedBy: ['missing-landmarks'] };
  }
  const extensionMultiplier = maintaining ? limits.palmDownMaintainExtensionMultiplier : 1;
  const fingers = fingerJoints.map((finger) => measurePalmFinger(
    landmarks,
    finger,
    scale,
    limits.palmDownFingerExtensionRatio * extensionMultiplier,
    limits.palmDownFingerStraightCosine,
  ));
  const thumb = measurePalmFinger(
    landmarks,
    { mcp: 2, pip: 3, tip: 4 },
    scale,
    limits.palmDownThumbExtensionRatio * extensionMultiplier,
    limits.palmDownThumbStraightCosine,
  );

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
  const verticalRatio = normalLength > 0 ? Math.abs(normal.y) / normalLength : null;
  const blockedBy = [];
  fingers.forEach((finger, index) => {
    finger.blockedBy.forEach((reason) => blockedBy.push(`finger-${index + 1}-${reason}`));
  });
  thumb.blockedBy.forEach((reason) => blockedBy.push(`thumb-${reason}`));
  const minVerticalRatio = maintaining
    ? limits.palmDownMaintainVerticalRatio
    : limits.palmDownVerticalRatio;
  if (verticalRatio === null || verticalRatio < minVerticalRatio) {
    blockedBy.push('palm-orientation');
  }
  return {
    matched: blockedBy.length === 0,
    blockedBy,
    fingerExtensionRatios: fingers.map(({ measuredExtension }) => measuredExtension),
    thumbExtensionRatio: thumb.measuredExtension,
    verticalRatio,
    thresholds: {
      fingerExtensionRatio: limits.palmDownFingerExtensionRatio * extensionMultiplier,
      thumbExtensionRatio: limits.palmDownThumbExtensionRatio * extensionMultiplier,
      verticalRatio: minVerticalRatio,
    },
  };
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

// 給游標圖示用：與第四句同一組 Smile-L（比 7）判定。
export const matchesSmileL = (landmarks) => (
  Boolean(landmarks && landmarks.length >= 21) && isSmileL(landmarks, palmSize(landmarks)).matched
);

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
      const strokeActive = this.zStroke !== null && this.zStroke.phase !== 'idle';
      const activePoseIds = strokeActive || completed ? new Set([poseId]) : new Set();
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
        if (stage === 'VERSE_1') {
          let candidate = this.verseCandidates.get(hand.id);
          if (candidate?.gesture === 'palmPress'
            && candidate.badSince !== null
            && timestamp - candidate.badSince > tuning.verseGestures.palmDownGraceMs) {
            this.verseCandidates.delete(hand.id);
            candidate = null;
          }
          if (candidate?.gesture === 'palmPress') {
            this.observePalmPress(hand.id, null, 0, timestamp, false);
            if (this.verseCandidates.has(hand.id)) {
              matchingHands.add(hand.id);
              activePoseIds.add(`${stage}:palmPress`);
            }
          }
        } else if (stage === 'VERSE_2') {
          beakDiagnostics.push({ handId: hand.id, blockedBy: ['missing-landmarks'] });
        }
        continue;
      }
      const scale = palmSize(landmarks);
      let gesture;
      if (stage === 'VERSE_1') {
        let candidate = this.verseCandidates.get(hand.id);
        if (candidate?.gesture === 'palmPress'
          && candidate.badSince !== null
          && timestamp - candidate.badSince > tuning.verseGestures.palmDownGraceMs) {
          this.verseCandidates.delete(hand.id);
          candidate = null;
        }
        const palmDown = measurePalmDown(landmarks, scale, Boolean(candidate));
        if (tuning.debug.enabled) {
          this.logGestureDebug(stage, {
            handId: hand.id,
            ...palmDown,
            palmSize: scale,
            palmWidth: distance(landmarks[5], landmarks[17]),
            postureDurationMs: candidate?.postureMs ?? 0,
          }, timestamp);
        }
        if (!palmDown.matched && !candidate) continue;
        const completed = this.observePalmPress(hand.id, landmarks, scale, timestamp, palmDown.matched);
        candidate = this.verseCandidates.get(hand.id);
        if (palmDown.matched || candidate) {
          matchingHands.add(hand.id);
          activePoseIds.add(`${stage}:palmPress`);
        }
        if (completed) {
          completedVerse = { index: verseGestures.palmPress, poseId: `${stage}:palmPress` };
          break;
        }
        continue;
      }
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
      if (matchingHands.has(id)) continue;
      const candidate = this.verseCandidates.get(id);
      if (stage === 'VERSE_1' && candidate?.gesture === 'palmPress') {
        if (candidate.badSince === null) {
          candidate.badSince = timestamp;
          candidate.lastPostureMatched = false;
          candidate.lastFrameAt = timestamp;
        }
        if (timestamp - candidate.badSince <= tuning.verseGestures.palmDownGraceMs) {
          matchingHands.add(id);
          activePoseIds.add(`${stage}:palmPress`);
          continue;
        }
      }
      this.verseCandidates.delete(id);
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
    const handsWithPoint = hands.filter(({ gestureLandmarks }) => gestureLandmarks?.[8]);
    let hand = stroke && stroke.phase !== 'idle'
      ? handsWithPoint.find(({ id }) => id === stroke.handId)
      : null;
    if (!hand && handsWithPoint.length) {
      hand = handsWithPoint[0];
      if (stroke?.handId !== hand.id) stroke = null;
    }

    if (!hand) {
      if (stroke && stroke.phase !== 'idle') {
        if (stroke.missingSince === null) stroke.missingSince = timestamp;
        if (timestamp - stroke.missingSince > limits.zStrokeNoHandResetMs) this.zStroke = null;
      } else if (stroke) {
        this.zStroke = null;
      }
      this.logGestureDebug('VERSE_3', {
        phase: stroke?.phase ?? 'idle',
        handCount: hands.length,
        missingForMs: stroke?.missingSince === null || !stroke ? 0 : timestamp - stroke.missingSince,
        blockedBy: ['waiting-for-hand'],
      }, timestamp);
      return false;
    }

    const rawPoint = { x: hand.gestureLandmarks[8].x, y: hand.gestureLandmarks[8].y };
    if (!stroke || stroke.handId !== hand.id) {
      this.zStroke = {
        handId: hand.id,
        phase: 'idle',
        rest: rawPoint,
        smoothPoint: rawPoint,
        missingSince: null,
      };
      return;
    }

    if (stroke.missingSince !== null) {
      if (timestamp - stroke.missingSince > limits.zStrokeNoHandResetMs) {
        this.zStroke = {
          handId: hand.id,
          phase: 'idle',
          rest: rawPoint,
          smoothPoint: rawPoint,
          missingSince: null,
        };
        return;
      }
      stroke.missingSince = null;
    }

    const previousPoint = stroke.smoothPoint;
    const point = {
      x: previousPoint.x + limits.zStrokeSmoothing * (rawPoint.x - previousPoint.x),
      y: previousPoint.y + limits.zStrokeSmoothing * (rawPoint.y - previousPoint.y),
    };
    stroke.smoothPoint = point;

    const resetAtPoint = () => {
      this.zStroke = {
        handId: hand.id,
        phase: 'idle',
        rest: point,
        smoothPoint: point,
        missingSince: null,
      };
    };

    if (stroke.phase !== 'idle') {
      if (timestamp - stroke.startedAt > limits.zStrokeMaxDurationMs
        || ((stroke.phase === 'seg2' || stroke.phase === 'seg3')
          && timestamp - stroke.lastProgressAt > limits.zStrokeStallMs)) {
        resetAtPoint();
        return false;
      }
      stroke.minX = Math.min(stroke.minX, point.x);
      stroke.maxX = Math.max(stroke.maxX, point.x);
      stroke.minY = Math.min(stroke.minY, point.y);
      stroke.maxY = Math.max(stroke.maxY, point.y);
    }

    if (stroke.phase === 'idle') {
      const dx = point.x - stroke.rest.x;
      const dy = point.y - stroke.rest.y;
      if (Math.hypot(dx, dy) < limits.zStrokeStartMoveRatio) return false;
      if (dx !== 0
        && Math.abs(dy) <= limits.zStrokeHorizontalSlopeMax * Math.abs(dx)
          + limits.zStrokeVerticalTolerance) {
        const start = { ...stroke.rest };
        this.zStroke = {
          handId: hand.id,
          phase: 'seg1',
          smoothPoint: point,
          A: start,
          E: point,
          direction: Math.sign(dx),
          width1: 0,
          startedAt: timestamp,
          lastProgressAt: timestamp,
          minX: Math.min(start.x, point.x),
          maxX: Math.max(start.x, point.x),
          minY: Math.min(start.y, point.y),
          maxY: Math.max(start.y, point.y),
          missingSince: null,
        };
      } else {
        stroke.rest = point;
      }
      return false;
    }

    if (stroke.phase === 'seg1') {
      if (point.x * stroke.direction > stroke.E.x * stroke.direction) {
        stroke.E = point;
      }
      const width1 = (stroke.E.x - stroke.A.x) * stroke.direction;
      const retreat = (stroke.E.x - point.x) * stroke.direction;
      if (width1 >= limits.zStrokeMinWidthRatio
        && retreat > limits.zStrokeRetreatRatio
        && point.y - stroke.E.y > 0) {
        stroke.phase = 'seg2';
        stroke.B = stroke.E;
        stroke.C = stroke.E;
        stroke.width1 = width1;
        stroke.diagonalMaxY = point.y;
        stroke.lastProgressAt = timestamp;
      } else {
        const horizontalAllowance = limits.zStrokeHorizontalSlopeMax * Math.abs(point.x - stroke.A.x)
          + limits.zStrokeVerticalTolerance;
        if (Math.abs(point.y - stroke.A.y) > horizontalAllowance) {
          resetAtPoint();
          return false;
        }
      }
    } else if (stroke.phase === 'seg2') {
      if ((point.x - stroke.B.x) * stroke.direction > limits.zStrokeJitterRatio * 2
        || point.y < stroke.B.y - limits.zStrokeVerticalTolerance) {
        resetAtPoint();
        return false;
      }
      const oldCProjection = stroke.C.x * stroke.direction;
      const newProjection = point.x * stroke.direction;
      if (newProjection < oldCProjection - limits.zStrokeJitterRatio
        || (Math.abs(newProjection - oldCProjection) <= limits.zStrokeJitterRatio
          && point.y > stroke.C.y + limits.zStrokeJitterRatio)) {
        stroke.C = point;
        stroke.lastProgressAt = timestamp;
      }
      if (point.y > stroke.diagonalMaxY + limits.zStrokeJitterRatio) {
        stroke.diagonalMaxY = point.y;
        stroke.lastProgressAt = timestamp;
      }
      const diagonalWidth = (stroke.B.x - stroke.C.x) * stroke.direction;
      const requiredDiagonalWidth = Math.max(
        limits.zStrokeMinDiagonalRatio,
        limits.zStrokeDiagonalWidthRatio * stroke.width1,
      );
      if (diagonalWidth >= requiredDiagonalWidth
        && stroke.C.y - stroke.B.y >= limits.zStrokeMinHeightRatio
        && (point.x - stroke.C.x) * stroke.direction > limits.zStrokeRetreatRatio) {
        stroke.phase = 'seg3';
        stroke.lastProgressAt = timestamp;
        stroke.finalProgress = (point.x - stroke.C.x) * stroke.direction;
      }
    } else if (stroke.phase === 'seg3') {
      const forward = (point.x - stroke.C.x) * stroke.direction;
      if (forward > stroke.finalProgress + limits.zStrokeJitterRatio) {
        stroke.finalProgress = forward;
        stroke.lastProgressAt = timestamp;
      }
      const requiredFinalWidth = Math.max(
        limits.zStrokeMinFinalWidthRatio,
        limits.zStrokeFinalWidthRatio * stroke.width1,
      );
      const horizontalAllowance = limits.zStrokeHorizontalSlopeMax
        * Math.abs(point.x - stroke.C.x)
        + limits.zStrokeVerticalTolerance;
      if (forward >= requiredFinalWidth
        && Math.abs(point.y - stroke.C.y) <= horizontalAllowance) {
        const width = stroke.maxX - stroke.minX;
        const height = stroke.maxY - stroke.minY;
        if (width >= limits.zStrokeMinWidthRatio
          && height >= limits.zStrokeMinHeightRatio
          && height / width >= limits.zStrokeMinAspectRatio) {
          this.logGestureDebug('VERSE_3', {
            phase: 'complete',
            handId: hand.id,
            direction: stroke.direction,
            width,
            height,
            elapsedMs: timestamp - stroke.startedAt,
          }, timestamp);
          resetAtPoint();
          return true;
        }
      }
    }

    this.logGestureDebug('VERSE_3', {
      phase: this.zStroke?.phase ?? stroke.phase,
      handId: hand.id,
      direction: stroke.direction,
      x: point.x,
      y: point.y,
      elapsedMs: stroke.phase === 'idle' ? 0 : timestamp - stroke.startedAt,
      thresholds: {
        zStrokeStartMoveRatio: limits.zStrokeStartMoveRatio,
        zStrokeRetreatRatio: limits.zStrokeRetreatRatio,
        zStrokeMinWidthRatio: limits.zStrokeMinWidthRatio,
        zStrokeMinHeightRatio: limits.zStrokeMinHeightRatio,
        zStrokeMinAspectRatio: limits.zStrokeMinAspectRatio,
        zStrokeHorizontalSlopeMax: limits.zStrokeHorizontalSlopeMax,
        zStrokeVerticalTolerance: limits.zStrokeVerticalTolerance,
        zStrokeStallMs: limits.zStrokeStallMs,
        zStrokeMaxDurationMs: limits.zStrokeMaxDurationMs,
      },
    }, timestamp);
    return false;
  }

  observePalmPress(id, landmarks, scale, timestamp, postureMatched = true) {
    let candidate = this.verseCandidates.get(id);
    if (!candidate || candidate.gesture !== 'palmPress') {
      if (!postureMatched || !landmarks) return false;
      this.verseCandidates.set(id, {
        gesture: 'palmPress',
        phase: 'hold',
        postureMs: 0,
        lastFrameAt: timestamp,
        lastPostureMatched: true,
        badSince: null,
        smoothedYs: [landmarks[0].y, landmarks[9].y],
        pressSamples: [{ at: timestamp, ys: [landmarks[0].y, landmarks[9].y] }],
      });
      return false;
    }

    const deltaMs = Math.max(0, timestamp - candidate.lastFrameAt);
    if (candidate.lastPostureMatched) candidate.postureMs += deltaMs;
    candidate.lastFrameAt = timestamp;
    if (!postureMatched || !landmarks) {
      if (candidate.badSince === null) candidate.badSince = timestamp;
      candidate.lastPostureMatched = false;
      if (timestamp - candidate.badSince > tuning.verseGestures.palmDownGraceMs) {
        this.verseCandidates.delete(id);
      }
      return false;
    }

    if (candidate.badSince !== null
      && timestamp - candidate.badSince > tuning.verseGestures.palmDownGraceMs) {
      this.verseCandidates.delete(id);
      return false;
    }
    candidate.badSince = null;
    candidate.lastPostureMatched = true;
    const rawYs = [landmarks[0].y, landmarks[9].y];
    candidate.smoothedYs = candidate.smoothedYs.map((previous, point) => (
      previous + tuning.verseGestures.pressSmoothing * (rawYs[point] - previous)
    ));
    candidate.pressSamples.push({ at: timestamp, ys: [...candidate.smoothedYs] });
    const windowStart = timestamp - tuning.verseGestures.pressWindowMs;
    candidate.pressSamples = candidate.pressSamples.filter(({ at }) => at >= windowStart);

    if (candidate.phase === 'hold') {
      if (candidate.postureMs < tuning.verseGestures.palmDownHoldMs) return false;
      candidate.phase = 'press';
    }

    return candidate.smoothedYs.some((currentY, point) => {
      const minimumY = Math.min(...candidate.pressSamples.map(({ ys }) => ys[point]));
      return currentY - minimumY >= scale * tuning.verseGestures.pressDistanceRatio;
    });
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
