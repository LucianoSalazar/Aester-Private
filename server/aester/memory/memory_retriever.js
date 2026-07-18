import { loadMemory } from '../memory.js';
import { listSessionEntities, searchMemory as searchStructuredMemory } from './memory_store.js';
import { redactSensitiveMemory } from '../security/security_manager.js';
import { normalizeConversationContext, persistentMemoryContext } from './memory_context.js';

function trimText(text = '', maxChars = 260) {
  const clean = redactSensitiveMemory(String(text || '').replace(/\s+/g, ' ').trim());
  return clean.length > maxChars ? `${clean.slice(0, maxChars - 1).trim()}...` : clean;
}

function uniqueRows(rows = []) {
  const seen = new Set();
  return rows.filter((row) => {
    const key = `${row.type || row.category}:${trimText(row.summary || row.text || row.content || '', 160).toLowerCase()}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function isOperationalNoise(row = {}) {
  const text = `${row.type || ''} ${row.summary || row.text || row.content || ''}`
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
  return /\b(n8n|tavily|web search|conexion con n8n|no respondio|ollama no esta activo|motor local esta lento|local-only|local_only|fallback)\b/.test(text);
}

export async function retrieveRelevantMemories(message = '', options = {}) {
  const started = Date.now();
  const limit = Math.max(3, Math.min(Number(options.limit || 5), 7));
  try {
    const conversationContext = normalizeConversationContext(options);
    const persistentContext = persistentMemoryContext(options);
    const [profile, structured] = await Promise.all([
      loadMemory('profile').catch(() => ({})),
      searchStructuredMemory(message, { ...persistentContext, limit, includeSensitive: false }).catch(() => []),
    ]);
    const temporary = listSessionEntities(conversationContext);

    const rows = [
      ...structured.map((item) => ({
        id: item.id,
        type: item.type,
        summary: item.summary || item.content,
        source: item.source,
        score: item.score || 0,
      })),
      ...temporary.map((item) => ({
        id: item.id,
        type: item.type || 'working',
        summary: item.summary || `${item.title || item.entity_id}: ${Object.entries(item.attributes || {}).map(([key, value]) => `${key}=${value}`).join(', ')}`,
        source: 'session_memory',
        score: 4,
      })),
    ];

    if (profile?.user_id === conversationContext.userId && profile?.known_context?.length) {
      rows.push({
        id: 'profile-known-context',
        type: 'user_profile',
        summary: profile.known_context.slice(0, 4).join(' | '),
        source: 'profile',
        score: 3,
      });
    }

    const memories = uniqueRows(rows)
      .filter((row) => trimText(row.summary || row.text || row.content, 260))
      .filter((row) => !isOperationalNoise(row))
      .sort((a, b) => Number(b.score || 0) - Number(a.score || 0))
      .slice(0, limit)
      .map((row) => ({
        ...row,
        summary: trimText(row.summary || row.text || row.content, 280),
      }));

    return {
      ok: true,
      memories,
      elapsed_ms: Date.now() - started,
    };
  } catch (err) {
    return {
      ok: false,
      memories: [],
      elapsed_ms: Date.now() - started,
      error: err.message,
    };
  }
}

export function buildRetrievedMemoryBlock(memories = [], maxChars = 1200) {
  const lines = uniqueRows(memories)
    .slice(0, 7)
    .map((memory) => `- ${memory.type || 'memoria'}: ${trimText(memory.summary || memory.content || '', 260)}`);
  const block = lines.length ? ['Memorias relevantes:', ...lines].join('\n') : 'Memorias relevantes: sin recuerdos especificos para esta pregunta.';
  return block.length > maxChars ? `${block.slice(0, maxChars - 1).trim()}...` : block;
}
