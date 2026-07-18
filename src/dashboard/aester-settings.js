import { getLocalUiSettings, persistUiSettings } from '../components/ui-settings.js';
import { getThemeHue, setThemeHue } from '../config/theme.js';
import { resetMiniAesterPosition, setMiniAesterVisible } from '../ui/mini-aester/mini-aester.js';

let panel = null;
let form = null;

function checkbox(name, label, checked = false) {
  return `<label class="ad-setting-toggle"><span>${label}</span><input type="checkbox" name="${name}" ${checked ? 'checked' : ''}><i></i></label>`;
}

function range(name, label, min, max, step, value) {
  return `<label class="ad-setting-range"><span>${label}<output data-output="${name}">${value}</output></span><input type="range" name="${name}" min="${min}" max="${max}" step="${step}" value="${value}"></label>`;
}

function template(settings) {
  const appearance = settings.appearance;
  const motion = settings.motion;
  const voice = settings.voice;
  const mini = settings.miniAester;
  return `
    <div class="ad-settings-backdrop" data-settings-close></div>
    <aside class="ad-settings-drawer" role="dialog" aria-modal="false" aria-labelledby="adSettingsTitle" tabindex="-1">
      <header><div><span>AESTER CONTROL</span><h2 id="adSettingsTitle">Configuración</h2></div><button type="button" data-settings-close aria-label="Cerrar configuración">×</button></header>
      <form id="adSettingsForm">
        <section><h3>Apariencia</h3>
          ${range('themeHue', 'Color principal', 0, 360, 1, getThemeHue())}
          ${range('glow', 'Intensidad del brillo', 0, 2, 0.05, appearance.glow)}
          <label>Variante visual<select name="variant"><option value="balanced">Balanceada</option><option value="soft">Suave</option><option value="vivid">Viva</option></select></label>
          <label>Apariencia del núcleo<select name="nucleusStyle"><option value="orb">Orbe</option><option value="minimal">Minimal</option><option value="halo">Halo</option></select></label>
        </section>
        <section><h3>Animaciones</h3>
          ${checkbox('motionEnabled', 'Animaciones activas', motion.enabled)}
          ${checkbox('reduced', 'Movimiento reducido', motion.reduced)}
          ${range('motionIntensity', 'Intensidad', 0, 2, 0.05, motion.intensity)}
          ${range('motionSpeed', 'Velocidad', 0.4, 2, 0.05, motion.speed)}
        </section>
        <section><h3>Voz</h3>
          ${checkbox('ttsEnabled', 'Respuesta hablada', voice.ttsEnabled)}
          ${checkbox('pushToTalk', 'Pulsar para hablar', voice.pushToTalk)}
          ${checkbox('conversationMode', 'Conversación continua', voice.conversationMode)}
          ${checkbox('bargeIn', 'Interrumpir voz al hablar', voice.bargeIn)}
          ${range('voiceVolume', 'Volumen', 0, 1, 0.05, voice.volume)}
          ${range('voiceRate', 'Velocidad de voz', 0.6, 1.5, 0.05, voice.rate)}
          ${range('micSensitivity', 'Sensibilidad del micrófono', 1, 10, 0.5, settings.controls.sensitivity || 5)}
          <label>Voz disponible<select name="voiceName"><option value="">Predeterminada del sistema</option></select></label>
          <button class="ad-settings-action" type="button" data-test-voice>Probar voz</button>
        </section>
        <section><h3>Mini Aester</h3>
          ${checkbox('miniVisible', 'Mostrar Mini Aester', mini.visible)}
          ${checkbox('cursorFollow', 'Seguimiento suave del cursor', mini.cursorFollow)}
          ${checkbox('alwaysVisible', 'Mantener visible', mini.alwaysVisible)}
          ${range('miniSize', 'Tamaño', 0.7, 1.4, 0.05, mini.size)}
          ${range('miniMotion', 'Nivel de movimiento', 0, 1, 0.05, mini.motion)}
          <button class="ad-settings-action" type="button" data-reset-mini>Restaurar posición</button>
        </section>
        <footer><button type="button" data-reset-settings>Restaurar valores</button><span id="adSettingsStatus" aria-live="polite">Guardado automático</span></footer>
      </form>
    </aside>
  `;
}

function setSelect(name, value) {
  const select = form?.elements.namedItem(name);
  if (select) select.value = value;
}

function populateVoices(selectedName = '') {
  const select = form?.elements.namedItem('voiceName');
  if (!select || !('speechSynthesis' in window)) return;
  const voices = speechSynthesis.getVoices().filter((voice) => /^es(?:-|_)/i.test(voice.lang));
  select.innerHTML = '<option value="">Predeterminada del sistema</option>' + voices.map((voice) => `<option value="${voice.name.replace(/"/g, '&quot;')}">${voice.name} · ${voice.lang}</option>`).join('');
  select.value = voices.some((voice) => voice.name === selectedName) ? selectedName : '';
}

function applyVisualSettings(settings) {
  const root = document.documentElement;
  root.style.setProperty('--ad-glow-level', String(settings.appearance.glow));
  root.style.setProperty('--ad-motion-intensity', String(settings.motion.intensity));
  root.style.setProperty('--ad-motion-speed', String(settings.motion.speed));
  root.style.setProperty('--ad-ring-slow-duration', `${54 / settings.motion.speed}s`);
  root.style.setProperty('--ad-ring-medium-duration', `${36 / settings.motion.speed}s`);
  root.style.setProperty('--ad-ring-fast-duration', `${24 / settings.motion.speed}s`);
  root.style.setProperty('--ad-mini-duration', `${4.8 / settings.motion.speed}s`);
  document.body.dataset.aesterVariant = settings.appearance.variant;
  document.body.dataset.nucleusStyle = settings.appearance.nucleusStyle;
  document.body.classList.toggle('aester-motion-disabled', settings.motion.enabled === false);
  document.body.classList.toggle('aester-reduced-motion', settings.motion.reduced === true);
}

function readPatch(target) {
  const el = target.form?.elements || form.elements;
  const num = (name) => Number(el.namedItem(name).value);
  const checked = (name) => el.namedItem(name).checked;
  return {
    appearance: { glow: num('glow'), variant: el.namedItem('variant').value, nucleusStyle: el.namedItem('nucleusStyle').value },
    motion: { enabled: checked('motionEnabled'), intensity: num('motionIntensity'), speed: num('motionSpeed'), reduced: checked('reduced') },
    voice: {
      ttsEnabled: checked('ttsEnabled'), volume: num('voiceVolume'), rate: num('voiceRate'), voiceName: el.namedItem('voiceName').value,
      pushToTalk: checked('pushToTalk'), conversationMode: checked('conversationMode'), bargeIn: checked('bargeIn'),
    },
    miniAester: {
      visible: checked('miniVisible'), size: num('miniSize'), motion: num('miniMotion'), cursorFollow: checked('cursorFollow'), alwaysVisible: checked('alwaysVisible'),
    },
    controls: { sensitivity: num('micSensitivity') },
  };
}

function updateOutputs() {
  form.querySelectorAll('input[type="range"]').forEach((input) => {
    const output = form.querySelector(`[data-output="${input.name}"]`);
    if (output) output.textContent = input.value;
  });
}

function commit(target) {
  if (target.name === 'themeHue') setThemeHue(Number(target.value));
  const next = persistUiSettings(readPatch(target));
  applyVisualSettings(next);
  setMiniAesterVisible(next.miniAester.visible);
  const sensitivity = document.getElementById('sensitivity-slider');
  if (sensitivity) {
    sensitivity.value = next.controls.sensitivity;
    sensitivity.dispatchEvent(new Event('input', { bubbles: true }));
  }
  updateOutputs();
  window.dispatchEvent(new CustomEvent('aester-voice-preferences', { detail: next.voice }));
}

function bind() {
  panel.querySelectorAll('[data-settings-close]').forEach((button) => button.addEventListener('click', closeDashboardSettings));
  form.addEventListener('input', (event) => {
    if (event.target.matches('input[type="range"]')) commit(event.target);
  });
  form.addEventListener('change', (event) => {
    if (!event.target.matches('input[type="range"]')) commit(event.target);
  });
  form.querySelector('[data-test-voice]').addEventListener('click', () => window.dispatchEvent(new CustomEvent('tts-test-request')));
  form.querySelector('[data-reset-mini]').addEventListener('click', resetMiniAesterPosition);
  form.querySelector('[data-reset-settings]').addEventListener('click', () => {
    persistUiSettings({
      themeHue: 195,
      appearance: { glow: 1, variant: 'balanced', nucleusStyle: 'orb' },
      motion: { enabled: true, intensity: 1, speed: 1, reduced: false },
      voice: { ttsEnabled: true, volume: 1, rate: 1, voiceName: '', pushToTalk: true, conversationMode: false, bargeIn: true },
      miniAester: { visible: false, size: 1, motion: 0.65, cursorFollow: true, alwaysVisible: false, x: null, y: null },
      controls: { sensitivity: 5 },
    }, { debounceMs: 0 });
    setThemeHue(195);
    location.reload();
  });
  if ('speechSynthesis' in window) speechSynthesis.addEventListener?.('voiceschanged', () => populateVoices(getLocalUiSettings().voice.voiceName));
}

export function openDashboardSettings() {
  if (!panel) return;
  panel.classList.add('is-open');
  panel.setAttribute('aria-hidden', 'false');
  panel.querySelector('.ad-settings-drawer').focus?.();
}

export function closeDashboardSettings() {
  if (!panel) return;
  panel.classList.remove('is-open');
  panel.setAttribute('aria-hidden', 'true');
}

export function initDashboardSettings(container) {
  if (panel) return panel;
  const settings = getLocalUiSettings();
  panel = document.createElement('section');
  panel.id = 'adSettingsPanel';
  panel.className = 'ad-settings-panel';
  panel.setAttribute('aria-hidden', 'true');
  panel.innerHTML = template(settings);
  container.appendChild(panel);
  form = panel.querySelector('#adSettingsForm');
  setSelect('variant', settings.appearance.variant);
  setSelect('nucleusStyle', settings.appearance.nucleusStyle);
  populateVoices(settings.voice.voiceName);
  bind();
  updateOutputs();
  applyVisualSettings(settings);
  window.dispatchEvent(new CustomEvent('aester-voice-preferences', { detail: settings.voice }));
  window.addEventListener('keydown', (event) => { if (event.key === 'Escape') closeDashboardSettings(); });
  window.addEventListener('aester-ui-settings-loaded', (event) => applyVisualSettings(event.detail));
  window.__aesterSettings = { open: openDashboardSettings, close: closeDashboardSettings };
  return panel;
}
