export class HttpError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export function requiredString(value, field, max = 160) {
  if (typeof value !== 'string' || !value.trim()) throw new HttpError(400, 'VALIDATION_ERROR', `${field} is required.`);
  const result = value.trim();
  if (result.length > max) throw new HttpError(400, 'VALIDATION_ERROR', `${field} must be ${max} characters or fewer.`);
  return result;
}

export function optionalString(value, field, max = 1000) {
  if (value === undefined || value === null || value === '') return '';
  if (typeof value !== 'string') throw new HttpError(400, 'VALIDATION_ERROR', `${field} must be text.`);
  const result = value.trim();
  if (result.length > max) throw new HttpError(400, 'VALIDATION_ERROR', `${field} must be ${max} characters or fewer.`);
  return result;
}

export function stringArray(value, field, maxItems = 30) {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > maxItems || value.some((item) => typeof item !== 'string' || !item.trim() || item.trim().length > 80)) {
    throw new HttpError(400, 'VALIDATION_ERROR', `${field} must be a list of up to ${maxItems} non-empty text values (80 characters each).`);
  }
  return [...new Set(value.map((item) => item.trim()))];
}

export function boundedNumber(value, field, { min = 0, max = 60 } = {}) {
  if (value === undefined || value === null || value === '') return null;
  const number = Number(value);
  if (!Number.isFinite(number) || number < min || number > max) throw new HttpError(400, 'VALIDATION_ERROR', `${field} must be a number between ${min} and ${max}.`);
  return number;
}

export function routeError(error, res) {
  if (error instanceof HttpError) return res.status(error.status).json({ error: { code: error.code, message: error.message } });
  throw error;
}
