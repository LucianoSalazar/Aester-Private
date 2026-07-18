import { appendFile, mkdir } from 'fs/promises';
import path from 'path';
import { createHash, randomUUID } from 'crypto';

const TRACE_FILE = path.join(process.cwd(), 'data', 'aester', 'logs', 'cognitive_trace.jsonl');

function hash(value = '') {
  return createHash('sha256').update(String(value || ''), 'utf8').digest('hex');
}

function allowTestContent(message = '', options = {}) {
  return /^cognitive-(?:baseline|golden|test)/i.test(String(options.userId || options.user_id || ''))
    && /\bReportaje Faro\b/i.test(String(message || ''));
}

function safeTurnText(message = '', options = {}) {
  const clean = String(message || '').replace(/\s+/g, ' ').trim();
  return allowTestContent(clean, options) ? clean.slice(0, 600) : `[redacted:${hash(clean).slice(0, 16)}]`;
}

export function createCognitiveTrace(message = '', options = {}) {
  const userText = safeTurnText(message, options);
  return {
    turn_id: String(options.turnId || options.turn_id || randomUUID()),
    source: String(options.source || 'web'),
    user_text: userText,
    normalized_text: userText,
    pending_action_detected: false,
    memory_intent: null,
    conversation_intent: null,
    tool_candidate: null,
    journalism_template_candidate: false,
    web_search_candidate: false,
    route_selected: '',
    route_confidence: 0,
    route_reason: '',
    model_selected: '',
    memory_queries: [],
    memory_results_count: 0,
    memory_conflicts_detected: 0,
    tool_selected: null,
    tool_result_status: null,
    fallback_used: null,
    response_type: '',
    duration_ms: 0,
    errors: [],
    _started_at: Date.now(),
  };
}

export function applyCognitiveDecisionToTrace(trace = {}, decision = {}) {
  Object.assign(trace, {
    memory_intent: decision.memory_intent || null,
    conversation_intent: decision.conversation_intent || null,
    tool_candidate: decision.tool_candidate || null,
    journalism_template_candidate: Boolean(decision.journalism_template_candidate),
    web_search_candidate: Boolean(decision.web_search_candidate),
    route_selected: decision.route_selected || '',
    route_confidence: Number(decision.route_confidence || 0),
    route_reason: decision.route_reason || '',
  });
  return trace;
}

function traceResult(trace = {}, result = {}, error = null) {
  const memory = result?.diagnostics?.memory || {};
  const route = result?.route || {};
  const errorCode = result?.error_type || error?.code || error?.name || '';
  return {
    ...trace,
    pending_action_detected: Boolean(trace.pending_action_detected || route.kind === 'pending_action'),
    route_selected: trace.route_selected || route.kind || '',
    route_confidence: trace.route_confidence || Number(route.confidence || 0),
    model_selected: result?.model || '',
    memory_queries: allowTestContent(trace.user_text, { userId: 'cognitive-test' }) && trace.memory_intent ? [trace.user_text] : [],
    memory_results_count: Number(memory.records_found ?? memory.results_count ?? memory.attributes_found ?? 0),
    memory_conflicts_detected: Number(memory.conflicts_detected || 0),
    tool_selected: result?.toolResult?.action || route?.data?.action || trace.tool_candidate || null,
    tool_result_status: result?.toolResult ? (result.toolResult.ok === false ? 'failed' : 'success') : null,
    fallback_used: result?.fallback_used || null,
    response_type: route.kind || (result?.ok === false ? 'error' : 'conversation'),
    duration_ms: Math.max(0, Date.now() - Number(trace._started_at || Date.now())),
    errors: errorCode ? [String(errorCode).slice(0, 80)] : [],
  };
}

export async function finishCognitiveTrace(trace = {}, result = {}, error = null) {
  const output = traceResult(trace, result, error);
  delete output._started_at;
  await mkdir(path.dirname(TRACE_FILE), { recursive: true });
  await appendFile(TRACE_FILE, `${JSON.stringify(output)}\n`, 'utf8');
  return output;
}

export function cognitiveTracePath() {
  return TRACE_FILE;
}
