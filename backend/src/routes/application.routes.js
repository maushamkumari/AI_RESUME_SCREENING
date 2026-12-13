import { randomUUID } from 'node:crypto';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import path, { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Router } from 'express';
import mongoose from 'mongoose';
import multer from 'multer';
import Candidate from '../models/Candidate.js';
import Job from '../models/Job.js';
import { asyncHandler } from '../middleware/async-handler.js';
import { HttpError, optionalString, requiredString } from '../lib/validation.js';
import { assertApplicationsOpen, serializeJobWindow } from '../lib/application-window.js';

const router = Router();
const uploadDirectory = resolve(dirname(fileURLToPath(import.meta.url)), '../../uploads');
const MAX_FILE_SIZE = 10 * 1024 * 1024;
const MIME_BY_EXTENSION = {
  '.pdf': 'application/pdf',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
};
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_FILE_SIZE, files: 1, fields: 5, fieldSize: 2000 },
  fileFilter: (_req, file, callback) => {
    const extension = path.extname(file.originalname).toLowerCase();
    if (!MIME_BY_EXTENSION[extension] || ![MIME_BY_EXTENSION[extension], 'application/octet-stream'].includes(file.mimetype)) {
      return callback(new HttpError(415, 'UNSUPPORTED_RESUME_TYPE', 'Upload a PDF or DOCX resume.'));
    }
    return callback(null, true);
  },
});

function safeOriginalName(filename) {
  const value = path.basename(String(filename || '').replaceAll('\\', '/')).replace(/[\x00-\x1f\x7f]/g, '').trim();
  if (!value || value.length > 255) throw new HttpError(400, 'INVALID_FILENAME', 'The resume filename is invalid.');
  return value;
}

async function extractText(file, filename) {
  const parserUrl = process.env.PYTHON_SERVICE_URL || 'http://127.0.0.1:8000';
  const form = new FormData();
  form.append('file', new Blob([file.buffer], { type: file.mimetype }), filename);
  let response;
  try {
    response = await fetch(`${parserUrl.replace(/\/$/, '')}/parse`, { method: 'POST', body: form, signal: AbortSignal.timeout(30_000) });
  } catch {
    throw new HttpError(503, 'PARSER_UNAVAILABLE', 'Resume text extraction is temporarily unavailable. Please try again.');
  }
  const result = await response.json().catch(() => null);
  if (!response.ok || !result?.text) {
    const status = response.status === 413 ? 413 : response.status === 415 ? 415 : response.status >= 500 ? 503 : 400;
    throw new HttpError(status, 'RESUME_PARSE_FAILED', result?.detail || 'The resume could not be read. Upload a valid PDF or DOCX file.');
  }
  return result;
}

router.get('/jobs', asyncHandler(async (_req, res) => {
  const now = new Date();
  const jobs = await Job.find({ status: 'Open', isDeleted: { $ne: true } }).sort({ createdAt: -1 }).select('title department description employmentType criteria applicationStartAt applicationEndAt createdAt');
  return res.json({ data: jobs.map((job) => serializeJobWindow(job, now)), serverTime: now.toISOString() });
}));

router.get('/jobs/:jobId', asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.jobId)) throw new HttpError(404, 'JOB_NOT_FOUND', 'This job opening is not available.');
  const job = await Job.findOne({ _id: req.params.jobId, isDeleted: { $ne: true } });
  if (!job) throw new HttpError(404, 'JOB_NOT_FOUND', 'This job opening is not available.');
  const now = new Date();
  return res.json({ data: serializeJobWindow(job, now), serverTime: now.toISOString() });
}));

router.post('/jobs/:jobId/applications', upload.single('resume'), asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.jobId)) throw new HttpError(404, 'JOB_NOT_FOUND', 'This job opening is not available.');
  const job = await Job.findOne({ _id: req.params.jobId, status: 'Open', isDeleted: { $ne: true } });
  if (!job) throw new HttpError(404, 'JOB_NOT_FOUND', 'This job opening is not available.');
  // Capture the server receipt time after upload parsing and before expensive resume parsing.
  // A submission received at or after the closing instant is always rejected.
  const receivedAt = new Date();
  assertApplicationsOpen(job, receivedAt);
  if (!req.file) throw new HttpError(400, 'RESUME_REQUIRED', 'Choose a PDF or DOCX resume to continue.');

  const filename = safeOriginalName(req.file.originalname);
  const extension = path.extname(filename).toLowerCase();
  const validSignature = extension === '.pdf'
    ? req.file.buffer.subarray(0, 1024).toString('latin1').trimStart().startsWith('%PDF-')
    : req.file.buffer.subarray(0, 4).equals(Buffer.from([0x50, 0x4b, 0x03, 0x04]));
  if (!validSignature) throw new HttpError(400, 'INVALID_RESUME_FILE', 'The uploaded file does not match its PDF or DOCX type.');

  const name = requiredString(req.body?.name, 'name', 160);
  const email = requiredString(req.body?.email, 'email', 254).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new HttpError(400, 'INVALID_EMAIL', 'Enter a valid email address.');
  const phone = optionalString(req.body?.phone, 'phone', 40);
  const location = optionalString(req.body?.location, 'location', 160);
  const currentTitle = optionalString(req.body?.currentTitle, 'currentTitle', 160);
  const parsed = await extractText(req.file, filename);

  await mkdir(uploadDirectory, { recursive: true });
  const storageKey = `${randomUUID()}${extension}`;
  const filePath = resolve(uploadDirectory, storageKey);
  await writeFile(filePath, req.file.buffer, { flag: 'wx' });
  try {
    const candidate = await Candidate.create({
      jobId: job._id,
      name,
      email,
      phone,
      location,
      currentTitle,
      extractedText: parsed.text,
      resume: { originalName: filename, storageKey, mimeType: MIME_BY_EXTENSION[extension], sizeBytes: req.file.size, uploadedAt: new Date() },
      decision: 'New',
    });
    return res.status(201).json({ data: { candidateId: candidate.id, jobTitle: job.title, decision: candidate.decision, parserWarnings: parsed.warnings } });
  } catch (error) {
    await rm(filePath, { force: true });
    throw error;
  }
}));

export default router;
