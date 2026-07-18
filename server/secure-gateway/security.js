import { createHash, timingSafeEqual } from 'crypto';
import net from 'net';

const URL_FIELD_RE = /(?:^|_)(?:url|uri|endpoint|host)$/i;

export function constantTimeSecretEqual(candidate = '', expected = '') {
  const left = createHash('sha256').update(String(candidate || ''), 'utf8').digest();
  const right = createHash('sha256').update(String(expected || ''), 'utf8').digest();
  return Boolean(expected) && timingSafeEqual(left, right);
}

export function parseIdAllowlist(value = '') {
  return new Set(String(value || '')
    .split(',')
    .map((entry) => entry.trim())
    .filter((entry) => /^-?\d{1,20}$/.test(entry)));
}

export function createFixedWindowRateLimiter({ limit = 20, windowMs = 60_000, now = Date.now } = {}) {
  const buckets = new Map();
  return {
    take(key) {
      const id = String(key || 'unknown');
      const timestamp = now();
      let bucket = buckets.get(id);
      if (!bucket || timestamp >= bucket.resetAt) {
        bucket = { count: 0, resetAt: timestamp + windowMs };
        buckets.set(id, bucket);
      }
      bucket.count += 1;
      return {
        allowed: bucket.count <= limit,
        limit,
        remaining: Math.max(0, limit - bucket.count),
        retryAfterSeconds: Math.max(1, Math.ceil((bucket.resetAt - timestamp) / 1000)),
      };
    },
    clear() {
      buckets.clear();
    },
  };
}

export function createIdempotencyStore({ ttlMs = 10 * 60_000, maxEntries = 5000, now = Date.now } = {}) {
  const entries = new Map();

  function prune() {
    const timestamp = now();
    for (const [key, value] of entries) {
      if (timestamp - value.createdAt >= ttlMs) entries.delete(key);
    }
    while (entries.size >= maxEntries) entries.delete(entries.keys().next().value);
  }

  return {
    claim(key, fingerprint = '') {
      prune();
      const id = String(key || '').trim();
      if (!id) return { ok: false, conflict: true, reason: 'missing_idempotency_key' };
      const existing = entries.get(id);
      if (existing) {
        return {
          ok: false,
          duplicate: existing.fingerprint === fingerprint,
          conflict: existing.fingerprint !== fingerprint,
          state: existing.state,
        };
      }
      entries.set(id, { createdAt: now(), fingerprint, state: 'processing' });
      return { ok: true };
    },
    complete(key, response = {}) {
      const entry = entries.get(String(key || ''));
      if (entry) {
        entry.state = 'completed';
        entry.response = response;
      }
    },
    release(key) {
      entries.delete(String(key || ''));
    },
    clear() {
      entries.clear();
    },
  };
}

export function assertTrustedLoopbackUrl(rawUrl, { port, pathname } = {}) {
  let url;
  try {
    url = new URL(String(rawUrl || ''));
  } catch {
    throw new Error('trusted_target_invalid');
  }
  const host = url.hostname.replace(/^\[|\]$/g, '');
  if (url.protocol !== 'http:' || !['127.0.0.1', '::1'].includes(host) || net.isIP(host) === 0) {
    throw new Error('trusted_target_must_be_loopback');
  }
  if (port && Number(url.port || 80) !== Number(port)) throw new Error('trusted_target_port_rejected');
  if (pathname && url.pathname !== pathname) throw new Error('trusted_target_path_rejected');
  if (url.username || url.password || url.search || url.hash) throw new Error('trusted_target_components_rejected');
  return url;
}

export function findOutboundUrlField(value, path = '$', depth = 0) {
  if (depth > 8 || value == null || typeof value !== 'object') return '';
  if (Array.isArray(value)) {
    for (let index = 0; index < value.length; index += 1) {
      const found = findOutboundUrlField(value[index], `${path}[${index}]`, depth + 1);
      if (found) return found;
    }
    return '';
  }
  for (const [key, child] of Object.entries(value)) {
    const childPath = `${path}.${key}`;
    if (URL_FIELD_RE.test(key) && typeof child === 'string' && /^https?:\/\//i.test(child.trim())) return childPath;
    const found = findOutboundUrlField(child, childPath, depth + 1);
    if (found) return found;
  }
  return '';
}

export function jsonFingerprint(value) {
  const stable = (item) => {
    if (Array.isArray(item)) return item.map(stable);
    if (item && typeof item === 'object') {
      return Object.fromEntries(Object.keys(item).sort().map((key) => [key, stable(item[key])]));
    }
    return item;
  };
  return createHash('sha256').update(JSON.stringify(stable(value))).digest('hex');
}

export function safeGatewayLog(event, fields = {}) {
  const safe = Object.fromEntries(Object.entries(fields).filter(([key]) => !/(secret|token|authorization|cookie|body|payload)/i.test(key)));
  console.info(JSON.stringify({ event, service: 'aester-secure-gateway', ...safe }));
}
