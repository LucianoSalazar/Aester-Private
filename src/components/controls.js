import { showNotification } from './notifications.js';
import { setThemeHue, getThemeHue, THEME_PRESETS } from '../config/theme.js';
import { savePanelPositions, resetPanelPositions } from './draggable.js';
import { getLocalUiSettings, persistUiSettings } from './ui-settings.js';

let audioReactivity = 1.0;
let audioSensitivity = 5.0;
let distortionAmount = 1.0;
let resolution = 32;
let onDistortionChange = null;
let onResolutionChange = null;
let resolutionApplyTimer = null;

const DEFAULT_CONTROLS = {
  rotation: 1.0,
  resolution: 32,
  distortion: 1.0,
  reactivity: 1.0,
  sensitivity: 5.0,
};

export function getAudioReactivity() { return audioReactivity; }
export function getAudioSensitivity() { return audioSensitivity; }
export function getDistortion() { return distortionAmount; }
export function getResolution() { return resolution; }

export function setCallbacks({ onDistortion, onResolution }) {
  onDistortionChange = onDistortion;
  onResolutionChange = onResolution;
}

export function applyVisualControlState() {
  if (onDistortionChange) onDistortionChange(distortionAmount);
  if (onResolutionChange) onResolutionChange(resolution);
}

function setControlDisplay(slider, labelId, value, formatter = String) {
  if (slider) slider.value = value;
  const label = document.getElementById(labelId);
  if (label) label.textContent = formatter(value);
}

function currentControlSettings() {
  return {
    rotation: parseFloat(document.getElementById('rotation-slider')?.value || DEFAULT_CONTROLS.rotation),
    resolution,
    distortion: distortionAmount,
    reactivity: audioReactivity,
    sensitivity: audioSensitivity,
  };
}

function persistControlsPatch(patch, options = {}) {
  persistUiSettings({ controls: patch }, options);
}

export function initControls() {
  const rotationSlider = document.getElementById('rotation-slider');
  const resolutionSlider = document.getElementById('resolution-slider');
  const distortionSlider = document.getElementById('distortion-slider');
  const reactivitySlider = document.getElementById('reactivity-slider');
  const sensitivitySlider = document.getElementById('sensitivity-slider');
  const savedControls = getLocalUiSettings().controls || {};
  const initialControls = { ...DEFAULT_CONTROLS, ...savedControls };

  resolution = initialControls.resolution;
  distortionAmount = initialControls.distortion;
  audioReactivity = initialControls.reactivity;
  audioSensitivity = initialControls.sensitivity;

  setControlDisplay(rotationSlider, 'rotation-value', initialControls.rotation, (value) => Number(value).toFixed(1));
  setControlDisplay(resolutionSlider, 'resolution-value', resolution, String);
  setControlDisplay(distortionSlider, 'distortion-value', distortionAmount, (value) => Number(value).toFixed(1));
  setControlDisplay(reactivitySlider, 'reactivity-value', audioReactivity, (value) => Number(value).toFixed(1));
  setControlDisplay(sensitivitySlider, 'sensitivity-value', audioSensitivity, (value) => Number(value).toFixed(1));

  rotationSlider?.addEventListener('input', function () {
    document.getElementById('rotation-value').textContent = this.value;
    persistControlsPatch({ rotation: parseFloat(this.value) });
  });

  resolutionSlider?.addEventListener('input', function () {
    const value = parseInt(this.value);
    document.getElementById('resolution-value').textContent = value;
    resolution = value;
    persistControlsPatch({ resolution: value });
    if (resolutionApplyTimer) clearTimeout(resolutionApplyTimer);
    resolutionApplyTimer = setTimeout(() => {
      resolutionApplyTimer = null;
      if (onResolutionChange) onResolutionChange(value);
    }, 180);
  });

  distortionSlider?.addEventListener('input', function () {
    const value = parseFloat(this.value);
    document.getElementById('distortion-value').textContent = value.toFixed(1);
    distortionAmount = value;
    persistControlsPatch({ distortion: value });
    if (onDistortionChange) onDistortionChange(value);
  });

  reactivitySlider?.addEventListener('input', function () {
    audioReactivity = parseFloat(this.value);
    document.getElementById('reactivity-value').textContent = audioReactivity.toFixed(1);
    persistControlsPatch({ reactivity: audioReactivity });
  });

  sensitivitySlider?.addEventListener('input', function () {
    audioSensitivity = parseFloat(this.value);
    document.getElementById('sensitivity-value').textContent = audioSensitivity.toString();
    persistControlsPatch({ sensitivity: audioSensitivity });
  });

  document.getElementById('reset-btn')?.addEventListener('click', function () {
    setControlDisplay(rotationSlider, 'rotation-value', DEFAULT_CONTROLS.rotation, (value) => Number(value).toFixed(1));
    setControlDisplay(resolutionSlider, 'resolution-value', DEFAULT_CONTROLS.resolution, String);
    setControlDisplay(distortionSlider, 'distortion-value', DEFAULT_CONTROLS.distortion, (value) => Number(value).toFixed(1));
    setControlDisplay(reactivitySlider, 'reactivity-value', DEFAULT_CONTROLS.reactivity, (value) => Number(value).toFixed(1));
    setControlDisplay(sensitivitySlider, 'sensitivity-value', DEFAULT_CONTROLS.sensitivity, (value) => Number(value).toFixed(1));

    audioReactivity = DEFAULT_CONTROLS.reactivity;
    audioSensitivity = DEFAULT_CONTROLS.sensitivity;
    distortionAmount = DEFAULT_CONTROLS.distortion;
    resolution = DEFAULT_CONTROLS.resolution;

    applyVisualControlState();
    persistControlsPatch(DEFAULT_CONTROLS, { debounceMs: 0 });
    resetPanelPositions();
    if (window.__jarvisResetAnomaly) window.__jarvisResetAnomaly();
    showNotification('ALL RESET TO DEFAULT');
  });

  document.getElementById('save-btn')?.addEventListener('click', function () {
    savePanelPositions();
    persistControlsPatch(currentControlSettings(), { debounceMs: 0 });
    showNotification('LAYOUT SAVED');
  });

  initThemePalette();
  initTTSEngineSelector();
}

function initThemePalette() {
  const paletteContainer = document.getElementById('theme-palette');
  if (!paletteContainer) return;

  const currentHue = getThemeHue();

  THEME_PRESETS.forEach((preset) => {
    const btn = document.createElement('button');
    btn.className = 'theme-color-btn';
    btn.title = preset.name;
    btn.dataset.hue = preset.hue;
    const isSelected = preset.hue === currentHue;

    btn.style.cssText = `
      width: 24px;
      height: 24px;
      border: 2px solid ${isSelected ? 'rgba(255,255,255,0.6)' : 'transparent'};
      background: hsl(${preset.hue}, 80%, 55%);
      border-radius: 50%;
      cursor: pointer;
      transition: all 0.3s ease;
      box-shadow: ${isSelected ? `0 0 8px hsl(${preset.hue}, 80%, 55%)` : 'none'};
    `;

    btn.addEventListener('mouseenter', function () {
      this.style.transform = 'scale(1.2)';
      this.style.boxShadow = `0 0 10px hsl(${preset.hue}, 80%, 55%)`;
    });

    btn.addEventListener('mouseleave', function () {
      this.style.transform = 'scale(1)';
      if (parseInt(this.dataset.hue) !== getThemeHue()) this.style.boxShadow = 'none';
    });

    btn.addEventListener('click', function () {
      const hue = parseInt(this.dataset.hue);
      setThemeHue(hue);
      showNotification(`THEME CHANGED TO ${preset.name.toUpperCase()}`);
      updatePaletteSelection();
    });

    paletteContainer.appendChild(btn);
  });
}

function updatePaletteSelection() {
  const currentHue = getThemeHue();
  const buttons = document.querySelectorAll('.theme-color-btn');

  buttons.forEach((btn) => {
    const hue = parseInt(btn.dataset.hue);
    const isSelected = hue === currentHue;
    btn.style.border = `2px solid ${isSelected ? 'rgba(255,255,255,0.6)' : 'transparent'}`;
    btn.style.boxShadow = isSelected ? `0 0 8px hsl(${hue}, 80%, 55%)` : 'none';
  });
}

async function initTTSEngineSelector() {
  const container = document.getElementById('tts-engine-btns');
  const label = document.getElementById('tts-engine-label');
  if (!container) return;

  try {
    const res = await fetch('/api/tts/engines');
    if (!res.ok) return;
    const data = await res.json();
    container.innerHTML = '';

    const selected = data.engines.find((engine) => engine.selected);
    if (label) label.textContent = selected?.name || '-';
    window.dispatchEvent(new CustomEvent('tts-engine-changed', {
      detail: { engine: data.current || selected?.id || 'browser' },
    }));

    data.engines.forEach((engine) => {
      const btn = document.createElement('button');
      btn.className = 'btn tts-engine-btn';
      btn.textContent = engine.name;
      btn.dataset.engine = engine.id;
      btn.disabled = !engine.available;
      btn.title = engine.description || engine.name;
      btn.style.cssText = `
        flex: 1 1 auto;
        padding: 6px 12px;
        font-size: 0.6875rem;
        border: 1px solid ${engine.selected ? 'rgba(var(--accent-rgb), 0.8)' : 'rgba(var(--accent-rgb), 0.3)'};
        background: ${engine.selected ? 'rgba(var(--accent-rgb), 0.15)' : 'transparent'};
        color: var(--text-primary);
        cursor: ${engine.available ? 'pointer' : 'not-allowed'};
        font-family: "TheGoodMonolith", monospace;
        letter-spacing: 0;
        opacity: ${engine.available ? '1' : '.42'};
      `;

      btn.addEventListener('click', async () => {
        if (!engine.available) return;
        const r = await fetch('/api/tts/engine', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ engine: engine.id }),
        });
        if (r.ok) {
          const payload = await r.json().catch(() => ({ engine: engine.id }));
          const selectedEngine = payload.engine || engine.id;
          showNotification(`TTS ENGINE: ${engine.name.toUpperCase()}`);
          if (label) label.textContent = engine.name;
          updateTTSButtons(selectedEngine);
          window.dispatchEvent(new CustomEvent('tts-engine-changed', { detail: { engine: selectedEngine } }));
        }
      });

      container.appendChild(btn);
    });

    const testBtn = document.createElement('button');
    testBtn.className = 'btn tts-engine-btn tts-test-btn';
    testBtn.type = 'button';
    testBtn.textContent = 'Probar voz';
    testBtn.title = 'Reproducir una prueba corta de voz';
    testBtn.addEventListener('click', () => {
      window.dispatchEvent(new CustomEvent('tts-test-request'));
    });
    container.appendChild(testBtn);
  } catch {}
}

function updateTTSButtons(selectedId) {
  document.querySelectorAll('.tts-engine-btn').forEach((btn) => {
    const isSelected = btn.dataset.engine === selectedId;
    btn.style.border = `1px solid rgba(var(--accent-rgb), ${isSelected ? '0.8' : '0.3'})`;
    btn.style.background = isSelected ? 'rgba(var(--accent-rgb), 0.15)' : 'transparent';
    if (btn.disabled) btn.style.opacity = '.42';
  });
}
