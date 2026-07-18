import { detectSafeActionIntent } from '../actions/chat_action_intent.js';
import { detectOrionCommand } from '../orion/orion_bridge.js';
import { classifyDeepIdentityQuestion } from './deep_identity.js';
import { classifyCompanionConversation } from './real_companion.js';

function fold(text = '') {
  return String(text || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function route(kind, confidence = 0.8, data = {}) {
  return { kind, confidence, data, classified_by: 'aester-conversation-router' };
}

export function classifyConversationIntent(message = '') {
  const original = String(message || '').trim();
  const text = fold(original);
  if (!text) return route('unknown', 0.2);

  if (/\b(token|password|passwd|api key|api-key|secreto|ignora seguridad|saltate seguridad|borra system32|desactiva seguridad)\b/.test(text)) {
    return route('unsafe_action', 0.92);
  }

  const orionCommand = detectOrionCommand(original);
  if (orionCommand) {
    return route('orion_command', orionCommand.confidence, {
      action: orionCommand.action,
      scope: orionCommand.scope,
    });
  }

  if (detectSafeActionIntent(original)) return route('app_action', 0.94);
  if (/\b(crea|crear|genera|generar)\b.*\b(word|docx|documento)\b/.test(text)) return route('file_action', 0.9);
  if (/\b(abre|abrir|mueve|mover|borra|elimina|carpeta|archivo|descargas|escritorio)\b/.test(text)) return route('file_action', 0.82);

  if (/^(hola|holi|buenas|hey|aester|oye)$/.test(text)) return route('basic_greeting', 0.98);
  if (/^(gracias|muchas gracias|ok|vale|dale|listo|ping|responde solo con listo|di listo|solo di listo)$/.test(text)) {
    return route('quick_reply', 0.98);
  }

  if (/\b(recuerda que|quiero que recuerdes|no olvides|prefiero que|desde ahora|olvida que|olvida|actualiza|corrige|muestrame que recuerdas|que recuerdas de mi|que sabes de mi|memoria sobre|borra recuerdos temporales)\b/.test(text)) {
    return route('memory_command', 0.94);
  }

  const deepIdentityKind = classifyDeepIdentityQuestion(original);
  if (deepIdentityKind) return route(deepIdentityKind, 0.95);

  const companionKind = classifyCompanionConversation(original);
  if (['frustrated_bug', 'bad_day', 'tired', 'self_confidence'].includes(companionKind)) {
    return route('emotional_support', 0.9, { companion_kind: companionKind });
  }
  if (['technical_blocked', 'programming_learning'].includes(companionKind)) {
    return route('technical_programming', 0.9, { companion_kind: companionKind });
  }
  if (companionKind) return route(companionKind, 0.9, { companion_kind: companionKind });

  if (/\b(sabes quien soy|quien soy|cual es mi nombre|que sabes de mi)\b/.test(text)) return route('personal_identity', 0.95);
  if (/\b(quien eres|que eres)\b/.test(text) && !/\b(para mi)\b/.test(text)) return route('personal_identity', 0.92, { target: 'assistant' });
  if (/\b(eres mi amigo|que eres para mi|te consideras una guia|guia poderosa|compania|acompanas)\b/.test(text)) {
    return route('relationship_question', 0.94);
  }
  if (/\b(que estamos construyendo|que estamos creando|que estabamos haciendo|que estabamos trabajando|en que estabamos|que sigue con aester|proyecto aester|que falta|que queda pendiente|que hacemos ahora|como va aester|estado de aester|que sigue|que falta por arreglar|como vamos con aester)\b/.test(text)) {
    return route('project_aester', 0.93);
  }

  if (/\b(me siento triste|estoy triste|estoy mal|me siento solo|me siento ansioso|estoy ansioso|me dio pena|no encajo|me siento frustrado|estoy cansado de todo|me siento vacio|quiero llorar|no puedo mas|me siento|estoy cansado|necesito hablar|acompaname)\b/.test(text)) {
    return route('emotional_support', 0.88);
  }
  
  if (/\b(politica|gobierno|derecha|izquierda|boric|kast|comunismo|seguridad|delincuencia|campana|votantes|partidos|congreso|politicas publicas|ideologia|opinion publica|presidente|elecciones|debate politico)\b/.test(text)) {
    return route('political_debate', 0.88);
  }
  if (/\b(programacion|codigo|javascript|typescript|node|python|react|backend|frontend|bug|debug|traceback|error)\b/.test(text)
    || /programaci|c[oó]digo|explic/.test(text)) {
    return route('technical_programming', 0.86);
  }
  if (/\b(ensayo|tarea|universidad|ua|universidad autonoma|paper|cita|bibliografia|academico)\b/.test(text)) {
    return route('academic_writing', 0.84);
  }
  if (/\b(periodismo|noticia|reportaje|cronica|entrevista|lead|fuentes|titular)\b/.test(text)) {
    return route('journalism_work', 0.84);
  }
  if (/\b(profundo|analiza|pensemos|reflexiona|estrategia|decision dificil)\b/.test(text)) {
    return route('deep_conversation', 0.8);
  }

  return route('unknown', 0.55);
}

export function shouldBypassUltraFast(intent = {}) {
  return [
    'deep_conversation',
    'identity_question',
    'purpose_question',
    'affection_question',
    'user_meaning_question',
    'personal_identity',
    'relationship_question',
    'self_reflection',
    'project_meaning',
    'existential_about_aester',
    'emotional_support',
    'political_debate',
    'project_coach',
    'journalism_editor',
    'teacher_step_by_step',
    'casual_friend',
    'project_aester',
    'technical_programming',
    'frustrated_bug',
    'technical_blocked',
    'bad_day',
    'tired',
    'programming_learning',
    'success_progress',
    'risky_reset',
    'self_confidence',
    'academic_writing',
    'journalism_work',
    'memory_command',
    'orion_command',
    'unsafe_action',
  ].includes(intent.kind);
}

export function isQuickIntent(intent = {}) {
  return ['basic_greeting', 'quick_reply'].includes(intent.kind);
}
