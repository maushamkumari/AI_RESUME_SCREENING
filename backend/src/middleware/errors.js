import { HttpError } from '../lib/validation.js';

export function notFound(_req, res) {
  res.status(404).json({ error: { code: 'NOT_FOUND', message: 'The requested endpoint was not found.' } });
}

export function errorHandler(error, _req, res, _next) {
  if (res.headersSent) return;
  if (error instanceof HttpError) {
    return res.status(error.status).json({ error: { code: error.code, message: error.message } });
  }
  if (error.type === 'entity.parse.failed') {
    return res.status(400).json({ error: { code: 'INVALID_JSON', message: 'Request body must contain valid JSON.' } });
  }
  if (error.name === 'MulterError') {
    const tooLarge = error.code === 'LIMIT_FILE_SIZE';
    return res.status(tooLarge ? 413 : 400).json({ error: { code: tooLarge ? 'UPLOAD_TOO_LARGE' : 'INVALID_UPLOAD', message: tooLarge ? 'Resume files must be 10 MB or smaller.' : 'The uploaded resume could not be accepted.' } });
  }
  if (error.name === 'ValidationError' || error.name === 'CastError') {
    return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: error.message } });
  }
  if (error.code === 11000) {
    return res.status(409).json({ error: { code: 'DUPLICATE_RECORD', message: 'A record with this value already exists.' } });
  }
  if (error.name === 'MongoNetworkError' || error.name === 'MongoServerSelectionError' || error.name === 'MongooseServerSelectionError') {
    return res.status(503).json({ error: { code: 'DATABASE_UNAVAILABLE', message: 'The database is temporarily unavailable. Please try again shortly.' } });
  }
  console.error(error);
  return res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'An unexpected server error occurred.' } });
}
