const MODES = {
  text: 'Modo general: cercano, directo y util.',
  code: 'Modo tecnico: diagnostica, da pasos verificables y evita adornos.',
  smart: 'Modo analitico: separa observaciones, riesgos, opciones y siguiente paso.',
  acompanamiento: 'Modo acompanamiento: escucha, ordena y contiene sin diagnosticar.',
  journalist: 'Modo periodista: separa hechos, fuentes, hipotesis, contexto y angulo.',
  study: 'Modo estudio: ensena por capas, con ejemplos breves y chequeo de entendimiento.',
  research: 'Modo investigacion: prioriza fuentes, limites, evidencia y preguntas abiertas.',
  political: 'Modo politica: distingue dato, interpretacion, actor, incentivo y sesgo posible.',
  economy_money: 'Modo economia/dinero: ordena numeros, escenarios y riesgos sin prometer resultados.',
  creative: 'Modo creativo: propone opciones concretas con criterio visual/narrativo.',
  technical: 'Modo operativo: ejecuta o estructura tareas con pasos claros.',
  brief: 'Modo breve: responde compacto, con maxima senal y sin rodeos.',
};

const ALIASES = {
  periodista: 'journalist',
  periodismo: 'journalist',
  investigacion: 'research',
  investigar: 'research',
  estudio: 'study',
  estudiar: 'study',
  politico: 'political',
  politica: 'political',
  economia: 'economy_money',
  finanzas: 'economy_money',
  dinero: 'economy_money',
  creativo: 'creative',
  creatividad: 'creative',
  tecnico: 'technical',
  operacion: 'technical',
  corto: 'brief',
  breve: 'brief',
};

function fold(text) {
  return String(text || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

export function resolvePremiumMode(mode = 'text') {
  const key = fold(mode).replace(/[-\s]+/g, '_');
  return MODES[key] ? key : (ALIASES[key] || 'text');
}

export function premiumModeInstructions(mode = 'text') {
  const key = resolvePremiumMode(mode);
  return MODES[key] || MODES.text;
}

export function detectPremiumMode(text, route = {}) {
  const lowered = fold(text);
  const existing = route?.data?.mode;

  if (/\b(modo periodista|noticia|reportaje|fuentes|titular|lead)\b/.test(lowered)) return 'journalist';
  if (/\b(modo estudio|explicame|ensena|ensename|clase|aprender)\b/.test(lowered)) return 'study';
  if (/\b(investiga|paper|papers|semantic scholar|fuentes academicas|evidencia)\b/.test(lowered)) return 'research';
  if (/\b(politica|gobierno|congreso|eleccion|partido|candidato)\b/.test(lowered)) return 'political';
  if (/\b(economia|finanzas|presupuesto|deuda|ahorro|inversion|mercado)\b/.test(lowered)) return 'economy_money';
  if (/\b(creativo|idea creativa|guion|concepto visual|prompt de imagen)\b/.test(lowered)) return 'creative';
  if (/\b(codigo|programacion|debug|bug|api|servidor|frontend|backend)\b/.test(lowered)) return 'technical';
  if (/\b(responde breve|modo breve|en corto|sin rodeos)\b/.test(lowered)) return 'brief';

  return existing || 'text';
}

export function listPremiumModes() {
  return Object.keys(MODES);
}
