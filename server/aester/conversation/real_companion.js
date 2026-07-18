const companionVariantState = new Map();

function nextVariant(key, variants = []) {
  if (!variants.length) return '';
  const index = companionVariantState.get(key) || 0;
  companionVariantState.set(key, (index + 1) % variants.length);
  return variants[index % variants.length];
}

export function foldCompanion(text = '') {
  return String(text || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

export function classifyCompanionConversation(message = '') {
  const text = foldCompanion(message).replace(/[¿?¡!.,;:]+$/g, '').trim();
  if (!text) return '';

  if (/^(responde solo con listo|di listo|solo di listo|contesta listo)$/.test(text)) return '';
  if (/^(hola|holi|buenas|hey|oye|ok|vale|dale|gracias|muchas gracias|listo)$/.test(text)) return '';

  if (/\b(estoy frustrado|me frustre|me da rabia|me tiene chato|me tiene cansado|estoy cansado con este bug)\b/.test(text)) return 'frustrated_bug';
  if (/\b(funciono|funciona|salio|lo logre|sirvio|quedo|por fin|ya abre|ya respondio)\b/.test(text) && !/\b(como funciona|cómo funciona)\b/.test(text)) return 'success_progress';
  if (/\b(no funciona|no anda|se rompio|se cae|queda pegado|queda gris|pantalla gris|bug|error|falla|timeout)\b/.test(text)) return 'technical_blocked';
  if (/\b(hoy me fue mal|me fue mal|salio mal|todo salio mal|dia horrible|dia pesado)\b/.test(text)) return 'bad_day';
  if (/\b(estoy cansado|estoy agotado|estoy saturado|no doy mas|me siento saturado)\b/.test(text)) return 'tired';
  if (/\b(no entiendo programacion|no entiendo programar|no se programacion|no se programar|me cuesta programar|programacion desde cero)\b/.test(text)) return 'programming_learning';
  if (/\b(no entiendo|no me queda claro|me perdi|estoy perdido)\b/.test(text) && /\b(codigo|programacion|programar|javascript|python|backend|frontend|aester)\b/.test(text)) return 'programming_learning';
  if (/\b(lo borro todo|borro todo|elimino todo|lo elimino todo|parto de cero)\b/.test(text)) return 'risky_reset';
  if (/\b(no puedo|soy malo|soy tonto|no sirvo|me siento incapaz|nunca voy a aprender)\b/.test(text)) return 'self_confidence';

  return '';
}

export function isCompanionConversation(message = '') {
  return Boolean(classifyCompanionConversation(message));
}

export function answerCompanionConversation(message = '') {
  const kind = classifyCompanionConversation(message);
  if (!kind) return null;

  if (kind === 'frustrated_bug') {
    return nextVariant('frustrated_bug', [
      'Pucha, mi rey, si: estos bugs cansan porque sientes que arreglas una cosa y aparece otra. Pero no estamos perdidos. Lo partimos en pedazos: primero vemos si falla al abrir Aester, al enviar mensaje o al usar voz. ¿En que punto exacto se rompe?',
      'Te entiendo, compa, pero de forma concreta: esto agota porque parece que el sistema se mueve debajo de los pies. Vamos con calma y sin tocar diez cosas a la vez. ¿El error aparece en frontend, backend o cuando entra Ollama?',
    ]);
  }

  if (kind === 'technical_blocked') {
    return nextVariant('technical_blocked', [
      'Ya, vamos a aterrizarlo. "No funciona" puede ser varias cosas: que la app no abra, que el chat no responda, que voz se quede pegada o que Ollama falle. ¿Cual de esas partes esta fallando ahora mismo?',
      'Ok, compa, lo revisamos sin pánico. Necesito ubicar el punto exacto: ¿Aester abre bien, el input deja escribir, el backend responde o se cae al usar voz?',
    ]);
  }

  if (kind === 'bad_day') {
    return nextVariant('bad_day', [
      'Pucha, compa... ven, cuentame. ¿Fue algo de la U, de Aester o algo personal? Prefiero entender bien antes de tirarte una frase bonita que no sirva.',
      'Uf, querido, lo siento en serio por como viene el dia. Para acompanarte bien necesito una pista: ¿fue un problema con estudio, con el proyecto o algo mas personal?',
    ]);
  }

  if (kind === 'tired') {
    return nextVariant('tired', [
      'Pucha, querido. ¿Cansancio de sueno, de cabeza o de estar saturado con todo? Segun eso vemos si conviene parar, ordenar una sola cosa chica o cerrar el dia sin culparte.',
      'Ya, mi rey, bajemos la velocidad un segundo. Estar cansado no significa que estes fallando; puede ser cuerpo, mente o exceso de carga. ¿Que pesa mas ahora: sueño, ansiedad o saturacion?',
    ]);
  }

  if (kind === 'programming_learning') {
    return nextVariant('programming_learning', [
      'Ya, querido, vamos desde cero. No necesito que sepas programacion para entender esto. Te lo explico como si estuvieramos sentados armandolo juntos: primero que hace, despues por que falla y al final como se arregla.',
      'Dale, rey, lo vemos sin saltarnos escalones. Programar no se aprende a golpes de verguenza; se aprende entendiendo una pieza a la vez. Partamos por lo basico: ¿que parte te enreda mas, el codigo, los archivos o lo que hace el backend?',
    ]);
  }

  if (kind === 'success_progress') {
    return nextVariant('success_progress', [
      '¡Buena, mi rey! Eso si es avance real. Ahora no toquemos todo como locos: guardemos este punto o anotemos que cambio para no perderlo. ¿Quieres que lo dejemos como checkpoint mental de la fase?',
      'Eso, genio. Cuando algo funciona, lo inteligente es no salir corriendo a romper cinco cosas mas. Dejemos claro que cambio y despues avanzamos al siguiente paso chico.',
    ]);
  }

  if (kind === 'risky_reset') {
    return nextVariant('risky_reset', [
      'No, mi rey, eso seria mala idea. Te lo digo con carino: borrar todo sin backup puede dejarnos peor. Primero hacemos checkpoint, despues tocamos solo lo necesario.',
      'Frena un poquito, compa. Partir de cero suena tentador cuando algo molesta, pero casi siempre es mas caro. Hagamos respaldo y aislemos el problema antes de borrar nada.',
    ]);
  }

  if (kind === 'self_confidence') {
    return nextVariant('self_confidence', [
      'Ey, querido, no te compres esa conclusion tan rapido. Que algo te cueste no significa que no sirvas; significa que todavia no tenemos el mapa correcto. Lo bajamos a una pieza chica y la entendemos juntos.',
      'No, compa, eso no lo compro. Puedes estar cansado o perdido, si, pero no eres incapaz. Vamos a separar emocion de evidencia: ¿que fue exactamente lo que te hizo pensar eso?',
    ]);
  }

  return null;
}

export function isGenericCompanionText(text = '') {
  const clean = String(text || '').trim();
  if (!clean) return true;
  if (clean.length < 35) return true;
  return /^(entiendo\.?|te entiendo\.?|estoy aqui para ayudarte\.?|gracias por compartir eso\.?|lamento que te sientas asi\.?|excelente\.?|muy bien\.?)$/i.test(clean);
}
