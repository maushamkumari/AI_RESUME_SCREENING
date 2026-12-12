import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

const fallbackSecret = randomBytes(32);
const tokenSecret = () => process.env.JWT_SECRET || fallbackSecret;

function sign(value) {
  return createHmac('sha256', tokenSecret()).update(value).digest('base64url');
}

export function createAdminToken(email) {
  const payload = Buffer.from(JSON.stringify({ sub: email, exp: Math.floor(Date.now() / 1000) + 60 * 60 * 8 })).toString('base64url');
  return `${payload}.${sign(payload)}`;
}

export function requireAdmin(req, res, next) {
  const [scheme, token] = (req.get('authorization') || '').split(' ');
  if (scheme !== 'Bearer' || !token) {
    return res.status(401).json({ error: { code: 'AUTH_REQUIRED', message: 'Sign in to access this resource.' } });
  }

  const [payload, signature, extra] = token.split('.');
  if (!payload || !signature || extra) {
    return res.status(401).json({ error: { code: 'INVALID_TOKEN', message: 'The session token is invalid.' } });
  }

  const expected = Buffer.from(sign(payload));
  const received = Buffer.from(signature);
  if (expected.length !== received.length || !timingSafeEqual(expected, received)) {
    return res.status(401).json({ error: { code: 'INVALID_TOKEN', message: 'The session token is invalid.' } });
  }

  try {
    const user = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (typeof user.sub !== 'string' || user.exp <= Math.floor(Date.now() / 1000)) {
      return res.status(401).json({ error: { code: 'SESSION_EXPIRED', message: 'Sign in again to continue.' } });
    }
    req.admin = { email: user.sub };
    return next();
  } catch {
    return res.status(401).json({ error: { code: 'INVALID_TOKEN', message: 'The session token is invalid.' } });
  }
}
