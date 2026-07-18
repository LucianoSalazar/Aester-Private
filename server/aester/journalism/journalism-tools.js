import { safeText } from '../safety.js';

export function buildJournalismBrief(prompt) {
  const topic = safeText(prompt, 320)
    .replace(/\b(noticia|reportaje|cronica|articulo periodistico|titular|bajada|lead|redacta|crear|crea|una|un|sobre|de|del|la|el)\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim() || 'tema por definir';

  return {
    ok: true,
    topic,
    headlineIdeas: [
      `${topic}: claves para entender el caso`,
      `Que se sabe y que falta confirmar sobre ${topic}`,
      `${topic}: actores, datos y preguntas abiertas`,
    ],
    structure: [
      'Lead con hecho verificable, fecha y actor principal.',
      'Contexto breve: por que importa ahora.',
      'Datos confirmados separados de versiones o hipotesis.',
      'Voces/fuentes necesarias: oficial, experta, afectada y documental.',
      'Cierre con proximo hito o pregunta pendiente.',
    ],
    checks: [
      'Confirmar fechas, nombres y cargos.',
      'Guardar enlaces o documentos usados como fuente.',
      'No presentar opinion como hecho.',
    ],
  };
}
