export function createInteractionGate({ cooldownMs, confirmMs = 100, releaseMs = 150 }) {
  let cooldownEnd = 0;
  const poses = new Map();

  function update(poseId, isActive, now = performance.now()) {
    let pose = poses.get(poseId);
    if (!pose) {
      if (!isActive) return false;
      pose = { held: false, since: null, lastSeen: now, armed: true };
      poses.set(poseId, pose);
    }

    if (isActive) {
      pose.lastSeen = now;
      if (pose.since === null) pose.since = now;
      if (pose.held || now - pose.since < confirmMs) return false;

      pose.held = true;
      if (!pose.armed) return false;
      pose.armed = false;
      if (now < cooldownEnd) return false;
      start(now);
      return true;
    }

    if (pose.since !== null && now - pose.lastSeen >= releaseMs) {
      pose.held = false;
      pose.since = null;
      pose.armed = true;
    }
    return false;
  }

  function start(now = performance.now()) {
    cooldownEnd = now + cooldownMs;
  }

  return {
    update,
    start,
    get endsAt() {
      return cooldownEnd;
    },
    isCooling(now = performance.now()) {
      return now < cooldownEnd;
    },
    clear(poseId) {
      poses.delete(poseId);
    },
    clearInactive(activePoseIds) {
      for (const poseId of poses.keys()) {
        if (!activePoseIds.has(poseId)) poses.delete(poseId);
      }
    },
    reset() {
      cooldownEnd = 0;
      poses.clear();
    },
  };
}
