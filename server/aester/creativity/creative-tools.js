import { safeText } from '../safety.js';

export function buildCreativeBrief(prompt) {
  const topic = safeText(prompt, 500)
    .replace(/\b(idea creativa|concepto visual|prompt de imagen|guion|campana|crea|crear|genera|generar|para|sobre|de|del|la|el)\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim() || 'concepto creativo';

  return {
    ok: true,
    topic,
    concepts: [
      `Version cinematica: ${topic}, con foco en atmosfera, contraste y gesto humano.`,
      `Version editorial: ${topic}, clara, sobria y con una idea visual dominante.`,
      `Version experimental: ${topic}, mezcla de textura, ritmo y composicion inesperada.`,
    ],
    promptTemplate: `Tema: ${topic}. Estilo: preciso, visual, con sujeto claro. Incluir encuadre, luz, textura, color, accion y restricciones.`,
  };
}
