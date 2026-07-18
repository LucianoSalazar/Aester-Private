export class HaloRenderer {
  constructor(root) {
    this.root = root;
    this.halo = root?.querySelector('[data-avatar-halo]');
    this.activity = root?.dataset.avatarActivity || 'idle';
    this.emotion = root?.dataset.avatarState || 'normal';
    this.micLevel = 0;
    this.streamLevel = 0;
  }

  setActivity(activity = 'idle') {
    if (!this.root) return;
    const nextActivity = activity || 'idle';
    if (nextActivity === this.activity) return;
    this.activity = nextActivity;
    this.root.dataset.avatarActivity = nextActivity;
  }

  setEmotion(state) {
    if (!this.root) return;
    if (state === this.emotion) return;
    this.emotion = state;
    this.root.dataset.avatarState = state;
  }

  setMicLevel(level = 0) {
    if (!this.root) return;
    const clamped = Math.max(0, Math.min(1, Number(level) || 0));
    if (Math.abs(clamped - this.micLevel) < 0.001) return;
    this.micLevel = clamped;
    this.root.style.setProperty('--avatar-mic-level', clamped.toFixed(3));
  }

  setStreamLevel(level = 0) {
    if (!this.root) return;
    const clamped = Math.max(0, Math.min(1, Number(level) || 0));
    if (Math.abs(clamped - this.streamLevel) < 0.001) return;
    this.streamLevel = clamped;
    this.root.style.setProperty('--avatar-stream-level', clamped.toFixed(3));
  }

  setAudioLevel(level = 0) {
    this.setMicLevel(level);
  }
}
