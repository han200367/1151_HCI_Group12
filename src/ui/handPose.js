import { tuning } from '../config/tuning.js';

// 游標／相機預覽用的簡易手型分類，與題詩判定（gestureInterpreter）無關。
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

// 比 7 的判定（游標用）：食指伸直、其餘三指彎曲，且拇指「伸直」並明顯往外張開。
// 只伸食指時拇指通常彎著收在旁邊，靠拇指伸直＋張開距離區分。覺得太容易／太難觸發就調這三個值：
const SEVEN_THUMB_OUT_RATIO = 0.6; // 拇指尖到食指根部的距離／掌長（越大越嚴格）
const SEVEN_OPENING_RATIO = 0.75; // 拇指尖到食指尖的距離／掌長（越大越嚴格）
const SEVEN_THUMB_STRAIGHT_COSINE = -0.6; // 拇指第一指節的彎曲程度，-1 為完全伸直（越接近 -1 越嚴格）

const jointCosine = (base, joint, tip) => {
  const a = { x: base.x - joint.x, y: base.y - joint.y, z: (base.z ?? 0) - (joint.z ?? 0) };
  const b = { x: tip.x - joint.x, y: tip.y - joint.y, z: (tip.z ?? 0) - (joint.z ?? 0) };
  const lengths = Math.hypot(a.x, a.y, a.z) * Math.hypot(b.x, b.y, b.z);
  return lengths ? (a.x * b.x + a.y * b.y + a.z * b.z) / lengths : 1;
};

const looksLikeSeven = (landmarks, extended) => {
  if (!extended) return false;
  const [index, ...others] = extended;
  if (!index || others.some(Boolean)) return false;
  const wrist = landmarks[0];
  const scale = distance(wrist, landmarks[9]) || 1;
  const thumbPointsOut = distance(landmarks[4], wrist) > distance(landmarks[3], wrist);
  const thumbIsStraight = jointCosine(landmarks[2], landmarks[3], landmarks[4]) <= SEVEN_THUMB_STRAIGHT_COSINE;
  return thumbPointsOut
    && thumbIsStraight
    && distance(landmarks[4], landmarks[5]) / scale >= SEVEN_THUMB_OUT_RATIO
    && distance(landmarks[4], landmarks[8]) / scale >= SEVEN_OPENING_RATIO;
};

export function classifyHandPose(hand, previousPose = 'open', limits = tuning) {
  const extended = fingerStates(hand.gestureLandmarks);
  if (looksLikeSeven(hand.gestureLandmarks, extended)) return 'seven';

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
