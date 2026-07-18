import { Router } from 'express';
import { loadAllMemory, loadMemory, memoryTimeline, searchMemory as searchLegacyMemory } from '../aester/memory.js';
import { search_memory } from '../aester/memory/premium-memory.js';
import {
  addMemory,
  deactivateMemory,
  exportMemory,
  getMemoryStatus,
  listSessionEntities,
  listMemory as listStructuredMemory,
  searchMemory as searchStructuredMemory,
  updateMemory as updateStructuredMemory,
} from '../aester/memory/memory_store.js';
import { redactSensitiveMemory } from '../aester/security/security_manager.js';
import { searchEpisodicMemory } from '../aester/memory/episodic_memory.js';
import { getActiveVerifiedIdentity, identityPublicPayload, resolveVerifiedIdentity } from '../aester/identity/identity_resolver.js';
import { normalizeConversationContext, persistentMemoryContext } from '../aester/memory/memory_context.js';

const router = Router();

function requestMemoryContext(req) {
  return normalizeConversationContext({
    userId: req.query?.user_id || req.body?.user_id || req.query?.userId || req.body?.userId || 'unverified',
    sessionId: req.query?.session_id || req.body?.session_id || req.query?.sessionId || req.body?.sessionId || '',
    conversationId: req.query?.conversation_id || req.body?.conversation_id || req.query?.conversationId || req.body?.conversationId || '',
  });
}

function scopedTimeline(items = [], limit = 7, offset = 0) {
  const grouped = new Map();
  for (const item of items) {
    const timestamp = item.updated_at || item.created_at || new Date().toISOString();
    const day = new Date(timestamp).toISOString().slice(0, 10);
    if (!grouped.has(day)) grouped.set(day, []);
    grouped.get(day).push(`${item.type}: ${item.summary || item.content || item.title || item.id}`.slice(0, 180));
  }
  const rows = [...grouped.entries()].sort((a, b) => b[0].localeCompare(a[0]));
  const today = new Date().toISOString().slice(0, 10);
  const days = rows.slice(offset, offset + limit).map(([date, topics]) => ({
    date,
    displayDate: date.slice(5),
    label: date === today ? 'TODAY' : '',
    topics: [...new Set(topics)].slice(0, 10),
  }));
  return { days, totalFiles: 1, lastUpdate: days[0]?.label || days[0]?.date || null, hasMore: offset + limit < rows.length };
}

router.get('/memory/identity', (_req, res) => {
  const identity = identityPublicPayload(getActiveVerifiedIdentity());
  res.json({ ok: identity.verified, identity });
});

router.get('/memory/status', async (_req, res) => {
  try {
    res.json(await getMemoryStatus());
  } catch (err) {
    res.status(500).json({ ok: false, error: 'failed to read memory status' });
  }
});

router.get('/memory/profile', async (req, res) => {
  try {
    const identity = resolveVerifiedIdentity(requestMemoryContext(req).userId);
    if (!identity.verified) return res.status(403).json({ ok: false, error: 'verified user_id required' });
    res.json(redactMemoryObject(await loadMemory('profile')));
  } catch (err) {
    res.status(500).json({ error: 'failed to read memory profile' });
  }
});

router.get('/memory', async (req, res) => {
  try {
    const limit = parseInt(req.query.limit) || 7;
    const offset = parseInt(req.query.offset) || 0;
    const context = persistentMemoryContext(requestMemoryContext(req));
    const items = await listStructuredMemory({ ...context, limit: 500, includeInactive: false });
    res.json({ ...scopedTimeline(items, limit, offset), context });
  } catch (err) {
    console.error('[MEMORY] error:', err);
    res.status(500).json({ error: 'failed to read memory' });
  }
});

router.get('/memory/raw', async (req, res) => {
  try {
    if (process.env.AESTER_ALLOW_RAW_MEMORY !== 'true') {
      return res.status(403).json({
        error: 'raw memory disabled by security layer',
        message: 'Usa /api/memory o /api/memory/search para una vista segura y redactada.',
      });
    }
    const context = persistentMemoryContext(requestMemoryContext(req));
    res.json(await exportMemory(context));
  } catch (err) {
    res.status(500).json({ error: 'failed to read raw memory' });
  }
});

router.get('/memory/search', async (req, res) => {
  try {
    const limit = parseInt(req.query.limit) || 8;
    const q = req.query.q || '';
    const context = persistentMemoryContext(requestMemoryContext(req));
    res.json({
      items: await searchStructuredMemory(q, { ...context, limit }),
      episodicItems: [],
      legacyItems: [],
      premiumItems: [],
      context,
      note: 'Legacy and semantic stores remain excluded until they support exact namespace filtering.',
    });
  } catch (err) {
    res.status(500).json({ error: 'failed to search memory' });
  }
});

router.get('/memory/list', async (req, res) => {
  try {
    const context = persistentMemoryContext(requestMemoryContext(req));
    res.json({
      ok: true,
      items: await listStructuredMemory({
        ...context,
        limit: parseInt(req.query.limit) || 100,
        includeInactive: String(req.query.includeInactive || '').toLowerCase() === 'true',
      }),
      context,
    });
  } catch (err) {
    res.status(500).json({ ok: false, error: 'failed to list memory' });
  }
});

router.get('/memory/session', (req, res) => {
  const context = requestMemoryContext(req);
  const items = listSessionEntities(context).map(redactMemoryObject);
  res.json({
    ok: true,
    diagnostics: true,
    store: 'in_process_session_entities',
    namespace: context.namespace,
    session_id: context.sessionId,
    user_id: context.userId,
    conversation_id: context.conversationId,
    count: items.length,
    items,
  });
});

router.post('/memory/add', async (req, res) => {
  try {
    const context = persistentMemoryContext(requestMemoryContext(req));
    const content = req.body?.content || req.body?.text || '';
    if (!content) return res.status(400).json({ ok: false, error: 'content required' });
    const result = await addMemory({
      ...context,
      scope: 'persistent',
      type: req.body.type,
      content,
      summary: req.body.summary,
      source: req.body.source || 'user',
      confidence: req.body.confidence,
      importance: req.body.importance,
      expires_at: req.body.expires_at,
      valid_from: req.body.valid_from,
      valid_until: req.body.valid_until,
      semantic_key: req.body.semantic_key,
      last_confirmed_at: req.body.last_confirmed_at,
      tags: req.body.tags,
      sensitive: req.body.sensitive,
      confirmed: req.body.confirmed,
    });
    return res.status(result.ok ? 200 : (result.requires_confirmation ? 409 : 400)).json(result);
  } catch (err) {
    return res.status(500).json({ ok: false, error: 'failed to add memory' });
  }
});

router.post('/memory/update', async (req, res) => {
  try {
    const context = persistentMemoryContext(requestMemoryContext(req));
    const id = req.body?.id;
    if (!id) return res.status(400).json({ ok: false, error: 'id required' });
    const result = await updateStructuredMemory(id, { ...(req.body.updates || req.body), ...context }, context);
    return res.status(result.ok ? 200 : 404).json(result);
  } catch (err) {
    return res.status(500).json({ ok: false, error: 'failed to update memory' });
  }
});

router.post('/memory/forget', async (req, res) => {
  try {
    const context = persistentMemoryContext(requestMemoryContext(req));
    const target = req.body?.id || req.body?.query || req.body?.content || '';
    if (!target) return res.status(400).json({ ok: false, error: 'id or query required' });
    const result = await deactivateMemory(req.body?.id ? { id: req.body.id } : { query: target, limit: req.body.limit || 5 }, 'api_forget', context);
    return res.status(result.ok ? 200 : 404).json(result);
  } catch (err) {
    return res.status(500).json({ ok: false, error: 'failed to forget memory' });
  }
});

router.get('/memory/export', async (req, res) => {
  try {
    res.json(await exportMemory(persistentMemoryContext(requestMemoryContext(req))));
  } catch (err) {
    res.status(500).json({ ok: false, error: 'failed to export memory' });
  }
});

function redactMemoryObject(value) {
  if (typeof value === 'string') return redactSensitiveMemory(value);
  if (Array.isArray(value)) return value.map(redactMemoryObject);
  if (value && typeof value === 'object') {
    const out = {};
    for (const [key, item] of Object.entries(value)) out[key] = redactMemoryObject(item);
    return out;
  }
  return value;
}

export default router;
