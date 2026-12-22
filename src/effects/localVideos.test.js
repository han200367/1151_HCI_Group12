import test from 'node:test';
import assert from 'node:assert/strict';
import { triggerLocalVideo } from './localVideos.js';

class MockVideo extends EventTarget {
  constructor({ supportsFrameCallback = true } = {}) {
    super();
    this.classes = new Set();
    this.classList = {
      add: (value) => this.classes.add(value),
      remove: (value) => this.classes.delete(value),
    };
    this.paused = true;
    this.ended = false;
    this.currentTime = 4;
    this.playCalls = 0;
    this.pauseCalls = 0;
    if (supportsFrameCallback) {
      this.requestVideoFrameCallback = (callback) => {
        this.frameCallback = callback;
        return 1;
      };
      this.cancelVideoFrameCallback = () => {};
    }
  }

  play() {
    this.playCalls += 1;
    this.paused = false;
    return Promise.resolve();
  }

  pause() {
    this.pauseCalls += 1;
    this.paused = true;
  }

  emitTransitionEnd() {
    const event = new Event('transitionend');
    Object.defineProperty(event, 'propertyName', { value: 'opacity' });
    this.dispatchEvent(event);
  }
}

test('reveals only after a video frame and resets only after fading out', async () => {
  const video = new MockVideo();
  const playback = triggerLocalVideo(video);

  await Promise.resolve();
  assert.equal(video.classes.has('is-playing'), false);
  video.frameCallback();
  await playback;
  assert.equal(video.classes.has('is-playing'), true);

  video.ended = true;
  video.dispatchEvent(new Event('ended'));
  assert.equal(video.classes.has('is-playing'), false);
  assert.equal(video.pauseCalls, 0);
  assert.equal(video.currentTime, 4);

  video.emitTransitionEnd();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(video.pauseCalls, 1);
  assert.equal(video.currentTime, 0);
});

test('uses the playing event when video-frame callbacks are unavailable', async () => {
  const video = new MockVideo({ supportsFrameCallback: false });
  const playback = triggerLocalVideo(video);

  await Promise.resolve();
  assert.equal(video.classes.has('is-playing'), false);
  video.dispatchEvent(new Event('playing'));
  await playback;
  assert.equal(video.classes.has('is-playing'), true);
});

test('does not restart a video that is already starting or playing', async () => {
  const video = new MockVideo();
  const firstPlayback = triggerLocalVideo(video);
  const repeatedPlayback = triggerLocalVideo(video);

  assert.equal(repeatedPlayback, firstPlayback);
  assert.equal(video.playCalls, 1);
  video.frameCallback();
  await firstPlayback;
  assert.equal(video.playCalls, 1);
});