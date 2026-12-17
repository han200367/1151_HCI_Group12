export class EventBus {
  constructor() {
    this.listeners = new Map();
    this.recentEvents = [];
    this.lastProgressLog = -1;
  }

  on(eventName, listener) {
    const listeners = this.listeners.get(eventName) ?? new Set();
    listeners.add(listener);
    this.listeners.set(eventName, listeners);
    return () => listeners.delete(listener);
  }

  emit(eventName, payload = {}) {
    const record = { name: eventName, payload, time: Date.now() };
    this.recentEvents.unshift(record);
    this.recentEvents.length = Math.min(this.recentEvents.length, 8);

    if (eventName === 'seal:progress') {
      const progress = Math.floor((payload.progress ?? 0) * 10);
      if (progress !== this.lastProgressLog) {
        this.lastProgressLog = progress;
        console.log(`[Event] ${eventName}`, payload);
      }
    } else {
      console.log(`[Event] ${eventName}`, payload);
    }

    for (const listener of this.listeners.get(eventName) ?? []) listener(payload, record);
    for (const listener of this.listeners.get('*') ?? []) listener(eventName, payload, record);
  }
}
