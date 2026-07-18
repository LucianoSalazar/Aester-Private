import { routeMessage as routeStableMessage } from '../router.js';
import { detectPremiumMode } from '../personality/premium-personality.js';
import { classifyIntegrationAction } from '../actions/action-registry.js';
import { classifyExecutiveIntent } from '../executive/intent_router.js';

function fold(text) {
  return String(text || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function cleanQuery(text) {
  return String(text || '')
    .replace(/\b(semantic scholar|google scholar|scholar|pubmed|paper|papers|articulo cientifico|articulos cientificos)\b/gi, ' ')
    .replace(/\b(busca|buscar|buscame|investiga|encuentra|fuentes|papers sobre|sobre|en|de|del|la|el|los|las)\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function premiumIntent(text, baseRoute) {
  const lowered = fold(text);
  const baseKind = baseRoute?.kind || 'chat';

  if (/^(si,? envialo|envialo|mandalo ahora|confirma envio|manda ese correo|si,? manda el correo|manda el correo)$/.test(lowered)) {
    return {
      kind: 'google_workspace',
      confidence: 0.92,
      data: { prompt: text, route: 'GMAIL', mode: 'journalist' },
      signals: ['google-workspace', 'gmail-confirmation'],
    };
  }

  if (/\b(google drive|drive|knowledge center|centro de conocimiento|memoria de drive|guarda esto|google docs|docs|gmail|correo|email|mail|borrador|calendario|calendar|agenda|agendar|evento|reunion|recordatorio|deadline|bloque de estudio|documento en drive|guarda en docs|fuentes y crea|pauta y un correo|redacta nota para rdn)\b/.test(lowered)
    && !/\b(busca noticias|noticias de chile hoy|busca en internet|web search)\b/.test(lowered)) {
    let googleRoute = 'journalism';
    if (/\b(drive|google drive|knowledge center|centro de conocimiento|memoria de drive|guarda esto|documento en drive|archivo|archivos|pdf|carpeta|fuente|fuentes)\b/.test(lowered)) googleRoute = 'GOOGLE_DRIVE';
    if (/\b(google docs|docs|crea un documento|crea un google docs|guarda en docs|noticia|reportaje|pauta|minuta|borrador periodistico)\b/.test(lowered)) googleRoute = 'GOOGLE_DOCS';
    if (/\b(gmail|correo|email|mail|borrador|envia un correo|manda un correo|responder correo)\b/.test(lowered)) googleRoute = 'GMAIL';
    if (/\b(calendario|calendar|agenda|agendar|evento|reunion|recordatorio|recuerdame|deadline|plan semanal|bloque de estudio|organiza.*semana|organizame)\b/.test(lowered)) googleRoute = 'GOOGLE_CALENDAR';
    if (/\b(busca fuentes y crea|busca en drive y crea|prepara una pauta y un correo|redacta nota para rdn|convierte esto en noticia)\b/.test(lowered)) googleRoute = 'JOURNALISM_WORKFLOW';
    return {
      kind: 'google_workspace',
      confidence: 0.9,
      data: { prompt: text, route: googleRoute, mode: 'journalist' },
      signals: ['google-workspace'],
    };
  }

  if (/\b(semantic scholar|pubmed|paper|papers|articulo cientifico|articulos cientificos|citas academicas|literatura cientifica)\b/.test(lowered)
    && /\b(busca|buscar|buscame|investiga|encuentra|fuentes|papers|articulos)\b/.test(lowered)) {
    return {
      kind: 'semantic_scholar_search',
      confidence: 0.91,
      data: { query: cleanQuery(text) || text, mode: 'research' },
      signals: ['academic-search'],
    };
  }

  if (/\b(crea|crear|genera|generar|redacta|redactar|exporta|exportar)\b/.test(lowered)
    && /\b(word|docx|documento)\b/.test(lowered)) {
    return {
      kind: 'create_word_document',
      confidence: 0.9,
      data: { prompt: text, mode: 'technical' },
      signals: ['document-generation'],
    };
  }

  if (/\b(lee|leer|extrae|extraer|resume|resumir|analiza|analizar)\b/.test(lowered)
    && /\b(pdf|docx|documento|archivo)\b/.test(lowered)) {
    return {
      kind: 'extract_document_text',
      confidence: 0.84,
      data: { prompt: text, mode: 'research' },
      signals: ['document-reading'],
    };
  }

  const explicitJournalismArtifact = /\b(pauta periodistica|propuesta de reportaje|estructura (?:de|para) (?:una )?(?:nota|noticia|reportaje)|titulares?(?: posibles)?|enfoque periodistico|planificacion editorial|borrador periodistico|preguntas para (?:una )?entrevista)\b/.test(lowered);
  const explicitJournalismCreation = /\b(hazme|haz|crea|crear|redacta|redactar|escribe|escribir|prepara|preparar|genera|generar|arma|armar|dame|propone|propon)\b/.test(lowered)
    && /\b(noticia|reportaje|cronica|nota periodistica|articulo periodistico)\b/.test(lowered);
  if (explicitJournalismArtifact || explicitJournalismCreation) {
    return {
      kind: 'journalism_brief',
      confidence: 0.83,
      data: { prompt: text, mode: 'journalist' },
      signals: ['journalism'],
    };
  }

  if (/\b(finance|aester finance|finanzas|presupuesto|deuda|deudas|ahorro|gasto|gastos|gaste|gastado|gastar|ingreso|ingresos|plata|dinero|inversion|registrar gasto|cuanto he gastado|cuanto gaste|cuanto llevo|muestrame mis gastos|revisar mis finanzas|ordenar mi plata|ayuda con mis gastos)\b/.test(lowered)) {
    return {
      kind: 'finance_personal',
      confidence: 0.82,
      data: { prompt: text, mode: 'economy_money' },
      signals: ['finance'],
    };
  }

  if (/\b(idea creativa|concepto visual|prompt de imagen|guion|campana|storytelling|creatividad)\b/.test(lowered)) {
    return {
      kind: 'creative_brief',
      confidence: 0.8,
      data: { prompt: text, mode: 'creative' },
      signals: ['creative'],
    };
  }

  if (/\b(memoria premium|recuerdo premium)\b/.test(lowered) && /\b(busca|buscar|muestra|mostrar)\b/.test(lowered)) {
    return {
      kind: 'premium_memory_search',
      confidence: 0.86,
      data: { query: text, mode: 'text' },
      signals: ['premium-memory'],
    };
  }

  if (baseKind === 'chat') {
    const mode = detectPremiumMode(text, baseRoute);
    if (mode && mode !== (baseRoute?.data?.mode || 'text')) {
      return {
        kind: 'chat',
        confidence: baseRoute?.confidence || 0.9,
        data: { ...(baseRoute?.data || {}), mode },
        signals: ['premium-mode'],
      };
    }
  }

  return null;
}

function routePremiumMessage(text) {
  const integration = classifyIntegrationAction(text);
  if (integration) {
    console.info(JSON.stringify({
      event: 'ROUTER_DECISION',
      request_id: integration.data?.request_id || '',
      intent: 'tool',
      provider: 'n8n',
      action: integration.data?.action || '',
    }));
    return {
      ...integration,
      premium: {
        active: true,
        classified_by: 'aester-integration-registry',
        base_kind: 'specialized_tool',
        mode: 'tool',
        signals: integration.signals || [],
      },
    };
  }
  const baseRoute = routeStableMessage(text);
  const premium = premiumIntent(text, baseRoute);

  if (!premium) {
    const mode = detectPremiumMode(text, baseRoute) || baseRoute?.data?.mode || 'text';
    return {
      ...baseRoute,
      data: { ...(baseRoute?.data || {}), mode },
      premium: {
        active: true,
        classified_by: 'aester-3-router',
        base_kind: baseRoute?.kind || 'chat',
        mode,
        signals: [],
      },
    };
  }

  const shouldOverride = baseRoute.kind === 'chat'
    || premium.kind === 'google_workspace'
    || premium.kind === 'semantic_scholar_search'
    || premium.kind === 'premium_memory_search';

  const route = shouldOverride
    ? {
        ...baseRoute,
        kind: premium.kind,
        confidence: Math.max(baseRoute.confidence || 0, premium.confidence || 0),
        data: { ...(baseRoute.data || {}), ...(premium.data || {}) },
      }
    : {
        ...baseRoute,
        data: { ...(baseRoute.data || {}), mode: premium.data?.mode || baseRoute.data?.mode || 'text' },
      };

  return {
    ...route,
    premium: {
      active: true,
      classified_by: 'aester-3-router',
      base_kind: baseRoute.kind,
      suggested_kind: premium.kind,
      mode: route.data?.mode || 'text',
      signals: premium.signals || [],
    },
  };
}

export function routeMessage(text) {
  const route = routePremiumMessage(text);
  return {
    ...route,
    executive_intent: classifyExecutiveIntent(text),
  };
}
