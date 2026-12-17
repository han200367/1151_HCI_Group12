import test from 'node:test';
import assert from 'node:assert/strict';
import { EventBus } from './eventBus.js';
import { StateMachine } from './stateMachine.js';
import { tuning } from '../config/tuning.js';

function createMachine({ getWordAtPoint = () => null } = {}) {
  let now = 0;
  const bus = new EventBus();
  const machine = new StateMachine(bus, { now: () => now, getWordAtPoint });
  return {
    bus,
    machine,
    advance(milliseconds) { now += milliseconds; },
  };
}

function completeVerses(machine) {
  machine.handle({ type: 'hands', count: 1 });
  for (let index = 0; index < 4; index += 1) machine.handle({ type: 'verse', index });
}

test('verse progression gates word pinches until all four lines are inscribed', () => {
  const { bus, machine } = createMachine({
    getWordAtPoint: (x, y) => x >= 490 && x <= 510 && y >= 98 && y <= 118
      ? { verse: 0, word: '雲', distance: Math.hypot(x - 500, y - 108) }
      : null,
  });
  const pinchedWords = [];
  const inscribedVerses = [];
  bus.on('word:pinched', (event) => pinchedWords.push(event));
  bus.on('verse:inscribed', ({ index }) => inscribedVerses.push(index));
  machine.handle({ type: 'pointers', hands: [{ handId: 'hand-1', x: 500, y: 108, pinching: true }] });
  machine.handle({ type: 'hands', count: 1 });
  assert.equal(pinchedWords.length, 0);

  for (let index = 0; index < 4; index += 1) machine.handle({ type: 'verse', index });
  assert.equal(machine.stage, 'INTERACT');
  assert.deepEqual(inscribedVerses, [0, 1, 2, 3]);
  machine.handle({ type: 'pointers', hands: [{ handId: 'hand-1', x: 500, y: 108, pinching: false }] });
  machine.handle({ type: 'pointers', hands: [{ handId: 'hand-1', x: 500, y: 108, pinching: true }] });
  machine.handle({ type: 'pointers', hands: [{ handId: 'hand-1', x: 500, y: 108, pinching: true }] });
  assert.deepEqual(pinchedWords, [{ verseIndex: 0, word: '雲' }]);
  assert.equal('wordCounts' in machine, false);
});

test('one frame picks the nearest hovered word and only triggers one pinch target', () => {
  const { bus, machine } = createMachine({
    getWordAtPoint: (x) => x === 1
      ? { verse: 0, word: '雲', distance: 12 }
      : { verse: 1, word: '幽人', distance: 4 },
  });
  const hoveredWords = [];
  const pinchedWords = [];
  bus.on('word:hover', ({ word }) => hoveredWords.push(word));
  bus.on('word:pinched', ({ word }) => pinchedWords.push(word));
  completeVerses(machine);

  machine.handle({
    type: 'pointers',
    frameId: 1,
    hands: [
      { handId: 'first', x: 1, y: 1, pinching: true },
      { handId: 'second', x: 2, y: 1, pinching: true },
    ],
  });

  assert.deepEqual(hoveredWords, ['幽人']);
  assert.deepEqual(pinchedWords, ['幽人']);
});

test('pre-pinch locks the recently hovered word while the cursor shifts during finger closure', () => {
  const { bus, machine, advance } = createMachine({
    getWordAtPoint: (x) => x <= 10
      ? { verse: 0, word: '雲', distance: 1 }
      : { verse: 1, word: '幽人', distance: 2 },
  });
  const pinchedWords = [];
  bus.on('word:pinched', ({ word }) => pinchedWords.push(word));
  completeVerses(machine);

  machine.handle({ type: 'pointers', hands: [{ handId: 'hand-1', x: 10, y: 10, pinching: false }] });
  advance(80);
  machine.handle({
    type: 'pointers',
    hands: [{ handId: 'hand-1', x: 20, y: 10, pinching: false, prePinching: true }],
  });
  advance(40);
  machine.handle({
    type: 'pointers',
    hands: [{ handId: 'hand-1', x: 20, y: 10, pinching: true, prePinching: true }],
  });

  assert.deepEqual(pinchedWords, ['雲']);
});

test('a pinch session can trigger again only after that hand releases', () => {
  const { bus, machine, advance } = createMachine({
    getWordAtPoint: () => ({ verse: 0, word: '雲', distance: 1 }),
  });
  const pinchedWords = [];
  bus.on('word:pinched', (event) => pinchedWords.push(event));
  completeVerses(machine);

  machine.handle({ type: 'pointers', hands: [{ handId: 'hand-1', x: 0, y: 0, pinching: true }] });
  machine.handle({ type: 'pointers', hands: [{ handId: 'hand-1', x: 0, y: 0, pinching: true }] });
  assert.equal(pinchedWords.length, 1);
  machine.handle({ type: 'pointers', hands: [{ handId: 'hand-1', x: 0, y: 0, pinching: false }] });
  advance(1500);
  machine.handle({ type: 'pointers', hands: [{ handId: 'hand-1', x: 0, y: 0, pinching: true }] });
  assert.equal(pinchedWords.length, 2);
});

test('another hand pinch cannot stamp before the locking fist completes its hold', () => {
  const { machine, advance } = createMachine();
  completeVerses(machine);
  machine.handle({ type: 'fist', handId: 'first-hand', active: true, deltaMs: 0 });
  machine.handle({
    type: 'pointers',
    hands: [{ handId: 'second-hand', x: 0, y: 0, pinching: true }],
  });
  assert.equal(machine.stage, 'SEALING');

  advance(3000);
  machine.handle({ type: 'fist', handId: 'first-hand', active: true, deltaMs: 3000 });
  assert.equal(machine.stage, 'STAMPED');
});

test('sustained fist stamps after the configured hold duration', () => {
  const { machine } = createMachine();
  completeVerses(machine);
  machine.handle({ type: 'fist', handId: 'only-hand', active: true, deltaMs: 2999 });
  assert.equal(machine.stage, 'SEALING');
  machine.handle({ type: 'fist', handId: 'only-hand', active: true, deltaMs: 1 });
  assert.equal(machine.stage, 'STAMPED');
});

test('stamped session resets only after its fade-out duration', () => {
  const { bus, machine, advance } = createMachine();
  completeVerses(machine);
  machine.handle({ type: 'fist', handId: 'only-hand', active: true, deltaMs: tuning.fistHoldMs });
  const endingEvents = [];
  const resetEvents = [];
  bus.on('session:ending', (event) => endingEvents.push(event));
  bus.on('session:reset', () => resetEvents.push(true));

  advance(tuning.stampedDurationMs);
  machine.tick();
  assert.equal(machine.stage, 'STAMPED');
  assert.deepEqual(endingEvents, [{ durationMs: tuning.stampedFadeOutMs }]);
  assert.equal(resetEvents.length, 0);

  advance(tuning.stampedFadeOutMs - 1);
  machine.tick();
  assert.equal(machine.stage, 'STAMPED');

  advance(1);
  machine.tick();
  assert.equal(machine.stage, 'IDLE');
  assert.equal(resetEvents.length, 1);
});

test('releasing the locking fist immediately resets seal progress before it can stamp', () => {
  const { bus, machine } = createMachine();
  const progressEvents = [];
  bus.on('seal:progress', ({ progress }) => progressEvents.push(progress));
  completeVerses(machine);

  machine.handle({ type: 'fist', handId: 'lock-hand', active: true, deltaMs: 900 });
  assert.equal(machine.stage, 'SEALING');
  assert.equal(machine.fistProgress, 0.3);

  machine.handle({ type: 'fist', handId: 'lock-hand', active: false, deltaMs: 16 });
  assert.equal(machine.fistProgress, 0);
  assert.equal(machine.stage, 'SEALING');

  machine.handle({ type: 'fist', handId: 'lock-hand', active: true, deltaMs: 300 });
  assert.equal(machine.fistProgress, 0.1);
  assert.deepEqual(progressEvents, [0.3, 0, 0.1]);
});

test('reset clears verse, word cooldown, and seal state', () => {
  const { machine } = createMachine({
    getWordAtPoint: () => ({ verse: 0, word: '雲' }),
  });
  completeVerses(machine);
  machine.handle({ type: 'pointers', hands: [{ handId: 'interactive-hand', x: 100, y: 100, pinching: true }] });
  machine.handle({ type: 'fist', handId: 'lock-hand', active: true, deltaMs: 900 });
  assert.equal(machine.wordLastTriggered.size, 1);

  machine.reset();

  assert.equal(machine.stage, 'IDLE');
  assert.equal(machine.completedVerses.size, 0);
  assert.equal(machine.wordLastTriggered.size, 0);
  assert.equal(machine.fistHandId, null);
  assert.equal(machine.fistProgress, 0);
});
