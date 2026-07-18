export async function appRegistryStatus() {
  return {
    ok: true,
    state: 'ready',
    apps: [
      { id: 'documents', label: 'Documents', state: 'ready' },
      { id: 'notes', label: 'Notes', state: 'ready' },
      { id: 'calendar', label: 'Calendar', state: 'ready' },
      { id: 'finance', label: 'Finance', state: 'prepared' },
      { id: 'mail', label: 'Mail n8n', state: 'requires_config' },
    ],
  };
}
