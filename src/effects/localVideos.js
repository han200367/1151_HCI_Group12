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

export function resetLocalVideos(videos) {
  for (const videoEl of videos) {
    const state = activeVideos.get(videoEl);
    if (state) {
      activeVideos.delete(videoEl);
      state.cancelled = true;
      state.cancelFade?.();
      clearFrameCallback(videoEl, state);
      if (state.onEnded) {
        videoEl.removeEventListener('ended', state.onEnded);
        state.onEnded = null;
      }
      state.cancelFirstFrame?.();
      state.cancelPlayback?.();
    }

    const previousTransition = videoEl.style.transition;
    videoEl.style.transition = 'none';
    videoEl.classList.remove('is-playing');
    void videoEl.offsetWidth;
    videoEl.style.transition = previousTransition;
    videoEl.pause();
    videoEl.currentTime = 0;
  }
}

export function triggerLocalVideo(videoEl) {
  const active = activeVideos.get(videoEl);
  if (active?.status === 'starting' || active?.status === 'playing') {
    return active.promise;
  }
  active?.cancelFade?.();

  const state = { status: 'starting', cancelled: false };
  activeVideos.set(videoEl, state);
  videoEl.classList.remove('is-playing');
  if (videoEl.ended) videoEl.currentTime = 0;

  let revealFirstFrame;
  let resolveFirstFrame;
  const firstFrame = new Promise((resolve) => {
    resolveFirstFrame = resolve;
    revealFirstFrame = () => {
      if (activeVideos.get(videoEl) !== state || state.status !== 'starting') return;
      clearFrameCallback(videoEl, state);
      state.status = 'playing';
      videoEl.classList.add('is-playing');
      state.cancelFirstFrame = null;
      resolve();
    };
  });
  state.cancelFirstFrame = resolveFirstFrame;

  const onEnded = () => {
    if (activeVideos.get(videoEl) !== state) return;
    state.onEnded = null;
    state.status = 'ending';
    videoEl.classList.remove('is-playing');
    waitForOpacityTransition(videoEl, state).then(() => {
      if (activeVideos.get(videoEl) !== state) return;
      videoEl.pause();
      videoEl.currentTime = 0;
      activeVideos.delete(videoEl);
    });
  };
  state.onEnded = onEnded;
  videoEl.addEventListener('ended', onEnded, { once: true });

  let cancelPlayback;
  const cancelled = new Promise((resolve) => {
    cancelPlayback = resolve;
  });
  state.cancelPlayback = cancelPlayback;
  state.promise = (async () => {
    try {
      if (typeof videoEl.requestVideoFrameCallback === 'function') {
        state.frameCallbackId = videoEl.requestVideoFrameCallback(revealFirstFrame);
      } else {
        state.onPlaying = revealFirstFrame;
        videoEl.addEventListener('playing', state.onPlaying, { once: true });
      }

      await Promise.race([
        (async () => {
          await videoEl.play();
          await firstFrame;
        })(),
        cancelled,
      ]);
    } catch (error) {
      clearFrameCallback(videoEl, state);
      if (state.onEnded) {
        videoEl.removeEventListener('ended', state.onEnded);
        state.onEnded = null;
      }
      if (activeVideos.get(videoEl) === state) {
        videoEl.classList.remove('is-playing');
        activeVideos.delete(videoEl);
      }
      if (state.cancelled) return;
      throw error;
    }
  })();

  return state.promise;
}