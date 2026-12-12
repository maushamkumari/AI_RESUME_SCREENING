import { timingSafeEqual } from 'node:crypto';

export function requireAutomationSecret(req, res, next) {
  const configured = process.env.N8N_SHORTLIST_SECRET;
  if (!configured) {
    return res.status(503).json({ error: { code: 'AUTOMATION_NOT_CONFIGURED', message: 'The shortlist automation endpoint is not configured.' } });
  }

  const provided = req.get('x-automation-secret') || '';
  const expectedBytes = Buffer.from(configured, 'utf8');
  const providedBytes = Buffer.from(provided, 'utf8');
  const valid = providedBytes.length === expectedBytes.length && timingSafeEqual(providedBytes, expectedBytes);
  if (!valid) {
    return res.status(401).json({ error: { code: 'UNAUTHORIZED', message: 'A valid automation credential is required.' } });
  }
  return next();
}
