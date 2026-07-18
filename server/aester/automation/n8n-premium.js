export function n8nPremiumStatus() {
  return {
    enabled: Boolean(process.env.N8N_WEBHOOK_URL),
    webhookConfigured: Boolean(process.env.N8N_WEBHOOK_URL),
    safety: 'allowlisted-actions-only',
    mode: 'optional',
  };
}
