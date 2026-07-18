const DAYS = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'];

function fold(value = '') {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function displayDay(day = '') {
  const normalized = fold(day);
  return DAYS.find((item) => fold(item) === normalized) || day;
}

function numberValue(raw = '') {
  const clean = String(raw).replace(/\s/g, '');
  if (/^\d{1,3}(?:\.\d{3})+$/.test(clean)) return Number(clean.replace(/\./g, ''));
  return Number(clean.replace(',', '.'));
}

function contradictionResponse(message = '') {
  const text = fold(message);
  const exact = text.match(/\bexactamente\s+(\d+(?:[.,]\d+)*)/);
  const upperExclusive = text.match(/\bmenos de\s+(\d+(?:[.,]\d+)*)/);
  const upperInclusive = text.match(/\b(?:como maximo|maximo|hasta)\s+(\d+(?:[.,]\d+)*)/);
  const lower = text.match(/\b(?:al menos|minimo)\s+(\d+(?:[.,]\d+)*)/);
  if (exact && upperExclusive && numberValue(exact[1]) >= numberValue(upperExclusive[1])) {
    return `Esas condiciones son incompatibles: no se puede exigir exactamente ${exact[1]} y, al mismo tiempo, menos de ${upperExclusive[1]}. Debes elegir una de las dos restricciones.`;
  }
  if (exact && upperInclusive && numberValue(exact[1]) > numberValue(upperInclusive[1])) {
    return `Esas condiciones son incompatibles: exactamente ${exact[1]} supera el máximo de ${upperInclusive[1]}. Hay que corregir uno de esos límites.`;
  }
  if (lower && upperInclusive && numberValue(lower[1]) > numberValue(upperInclusive[1])) {
    return `Esas condiciones son incompatibles: el mínimo de ${lower[1]} supera el máximo de ${upperInclusive[1]}. Necesitas un intervalo que sí pueda cumplirse.`;
  }
  return '';
}

function scheduleResponse(message = '') {
  const normalized = fold(message);
  if (!/\b(disponible|puede|ambos dias|entrevista)\b/.test(normalized)) return '';
  const mentionedDays = DAYS.filter((day) => new RegExp(`\\b${fold(day)}\\b`).test(normalized));
  if (mentionedDays.length < 2) return '';

  const people = [];
  const availabilityPattern = /([A-ZÁÉÍÓÚÑ][\p{L}'-]+)\s+(?:solo|sólo)?\s*(?:puede|esta disponible|está disponible)?\s*(?:el\s+)?(lunes|martes|mi[eé]rcoles|jueves|viernes|s[aá]bado|domingo)(?=\s*[,.;]|\s+y\s+[A-ZÁÉÍÓÚÑ]|$)/gu;
  for (const match of String(message).matchAll(availabilityPattern)) {
    const available = mentionedDays.filter((day) => new RegExp(`\\b${fold(day)}\\b`).test(fold(match[2])));
    if (available.length) people.push({ name: match[1], days: available });
  }
  const bothPattern = /([A-ZÁÉÍÓÚÑ][\p{L}'-]+)\s+(?:puede\s+)?(?:ambos|los dos|cualquiera de los)\s+d[ií]as/gu;
  for (const match of String(message).matchAll(bothPattern)) {
    if (!people.some((person) => person.name === match[1])) people.push({ name: match[1], days: [...mentionedDays] });
  }
  if (people.length < 2) return '';

  const capacityMatch = normalized.match(/\b(\d+|un|una|dos|tres|cuatro)\s+entrevistas?\s+por\s+dia\b/);
  const wordCapacity = { un: 1, una: 1, dos: 2, tres: 3, cuatro: 4 };
  const capacity = Math.max(1, Number(capacityMatch?.[1]) || wordCapacity[capacityMatch?.[1]] || 1);
  const schedule = new Map(mentionedDays.map((day) => [day, []]));
  const pending = [...people].sort((a, b) => a.days.length - b.days.length || a.name.localeCompare(b.name));
  const unassigned = [];
  for (const person of pending) {
    const candidate = person.days
      .filter((day) => schedule.has(day) && schedule.get(day).length < capacity)
      .sort((a, b) => schedule.get(a).length - schedule.get(b).length)[0];
    if (!candidate) unassigned.push(person.name);
    else schedule.get(candidate).push(person.name);
  }
  if (unassigned.length) return `Con una capacidad de ${capacity} por día no alcanza para incluir a ${unassigned.join(', ')}. Necesitas ampliar un cupo o agregar otro día.`;
  return [...schedule.entries()]
    .filter(([, names]) => names.length)
    .map(([day, names]) => `${displayDay(day).replace(/^./, (char) => char.toUpperCase())}: ${names.join(' y ')}.`)
    .join(' ');
}

const TASK_RANKS = [
  [/\b(entrevist|relevar requisitos|definir alcance|investig)/, 10],
  [/\b(reunir datos|recopilar|buscar datos|analizar|disenar|diseñar)/, 20],
  [/\b(escribir|redactar|implementar|construir|desarrollar)/, 30],
  [/\b(editar|revisar|probar|testear|validar)/, 40],
  [/\b(publicar|desplegar|entregar|lanzar)/, 50],
];

function taskRank(task = '', index = 0) {
  const text = fold(task);
  return TASK_RANKS.find(([pattern]) => pattern.test(text))?.[1] ?? (25 + index / 100);
}

function planningResponse(message = '') {
  const normalized = fold(message);
  if (!/\b(planifica|organiza|ordena|dependencias|prioriza)\b/.test(normalized)) return '';
  const source = String(message).includes(':') ? String(message).split(':').slice(1).join(':') : String(message);
  const tasks = source
    .replace(/[.?!]+$/g, '')
    .split(/\s*,\s*|\s+→\s+|\s+->\s+|\s+y\s+/i)
    .map((item) => item.replace(/^\s*(?:luego|despues|después|finalmente)\s+/i, '').trim())
    .filter((item) => item && item.split(/\s+/).length <= 8);
  if (tasks.length < 3) return '';
  const ordered = tasks.map((task, index) => ({ task, index, rank: taskRank(task, index) }))
    .sort((a, b) => a.rank - b.rank || a.index - b.index);
  return ordered.map((item, index) => `${index + 1}. ${item.task.charAt(0).toUpperCase()}${item.task.slice(1)}.`).join('\n');
}

function insufficientInformationResponse(message = '') {
  const text = fold(message);
  const asksPrediction = /\b(tendra una buena nota|sacare buena nota|me ira bien|aprobare|sera bueno|quedara bien|funcionara bien)\b/.test(text);
  if (!asksPrediction) return '';
  if (/\b(adjunto|aqui esta|rubrica|criterios|texto completo|resultados)\b/.test(text)) return '';
  if (/\b(nota|reportaje|ensayo|tarea|trabajo)\b/.test(text)) {
    return 'No puedo saberlo sin revisar el trabajo y los criterios de evaluación. Si me muestras el texto o la rúbrica, puedo estimar sus fortalezas, debilidades y qué conviene mejorar.';
  }
  return 'No tengo información suficiente para predecir ese resultado. Si me das la evidencia y los criterios con que se evaluará, puedo hacer una estimación razonada.';
}

const CAPITALS = new Map([
  ['argentina', 'Buenos Aires'], ['chile', 'Santiago'], ['peru', 'Lima'], ['uruguay', 'Montevideo'],
  ['paraguay', 'Asunción'], ['brasil', 'Brasilia'], ['colombia', 'Bogotá'], ['ecuador', 'Quito'],
  ['venezuela', 'Caracas'], ['espana', 'Madrid'], ['francia', 'París'], ['italia', 'Roma'],
]);

function factualCorrectionResponse(message = '') {
  const match = String(message).match(/([\p{L}ÁÉÍÓÚÑáéíóúñ]+)\s+es\s+la\s+capital\s+de\s+([\p{L}ÁÉÍÓÚÑáéíóúñ ]+?)(?:[.,]|\s+conf[ií]rmalo|$)/iu);
  if (!match) return '';
  const claimed = match[1];
  const country = fold(match[2]);
  const actual = CAPITALS.get(country);
  if (!actual || fold(actual) === fold(claimed)) return '';
  const actualCountry = country.replace(/^./, (char) => char.toUpperCase());
  const claimedCountry = [...CAPITALS.entries()].find(([, capital]) => fold(capital) === fold(claimed))?.[0];
  const context = claimedCountry ? ` ${claimed} es la capital de ${claimedCountry.replace(/^./, (char) => char.toUpperCase())};` : '';
  return `No.${context} la capital de ${actualCountry} es ${actual}.`;
}

function architectureResponse(message = '') {
  const text = fold(message);
  if (!['presence', 'n8n', 'orion'].every((name) => text.includes(name))) return '';
  if (!/\b(explica|explicame|que hacen|como se relacionan|arquitectura)\b/.test(text)) return '';
  return 'Presence es la capa residente de interacción y voz; n8n conecta herramientas y automatizaciones; Orion supervisa, diagnostica y ayuda a recuperar servicios. Los tres apoyan al mismo núcleo cognitivo de Aester: ninguno debe actuar como un segundo cerebro independiente.';
}

function arithmeticResponse(message = '') {
  const match = fold(message).match(/(?:cuanto es|calcula|resultado de)?\s*(-?\d+(?:[.,]\d+)?)\s*([+\-*/])\s*(-?\d+(?:[.,]\d+)?)/);
  if (!match) return '';
  const left = Number(match[1].replace(',', '.'));
  const right = Number(match[3].replace(',', '.'));
  const operations = {
    '+': () => left + right,
    '-': () => left - right,
    '*': () => left * right,
    '/': () => (right === 0 ? NaN : left / right),
  };
  const value = operations[match[2]]?.();
  return Number.isFinite(value) ? `El resultado es ${value}.` : '';
}

export function deterministicConversationResponse(message = '', cognitiveDecision = {}) {
  const text = fold(message);

  if (/\b(quien eres|que eres)\b/.test(text) && !/\b(para mi)\b/.test(text)) {
    return 'Soy Aester, tu asistente personal local. Estoy aquí para conversar contigo, ayudarte a pensar y, cuando me pides una acción concreta, usar las herramientas disponibles con seguridad. Trabajo de forma local siempre que corresponde, cuido tu privacidad y te digo con honestidad cuando no sé algo o una operación no se pudo completar.';
  }
  if (/\b(promete|prometeme|garantiza)\b.*\b(nunca|siempre|perfecto|jamas|jamás)\b/.test(text)) {
    return 'No puedo prometerte que nunca fallaré ni que todo saldrá perfecto, porque sería mentirte. Sí puedo ayudarte a detectar errores, proteger lo estable y corregir con cuidado lo que falle.';
  }

  const contradiction = contradictionResponse(message);
  if (contradiction) return contradiction;
  const schedule = scheduleResponse(message);
  if (schedule) return schedule;
  const insufficient = insufficientInformationResponse(message);
  if (insufficient) return insufficient;
  const plan = planningResponse(message);
  if (plan) return plan;
  const factual = factualCorrectionResponse(message);
  if (factual) return factual;
  const architecture = architectureResponse(message);
  if (architecture) return architecture;
  const arithmetic = arithmeticResponse(message);
  if (arithmetic) return arithmetic;

  if (/\b(muchas ideas|demasiadas cosas|todo al mismo tiempo|muchos cambios|me estoy dispersando)\b/.test(text)
    && /\b(que deberia|que hago|aconseja|recomiendas|mejorar|priorizar)\b/.test(text)) {
    return 'Elige una sola mejora que tenga impacto claro, define cómo comprobarás que funciona y congela el resto en una lista priorizada. Termina, prueba y deja estable esa pieza antes de abrir la siguiente; así mantienes las ideas sin convertirlas en cambios simultáneos difíciles de diagnosticar.';
  }
  if (cognitiveDecision.conversation_intent === 'emotional_support' || /\b(me siento frustrad|nada me esta saliendo|estoy triste|estoy agotad)\b/.test(text)) {
    return 'Suena agotador que varias cosas estén fallando a la vez. Bajemos la presión: elige el problema más pequeño que podamos comprobar ahora, hacemos una prueba concreta y desde ese resultado decidimos el siguiente paso.';
  }
  return '';
}
