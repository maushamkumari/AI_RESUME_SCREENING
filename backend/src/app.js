import cors from 'cors';
import express from 'express';
import authRoutes from './routes/auth.routes.js';
import applicationRoutes from './routes/application.routes.js';
import candidateRoutes from './routes/candidate.routes.js';
import dashboardRoutes from './routes/dashboard.routes.js';
import jobRoutes from './routes/job.routes.js';
import automationRoutes from './routes/automation.routes.js';
import { requireAdmin } from './middleware/auth.js';
import { requireAutomationSecret } from './middleware/automation-auth.js';
import { requireDatabase } from './middleware/database.js';
import { errorHandler, notFound } from './middleware/errors.js';
import mongoose from 'mongoose';

export function createApp() {
  const app = express();
  const trustProxyHops = Number(process.env.TRUST_PROXY_HOPS || 0);
  if (!Number.isInteger(trustProxyHops) || trustProxyHops < 0 || trustProxyHops > 5) {
    throw new Error('TRUST_PROXY_HOPS must be an integer between 0 and 5.');
  }
  app.set('trust proxy', trustProxyHops);
  const allowedOrigins = (process.env.CORS_ORIGIN || 'http://localhost:5173,http://127.0.0.1:5173')
    .split(',').map((origin) => origin.trim()).filter(Boolean);

  app.disable('x-powered-by');
  app.use(cors({ origin: allowedOrigins }));
  app.use(express.json({ limit: '1mb' }));
  app.get('/health', (_req, res) => {
    const connected = mongoose.connection.readyState === 1;
    return res.status(connected ? 200 : 503).json({ status: connected ? 'ok' : 'degraded', service: 'resume-screening-api', database: connected ? 'connected' : 'disconnected' });
  });
  app.use('/api/public', requireDatabase, applicationRoutes);
  app.use('/api/automation', requireAutomationSecret, requireDatabase, automationRoutes);
  app.use('/api/auth', authRoutes);
  app.use('/api', requireAdmin);
  app.use('/api', requireDatabase);
  app.use('/api/jobs', jobRoutes);
  app.use('/api/candidates', candidateRoutes);
  app.use('/api/dashboard', dashboardRoutes);
  app.use(notFound);
  app.use(errorHandler);
  return app;
}
