export function integrationStatus() {
  return {
    semanticScholar: { enabled: true, requiresInternet: true, apiKeyOptional: true },
    n8n: { enabled: Boolean(process.env.N8N_WEBHOOK_URL), requiresInternet: false },
    ollama: { enabled: true, local: true },
    piper: { enabled: false, optional: true },
    stableDiffusion: { enabled: false, optional: true },
  };
}
