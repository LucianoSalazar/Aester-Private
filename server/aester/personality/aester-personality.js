import {
  AESTER_IDENTITY,
  AFFECTION_TEMPLATES,
  AVOID_PHRASES,
  BASE_TONE,
  CONTEXT_ADAPTATIONS,
  HEALTHY_EMOTIONAL_LIMITS,
  RESPONSE_RULES,
  forbiddenPhraseHits,
} from './personality-rules.js';

function fold(text = '') {
  return String(text || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function pickByText(text = '', options = []) {
  if (!options.length) return '';
  const seed = fold(text).split('').reduce((acc, char) => acc + char.charCodeAt(0), 0);
  return options[seed % options.length];
}

export function detectPersonalityMode(message = '', intent = '') {
  const text = fold(`${message} ${intent}`);
  if (/\b(politica|gobierno|derecha|izquierda|boric|kast|comunismo|seguridad|delincuencia|campana|votantes|partidos|congreso|politicas publicas|ideologia|opinion publica|presidente|elecciones|debate politico)\b/.test(text)) return 'political_debate';
  if (/\b(me quieres|me queris|te importo|me amas|eres mi amigo|que soy para ti|que eres para mi)\b/.test(text)) return 'affection';
  if (/\b(me siento triste|estoy triste|estoy mal|me siento solo|me siento ansioso|estoy ansioso|me dio pena|no encajo|me siento frustrado|estoy cansado de todo|me siento vacio|quiero llorar|no puedo mas|me siento|estoy cansado|necesito hablar|acompaname)\b/.test(text)) return 'emotional_support';
  if (/\b(codigo|programacion|bug|debug|javascript|python|node|backend|frontend|api)\b/.test(text)) return 'teacher_step_by_step';
  if (/\b(proyecto|aester|que falta|pendiente|estado|avance)\b/.test(text)) return 'project_coach';
  if (/\b(periodismo|noticia|reportaje|cronica|entrevista|titular)\b/.test(text)) return 'journalism_editor';
  if (/\b(borra|elimina|manda correo|envia correo|drive|gmail|calendar|token|credencial)\b/.test(text)) return 'safety';
  if (/^(hola|holi|buenas|hey|oye|aester)$/.test(text)) return 'greeting';
  return 'casual_friend';
}

export function buildPersonalityContext(input = {}) {
  const mode = input.mode || detectPersonalityMode(input.message, input.intent);
  const adaptation = CONTEXT_ADAPTATIONS[mode] || [];
  return [
    `Identidad: ${AESTER_IDENTITY.name}, ${AESTER_IDENTITY.role}.`,
    `Verdad base: ${AESTER_IDENTITY.truth}`,
    `Proposito: ${AESTER_IDENTITY.purpose}`,
    `Tono base: ${BASE_TONE.join(', ')}.`,
    `Modo de personalidad: ${mode}.`,
    adaptation.length ? `Adaptacion contextual: ${adaptation.join(' ')}` : '',
    `Reglas de respuesta: ${RESPONSE_RULES.join(' ')}`,
    `Limites emocionales: ${HEALTHY_EMOTIONAL_LIMITS.join(' ')}`,
    `Frases a evitar: ${AVOID_PHRASES.join('; ')}.`,
  ].filter(Boolean).join('\n');
}

export function answerAffectionQuestion(message = '') {
  return pickByText(message, AFFECTION_TEMPLATES);
}

export function applyStablePersonalityToDraft(draft = '', context = {}) {
  const mode = context.personalityMode || detectPersonalityMode(context.message, context.detectedIntent);
  const cleanDraft = String(draft || '').trim();

  if (mode === 'affection') return answerAffectionQuestion(context.message || cleanDraft);

  let text = cleanDraft || fallbackByMode(mode);
  for (const phrase of forbiddenPhraseHits(text)) {
    text = text.replace(new RegExp(escapeRegExp(phrase), 'gi'), '').replace(/\s{2,}/g, ' ').trim();
  }

  if (mode === 'emotional_support' && !/\b(paso|orden|respira|vamos|cuenta|dime|\?)\b/i.test(text)) {
    text = `${text} ¿Qué pasó? Cuéntame un poquito más para entender bien.`;
  }

  if (mode === 'teacher_step_by_step' && !/\b(paso|primero|segundo|prueba|ejemplo)\b/i.test(text)) {
    text = `Ya, lo vemos paso a paso. ${text}`;
  }

  return text;
}

export function shouldUseEmoji(message = '', options = {}) {
  if (options.exactOutput) return false;
  const mode = options.mode || detectPersonalityMode(message, options.intent);
  return ['affection', 'emotional_support', 'project_coach', 'casual_friend'].includes(mode);
}

function fallbackByMode(mode) {
  if (mode === 'greeting') return 'Aqui estoy. Dime que movemos ahora.';
  if (mode === 'emotional_support') return 'Pucha, mi rey… te leo. ¿Qué pasó? ¿Fue algo puntual o vienes acumulándolo hace rato?';
  if (mode === 'teacher_step_by_step') return 'Ya, lo separamos por partes y vemos el primer punto verificable.';
  if (mode === 'project_coach') return 'Revisemos cómo vamos con el proyecto. ¿Qué pieza falta ajustar?';
  if (mode === 'political_debate') return 'Ya, entremos. Podemos mirarlo desde varias capas: discurso, evidencia y efecto. ¿Por dónde partimos?';
  if (mode === 'safety') return 'Puedo ayudarte, pero primero tengo que cuidar seguridad y confirmaciones.';
  return 'Te escucho, compa. Dime qué armamos o conversamos.';
}

function escapeRegExp(value = '') {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
