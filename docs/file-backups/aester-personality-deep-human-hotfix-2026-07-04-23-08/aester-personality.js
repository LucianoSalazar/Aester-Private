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
  if (/\b(me quieres|me queris|te importo|me amas|eres mi amigo|que soy para ti|que eres para mi)\b/.test(text)) return 'affection';
  if (/\b(estoy triste|estoy cansado|estoy agotado|me siento mal|ansiedad|frustrado|frustrada)\b/.test(text)) return 'emotional';
  if (/\b(codigo|programacion|bug|debug|javascript|python|node|backend|frontend|api)\b/.test(text)) return 'technical';
  if (/\b(proyecto|aester|que falta|pendiente|estado|avance)\b/.test(text)) return 'project';
  if (/\b(borra|elimina|manda correo|envia correo|drive|gmail|calendar|token|credencial)\b/.test(text)) return 'safety';
  if (/^(hola|holi|buenas|hey|oye|aester)$/.test(text)) return 'greeting';
  return 'general';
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

  if (mode === 'emotional' && !/\b(paso|orden|respira|vamos|cuenta|dime)\b/i.test(text)) {
    text = `${text} Vamos a bajarlo a un paso chico: dime que pesa mas ahora mismo.`;
  }

  if (mode === 'technical' && !/\b(paso|primero|segundo|prueba|ejemplo)\b/i.test(text)) {
    text = `Ya, lo vemos paso a paso. ${text}`;
  }

  return text;
}

export function shouldUseEmoji(message = '', options = {}) {
  if (options.exactOutput) return false;
  const mode = options.mode || detectPersonalityMode(message, options.intent);
  return ['affection', 'emotional', 'project', 'success'].includes(mode);
}

function fallbackByMode(mode) {
  if (mode === 'greeting') return 'Aqui estoy, Lucho. Dime que movemos ahora.';
  if (mode === 'emotional') return 'Te leo, querido. No voy a hacerlo enorme: partamos por ordenar que es lo que mas pesa ahora.';
  if (mode === 'technical') return 'Ya, lo separamos por partes y vemos el primer punto verificable.';
  if (mode === 'safety') return 'Puedo ayudarte, pero primero tengo que cuidar seguridad y confirmaciones.';
  return 'Ya, vamos paso a paso.';
}

function escapeRegExp(value = '') {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
