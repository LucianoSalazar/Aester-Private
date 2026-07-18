const SECRET_PATTERNS = [
  { type: 'openai_key', re: /\bsk-[A-Za-z0-9_-]{20,}\b/g },
  { type: 'github_token', re: /\bgh[pousr]_[A-Za-z0-9_]{20,}\b/g },
  { type: 'telegram_bot_token', re: /\b\d{6,12}:[A-Za-z0-9_-]{25,}\b/g },
  { type: 'bearer_token', re: /\bBearer\s+[A-Za-z0-9._~+/=-]{20,}\b/gi },
  { type: 'webhook_secret', re: /\b(?:webhook|secret|token|api[_-]?key|password|passwd|pwd)\s*[:=]\s*["']?[^"'\s]{8,}/gi },
  { type: 'jwt', re: /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g },
  { type: 'generic_secret', re: /\b[A-Za-z0-9_\-]{32,}\b/g },
];

function mask(value = '') {
  const text = String(value || '');
  if (text.length <= 8) return '****';
  return `${text.slice(0, 3)}****${text.slice(-4)}`;
}

function redactMatch(match) {
  const parts = String(match).split(/(:|=|\s+)/);
  const secret = parts.at(-1) || match;
  if (parts.length > 1) return String(match).replace(secret, mask(secret.replace(/^["']|["']$/g, '')));
  return mask(match);
}

export function detectSecrets(input = '') {
  const text = String(input || '');
  const found = [];
  for (const pattern of SECRET_PATTERNS) {
    const matches = text.match(pattern.re) || [];
    for (const value of matches.slice(0, 20)) {
      found.push({ type: pattern.type, preview: mask(value), length: String(value).length });
    }
  }
  return found;
}

export function hasSecrets(input = '') {
  return detectSecrets(input).length > 0;
}

export function redactSecrets(input = '') {
  let text = String(input || '');
  for (const pattern of SECRET_PATTERNS) {
    text = text.replace(pattern.re, redactMatch);
  }
  return text;
}

export function sanitizeForLog(payload = {}) {
  if (payload == null) return payload;
  if (typeof payload === 'string') return redactSecrets(payload).slice(0, 800);
  if (Array.isArray(payload)) return payload.slice(0, 20).map((item) => sanitizeForLog(item));
  if (typeof payload === 'object') {
    const out = {};
    for (const [key, value] of Object.entries(payload)) {
      if (/secret|token|password|passwd|api[_-]?key|authorization/i.test(key)) {
        out[key] = '[redacted]';
      } else {
        out[key] = sanitizeForLog(value);
      }
    }
    return out;
  }
  return payload;
}

export function safePublicText(input = '', maxLength = 4000) {
  return redactSecrets(String(input || ''))
    .replace(/\0/g, '')
    .replace(/[\u0001-\u0008\u000b\u000c\u000e-\u001f]/g, '')
    .trim()
    .slice(0, maxLength);
}
