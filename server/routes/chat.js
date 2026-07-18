import { Router } from 'express';
import multer from 'multer';
import os from 'os';
import path from 'path';
import { copyFile, mkdir, unlink } from 'fs/promises';
import { gwRequest, isReady } from '../gateway.js';
import { broadcastChat } from '../sse.js';
import { handleAesterChat } from '../aester/core.js';
import { normalizeConversationContext } from '../aester/memory/memory_context.js';
import { recentConversation } from '../aester/memory.js';
import { safePublicText } from '../aester/security/security_manager.js';
import { classifyConversationIntent } from '../aester/conversation/intent_router.js';
import { isNaturalMemoryOrIdentityQuestion } from '../aester/memory/memory_commands.js';
import { detectSafeActionIntent } from '../aester/actions/canonical_action_intent.js';
import { classifyIntegrationAction } from '../aester/actions/action-registry.js';
import { shouldUseWebSearch } from '../aester/tools/n8n_web_search.js';
import { isGoogleWorkspaceIntentLikely } from '../aester/google-workspace/google-tools.js';
import { buildSpokenResponse } from '../aester/voice/voice-naturalizer.js';
import { detectOrionCommand } from '../aester/orion/orion_bridge.js';
import { confirmationCommand } from '../aester/actions/confirmation_guard.js';

const router = Router();
const fileUpload = multer({ dest: os.tmpdir(), limits: { fileSize: 20 * 1024 * 1024 } });
const MEDIA_INBOUND = path.join(process.cwd(), 'data', 'aester', 'media', 'inbound');

let msgCountToday = 0;
let msgCountDate = new Date().toLocaleDateString('en-CA');

export function getMsgCount() { return msgCountToday; }
export function getMsgCountDate() { return msgCountDate; }

function bumpMsgCount() {
  const today = new Date().toLocaleDateString('en-CA');
  if (today !== msgCountDate) {
    msgCountToday = 0;
    msgCountDate = today;
  }
  msgCountToday++;
}

function runId(prefix = 'aester') {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function extractAesterText(data = {}) {
  for (const key of ['texto', 'text', 'response', 'reply', 'answer', 'message']) {
    const value = data[key];
    if (typeof value === 'string' || typeof value === 'number') {
      const clean = String(value).trim();
      if (clean) return clean;
    }
  }
  return '';
}

function withTextAliases(payload = {}, text = '', options = {}) {
  const responseText = String(text || '').trim();
  const spokenResponse = buildSpokenResponse(responseText, options);
  return {
    ...payload,
    text: responseText,
    texto: responseText,
    response: responseText,
    reply: responseText,
    answer: responseText,
    message: responseText,
    spokenResponse,
  };
}

function broadcastLocalReply(id, result, options = {}) {
  const text = extractAesterText(result);
  const spokenResponse = buildSpokenResponse(text, options);
  broadcastChat({
    runId: id,
    state: 'final',
    context: result.context || options.context || null,
    message: {
      role: 'assistant',
      content: [{ type: 'text', text }],
      model: result.model || 'aester-local',
      provider: result.provider || 'LOCAL',
      usage: result.usage || null,
      spokenResponse,
    },
  });
}

function broadcastLocalToken(id, text, model = 'aester-local', provider = 'OLLAMA', context = null) {
  broadcastChat({
    runId: id,
    state: 'streaming',
    context,
    message: {
      role: 'assistant',
      content: [{ type: 'text', text }],
      model,
      provider,
    },
  });
}

function shouldUseLocalAester(message = '') {
  const text = String(message || '').trim();
  if (!text) return false;
  const folded = text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[Â¿?Â¡!.,;:]+$/g, '')
    .trim();
  if (/^(responde solo con listo|di listo|solo di listo|contesta listo)$/.test(folded)) return true;
  if (confirmationCommand(text)) return true;
  if (detectOrionCommand(text)) return true;
  if (/\b(finance|aester finance|finanzas|gasto|gastos|gaste|gastado|gastar|plata|dinero|presupuesto|registrar gasto|cuanto he gastado|cuanto gaste|cuanto llevo|muestrame mis gastos|revisar mis finanzas|ordenar mi plata|ayuda con mis gastos)\b/.test(folded)) return true;
  if (isGoogleWorkspaceIntentLikely(text)) return true;
  if (classifyIntegrationAction(text)) return true;
  if (detectSafeActionIntent(text)) return true;
  if (isNaturalMemoryOrIdentityQuestion(text)) return true;

  try {
    const intent = classifyConversationIntent(text);
    if (shouldUseWebSearch(text, intent)) return true;
    if ([
      'affection_question',
      'relationship_question',
      'user_meaning_question',
      'identity_question',
      'purpose_question',
      'project_meaning',
      'project_aester',
      'personal_identity',
      'existential_about_aester',
      'emotional_support',
      'technical_programming',
      'memory_command',
      'app_action',
      'file_action',
      'orion_command',
    ].includes(intent.kind)) return true;
    // All chat turns use the same local cognitive router. Registered tools still
    // reach Gateway/n8n from inside that router; generic conversation never
    // bypasses personality, memory policy or traceability.
    return true;
  } catch {
    return true;
  }
}

async function sendLocal(message, prefix = 'aester', options = {}) {
  const id = runId(prefix);
  const eventContext = normalizeConversationContext({
    userId: options.userId,
    sessionId: options.sessionId,
    conversationId: options.conversationId,
  });
  const result = await handleAesterChat(message, {
    model: options.model,
    mode: options.mode,
    brainMode: options.brainMode,
    voiceMode: options.voiceMode,
    source: options.source,
    sessionId: options.sessionId,
    userId: options.userId,
    conversationId: options.conversationId,
    turnId: options.turnId,
    onToken: (text) => broadcastLocalToken(id, text, 'aester-local', 'OLLAMA', eventContext),
  });
  broadcastLocalReply(id, result, { voiceMode: options.voiceMode, context: eventContext });
  return { id, result };
}

function requestConversationContext(req) {
  return normalizeConversationContext({
    userId: req.body.user_id || req.body.userId || 'unverified',
    sessionId: req.body.session_id || req.body.sessionId || req.body.chat_id || req.app.locals.sessionKey || '',
    conversationId: req.body.conversation_id || req.body.conversationId || req.body.session_id || req.body.sessionId || req.body.chat_id || req.app.locals.sessionKey || '',
  });
}

router.post('/chat/upload', fileUpload.array('files', 10), async (req, res) => {
  const message = req.body.message || '';
  const files = req.files || [];
  if (!files.length && !message) return res.status(400).json({ error: 'no files or message' });

  try {
    const conversationContext = requestConversationContext(req);
    await mkdir(MEDIA_INBOUND, { recursive: true });
    const filePaths = [];
    for (const file of files) {
      const ext = path.extname(file.originalname) || '';
      const destName = `aester-${Date.now()}-${Math.random().toString(36).slice(2, 6)}${ext}`;
      const destPath = path.join(MEDIA_INBOUND, destName);
      await copyFile(file.path, destPath);
      await unlink(file.path);
      filePaths.push(destPath);
    }

    const fileList = filePaths.map((file) => `[media attached: ${file}]`).join('\n');
    const fullMessage = [message, fileList].filter(Boolean).join('\n\n');
    bumpMsgCount();

    if (isReady() && !shouldUseLocalAester(fullMessage)) {
      const idempotencyKey = `aester-upload-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const result = await gwRequest('chat.send', {
        message: fullMessage,
        sessionKey: req.app.locals.sessionKey,
        idempotencyKey,
        deliver: false,
      });
      const responseText = extractAesterText(result);
      return res.json(withTextAliases({ ok: true, files: filePaths.map((file) => path.basename(file)), ...result }, responseText, { voiceMode: req.body.voiceMode }));
    }

    const { id, result } = await sendLocal(fullMessage, 'aester-upload', {
      source: req.body.source || 'web',
      sessionId: conversationContext.sessionId,
      userId: conversationContext.userId,
      conversationId: conversationContext.conversationId,
      turnId: req.body.turn_id || req.body.turnId || runId('turn'),
      voiceMode: req.body.voiceMode,
    });
    const responseText = extractAesterText(result);
    return res.json(withTextAliases({
      ok: result.ok !== false,
      runId: id,
      files: filePaths.map((file) => path.basename(file)),
      local: true,
      route: result.route,
      model: result.model,
      provider: result.provider,
      action: result.toolResult?.action || result.route?.data?.action || '',
      request_id: result.toolResult?.request_id || '',
      http_status: result.toolResult?.http_status,
      error_type: result.error_type || '',
      error_category: result.error_category || result.error_type || '',
      context: result.context,
      memory_transaction: result.diagnostics?.memory?.transaction || null,
    }, responseText, { voiceMode: req.body.voiceMode }));
  } catch (err) {
    return res.status(502).json({ error: safePublicText(err.message || 'upload error', 180) });
  }
});

router.post('/chat', async (req, res) => {
  const { message, model, mode, brainMode, voiceMode } = req.body;
  if (!message) return res.status(400).json({ error: 'message required' });

  bumpMsgCount();
  try {
    const conversationContext = requestConversationContext(req);
    if (isReady() && !shouldUseLocalAester(message)) {
      const idempotencyKey = `aester-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const result = await gwRequest('chat.send', {
        message,
        sessionKey: req.app.locals.sessionKey,
        idempotencyKey,
        deliver: false,
      });
      const responseText = extractAesterText(result);
      return res.json(withTextAliases({ ok: true, ...result }, responseText, { voiceMode }));
    }

    const { id, result } = await sendLocal(message, 'aester', {
      model,
      mode,
      brainMode,
      voiceMode,
      source: req.body.source || 'web',
      sessionId: conversationContext.sessionId,
      userId: conversationContext.userId,
      conversationId: conversationContext.conversationId,
      turnId: req.body.turn_id || req.body.turnId || runId('turn'),
    });
    const responseText = extractAesterText(result);
    return res.json(withTextAliases({
      ok: result.ok !== false,
      runId: id,
      local: true,
      route: result.route,
      model: result.model,
      provider: result.provider,
      action: result.toolResult?.action || result.route?.data?.action || '',
      request_id: result.toolResult?.request_id || '',
      http_status: result.toolResult?.http_status,
      brain: result.brain,
      error_type: result.error_type || '',
      error_category: result.error_category || result.error_type || '',
      fallback_used: Boolean(result.fallback_used),
      context: result.context,
      memory_transaction: result.diagnostics?.memory?.transaction || null,
    }, responseText, { voiceMode }));
  } catch (err) {
    return res.status(502).json({ error: safePublicText(err.message || 'chat error', 180) });
  }
});

router.get('/history', async (req, res) => {
  try {
    if (isReady()) {
      const result = await gwRequest('chat.history', {
        sessionKey: req.app.locals.sessionKey,
        limit: parseInt(req.query.limit) || 20,
      });
      return res.json(result);
    }
    return res.json({ messages: await recentConversation(parseInt(req.query.limit) || 20), local: true });
  } catch (err) {
    return res.status(502).json({ error: safePublicText(err.message || 'history error', 180) });
  }
});

router.post('/abort', async (req, res) => {
  try {
    if (!isReady()) return res.json({ ok: true, local: true, aborted: false });
    const result = await gwRequest('chat.abort', {});
    return res.json({ ok: true, ...result });
  } catch (err) {
    return res.status(502).json({ error: safePublicText(err.message || 'abort error', 180) });
  }
});

export default router;
