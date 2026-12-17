import test from 'node:test';
import assert from 'node:assert/strict';
import { GestureInterpreter } from './gestureInterpreter.js';

function createHarness(initialStage) {
  let stage = initialStage;
  const verses = [];
  const interpreter = new GestureInterpreter((signal) => {
    if (signal.type === 'verse') verses.push(signal.index);
  }, () => stage);
  return {
    interpreter,
    verses,
    setStage(next) { stage = next; },
  };
}

function createPalmDownHand(offsetY = 0) {
  const landmarks = Array.from({ length: 21 }, () => ({ x: 0.5, y: 0.65 + offsetY, z: 0 }));
  const bases = [
    { index: 5, x: 0.57, y: 0.62 },
    { index: 9, x: 0.5, y: 0.58 },
    { index: 13, x: 0.46, y: 0.61 },
    { index: 17, x: 0.43, y: 0.62 },
  ];
  for (const { index, x, y } of bases) {
    landmarks[index] = { x, y: y + offsetY, z: 0.04 };
    landmarks[index + 1] = { x, y: y + offsetY, z: 0.1 };
    landmarks[index + 2] = { x, y: y + offsetY, z: 0.13 };
    landmarks[index + 3] = { x, y: y + offsetY, z: 0.16 };
  }
  landmarks[2] = { x: 0.6, y: 0.65 + offsetY, z: 0.03 };
  landmarks[3] = { x: 0.64, y: 0.65 + offsetY, z: 0.08 };
  landmarks[4] = { x: 0.68, y: 0.7 + offsetY, z: 0.08 };
  return { id: 'one', gestureLandmarks: landmarks, gesture: 'Open_Palm' };
}

function createBeakHand() {
  const landmarks = Array.from({ length: 21 }, () => ({ x: 0.5, y: 0.65, z: 0.03 }));
  landmarks[0] = { x: 0.5, y: 0.75, z: 0 };
  landmarks[9] = { x: 0.5, y: 0.65, z: 0.03 };
  landmarks[2] = { x: 0.56, y: 0.69, z: 0.04 };
  landmarks[3] = { x: 0.58, y: 0.66, z: 0.07 };
  landmarks[4] = { x: 0.6, y: 0.64, z: 0.08 };
  for (const [index, mcp, offset] of [
    [8, 5, 0],
    [12, 9, 0.006],
    [16, 13, 0.012],
    [20, 17, 0.018],
  ]) {
    landmarks[mcp] = { x: 0.45 + offset, y: 0.65, z: 0.03 };
    landmarks[index] = { x: 0.6 + offset, y: 0.64, z: 0.08 };
  }
  return { id: 'one', gestureLandmarks: landmarks, gesture: 'None' };
}

function createZHand(x, y) {
  const landmarks = Array.from({ length: 21 }, () => ({ x, y, z: 0 }));
  landmarks[9] = { x, y, z: 0 };
  return { id: 'one', gestureLandmarks: landmarks, gesture: 'None' };
}

function createIndexUpHand() {
  const landmarks = Array.from({ length: 21 }, () => ({ x: 0.5, y: 0.68, z: 0 }));
  landmarks[0] = { x: 0.5, y: 0.8, z: 0 };
  landmarks[5] = { x: 0.45, y: 0.68, z: 0 };
  landmarks[6] = { x: 0.45, y: 0.52, z: 0 };
  landmarks[7] = { x: 0.45, y: 0.4, z: 0 };
  landmarks[8] = { x: 0.45, y: 0.3, z: 0 };
  for (const [mcp, pip, tip] of [[9, 10, 12], [13, 14, 16], [17, 18, 20]]) {
    landmarks[mcp] = { x: 0.5, y: 0.68, z: 0 };
    landmarks[pip] = { x: 0.6, y: 0.65, z: 0 };
    landmarks[tip] = { x: 0.51, y: 0.7, z: 0 };
  }
  return { id: 'one', gestureLandmarks: landmarks, gesture: 'Pointing_Up' };
}

function createSmileLHand() {
  const landmarks = Array.from({ length: 21 }, () => ({ x: 0.5, y: 0.68, z: 0 }));
  landmarks[0] = { x: 0.5, y: 0.8, z: 0 };
  landmarks[2] = { x: 0.6, y: 0.68, z: 0 };
  landmarks[3] = { x: 0.65, y: 0.63, z: 0 };
  landmarks[4] = { x: 0.7, y: 0.58, z: 0 };
  landmarks[5] = { x: 0.45, y: 0.68, z: 0 };
  landmarks[6] = { x: 0.45, y: 0.55, z: 0 };
  landmarks[7] = { x: 0.45, y: 0.46, z: 0 };
  landmarks[8] = { x: 0.45, y: 0.4, z: 0 };
  for (const [mcp, pip, tip] of [[9, 10, 12], [13, 14, 16], [17, 18, 20]]) {
    landmarks[mcp] = { x: 0.5, y: 0.68, z: 0 };
    landmarks[pip] = { x: 0.6, y: 0.65, z: 0 };
    landmarks[tip] = { x: 0.51, y: 0.7, z: 0 };
  }
  return { id: 'one', gestureLandmarks: landmarks, gesture: 'None' };
}

test('VERSE_1 requires a stable palm-down pose followed by a downward press', () => {
  const { interpreter, verses } = createHarness('VERSE_1');
  interpreter.observeFrame([createPalmDownHand()], 0);
  interpreter.observeFrame([createPalmDownHand()], 100);
  interpreter.observeFrame([createPalmDownHand()], 200);
  assert.deepEqual(verses, []);

  interpreter.observeFrame([createPalmDownHand(0.05)], 250);
  assert.deepEqual(verses, [0]);
});

test('VERSE_2 requires all four fingertips to converge on the thumb for 350ms', () => {
  const { interpreter, verses } = createHarness('VERSE_2');
  interpreter.observeFrame([createBeakHand()], 0);
  interpreter.observeFrame([createBeakHand()], 175);
  assert.deepEqual(verses, []);
  interpreter.observeFrame([createBeakHand()], 350);
  assert.deepEqual(verses, [1]);
});

test('VERSE_3 accepts a three-stroke Z path within four seconds', () => {
  const { interpreter, verses } = createHarness('VERSE_3');
  interpreter.observeFrame([createZHand(0.2, 0.2)], 0);
  interpreter.observeFrame([createZHand(0.3, 0.22)], 100);
  interpreter.observeFrame([createZHand(0.23, 0.3)], 300);
  interpreter.observeFrame([createZHand(0.32, 0.33)], 500);
  assert.deepEqual(verses, [2]);
});

test('VERSE_3 does not require a particular hand shape', () => {
  const { interpreter, verses } = createHarness('VERSE_3');
  const beak = createBeakHand();
  interpreter.observeFrame([beak], 0);
  interpreter.observeFrame([beak], 500);
  assert.deepEqual(verses, []);
});

test('VERSE_4 recognizes a smile-L and remains isolated to its stage', () => {
  const { interpreter, verses, setStage } = createHarness('VERSE_3');
  const indexUp = createIndexUpHand();
  interpreter.observeFrame([indexUp], 0);
  interpreter.observeFrame([indexUp], 500);
  assert.deepEqual(verses, []);

  setStage('VERSE_4');
  interpreter.observeFrame([indexUp], 600);
  interpreter.observeFrame([indexUp], 1000);
  assert.deepEqual(verses, []);

  const smileL = createSmileLHand();
  interpreter.observeFrame([smileL], 1100);
  interpreter.observeFrame([smileL], 1250);
  interpreter.observeFrame([smileL], 1400);
  assert.deepEqual(verses, [3]);
});
