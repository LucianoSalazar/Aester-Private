const MAX_SPOKEN_CHARS = 420;
const MAX_SPOKEN_SENTENCES = 3;

function stripEmojis(text = '') {
  return String(text).replace(
    /[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B50}\u{231A}\u{231B}\u{23F0}\u{23F3}\u{25FD}\u{25FE}]/gu,
    ''
  );
}

function conversationalize(text = '') {
  let result = String(text);

  const replacements = [
    [/\bHe revisado\b/gi, 'Revisé'],
    [/\bHe comprobado\b/gi, 'Comprobé'],
    [/\bHe verificado\b/gi, 'Verifiqué'],
    [/\bActualmente\b/gi, 'ahora'],
    [/\bEn este momento\b/gi, 'Ahora mismo'],
    [/\bA continuación[:,]?\s*/gi, 'Puedes '],
    [/\bPor lo tanto\b/gi, 'Así que'],
    [/\bSin embargo\b/gi, 'Eso sí'],
    [/\bAsimismo\b/gi, 'También'],
    [/\bAdicionalmente\b/gi, 'Además'],
    [/\bEs necesario\b/gi, 'Hay que'],
    [/\bSe recomienda\b/gi, 'Te recomiendo'],
    [/\bSe encuentra\b/gi, 'está'],
    [/\bSe encuentran\b/gi, 'están'],
    [/\bProcederé a\b/gi, 'Voy a'],
    [/\bLa acción solicitada\b/gi, 'eso'],
    [/\bLa solicitud se completó correctamente\b/gi, '¡Listo! Ya quedó'],
    [/\bSe completó correctamente\b/gi, '¡Listo! Ya quedó'],
    [/\bSe realizó correctamente\b/gi, '¡Listo! Ya quedó'],
    [/\bLa operación fue exitosa\b/gi, '¡Listo! Funcionó'],
    [/\bNo fue posible completar\b/gi, 'Uy, no pude completar'],
    [/\bNo se pudo completar\b/gi, 'Uy, no pude terminar'],
    [/\bNo ha sido posible\b/gi, 'No pude'],
    [/\bEntendido[,.]?\s*/gi, '¡Dale! '],
    [/\bDe acuerdo[,.]?\s*/gi, 'Perfecto. '],
  ];

  for (const [pattern, replacement] of replacements) {
    result = result.replace(pattern, replacement);
  }

  return result;
}

function normalizePunctuation(text = '') {
  return String(text)
    .replace(/[;]+/g, '. ')
    .replace(/\s*—\s*/g, ', ')
    .replace(/:\s+(?=[A-ZÁÉÍÓÚÑ])/g, '. ')
    .replace(/\.{3,}/g, '…')
    .replace(/([!?]){2,}/g, '$1')
    .replace(/\s+([,.!?])/g, '$1')
    .replace(/([,.!?])(?=[A-Za-zÁÉÍÓÚáéíóúÑñ])/g, '$1 ')
    .replace(/\s+/g, ' ')
    .trim();
}

function shortenForSpeech(text = '') {
  let result = String(text).trim();
  if (!result) return '';

  const sentences =
    result.match(/[^.!?…]+(?:[.!?…]+|$)/g)
      ?.map((sentence) => sentence.trim())
      .filter(Boolean) || [];

  if (
    result.length <= MAX_SPOKEN_CHARS &&
    sentences.length <= MAX_SPOKEN_SENTENCES
  ) {
    return result;
  }

  let spoken = '';
  let used = 0;

  for (const sentence of sentences) {
    if (used >= MAX_SPOKEN_SENTENCES) break;

    const candidate = `${spoken} ${sentence}`.trim();

    if (candidate.length > MAX_SPOKEN_CHARS) {
      break;
    }

    spoken = candidate;
    used += 1;
  }

  if (!spoken) {
    spoken = result.slice(0, 300).trim();

    const lastSpace = spoken.lastIndexOf(' ');
    if (lastSpace > 220) {
      spoken = spoken.slice(0, lastSpace);
    }

    spoken += '.';
  }

  return `${spoken} Te dejé el resto en pantalla.`;
}

export function buildSpokenResponse(textResponse = '', options = {}) {
  const mode = options.voiceMode || 'normal';

  if (mode === 'literal') {
    return String(textResponse || '').trim();
  }

  let text = String(textResponse || '').trim();
  if (!text) return '';

  // Respuestas de memoria: no leer registros completos.
  if (
    text.includes('Esto es lo principal que tengo registrado:') ||
    text.includes('Sobre mi memoria tengo registrado lo siguiente:')
  ) {
    return 'Te mostré un resumen de mi memoria en pantalla.';
  }

  // Resultados de búsqueda: resumen oral breve.
  if (
    text.includes('Búsqueda usada:') ||
    text.includes('Busqueda usada:') ||
    (text.includes('Encontré esto') && /\b1\./.test(text))
  ) {
    return 'Encontré varios resultados. Te resumí lo más importante y dejé las fuentes en pantalla.';
  }

  const containedGoogleLink =
    /https?:\/\/(?:docs|drive)\.google\.com\/\S+/i.test(text);

  const urls = text.match(/https?:\/\/[^\s)]+/g) || [];

  // Detectar código antes de eliminarlo.
  const containedCodeBlock = /```[\s\S]*?```/.test(text);

  // Bloques de código no deben ser leídos.
  text = text.replace(/```[\s\S]*?```/g, ' ');
  text = text.replace(/`([^`]+)`/g, '$1');

  // Enlaces de Markdown: conservar solamente el nombre.
  text = text.replace(/!\[[^\]]*]\([^)]*\)/g, ' ');
  text = text.replace(/\[([^\]]+)]\([^)]*\)/g, '$1');

  // Eliminar direcciones completas.
  text = text.replace(/https?:\/\/[^\s)]+/g, ' ');

  // Convertir listas en pausas normales.
  text = text.replace(/^\s*#{1,6}\s*/gm, '');
  text = text.replace(/^\s*[-*+]\s+/gm, '. ');
  text = text.replace(/^\s*\d+[.)]\s+/gm, '. ');
  text = text.replace(/\n+/g, '. ');

  // Limpiar formato visual.
  text = text.replace(/(\*\*|__)(.*?)\1/g, '$2');
  text = text.replace(/(\*|_)(.*?)\1/g, '$2');
  text = text.replace(/~~(.*?)~~/g, '$1');
  text = text.replace(/[>#|]/g, ' ');

  text = stripEmojis(text);
  text = conversationalize(text);
  text = normalizePunctuation(text);

  const additions = [];

  if (containedGoogleLink) {
    additions.push('Te dejé el documento en pantalla.');
  } else if (urls.length === 1) {
    additions.push('Te dejé el enlace en pantalla.');
  } else if (urls.length > 1) {
    additions.push('Te dejé los enlaces en pantalla.');
  }

  if (containedCodeBlock) {
    additions.push('También te dejé el código escrito.');
  }

  if (additions.length > 0) {
    text = `${text} ${additions.join(' ')}`.trim();
  }

  text = normalizePunctuation(text);
  text = shortenForSpeech(text);

  return normalizePunctuation(text);
}

