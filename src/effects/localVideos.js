const activeVideos = new WeakMap();
const opacityFallbackMs = 700;

function waitForOpacityTransition(videoEl, state) {
  return new Promise((resolve) => {
    let timeout;
    const finish = () => {
      videoEl.removeEventListener('transitionend', onTransitionEnd);
      clearTimeout(timeout);
      state.cancelFade = null;
      resolve();
    };
    const onTransitionEnd = (event) => {
      if (event.target === videoEl && event.propertyName === 'opacity') finish();
    };

    videoEl.addEventListener('transitionend', onTransitionEnd);
    timeout = setTimeout(finish, opacityFallbackMs);
    state.cancelFade = finish;
  });
}

function clearFrameCallback(videoEl, state) {
  if (state.frameCallbackId !== undefined
    && typeof videoEl.cancelVideoFrameCallback === 'function') {
    videoEl.cancelVideoFrameCallback(state.frameCallbackId);
  }
  if (state.onPlaying) {
    videoEl.removeEventListener('playing', state.onPlaying);
    state.onPlaying = null;
  }
}

export function triggerLocalVideo(videoEl) {
  const active = activeVideos.get(videoEl);
  if (active?.status === 'starting' || active?.status === 'playing') {
    return active.promise;
  }
  active?.cancelFade?.();

  const state = { status: 'starting' };
  activeVideos.set(videoEl, state);
  videoEl.classList.remove('is-playing');
  if (videoEl.ended) videoEl.currentTime = 0;

  let revealFirstFrame;
  const firstFrame = new Promise((resolve) => {
    revealFirstFrame = () => {
      if (activeVideos.get(videoEl) !== state || state.status !== 'starting') return;
      clearFrameCallback(videoEl, state);
      state.status = 'playing';
      videoEl.classList.add('is-playing');
      resolve();
    };
  });

  const onEnded = () => {
    if (activeVideos.get(videoEl) !== state) return;
    state.status = 'ending';
    videoEl.classList.remove('is-playing');
    waitForOpacityTransition(videoEl, state).then(() => {
      if (activeVideos.get(videoEl) !== state) return;
      videoEl.pause();
      videoEl.currentTime = 0;
      activeVideos.delete(videoEl);
    });
  };
  videoEl.addEventListener('ended', onEnded, { once: true });

  state.promise = (async () => {
    try {
      if (typeof videoEl.requestVideoFrameCallback === 'function') {
        state.frameCallbackId = videoEl.requestVideoFrameCallback(revealFirstFrame);
      } else {
        state.onPlaying = revealFirstFrame;
        videoEl.addEventListener('playing', state.onPlaying, { once: true });
      }

      await videoEl.play();
      await firstFrame;
    } catch (error) {
      clearFrameCallback(videoEl, state);
      videoEl.removeEventListener('ended', onEnded);
      videoEl.classList.remove('is-playing');
      if (activeVideos.get(videoEl) === state) activeVideos.delete(videoEl);
      throw error;
    }
  })();

  return state.promise;
}