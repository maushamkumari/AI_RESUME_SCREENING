const MAX_FAILED_ATTEMPTS = 10;
const WINDOW_MS = 15 * 60 * 1000;
const failedAttempts = new Map();

const cleanupTimer = setInterval(() => {
  const now = Date.now();
  for (const [ip, entry] of failedAttempts) {
    if (entry.resetAt <= now) failedAttempts.delete(ip);
  }
}, 60_000);
cleanupTimer.unref?.();

export function loginRateLimit(req, res, next) {
  const ip = req.ip || req.socket.remoteAddress || 'unknown';
  const now = Date.now();
  let entry = failedAttempts.get(ip);
  if (!entry || entry.resetAt <= now) {
    entry = { count: 0, resetAt: now + WINDOW_MS };
    failedAttempts.set(ip, entry);
  }

  if (entry.count >= MAX_FAILED_ATTEMPTS) {
    res.set('Retry-After', String(Math.max(1, Math.ceil((entry.resetAt - now) / 1000))));
    return res.status(429).json({ error: { code: 'LOGIN_RATE_LIMITED', message: 'Too many failed sign-in attempts. Try again later.' } });
  }

  req.loginRateLimitKey = ip;
  return next();
}

export function recordLoginFailure(req) {
  const ip = req.loginRateLimitKey || req.ip || req.socket.remoteAddress || 'unknown';
  const now = Date.now();
  let entry = failedAttempts.get(ip);
  if (!entry || entry.resetAt <= now) entry = { count: 0, resetAt: now + WINDOW_MS };
  entry.count += 1;
  failedAttempts.set(ip, entry);
}

export function clearLoginFailures(req) {
  const ip = req.loginRateLimitKey || req.ip || req.socket.remoteAddress || 'unknown';
  failedAttempts.delete(ip);
}
