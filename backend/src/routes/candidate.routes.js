import { Router } from 'express';
import { access } from 'node:fs/promises';
import { dirname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import mongoose from 'mongoose';
import Candidate from '../models/Candidate.js';
import Job from '../models/Job.js';
import { asyncHandler } from '../middleware/async-handler.js';
import { HttpError } from '../lib/validation.js';
import { evaluateResume } from '../services/gemini-evaluation.js';

const router = Router();
const decisions = new Set(['New', 'Reviewing', 'Shortlisted', 'Interview', 'Offer', 'Hired', 'Rejected']);
const uploadDirectory = resolve(dirname(fileURLToPath(import.meta.url)), '../../uploads');

async function findCandidate(id) {
  if (!mongoose.isValidObjectId(id)) throw new HttpError(404, 'CANDIDATE_NOT_FOUND', 'Candidate was not found.');
  const candidate = await Candidate.findById(id);
  if (!candidate) throw new HttpError(404, 'CANDIDATE_NOT_FOUND', 'Candidate was not found.');
  return candidate;
}

router.get('/', asyncHandler(async (req, res) => {
  const { jobId, status, q } = req.query;
  const page = Number(req.query.page || 1);
  const limit = Number(req.query.limit || 20);
  if (!Number.isInteger(page) || page < 1 || !Number.isInteger(limit) || limit < 1 || limit > 100) {
    throw new HttpError(400, 'VALIDATION_ERROR', 'page must be positive and limit must be between 1 and 100.');
  }
  const filter = {};
  if (typeof jobId === 'string' && jobId) {
    if (!mongoose.isValidObjectId(jobId)) throw new HttpError(400, 'VALIDATION_ERROR', 'jobId must be a valid job identifier.');
    filter.jobId = jobId;
  }
  if (typeof status === 'string' && status) {
    if (!decisions.has(status)) throw new HttpError(400, 'VALIDATION_ERROR', `status must be one of: ${[...decisions].join(', ')}.`);
    filter.decision = status;
  }
  if (typeof q === 'string' && q.trim()) {
    const term = q.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    filter.$or = [{ name: { $regex: term, $options: 'i' } }, { email: { $regex: term, $options: 'i' } }, { location: { $regex: term, $options: 'i' } }];
  }
  const [data, total] = await Promise.all([
    Candidate.find(filter).select('-extractedText').sort({ 'evaluation.overallScore': -1, createdAt: -1 }).skip((page - 1) * limit).limit(limit),
    Candidate.countDocuments(filter),
  ]);
  return res.json({ data, total, page, limit, totalPages: Math.ceil(total / limit) });
}));

router.get('/:candidateId', asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.candidateId)) throw new HttpError(404, 'CANDIDATE_NOT_FOUND', 'Candidate was not found.');
  const candidate = await Candidate.findById(req.params.candidateId).select('-extractedText');
  if (!candidate) throw new HttpError(404, 'CANDIDATE_NOT_FOUND', 'Candidate was not found.');
  return res.json({ data: candidate });
}));

router.get('/:candidateId/resume', asyncHandler(async (req, res, next) => {
  const candidate = await findCandidate(req.params.candidateId);
  const storageKey = candidate.resume?.storageKey;
  if (typeof storageKey !== 'string' || !/^[0-9a-f-]{36}\.(pdf|docx)$/.test(storageKey)) {
    throw new HttpError(404, 'RESUME_NOT_FOUND', 'The original resume is not available.');
  }
  const filePath = resolve(uploadDirectory, storageKey);
  if (!filePath.startsWith(`${uploadDirectory}${sep}`)) throw new HttpError(404, 'RESUME_NOT_FOUND', 'The original resume is not available.');
  try { await access(filePath); } catch { throw new HttpError(404, 'RESUME_NOT_FOUND', 'The original resume file is no longer available.'); }

  const originalName = (candidate.resume.originalName || 'resume').replace(/[\r\n"\\]/g, '_').slice(0, 180);
  const filename = originalName.replace(/[^\x20-\x7e]/g, '_');
  const inline = candidate.resume.mimeType === 'application/pdf';
  res.set({
    'Content-Type': candidate.resume.mimeType || 'application/octet-stream',
    'Content-Disposition': `${inline ? 'inline' : 'attachment'}; filename="${filename}"; filename*=UTF-8''${encodeURIComponent(originalName)}`,
    'Content-Security-Policy': "sandbox; default-src 'none'",
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': 'private, no-store',
  });
  return res.sendFile(filePath, (error) => { if (error) next(error); });
}));

router.post('/:candidateId/evaluate', asyncHandler(async (req, res) => {
  const candidate = await findCandidate(req.params.candidateId);
  const job = await Job.findById(candidate.jobId);
  if (!job) throw new HttpError(404, 'JOB_NOT_FOUND', 'The candidate’s job opening was not found.');
  const { evaluation, model } = await evaluateResume({ job, candidate });
  candidate.evaluation = { ...evaluation, model, evaluatedAt: new Date() };
  await candidate.save();
  return res.json({ data: candidate, humanReviewRequired: true });
}));

router.patch('/:candidateId/decision', asyncHandler(async (req, res) => {
  const candidate = await findCandidate(req.params.candidateId);
  const { decision, note } = req.body || {};
  if (!decisions.has(decision)) throw new HttpError(400, 'VALIDATION_ERROR', `decision must be one of: ${[...decisions].join(', ')}.`);
  if (note !== undefined && (typeof note !== 'string' || note.length > 1000)) throw new HttpError(400, 'VALIDATION_ERROR', 'note must be text up to 1000 characters.');
  candidate.decision = decision;
  candidate.decisionNote = note?.trim() || '';
  candidate.decisionUpdatedAt = new Date();
  await candidate.save();
  return res.json({ data: candidate, humanDecision: true });
}));

export default router;
