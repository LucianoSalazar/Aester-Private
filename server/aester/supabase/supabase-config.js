const TRUE_VALUES = new Set(['1', 'true', 'yes', 'on']);

function envFlag(name, fallback = false) {
  const value = process.env[name];
  if (value == null || value === '') return fallback;
  return TRUE_VALUES.has(String(value).trim().toLowerCase());
}

function cleanEnv(name) {
  return String(process.env[name] || '').trim();
}

function cleanUrl(value = '') {
  return String(value || '').trim().replace(/\/+$/, '');
}

export function maskSecretSuffix(value = '') {
  const clean = String(value || '').trim();
  if (!clean) return '';
  const suffix = clean.slice(-4);
  return `****${suffix}`;
}

export function getSupabaseConfig() {
  const url = cleanUrl(cleanEnv('SUPABASE_URL'));
  const anonKey = cleanEnv('SUPABASE_ANON_KEY');
  const serviceRoleKey = cleanEnv('SUPABASE_SERVICE_ROLE_KEY');
  const disabledByEnv = envFlag('SUPABASE_DISABLED', false) || envFlag('AESTER_SUPABASE_DISABLED', false);

  const urlPresent = Boolean(url);
  const anonKeyPresent = Boolean(anonKey);
  const serviceRolePresent = Boolean(serviceRoleKey);
  const missing = [];
  if (!urlPresent) missing.push('SUPABASE_URL');
  if (!anonKeyPresent) missing.push('SUPABASE_ANON_KEY');
  if (!serviceRolePresent) missing.push('SUPABASE_SERVICE_ROLE_KEY');

  const configured = missing.length === 0;
  const enabled = configured && !disabledByEnv;
  const message = disabledByEnv
    ? 'Supabase esta desactivado por variable de entorno.'
    : configured
      ? 'Supabase configurado para backend local.'
      : `Supabase disabled: faltan ${missing.join(', ')}.`;

  return {
    enabled,
    configured,
    disabledByEnv,
    url,
    anonKey,
    serviceRoleKey,
    urlPresent,
    anonKeyPresent,
    serviceRolePresent,
    missing,
    message,
    debug: {
      anonKey: maskSecretSuffix(anonKey),
      serviceRoleKey: maskSecretSuffix(serviceRoleKey),
    },
  };
}

export function publicSupabaseStatus(extra = {}) {
  const config = getSupabaseConfig();
  const connection = extra.connection || (config.enabled ? 'unknown' : 'disabled');
  return {
    enabled: config.enabled,
    configured: config.configured,
    urlPresent: config.urlPresent,
    anonKeyPresent: config.anonKeyPresent,
    serviceRolePresent: config.serviceRolePresent,
    connection,
    message: extra.message || config.message,
  };
}

export function supabaseAuthHeaders({ serviceRole = true, prefer = '' } = {}) {
  const config = getSupabaseConfig();
  const key = serviceRole ? config.serviceRoleKey : (config.anonKey || config.serviceRoleKey);
  return {
    apikey: key,
    Authorization: `Bearer ${key}`,
    'Content-Type': 'application/json',
    ...(prefer ? { Prefer: prefer } : {}),
  };
}
