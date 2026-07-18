import { guardAction, guardResponse } from './action_guard.js';
import { inspectPrompt } from './prompt_guard.js';
import { detectSecrets, hasSecrets, redactSecrets, safePublicText } from './secret_guard.js';
import { assessPath, isProtectedPath, isSafeWritePath, SAFE_WRITE_DIRS } from './path_guard.js';
import { readLastSecurityEvent, securityCounters, SECURITY_LOG, logSecurityEvent } from './security_logger.js';
import { securityConfig } from './permissions.js';

export {
  assessPath,
  detectSecrets,
  guardAction,
  guardResponse,
  hasSecrets,
  inspectPrompt,
  isProtectedPath,
  isSafeWritePath,
  logSecurityEvent,
  redactSecrets,
  safePublicText,
};

export function sanitizeMemoryText(text = '', maxLength = 2400) {
  return safePublicText(text, maxLength);
}

export function canSaveMemory(text = '') {
  const clean = String(text || '');
  if (!clean.trim()) return { ok: false, decision: 'deny', reason: 'empty_memory' };
  if (hasSecrets(clean)) return { ok: false, decision: 'deny', reason: 'secret_detected' };
  if (/\b(salud|diagnostico|diagnóstico|medico|médico|religion|religión|politica|política|sexual|rut|dni|pasaporte)\b/i.test(clean)) {
    return { ok: false, decision: 'ask_confirmation', reason: 'sensitive_memory' };
  }
  return { ok: true, decision: 'allow', reason: 'memory_allowed' };
}

export function requireMemoryConsent(text = '') {
  const result = canSaveMemory(text);
  return result.decision === 'ask_confirmation';
}

export function redactSensitiveMemory(text = '') {
  return sanitizeMemoryText(text, 2400);
}

export async function securityStatus() {
  const config = securityConfig();
  const lastSecurityEvent = await readLastSecurityEvent();
  const counters = await securityCounters();
  return {
    securityLayer: config.enabled,
    recoveryMode: config.recoveryMode,
    sensitiveActionsEnabled: config.sensitiveActionsEnabled,
    n8nProtected: config.n8nProtected,
    pathGuardEnabled: config.pathGuardEnabled,
    secretGuardEnabled: config.secretGuardEnabled,
    promptGuardEnabled: config.promptGuardEnabled,
    rateLimiterEnabled: config.rateLimiterEnabled,
    safeWriteDirs: SAFE_WRITE_DIRS,
    lastSecurityEvent,
    blockedActionsCount: counters.blockedActionsCount,
    logFile: SECURITY_LOG,
  };
}

export async function securityDenyResult(message, metadata = {}) {
  await logSecurityEvent({
    module: metadata.module || 'security_manager',
    action: metadata.action || 'chat',
    decision: 'deny',
    level: metadata.level ?? 4,
    risk: metadata.risk || 'blocked',
    summary: message,
  });
  return {
    ok: false,
    text: message,
    model: 'aester-security-layer',
    provider: 'LOCAL',
    fallback_used: true,
    diagnostics: { security: metadata },
  };
}
