import express from 'express';
import { mkdir, readFile, writeFile } from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';

const router = express.Router();
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..', '..');
const SETTINGS_FILE = path.join(ROOT, 'data', 'aester', 'config', 'ui_settings.json');

const CONTROL_LIMITS = {
  rotation: [0, 5],
  resolution: [12, 64],
  distortion: [0, 3],
  reactivity: [0, 2],
  sensitivity: [1, 10],
};

function numberInRange(value, min, max) {
  if (value === null || value === undefined || value === '') return undefined;
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return undefined;
  return Math.min(max, Math.max(min, numeric));
}

function booleanOrUndefined(value) {
  return typeof value === 'boolean' ? value : undefined;
}

function stringChoice(value, choices, fallback) {
  return choices.includes(value) ? value : fallback;
}

function normalizeSettings(payload = {}) {
  const source = payload && typeof payload === 'object' ? payload : {};
  const settings = {};

  const hue = numberInRange(source.themeHue, 0, 360);
  if (hue !== undefined) settings.themeHue = Math.round(hue);

  const controlsSource = source.controls && typeof source.controls === 'object'
    ? source.controls
    : {};
  const controls = {};
  for (const [key, [min, max]] of Object.entries(CONTROL_LIMITS)) {
    const value = numberInRange(controlsSource[key], min, max);
    if (value !== undefined) controls[key] = key === 'resolution' ? Math.round(value) : value;
  }
  if (Object.keys(controls).length) settings.controls = controls;

  const chatInputHidden = booleanOrUndefined(source.chatInputHidden);
  if (chatInputHidden !== undefined) settings.chatInputHidden = chatInputHidden;

  const nucleusHidden = booleanOrUndefined(source.nucleusHidden);
  if (nucleusHidden !== undefined) settings.nucleusHidden = nucleusHidden;

  if (source.appearance && typeof source.appearance === 'object') {
    settings.appearance = {
      glow: numberInRange(source.appearance.glow, 0, 2) ?? 1,
      variant: stringChoice(source.appearance.variant, ['balanced', 'soft', 'vivid'], 'balanced'),
      nucleusStyle: stringChoice(source.appearance.nucleusStyle, ['orb', 'minimal', 'halo'], 'orb'),
    };
  }
  if (source.motion && typeof source.motion === 'object') {
    settings.motion = {
      enabled: booleanOrUndefined(source.motion.enabled) ?? true,
      intensity: numberInRange(source.motion.intensity, 0, 2) ?? 1,
      speed: numberInRange(source.motion.speed, 0.4, 2) ?? 1,
      reduced: booleanOrUndefined(source.motion.reduced) ?? false,
    };
  }
  if (source.voice && typeof source.voice === 'object') {
    settings.voice = {
      ttsEnabled: booleanOrUndefined(source.voice.ttsEnabled) ?? true,
      volume: numberInRange(source.voice.volume, 0, 1) ?? 1,
      rate: numberInRange(source.voice.rate, 0.6, 1.5) ?? 1,
      voiceName: typeof source.voice.voiceName === 'string' ? source.voice.voiceName.slice(0, 120) : '',
      pushToTalk: booleanOrUndefined(source.voice.pushToTalk) ?? true,
      conversationMode: booleanOrUndefined(source.voice.conversationMode) ?? false,
      bargeIn: booleanOrUndefined(source.voice.bargeIn) ?? true,
    };
  }
  if (source.miniAester && typeof source.miniAester === 'object') {
    settings.miniAester = {
      visible: booleanOrUndefined(source.miniAester.visible) ?? false,
      size: numberInRange(source.miniAester.size, 0.7, 1.4) ?? 1,
      motion: numberInRange(source.miniAester.motion, 0, 1) ?? 0.65,
      cursorFollow: booleanOrUndefined(source.miniAester.cursorFollow) ?? true,
      alwaysVisible: booleanOrUndefined(source.miniAester.alwaysVisible) ?? false,
      x: numberInRange(source.miniAester.x, 0, 10000) ?? null,
      y: numberInRange(source.miniAester.y, 0, 10000) ?? null,
    };
  }

  settings.updatedAt = new Date().toISOString();
  return settings;
}

async function readSettings() {
  try {
    const raw = await readFile(SETTINGS_FILE, 'utf-8');
    return normalizeSettings(JSON.parse(raw));
  } catch {
    return {};
  }
}

async function writeSettings(settings) {
  await mkdir(path.dirname(SETTINGS_FILE), { recursive: true });
  await writeFile(SETTINGS_FILE, `${JSON.stringify(settings, null, 2)}\n`, 'utf-8');
}

router.get('/ui-settings', async (req, res) => {
  res.json({ ok: true, settings: await readSettings() });
});

router.post('/ui-settings', async (req, res) => {
  const current = await readSettings();
  const incoming = normalizeSettings(req.body?.settings || req.body || {});
  const settings = {
    ...current,
    ...incoming,
    controls: {
      ...(current.controls || {}),
      ...(incoming.controls || {}),
    },
    appearance: { ...(current.appearance || {}), ...(incoming.appearance || {}) },
    motion: { ...(current.motion || {}), ...(incoming.motion || {}) },
    voice: { ...(current.voice || {}), ...(incoming.voice || {}) },
    miniAester: { ...(current.miniAester || {}), ...(incoming.miniAester || {}) },
    updatedAt: incoming.updatedAt,
  };
  await writeSettings(settings);
  res.json({ ok: true, settings });
});

export default router;
