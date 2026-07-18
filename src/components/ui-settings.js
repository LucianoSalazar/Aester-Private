export const UI_SETTINGS_STORAGE_KEY = 'aester-ui-settings-v1';

const DEFAULT_SETTINGS = {
  themeHue: null,
  controls: {},
  chatInputHidden: null,
  nucleusHidden: null,
  appearance: {
    glow: 1,
    variant: 'balanced',
    nucleusStyle: 'orb',
  },
  motion: {
    enabled: true,
    intensity: 1,
    speed: 1,
    reduced: false,
  },
  voice: {
    ttsEnabled: true,
    volume: 1,
    rate: 1,
    voiceName: '',
    pushToTalk: true,
    conversationMode: false,
    bargeIn: true,
  },
  miniAester: {
    visible: false,
    size: 1,
    motion: 0.65,
    cursorFollow: true,
    alwaysVisible: false,
    x: null,
    y: null,
  },
};

let cachedSettings = null;
let remoteLoadPromise = null;
let saveTimer = null;

function safeParse(raw) {
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function numberInRange(value, min, max) {
  if (value === null || value === undefined || value === '') return undefined;
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return undefined;
  return Math.min(max, Math.max(min, numeric));
}

function normalizeControls(controls = {}) {
  const normalized = {};
  const rotation = numberInRange(controls.rotation, 0, 5);
  const resolution = numberInRange(controls.resolution, 12, 64);
  const distortion = numberInRange(controls.distortion, 0, 3);
  const reactivity = numberInRange(controls.reactivity, 0, 2);
  const sensitivity = numberInRange(controls.sensitivity, 1, 10);

  if (rotation !== undefined) normalized.rotation = rotation;
  if (resolution !== undefined) normalized.resolution = Math.round(resolution);
  if (distortion !== undefined) normalized.distortion = distortion;
  if (reactivity !== undefined) normalized.reactivity = reactivity;
  if (sensitivity !== undefined) normalized.sensitivity = sensitivity;

  return normalized;
}

function bool(value, fallback) {
  return typeof value === 'boolean' ? value : fallback;
}

function choice(value, choices, fallback) {
  return choices.includes(value) ? value : fallback;
}

function normalizeAppearance(value = {}) {
  return {
    glow: numberInRange(value.glow, 0, 2) ?? DEFAULT_SETTINGS.appearance.glow,
    variant: choice(value.variant, ['balanced', 'soft', 'vivid'], DEFAULT_SETTINGS.appearance.variant),
    nucleusStyle: choice(value.nucleusStyle, ['orb', 'minimal', 'halo'], DEFAULT_SETTINGS.appearance.nucleusStyle),
  };
}

function normalizeMotion(value = {}) {
  return {
    enabled: bool(value.enabled, DEFAULT_SETTINGS.motion.enabled),
    intensity: numberInRange(value.intensity, 0, 2) ?? DEFAULT_SETTINGS.motion.intensity,
    speed: numberInRange(value.speed, 0.4, 2) ?? DEFAULT_SETTINGS.motion.speed,
    reduced: bool(value.reduced, DEFAULT_SETTINGS.motion.reduced),
  };
}

function normalizeVoice(value = {}) {
  return {
    ttsEnabled: bool(value.ttsEnabled, DEFAULT_SETTINGS.voice.ttsEnabled),
    volume: numberInRange(value.volume, 0, 1) ?? DEFAULT_SETTINGS.voice.volume,
    rate: numberInRange(value.rate, 0.6, 1.5) ?? DEFAULT_SETTINGS.voice.rate,
    voiceName: typeof value.voiceName === 'string' ? value.voiceName.slice(0, 120) : '',
    pushToTalk: bool(value.pushToTalk, DEFAULT_SETTINGS.voice.pushToTalk),
    conversationMode: bool(value.conversationMode, DEFAULT_SETTINGS.voice.conversationMode),
    bargeIn: bool(value.bargeIn, DEFAULT_SETTINGS.voice.bargeIn),
  };
}

function normalizeMiniAester(value = {}) {
  return {
    visible: bool(value.visible, DEFAULT_SETTINGS.miniAester.visible),
    size: numberInRange(value.size, 0.7, 1.4) ?? DEFAULT_SETTINGS.miniAester.size,
    motion: numberInRange(value.motion, 0, 1) ?? DEFAULT_SETTINGS.miniAester.motion,
    cursorFollow: bool(value.cursorFollow, DEFAULT_SETTINGS.miniAester.cursorFollow),
    alwaysVisible: bool(value.alwaysVisible, DEFAULT_SETTINGS.miniAester.alwaysVisible),
    x: numberInRange(value.x, 0, 10000) ?? null,
    y: numberInRange(value.y, 0, 10000) ?? null,
  };
}

export function normalizeUiSettings(settings = {}) {
  const source = settings && typeof settings === 'object' ? settings : {};
  const normalized = { ...DEFAULT_SETTINGS };

  const hue = numberInRange(source.themeHue, 0, 360);
  if (hue !== undefined) normalized.themeHue = Math.round(hue);

  normalized.controls = normalizeControls(source.controls);
  normalized.appearance = normalizeAppearance(source.appearance);
  normalized.motion = normalizeMotion(source.motion);
  normalized.voice = normalizeVoice(source.voice);
  normalized.miniAester = normalizeMiniAester(source.miniAester);

  if (typeof source.chatInputHidden === 'boolean') {
    normalized.chatInputHidden = source.chatInputHidden;
  }
  if (typeof source.nucleusHidden === 'boolean') {
    normalized.nucleusHidden = source.nucleusHidden;
  }
  if (source.updatedAt) normalized.updatedAt = String(source.updatedAt);

  return normalized;
}

function mergeSettings(base = {}, patch = {}) {
  const normalizedBase = normalizeUiSettings(base);
  const normalizedPatch = normalizeUiSettings(patch);
  const patchSource = patch && typeof patch === 'object' ? patch : {};
  const merged = {
    ...normalizedBase,
    controls: {
      ...(normalizedBase.controls || {}),
      ...(normalizedPatch.controls || {}),
    },
    appearance: patchSource.appearance
      ? normalizeAppearance({ ...normalizedBase.appearance, ...patchSource.appearance })
      : normalizedBase.appearance,
    motion: patchSource.motion
      ? normalizeMotion({ ...normalizedBase.motion, ...patchSource.motion })
      : normalizedBase.motion,
    voice: patchSource.voice
      ? normalizeVoice({ ...normalizedBase.voice, ...patchSource.voice })
      : normalizedBase.voice,
    miniAester: patchSource.miniAester
      ? normalizeMiniAester({ ...normalizedBase.miniAester, ...patchSource.miniAester })
      : normalizedBase.miniAester,
  };
  if (normalizedPatch.themeHue != null) merged.themeHue = normalizedPatch.themeHue;
  if (normalizedPatch.chatInputHidden != null) merged.chatInputHidden = normalizedPatch.chatInputHidden;
  if (normalizedPatch.nucleusHidden != null) merged.nucleusHidden = normalizedPatch.nucleusHidden;
  merged.updatedAt = new Date().toISOString();
  return merged;
}

function comparableSettings(settings = {}) {
  const normalized = normalizeUiSettings(settings);
  delete normalized.updatedAt;
  return JSON.stringify(normalized);
}

function settingsEquivalent(a = {}, b = {}) {
  return comparableSettings(a) === comparableSettings(b);
}

export function readLocalUiSettings() {
  const stored = safeParse(localStorage.getItem(UI_SETTINGS_STORAGE_KEY));
  const legacyThemeHue = localStorage.getItem('aester-theme-hue') || localStorage.getItem('jarvis-theme-hue');
  const legacyChatHidden = localStorage.getItem('aester-chat-input-hidden');
  const legacyNucleusHidden = localStorage.getItem('aester-nucleus-hidden');

  const settings = normalizeUiSettings(stored || {});
  if (settings.themeHue == null && legacyThemeHue != null) {
    const hue = numberInRange(legacyThemeHue, 0, 360);
    if (hue !== undefined) settings.themeHue = Math.round(hue);
  }
  if (settings.chatInputHidden == null && legacyChatHidden != null) {
    settings.chatInputHidden = legacyChatHidden === '1';
  }
  if (settings.nucleusHidden == null && legacyNucleusHidden != null) {
    settings.nucleusHidden = legacyNucleusHidden === '1';
  }

  return settings;
}

export function getLocalUiSettings() {
  if (!cachedSettings) cachedSettings = readLocalUiSettings();
  return cachedSettings;
}

export function writeLocalUiSettings(settings) {
  cachedSettings = normalizeUiSettings(settings);
  localStorage.setItem(UI_SETTINGS_STORAGE_KEY, JSON.stringify(cachedSettings));

  if (cachedSettings.themeHue != null) {
    localStorage.setItem('aester-theme-hue', String(cachedSettings.themeHue));
    localStorage.setItem('jarvis-theme-hue', String(cachedSettings.themeHue));
  }
  if (cachedSettings.chatInputHidden != null) {
    localStorage.setItem('aester-chat-input-hidden', cachedSettings.chatInputHidden ? '1' : '0');
  }
  if (cachedSettings.nucleusHidden != null) {
    localStorage.setItem('aester-nucleus-hidden', cachedSettings.nucleusHidden ? '1' : '0');
  }

  return cachedSettings;
}

async function saveRemote(settings) {
  try {
    await fetch('/api/ui-settings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ settings }),
    });
  } catch {
    // El archivo local es una mejora; localStorage mantiene la UI usable sin backend.
  }
}

export function persistUiSettings(patch, options = {}) {
  const { remote = true, debounceMs = 350 } = options;
  const current = getLocalUiSettings();
  const nextCandidate = mergeSettings(current, patch);
  if (settingsEquivalent(current, nextCandidate)) return current;

  const next = writeLocalUiSettings(nextCandidate);

  if (remote) {
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      saveTimer = null;
      saveRemote(next);
    }, debounceMs);
  }

  window.dispatchEvent(new CustomEvent('aester-ui-settings-change', { detail: next }));
  return next;
}

export function loadRemoteUiSettings() {
  if (remoteLoadPromise) return remoteLoadPromise;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 900);
  remoteLoadPromise = fetch('/api/ui-settings', { cache: 'no-store', signal: controller.signal })
    .then((res) => (res.ok ? res.json() : null))
    .then((payload) => {
      clearTimeout(timeout);
      const remote = payload?.settings && typeof payload.settings === 'object' ? payload.settings : {};
      const local = getLocalUiSettings();
      const merged = mergeSettings(local, remote);
      if (settingsEquivalent(local, merged)) return local;
      writeLocalUiSettings(merged);
      window.dispatchEvent(new CustomEvent('aester-ui-settings-loaded', { detail: merged }));
      return merged;
    })
    .catch(() => {
      clearTimeout(timeout);
      return getLocalUiSettings();
    });
  return remoteLoadPromise;
}

export async function bootstrapUiSettings() {
  cachedSettings = readLocalUiSettings();
  return loadRemoteUiSettings();
}
