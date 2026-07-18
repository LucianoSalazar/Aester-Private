import path from 'path';

export const ROOT = process.cwd();

export function envFlag(name, fallback = false) {
  const value = process.env[name];
  if (value == null || value === '') return fallback;
  return ['1', 'true', 'yes', 'on'].includes(String(value).toLowerCase());
}

export function envNumber(name, fallback) {
  const value = Number(process.env[name]);
  return Number.isFinite(value) ? value : fallback;
}

export function rootPath(value, fallback) {
  const raw = value || fallback;
  return path.isAbsolute(raw) ? raw : path.join(ROOT, raw);
}

export function moduleConfig() {
  return {
    intro: {
      enabled: envFlag('AESTER_INTRO_ENABLED', true),
      mode: process.env.AESTER_INTRO_MODE || 'premium',
      skipAfterSeconds: envNumber('AESTER_INTRO_SKIP_AFTER_SECONDS', 3),
    },
    spotify: {
      enabled: envFlag('AESTER_SPOTIFY_ENABLED', false),
      clientId: process.env.AESTER_SPOTIFY_CLIENT_ID || '',
      clientSecret: process.env.AESTER_SPOTIFY_CLIENT_SECRET || '',
      redirectUri: process.env.AESTER_SPOTIFY_REDIRECT_URI || '',
      refreshToken: process.env.AESTER_SPOTIFY_REFRESH_TOKEN || '',
    },
    weather: {
      enabled: envFlag('AESTER_WEATHER_ENABLED', false),
      provider: process.env.AESTER_WEATHER_PROVIDER || '',
      apiKey: process.env.AESTER_WEATHER_API_KEY || '',
      city: process.env.AESTER_WEATHER_CITY || 'Santiago',
      country: process.env.AESTER_WEATHER_COUNTRY || 'Chile',
      refreshMinutes: envNumber('AESTER_WEATHER_REFRESH_MINUTES', 20),
    },
    mail: {
      enabled: envFlag('AESTER_N8N_MAIL_ENABLED', false),
      webhookUrl: process.env.AESTER_N8N_MAIL_WEBHOOK_URL || '',
      gmailUrl: process.env.AESTER_N8N_MAIL_OPEN_GMAIL_URL || 'https://mail.google.com',
    },
    paths: {
      documents: rootPath(process.env.AESTER_DOCUMENTS_PATH, 'data/documents'),
      index: rootPath(process.env.AESTER_INDEX_PATH, 'data/index'),
      notes: rootPath(process.env.AESTER_NOTES_PATH, 'data/notes'),
      calendar: rootPath(process.env.AESTER_CALENDAR_PATH, 'data/calendar'),
      finance: process.env.AESTER_FINANCE_PATH || '',
    },
  };
}
