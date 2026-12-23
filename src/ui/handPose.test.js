import test from 'node:test';
import assert from 'node:assert/strict';
import { classifyHandPose } from './handPose.js';

const limits = { pinchEnterRatio: 0.25, pinchLeaveRatio: 0.35 };

// 手腕在 (0, 0)，手指朝 -y；extended 為各指（食、中、無名、小）是否伸直。
function landmarks(extended) {
  const points = Array.from({ length: 21 }, () => ({ x: 0, y: 0, z: 0 }));
  [[6, 8], [10, 12], [14, 16], [18, 20]].forEach(([pip, tip], index) => {
    points[pip] = { x: index * 0.1, y: -0.6, z: 0 };
    points[tip] = { x: index * 0.1, y: extended[index] ? -0.9 : -0.4, z: 0 };
  });
  return points;
}

const hand = (overrides) => ({
  gesture: 'None',
  pinchRatio: 1,
  gestureLandmarks: landmarks([true, true, true, true]),
  ...overrides,
});

test('open palm is the default pose', () => {
  assert.equal(classifyHandPose(hand({}), 'open', limits), 'open');
});

test('model fist category wins over everything', () => {
  assert.equal(classifyHandPose(hand({ gesture: 'Closed_Fist', pinchRatio: 0.1 }), 'open', limits), 'fist');
});

test('pinch uses enter/leave hysteresis', () => {
  assert.equal(classifyHandPose(hand({ pinchRatio: 0.3 }), 'open', limits), 'open');
  assert.equal(classifyHandPose(hand({ pinchRatio: 0.2 }), 'open', limits), 'pinch');
  assert.equal(classifyHandPose(hand({ pinchRatio: 0.3 }), 'pinch', limits), 'pinch');
  assert.equal(classifyHandPose(hand({ pinchRatio: 0.4 }), 'pinch', limits), 'open');
});

test('index-only extension is a point, all curled is a fist', () => {
  assert.equal(classifyHandPose(hand({ gestureLandmarks: landmarks([true, false, false, false]) }), 'open', limits), 'point');
  assert.equal(classifyHandPose(hand({ gestureLandmarks: landmarks([false, false, false, false]) }), 'open', limits), 'fist');
  assert.equal(classifyHandPose(hand({ gesture: 'Pointing_Up' }), 'open', limits), 'point');
});

test('smile-L "7" pose (thumb up, index out, others curled) is detected', () => {
  // 手腕 (0.5, 0.8)，掌長 0.2；拇指往上、食指往左，中／無名／小指捲曲。
  const points = Array.from({ length: 21 }, () => ({ x: 0.5, y: 0.8, z: 0 }));
  Object.assign(points, {
    1: { x: 0.56, y: 0.76, z: 0 }, 2: { x: 0.6, y: 0.7, z: 0 }, 3: { x: 0.61, y: 0.62, z: 0 }, 4: { x: 0.62, y: 0.54, z: 0 },
    5: { x: 0.52, y: 0.62, z: 0 }, 6: { x: 0.45, y: 0.6, z: 0 }, 7: { x: 0.39, y: 0.59, z: 0 }, 8: { x: 0.33, y: 0.58, z: 0 },
  });
  [[9, 0.5], [13, 0.47], [17, 0.44]].forEach(([mcp, x]) => {
    points[mcp] = { x, y: 0.6, z: 0 };
    points[mcp + 1] = { x: x - 0.04, y: 0.55, z: 0 };
    points[mcp + 2] = { x: x - 0.05, y: 0.62, z: 0 };
    points[mcp + 3] = { x: x - 0.02, y: 0.65, z: 0 };
  });
  const sevenHand = hand({ gestureLandmarks: points, pinchRatio: 1.5 });
  assert.equal(classifyHandPose(sevenHand, 'open', limits), 'seven');
});

test('a looser "7" (thumb out, index out, others curled) still counts, a tucked thumb is a point', () => {
  // 手腕 (0, 0)，掌長 0.5（landmark 9 在 (0, -0.5)）；手指朝 -y。
  const points = landmarks([true, false, false, false]);
  points[9] = { x: 0, y: -0.5, z: 0 };
  points[5] = { x: -0.1, y: -0.5, z: 0 };
  points[3] = { x: 0.3, y: -0.2, z: 0 };
  points[4] = { x: 0.45, y: -0.35, z: 0 }; // 拇指往外張開
  assert.equal(classifyHandPose(hand({ gestureLandmarks: points, gesture: 'Closed_Fist' }), 'open', limits), 'seven');

  points[3] = { x: 0.1, y: -0.3, z: 0 };
  points[4] = { x: 0.05, y: -0.45, z: 0 }; // 拇指收在掌心
  assert.equal(classifyHandPose(hand({ gestureLandmarks: points }), 'open', limits), 'point');
});

test('a pointing hand with the thumb only half open or bent is not a "7"', () => {
  const points = landmarks([true, false, false, false]);
  points[9] = { x: 0, y: -0.5, z: 0 };
  points[5] = { x: -0.1, y: -0.5, z: 0 };
  points[2] = { x: 0.1, y: -0.1, z: 0 };

  // 拇指稍微張開，但距離食指根部不夠遠
  points[3] = { x: 0.15, y: -0.25, z: 0 };
  points[4] = { x: 0.12, y: -0.36, z: 0 }; // 離食指根部約 0.52 掌長
  assert.equal(classifyHandPose(hand({ gestureLandmarks: points }), 'open', limits), 'point');

  // 拇指張得夠遠，但第一指節明顯彎曲
  points[3] = { x: 0.35, y: -0.15, z: 0 };
  points[4] = { x: 0.3, y: -0.4, z: 0 };
  assert.equal(classifyHandPose(hand({ gestureLandmarks: points }), 'open', limits), 'point');
});
