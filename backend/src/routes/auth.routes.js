import { timingSafeEqual } from 'node:crypto';
import { Router } from 'express';
import { createAdminToken, requireAdmin } from '../middleware/auth.js';
import { clearLoginFailures, loginRateLimit, recordLoginFailure } from '../middleware/login-rate-limit.js';

const router = Router();

function safeEqual(left, right) {
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  return a.length === b.length && timingSafeEqual(a, b);
}

router.post('/login', loginRateLimit, (req, res) => {
  const { email, password } = req.body || {};
  const adminEmail = process.env.ADMIN_EMAIL;
  const adminPassword = process.env.ADMIN_PASSWORD;
  if (!adminEmail || !adminPassword) {
    return res.status(503).json({ error: { code: 'AUTH_NOT_CONFIGURED', message: 'Set ADMIN_EMAIL and ADMIN_PASSWORD in the backend environment before signing in.' } });
  }
  if (typeof email !== 'string' || typeof password !== 'string' || !safeEqual(email.trim().toLowerCase(), adminEmail.trim().toLowerCase()) || !safeEqual(password, adminPassword)) {
    recordLoginFailure(req);
    return res.status(401).json({ error: { code: 'INVALID_CREDENTIALS', message: 'Email or password is incorrect.' } });
  }
  clearLoginFailures(req);
  return res.json({ token: createAdminToken(adminEmail.trim().toLowerCase()), tokenType: 'Bearer', expiresIn: 28800, admin: { email: adminEmail.trim().toLowerCase() } });
});

router.get('/me', requireAdmin, (req, res) => res.json({ admin: req.admin }));

export default router;
