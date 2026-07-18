function compact(text = '') {
  return String(text || '').normalize('NFKC').replace(/\s+/g, ' ').trim();
}

const SIMPLE_WAKE_PREFIX = /^\s*(?:(?:hola|oye)\s+(?:a\s+)?)?(?:aester|ester|esther|aster)\b[\s,.:;!?-]*/i;
const GLUED_WAKE_PREFIX = /^\s*(?:(?:hola|oye)\s+(?:a\s+)?)?(?:aester|ester|esther|aster|estel)(abre|able|apaga|dime|pon|reproduce|busca|sube|baja|muestra|crea|guarda|silencio|retirate)\b/i;

export function normalizeAesterInput(message = '') {
  const original = compact(message);
  if (!original) {
    return { text: '', original, changed: false, wakeword_removed: false, reason: 'empty' };
  }

  const simple = original.match(SIMPLE_WAKE_PREFIX);
  if (simple) {
    const remainder = compact(original.slice(simple[0].length));
    if (remainder) {
      return {
        text: remainder,
        original,
        changed: remainder !== original,
        wakeword_removed: true,
        reason: 'wake_prefix',
      };
    }
    return { text: original, original, changed: false, wakeword_removed: false, reason: 'wake_only' };
  }

  const glued = original.match(GLUED_WAKE_PREFIX);
  if (glued) {
    const verb = glued[1].toLowerCase() === 'able' ? 'abre' : glued[1].toLowerCase();
    const remainder = compact(original.slice(glued[0].length)).replace(/^[,.:;!?-]+\s*/, '');
    return {
      text: compact(`${verb} ${remainder}`),
      original,
      changed: true,
      wakeword_removed: true,
      reason: 'glued_wake_prefix',
    };
  }

  return { text: original, original, changed: false, wakeword_removed: false, reason: 'unchanged' };
}
