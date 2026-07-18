import { assessPath } from './path_guard.js';
import { hasSecrets } from './secret_guard.js';
import { confirmationMessage, decisionForLevel, permissionForAction, securityConfig } from './permissions.js';
import { logSecurityEvent } from './security_logger.js';

function dataText(route = {}) {
  return JSON.stringify({ payload: route.payload || '', data: route.data || {} });
}

function pathFromRoute(route = {}) {
  return route?.data?.path || route?.data?.location || route?.data?.prompt || route?.payload || '';
}

export async function guardAction(route = {}, context = {}) {
  const action = String(route?.kind || '').trim();
  const permission = permissionForAction(action);
  const config = securityConfig();
  const confirmed = Boolean(route?.confirmed || route?.data?.confirmed || context.confirmed);
  let decision = decisionForLevel(permission.level, config, confirmed);
  let reason = permission.risk;
  const metadata = {};

  if (hasSecrets(dataText(route))) {
    decision = permission.level === 0 ? 'fallback_safe' : 'ask_confirmation';
    reason = 'secret_detected';
  }

  if (['create_folder', 'create_project_structure', 'save_note_local', 'create_word_document'].includes(action)) {
    const target = action === 'save_note_local' ? 'data/aester/notes' : pathFromRoute(route);
    const pathCheck = assessPath(target || 'data/aester', 'write');
    metadata.path = pathCheck.path;
    metadata.path_reason = pathCheck.reason;
    if (pathCheck.decision === 'deny') {
      decision = 'deny';
      reason = pathCheck.reason;
    } else if (pathCheck.decision === 'ask_confirmation' && !confirmed) {
      decision = 'ask_confirmation';
      reason = pathCheck.reason;
    }
  }

  if (['open_folder', 'extract_document_text', 'list_folder', 'count_files', 'recent_files', 'find_files'].includes(action)) {
    const pathCheck = assessPath(pathFromRoute(route) || process.cwd(), 'read');
    metadata.path = pathCheck.path;
    metadata.path_reason = pathCheck.reason;
    if (pathCheck.decision === 'deny') {
      decision = 'deny';
      reason = pathCheck.reason;
    }
  }

  if (action === 'n8n_action' && config.n8nProtected && !process.env.N8N_WEBHOOK_SECRET) {
    decision = 'deny';
    reason = 'n8n_secret_missing';
  }

  await logSecurityEvent({
    module: context.module || 'action_guard',
    action,
    decision,
    level: permission.level,
    risk: reason,
    summary: decision === 'allow' ? 'Accion permitida' : `Accion revisada: ${reason}`,
    metadata,
  });

  return {
    ok: decision === 'allow',
    decision,
    action,
    level: permission.level,
    risk: reason,
    message: decision === 'ask_confirmation'
      ? confirmationMessage(permission.level, reason)
      : decision === 'deny'
        ? 'Accion bloqueada por la capa de seguridad de Aester.'
        : '',
    metadata,
  };
}

export function guardResponse(guard) {
  return {
    ok: false,
    blocked: guard.decision === 'deny',
    requires_confirmation: guard.decision === 'ask_confirmation',
    state: guard.decision === 'ask_confirmation' ? 'confirming' : 'error',
    message: guard.message || 'Accion protegida por seguridad.',
    security: {
      decision: guard.decision,
      level: guard.level,
      risk: guard.risk,
      action: guard.action,
    },
  };
}
