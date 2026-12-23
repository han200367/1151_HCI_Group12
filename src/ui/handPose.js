import { tuning } from '../config/tuning.js';
import { matchesSmileL } from '../core/gestureInterpreter.js';

// 游標／相機預覽用的簡易手型分類；「比 7」沿用第四句的 Smile-L 判定，其餘與題詩判定無關。
export const HAND_POSE_LABELS = {
  open: '張掌',
  point: '食指',
  pinch: '捏合',
  seven: '比 7',
  fist: '握拳',
};

const FINGERS = [
  { pip: 6, tip: 8 },
  { pip: 10, tip: 12 },
  { pip: 14, tip: 16 },
  { pip: 18, tip: 20 },
];

const distance = (left, right) => Math.hypot(
  left.x - right.x,
  left.y - right.y,
  (left.z ?? 0) - (right.z ?? 0),
);

// 指尖比第二指節離手腕更遠 → 伸直；反之 → 彎曲。
const fingerStates = (landmarks) => {
  if (!landmarks || landmarks.length < 21) return null;
  const wrist = landmarks[0];
  return FINGERS.map(({ pip, tip }) => distance(landmarks[tip], wrist) > distance(landmarks[pip], wrist) * 1.1);
};

// 比 7 的寬鬆判定（游標用）：食指伸直、其餘三指彎曲、拇指明顯張開且離食指指尖夠遠。
// 第四句的 Smile-L 判定較嚴格（角度、比例都有門檻），只靠它游標很難切到 7。
const SEVEN_THUMB_OUT_RATIO = 0.45;
const SEVEN_OPENING_RATIO = 0.6;

const looksLikeSeven = (landmarks, extended) => {
  if (!extended) return false;
  const [index, ...others] = extended;
  if (!index || others.some(Boolean)) return false;
  const wrist = landmarks[0];
  const scale = distance(wrist, landmarks[9]) || 1;
  const thumbPointsOut = distance(landmarks[4], wrist) > distance(landmarks[3], wrist);
  return thumbPointsOut
    && distance(landmarks[4], landmarks[5]) / scale >= SEVEN_THUMB_OUT_RATIO
    && distance(landmarks[4], landmarks[8]) / scale >= SEVEN_OPENING_RATIO;
};

export function classifyHandPose(hand, previousPose = 'open', limits = tuning) {
  const extended = fingerStates(hand.gestureLandmarks);
  if (matchesSmileL(hand.gestureLandmarks) || looksLikeSeven(hand.gestureLandmarks, extended)) {
    return 'seven';
  }

  if (hand.gesture === 'Closed_Fist') return 'fist';

  const pinchLimit = previousPose === 'pinch' ? limits.pinchLeaveRatio : limits.pinchEnterRatio;
  if (Number.isFinite(hand.pinchRatio) && hand.pinchRatio < pinchLimit) return 'pinch';

  const [index, ...others] = extended ?? [];
  if (hand.gesture === 'Pointing_Up' || (extended && index && others.every((finger) => !finger))) {
    return 'point';
  }
  if (extended && extended.every((finger) => !finger)) return 'fist';
  return 'open';
}
