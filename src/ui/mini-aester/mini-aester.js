import { getLocalUiSettings, persistUiSettings } from '../../components/ui-settings.js';
import { subscribeAgentState } from '../../core/agent-state.js';

const STATE_ASSETS = Object.freeze({
  idle: '/assets/aester/normal.webp',
  listening: '/assets/aester/escucha.webp',
  transcribing: '/assets/aester/escucha.webp',
  thinking: '/assets/aester/pensando.webp',
  executing: '/assets/aester/periodista.webp',
  speaking: '/assets/aester/hablando.webp',
  muted: '/assets/aester/suspirando.webp',
  error: '/assets/aester/suspirando.webp',
});

const STATE_LABELS = Object.freeze({
  idle: 'En calma', listening: 'Escuchando', transcribing: 'Transcribiendo', thinking: 'Pensando',
  executing: 'Ejecutando', speaking: 'Hablando', muted: 'Silenciada', error: 'Necesita atención',
});

let root = null;
let stage = null;
let sprite = null;
let glow = null;
let stateLabel = null;
let currentState = 'idle';
let pointerFrame = 0;
let drag = null;

function settings() {
  return getLocalUiSettings().miniAester || {};
}

function clampPosition(x, y) {
  const rect = root.getBoundingClientRect();
  const margin = 12;
  return {
    x: Math.max(margin, Math.min(window.innerWidth - rect.width - margin, x)),
    y: Math.max(72, Math.min(window.innerHeight - rect.height - 112, y)),
  };
}

function setPosition(x, y, persist = false) {
  if (!root) return;
  const next = clampPosition(x, y);
  root.style.left = `${next.x}px`;
  root.style.top = `${next.y}px`;
  root.style.right = 'auto';
  root.style.bottom = 'auto';
  if (persist) persistUiSettings({ miniAester: { x: next.x, y: next.y } });
}

function defaultPosition() {
  const rect = root.getBoundingClientRect();
  return clampPosition(window.innerWidth * 0.64 - rect.width / 2, window.innerHeight * 0.5 - rect.height / 2);
}

function applyState(state) {
  currentState = STATE_ASSETS[state] ? state : 'idle';
  const src = STATE_ASSETS[currentState];
  if (sprite.src !== new URL(src, location.href).href) sprite.src = src;
  if (glow.src !== new URL(src, location.href).href) glow.src = src;
  root.dataset.state = currentState;
  stateLabel.textContent = STATE_LABELS[currentState];
}

function applySettings(next = getLocalUiSettings()) {
  if (!root) return;
  const mini = next.miniAester || settings();
  const motion = next.motion || {};
  root.style.setProperty('--mini-scale', String(mini.size || 1));
  root.style.setProperty('--mini-motion', String(mini.motion ?? 0.65));
  root.classList.toggle('is-reduced-motion', motion.reduced || motion.enabled === false);
  root.classList.toggle('is-visible', mini.visible === true);
  root.setAttribute('aria-hidden', mini.visible === true ? 'false' : 'true');
  if (mini.visible === true) {
    const hasPosition = Number.isFinite(mini.x) && Number.isFinite(mini.y);
    const position = hasPosition ? clampPosition(mini.x, mini.y) : defaultPosition();
    setPosition(position.x, position.y, false);
  }
}

function onPointerMove(event) {
  const mini = settings();
  if (!root.classList.contains('is-visible') || !mini.cursorFollow || drag || pointerFrame) return;
  pointerFrame = requestAnimationFrame(() => {
    pointerFrame = 0;
    const rect = root.getBoundingClientRect();
    const dx = Math.max(-1, Math.min(1, (event.clientX - (rect.left + rect.width / 2)) / window.innerWidth));
    const dy = Math.max(-1, Math.min(1, (event.clientY - (rect.top + rect.height / 2)) / window.innerHeight));
    const amount = (mini.motion ?? 0.65) * 8;
    stage.style.setProperty('--mini-tilt-x', `${(-dy * amount).toFixed(2)}deg`);
    stage.style.setProperty('--mini-tilt-y', `${(dx * amount).toFixed(2)}deg`);
  });
}

function bindDrag() {
  stage.addEventListener('pointerdown', (event) => {
    if (event.button !== 0 || event.target.closest('button')) return;
    const rect = root.getBoundingClientRect();
    drag = { id: event.pointerId, startX: event.clientX, startY: event.clientY, left: rect.left, top: rect.top, moved: false };
    stage.setPointerCapture(event.pointerId);
    root.classList.add('is-dragging');
  });
  stage.addEventListener('pointermove', (event) => {
    if (!drag || event.pointerId !== drag.id) return;
    const dx = event.clientX - drag.startX;
    const dy = event.clientY - drag.startY;
    if (!drag.moved && Math.hypot(dx, dy) < 4) return;
    drag.moved = true;
    setPosition(drag.left + dx, drag.top + dy, false);
  });
  const finish = (event) => {
    if (!drag || event.pointerId !== drag.id) return;
    const rect = root.getBoundingClientRect();
    if (drag.moved) setPosition(rect.left, rect.top, true);
    drag = null;
    root.classList.remove('is-dragging');
  };
  stage.addEventListener('pointerup', finish);
  stage.addEventListener('pointercancel', finish);
}

export function setMiniAesterVisible(visible) {
  persistUiSettings({ miniAester: { visible: Boolean(visible) } }, { debounceMs: 0 });
  applySettings(getLocalUiSettings());
  return Boolean(visible);
}

export function toggleMiniAester() {
  return setMiniAesterVisible(!root?.classList.contains('is-visible'));
}

export function resetMiniAesterPosition() {
  if (!root) return;
  const position = defaultPosition();
  setPosition(position.x, position.y, true);
}

export function initMiniAester(container) {
  if (root) return root;
  root = document.createElement('aside');
  root.id = 'miniAester';
  root.className = 'mini-aester';
  root.setAttribute('aria-label', 'Mini Aester 2.5D');
  root.setAttribute('aria-hidden', 'true');
  root.innerHTML = `
    <div class="mini-aester-stage" data-mini-drag-handle title="Arrastra para mover a Mini Aester">
      <button class="mini-aester-close" type="button" aria-label="Ocultar Mini Aester">×</button>
      <div class="mini-aester-aura" aria-hidden="true"></div>
      <img class="mini-aester-glow" alt="" aria-hidden="true" draggable="false" />
      <img class="mini-aester-sprite" alt="Mini Aester" draggable="false" />
      <div class="mini-aester-state" aria-live="polite"></div>
    </div>
  `;
  container.appendChild(root);
  stage = root.querySelector('.mini-aester-stage');
  sprite = root.querySelector('.mini-aester-sprite');
  glow = root.querySelector('.mini-aester-glow');
  stateLabel = root.querySelector('.mini-aester-state');
  root.querySelector('.mini-aester-close').addEventListener('click', () => setMiniAesterVisible(false));
  bindDrag();
  subscribeAgentState(({ state }) => applyState(state));
  window.addEventListener('pointermove', onPointerMove, { passive: true });
  window.addEventListener('resize', () => {
    if (!root.classList.contains('is-visible')) return;
    const rect = root.getBoundingClientRect();
    setPosition(rect.left, rect.top, true);
  });
  window.addEventListener('aester-ui-settings-change', (event) => applySettings(event.detail));
  window.addEventListener('aester-ui-settings-loaded', (event) => applySettings(event.detail));
  applyState(currentState);
  applySettings();
  window.__aesterMini = { toggle: toggleMiniAester, show: () => setMiniAesterVisible(true), hide: () => setMiniAesterVisible(false), resetPosition: resetMiniAesterPosition };
  return root;
}
