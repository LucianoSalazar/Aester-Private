import { AVATAR_STATE_ASSETS, AvatarState, imageForAvatarState, normalizeAvatarState } from './avatarStates.js';
import { EmotionManager } from './emotion-manager.js';
import { HaloRenderer } from './halo-renderer.js';
import { PresenceAnimations } from './presence-animations.js';
import { initEnergyLayer } from './energy-layer.js';

let avatarPresence = null;

async function waitForImageReady(image) {
  if (!image) return;
  if (image.complete && image.naturalWidth > 0) return;
  if (typeof image.decode === 'function') {
    try {
      await image.decode();
      return;
    } catch {}
  }
  await new Promise((resolve) => {
    image.onload = resolve;
    image.onerror = resolve;
  });
}

function setImageWithFallback(image, state) {
  if (!image) return;
  const normalized = normalizeAvatarState(state);
  const normalSrc = AVATAR_STATE_ASSETS[AvatarState.NORMAL];
  const src = imageForAvatarState(normalized);
  image.onerror = () => {
    if (image.src.endsWith(normalSrc)) return;
    image.src = normalSrc;
  };
  image.src = src;
  image.alt = `Avatar de Aester: ${normalized}`;
}

export class AvatarPresence {
  constructor(root) {
    this.root = root;
    this.layers = Array.from(root.querySelectorAll('[data-avatar-layer]'));
    this.activeLayerIndex = 0;
    this.currentState = AvatarState.NORMAL;
    this.currentActivity = root.dataset.avatarActivity || 'idle';
    this.halo = new HaloRenderer(root);
    this.audioChannels = {
      mic: this.createAudioChannel((level) => this.halo.setMicLevel(level), {
        attack: 0.24,
        minDelta: 0.018,
        noiseFloor: 0.08,
        release: 0.10,
      }),
      stream: this.createAudioChannel((level) => this.halo.setStreamLevel(level), {
        attack: 0.20,
        holdMs: 320,
        minDelta: 0.018,
        noiseFloor: 0.06,
        release: 0.09,
      }),
    };
  }

  createAudioChannel(render, options = {}) {
    return {
      attack: options.attack ?? 0.34,
      current: 0,
      frame: null,
      holdMs: options.holdMs ?? 260,
      lastSignalAt: 0,
      minDelta: options.minDelta ?? 0.012,
      noiseFloor: options.noiseFloor ?? 0.03,
      rendered: 0,
      render,
      release: options.release ?? 0.16,
      retain: options.retain ?? 0.62,
      target: 0,
    };
  }

  async preload() {
    await Promise.all(Object.values(AVATAR_STATE_ASSETS).map((src) => new Promise((resolve) => {
      const img = new Image();
      img.onload = resolve;
      img.onerror = resolve;
      img.src = src;
    })));
  }

  setState(state, activity = 'idle') {
    const nextState = normalizeAvatarState(state);
    const nextActivity = activity || 'idle';
    const stateChanged = nextState !== this.currentState;
    const activityChanged = nextActivity !== this.currentActivity;

    if (!stateChanged && !activityChanged) return;

    this.currentActivity = nextActivity;
    this.halo.setActivity(nextActivity);
    this.halo.setEmotion(nextState);

    window.dispatchEvent(new CustomEvent('aester-avatar-state-change', {
      detail: { state: nextState, activity: nextActivity },
    }));

    if (!stateChanged) return;
    const currentLayer = this.layers[this.activeLayerIndex];
    const nextLayerIndex = (this.activeLayerIndex + 1) % this.layers.length;
    const nextLayer = this.layers[nextLayerIndex];

    setImageWithFallback(nextLayer, nextState);
    PresenceAnimations.crossfade({ currentLayer, nextLayer });

    this.activeLayerIndex = nextLayerIndex;
    this.currentState = nextState;
  }

  setChannelAudioLevel(channelName, level) {
    const channel = this.audioChannels[channelName];
    if (!channel) return;

    const clamped = Math.max(0, Math.min(1, Number(level) || 0));
    const normalized = clamped <= channel.noiseFloor
      ? 0
      : Math.min(1, (clamped - channel.noiseFloor) / (1 - channel.noiseFloor));
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const hasSignal = normalized > 0;

    if (hasSignal) {
      channel.lastSignalAt = now;
      channel.target = Math.max(normalized, channel.target * channel.retain);
    } else if (now - channel.lastSignalAt < channel.holdMs) {
      this.scheduleAudioRender(channelName);
      return;
    } else if (channel.target === 0 && channel.rendered === 0) {
      return;
    } else {
      channel.target = 0;
    }

    this.scheduleAudioRender(channelName);
  }

  scheduleAudioRender(channelName) {
    const channel = this.audioChannels[channelName];
    if (!channel || channel.frame !== null) return;
    const schedule = typeof requestAnimationFrame === 'function'
      ? requestAnimationFrame
      : (callback) => setTimeout(() => callback(Date.now()), 16);
    channel.frame = schedule((timestamp) => this.renderAudioLevel(channelName, timestamp));
  }

  renderAudioLevel(channelName, timestamp) {
    const channel = this.audioChannels[channelName];
    if (!channel) return;
    channel.frame = null;
    const now = typeof timestamp === 'number'
      ? timestamp
      : (typeof performance !== 'undefined' ? performance.now() : Date.now());

    if (now - channel.lastSignalAt > 180 && channel.target > 0) {
      channel.target *= 0.9;
      if (channel.target < 0.01) channel.target = 0;
    }

    const easing = channel.target > channel.rendered ? channel.attack : channel.release;
    channel.rendered += (channel.target - channel.rendered) * easing;
    if (Math.abs(channel.rendered - channel.target) < 0.008) {
      channel.rendered = channel.target;
    }

    const nextLevel = Number(channel.rendered.toFixed(3));
    if (Math.abs(nextLevel - channel.current) >= channel.minDelta || (nextLevel === 0 && channel.current !== 0)) {
      channel.current = nextLevel;
      channel.render(nextLevel);
    }

    if (channel.target > 0 || channel.rendered > 0.01) {
      this.scheduleAudioRender(channelName);
    }
  }

  setMicAudioLevel(level) {
    this.setChannelAudioLevel('mic', level);
  }

  setStreamAudioLevel(level) {
    this.setChannelAudioLevel('stream', level);
  }

  setAudioLevel(level) {
    this.setMicAudioLevel(level);
  }
}

export async function initAvatarPresence() {
  initEnergyLayer();
  const root = document.getElementById('aester-avatar-presence');
  if (!root || avatarPresence) return avatarPresence;

  avatarPresence = new AvatarPresence(root);
  avatarPresence.layers.forEach((layer, index) => {
    setImageWithFallback(layer, AvatarState.NORMAL);
    layer.style.opacity = index === 0 ? '1' : '0';
  });

  await waitForImageReady(avatarPresence.layers[0]);
  await avatarPresence.preload();

  const emotionManager = new EmotionManager();
  emotionManager.addEventListener('emotion_changed', (event) => {
    avatarPresence.setState(event.detail.state, event.detail.activity);
  });
  emotionManager.addEventListener('emotion_audio', (event) => {
    avatarPresence.setStreamAudioLevel(event.detail);
  });
  emotionManager.init();

  root.classList.remove('is-avatar-pending');
  root.classList.add('is-ready', 'is-avatar-visible');
  document.body.classList.add('aester-ui-ready');
  return avatarPresence;
}

export function updateAvatarPresenceAudio(level, source = 'mic') {
  if (source === 'stream') {
    avatarPresence?.setStreamAudioLevel(level);
    return;
  }
  avatarPresence?.setMicAudioLevel(level);
}
