export const RISK_LEVELS = Object.freeze({
  reading: 1,
  writing: 3,
  modification: 4,
  communication: 4,
  destructive: 5,
  financial: 5,
  administrative: 5,
});

export const ALWAYS_CONFIRM = new Set(['destructive', 'financial', 'administrative']);

export function authorizationDecision(tool = {}, context = {}) {
  const risk = tool.risk_level || 'reading';
  const requiredLevel = Number(tool.autonomy_level ?? RISK_LEVELS[risk] ?? 5);
  const autonomyLevel = Math.max(0, Math.min(5, Number(context.autonomy_level ?? 0)));
  const confirmationRequired = ALWAYS_CONFIRM.has(risk) || tool.requires_confirmation === true;
  const confirmation = context.confirmation || {};
  const explicitlyConfirmed = confirmation.approved === true
    && confirmation.user_present === true
    && confirmation.tool === tool.action;

  if (autonomyLevel < requiredLevel) {
    return { allowed: false, reason: 'insufficient_autonomy', risk, required_level: requiredLevel, autonomy_level: autonomyLevel, requires_confirmation: confirmationRequired };
  }
  if (confirmationRequired && !explicitlyConfirmed) {
    return { allowed: false, reason: 'explicit_confirmation_required', risk, required_level: requiredLevel, autonomy_level: autonomyLevel, requires_confirmation: true };
  }
  return { allowed: true, reason: 'authorized', risk, required_level: requiredLevel, autonomy_level: autonomyLevel, requires_confirmation: confirmationRequired };
}
