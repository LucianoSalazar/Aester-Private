const VALID_STATES = new Set([
  'idle', 'listening', 'transcribing', 'thinking', 'executing', 'speaking', 'muted', 'error',
]);

const ALIASES = Object.freeze({
  responding: 'speaking',
  transcribing_partial: 'transcribing',
  transcribing_final: 'transcribing',
  silence: 'muted',
});

let currentState = 'idle';
const subscribers = new Set();

function normalizeState(value) {
  const key = String(value || 'idle').trim().toLowerCase();
  const normalized = ALIASES[key] || key;
  return VALID_STATES.has(normalized) ? normalized : 'idle';
}

export function getAgentState() {
  return currentState;
}

export function setAgentState(value, meta = {}) {
  const next = normalizeState(value);
  if (next === currentState && !meta.force) return currentState;
  currentState = next;
  const detail = { state: currentState, source: meta.source || 'ui', message: meta.message || '' };
  subscribers.forEach((listener) => listener(detail));
  window.dispatchEvent(new CustomEvent('aester-state-change', { detail }));
  return currentState;
}

export function subscribeAgentState(listener) {
  if (typeof listener !== 'function') return () => {};
  subscribers.add(listener);
  listener({ state: currentState, source: 'snapshot', message: '' });
  return () => subscribers.delete(listener);
}

window.addEventListener('agent-state', (event) => {
  setAgentState(event.detail, { source: 'agent-state' });
});

window.addEventListener('aester-native-voice-event', (event) => {
  const payload = event.detail || {};
  setAgentState(payload.state || payload.type, {
    source: 'native-voice',
    message: payload.message || '',
  });
});
