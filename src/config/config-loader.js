let _config = null;

async function fetchWithTimeout(url, timeoutMs = 1200) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

function fallbackConfig(agent = {}) {
  const skills = Array.isArray(agent.skills) ? agent.skills.map((skill) => skill.name).filter(Boolean) : [];
  return {
    name: agent.title || 'Aester',
    agent: {
      name: agent.name || 'Aester',
      emoji: agent.emoji || 'A',
      skills,
    },
    theme: {},
  };
}

export async function loadConfig() {
  if (_config) return _config;

  try {
    const res = await fetchWithTimeout('/api/config');
    if (res.ok) {
      _config = await res.json();
      return _config;
    }
  } catch {}

  try {
    const { default: agent } = await import('./agent.json', { with: { type: 'json' } });
    _config = fallbackConfig(agent);
  } catch {
    _config = fallbackConfig();
  }

  return _config;
}

export function getConfig() {
  return _config;
}
