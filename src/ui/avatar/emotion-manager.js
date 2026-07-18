import { AvatarState, normalizeAvatarState } from './avatarStates.js';

const EMOTIONAL_WORDS = /\b(ansiedad|triste|solo|sola|miedo|duelo|pena|angustia|consejo|apoyo|emocional|psicolog)/i;
const FITNESS_WORDS = /\b(gym|gimnasio|rutina|entreno|entrenar|fitness|pesas|pierna|pecho|cardio)\b/i;
const JOURNALIST_WORDS = /\b(periodista|noticia|noticias|reportaje|titular|lead|fuentes|redaccion|redacción)\b/i;
const TAROT_WORDS = /\b(tarot|carta astral|arcano|lectura de cartas)\b/i;
const HAPPY_WORDS = /\b(gracias|genial|excelente|alegre|feliz|buenos dias|buenos días|vamos|lograr)\b/i;

function stateFromText(text = '') {
  if (TAROT_WORDS.test(text)) return AvatarState.TAROT;
  if (FITNESS_WORDS.test(text)) return AvatarState.GYM;
  if (JOURNALIST_WORDS.test(text)) return AvatarState.PERIODISTA;
  if (EMOTIONAL_WORDS.test(text)) return AvatarState.PSICOLOGO;
  if (HAPPY_WORDS.test(text)) return AvatarState.ALEGRE;
  return null;
}

export class EmotionManager extends EventTarget {
  constructor() {
    super();
    this.state = AvatarState.NORMAL;
    this.activity = 'idle';
    this.idleTimer = null;
  }

  init() {
    window.addEventListener('agent-state', (event) => this.handleAgentState(event.detail));
    window.addEventListener('voice-state', (event) => this.handleVoiceState(event.detail));
    window.addEventListener('agent-stream', (event) => this.emitStream(event.detail || 0));
    window.addEventListener('terminal-message', (event) => this.handleText(event.detail?.message));
    document.getElementById('chat-input')?.addEventListener('input', (event) => this.handleText(event.target.value, false));
    document.querySelector('.aester-sidebar-primary, .aester-sidebar-shell:not(.aester-sidebar-legacy)')?.addEventListener('click', (event) => {
      const panel = event.target.closest('[data-aester-panel]')?.dataset.aesterPanel;
      this.handlePanel(panel);
    });
    this.setEmotion(AvatarState.NORMAL, 'idle');
  }

  handleAgentState(state) {
    switch (state) {
      case 'listening':
        this.setEmotion(AvatarState.ESCUCHA, 'listening');
        return;
      case 'thinking':
      case 'transcribing':
      case 'transcribing_partial':
      case 'transcribing_final':
        this.setEmotion(AvatarState.PENSANDO, 'thinking');
        return;
      case 'responding':
      case 'speaking':
        this.setEmotion(AvatarState.HABLANDO, 'speaking');
        return;
      case 'error':
        this.setEmotion(AvatarState.NORMAL, 'error');
        return;
      default:
        this.scheduleIdle();
    }
  }

  handleVoiceState(state) {
    if (state === 'listening') this.setEmotion(AvatarState.ESCUCHA, 'listening');
    else if (state === 'processing') this.setEmotion(AvatarState.PENSANDO, 'thinking');
    else if (state === 'speaking') this.setEmotion(AvatarState.HABLANDO, 'speaking');
    else this.scheduleIdle();
  }

  handlePanel(panel) {
    const mapped = {
      core: AvatarState.ESCUCHA,
      memory: AvatarState.PSICOLOGO,
      system: AvatarState.PERIODISTA,
      music: AvatarState.ALEGRE,
      status: AvatarState.PENSANDO,
      settings: AvatarState.NORMAL,
    }[panel];
    if (mapped) this.setEmotion(mapped, panel === 'status' ? 'thinking' : 'executing');
    else if (panel === 'chat') this.scheduleIdle(300);
  }

  handleText(text, commit = true) {
    const next = stateFromText(text);
    if (!next) return;
    this.setEmotion(next, commit ? 'executing' : this.activity);
  }

  emitStream(level) {
    this.dispatchEvent(new CustomEvent('emotion_audio', { detail: Number(level) || 0 }));
  }

  scheduleIdle(delay = 2200) {
    clearTimeout(this.idleTimer);
    this.idleTimer = setTimeout(() => this.setEmotion(AvatarState.NORMAL, 'idle'), delay);
  }

  setEmotion(state, activity = this.activity) {
    const normalized = normalizeAvatarState(state);
    const nextActivity = activity || 'idle';
    if (normalized === this.state && nextActivity === this.activity) return;
    this.state = normalized;
    this.activity = nextActivity;
    this.dispatchEvent(new CustomEvent('emotion_changed', {
      detail: { state: this.state, activity: this.activity },
    }));
  }
}
