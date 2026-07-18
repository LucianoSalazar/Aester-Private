import { buildPersonalityContext } from '../personality/aester-personality.js';
import { detectRiskLevel, retrieveRelevantContext } from './context-retriever.js';

function compactMemory(item = {}) {
  return {
    id: item.id,
    type: item.type,
    title: item.title,
    content: item.content,
    project: item.project,
    priority: item.priority,
    source: item.source,
    confidence: item.confidence,
  };
}

function compactProject(item = {}) {
  return {
    id: item.id,
    name: item.name,
    status: item.status,
    summary: item.summary,
    lastUpdated: item.lastUpdated,
    confidence: item.confidence,
  };
}

function compactTool(item = {}) {
  return {
    id: item.id,
    name: item.name,
    status: item.status,
    summary: item.summary,
    lastUpdated: item.lastUpdated,
    confidence: item.confidence,
  };
}

export async function buildPromptContext(input = {}, options = {}) {
  const message = String(input.message || '');
  const retrieved = await retrieveRelevantContext(input, options);
  const riskLevel = detectRiskLevel(message, retrieved.safetyRules);
  const shouldAskClarification = shouldAskForClarification(message, retrieved.detectedIntent, riskLevel);

  return {
    userId: retrieved.userId,
    message,
    detectedIntent: retrieved.detectedIntent,
    relatedProject: retrieved.relatedProject,
    relatedTool: retrieved.relatedTool,
    personalityContext: buildPersonalityContext({
      message,
      intent: retrieved.detectedIntent,
      mode: retrieved.personalityMode,
    }),
    relevantMemories: (retrieved.relevantMemories || []).map(compactMemory),
    projectState: (retrieved.projectState || []).map(compactProject),
    toolState: (retrieved.toolState || []).map(compactTool),
    safetyRules: (retrieved.safetyRules || []).map(compactMemory),
    memorySuggestions: retrieved.memorySuggestions || [],
    shouldAskClarification,
    riskLevel,
    retrievalNotes: retrieved.retrievalNotes || [],
  };
}

function shouldAskForClarification(message = '', intent = '', riskLevel = 'low') {
  const text = String(message || '').toLowerCase();
  if (riskLevel === 'critical') return true;
  if (intent === 'gmail_request' && /\b(manda|envia|enviar|correo|email)\b/.test(text)) {
    return !/\b[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}\b/i.test(message);
  }
  if (intent === 'calendar_request' && /\b(crea|crear|agenda|evento)\b/.test(text)) {
    return !/\b(hoy|manana|lunes|martes|miercoles|jueves|viernes|sabado|domingo|\d{1,2}:\d{2}|\d{1,2}\/\d{1,2})\b/i.test(message);
  }
  return false;
}
