const buckets = new Map();

function now() {
  return Date.now();
}

function bucketFor(key, windowMs) {
  const current = buckets.get(key);
  const t = now();
  if (!current || current.reset_at <= t) {
    const fresh = { count: 0, reset_at: t + windowMs };
    buckets.set(key, fresh);
    return fresh;
  }
  return current;
}

export function checkRateLimit(key, { limit = 60, windowMs = 60000 } = {}) {
  const bucket = bucketFor(key, windowMs);
  bucket.count += 1;
  const allowed = bucket.count <= limit;
  return {
    allowed,
    limit,
    count: bucket.count,
    remaining: Math.max(0, limit - bucket.count),
    reset_at: new Date(bucket.reset_at).toISOString(),
  };
}

export function rateLimitMiddleware({ limit = 120, windowMs = 60000 } = {}) {
  return (req, res, next) => {
    const key = `${req.ip || req.socket?.remoteAddress || 'local'}:${req.path}`;
    const result = checkRateLimit(key, { limit, windowMs });
    if (!result.allowed) {
      return res.status(429).json({ error: 'Demasiadas solicitudes. Intenta de nuevo en un momento.' });
    }
    res.setHeader('X-Aester-RateLimit-Remaining', String(result.remaining));
    return next();
  };
}

export function resetRateLimits() {
  buckets.clear();
}
