import { Router } from 'express';
import mongoose from 'mongoose';
import Candidate from '../models/Candidate.js';
import Job from '../models/Job.js';
import { asyncHandler } from '../middleware/async-handler.js';
import { boundedNumber, HttpError, optionalString, requiredString, stringArray } from '../lib/validation.js';
import { parseApplicationDate, serializeJobWindow } from '../lib/application-window.js';

const router = Router();
const employmentTypes = new Set(['Full-time', 'Part-time', 'Contract', 'Internship']);
const jobStatuses = new Set(['Open', 'Paused', 'Closed']);

async function findJob(id) {
  if (!mongoose.isValidObjectId(id)) throw new HttpError(404, 'JOB_NOT_FOUND', 'Job opening was not found.');
  const job = await Job.findById(id);
  if (!job) throw new HttpError(404, 'JOB_NOT_FOUND', 'Job opening was not found.');
  return job;
}

function criteriaFrom(body, current = {}) {
  const requiredSkills = body.requiredSkills === undefined ? current.requiredSkills || [] : stringArray(body.requiredSkills, 'requiredSkills');
  const preferredSkills = body.preferredSkills === undefined ? current.preferredSkills || [] : stringArray(body.preferredSkills, 'preferredSkills');
  const minExperience = body.minExperience === undefined ? current.minExperience ?? null : boundedNumber(body.minExperience, 'minExperience');
  const maxExperience = body.maxExperience === undefined ? current.maxExperience ?? null : boundedNumber(body.maxExperience, 'maxExperience');
  if (minExperience !== null && maxExperience !== null && minExperience > maxExperience) throw new HttpError(400, 'VALIDATION_ERROR', 'minExperience cannot exceed maxExperience.');
  return { requiredSkills, preferredSkills, minExperience, maxExperience, location: body.location === undefined ? current.location || '' : optionalString(body.location, 'location', 160) };
}

router.get('/', asyncHandler(async (_req, res) => {
  const now = new Date();
  const [jobRecords, counts] = await Promise.all([
    Job.find().sort({ createdAt: -1 }),
    Candidate.aggregate([{ $group: { _id: '$jobId', count: { $sum: 1 } } }]),
  ]);
  const countByJob = new Map(counts.map((item) => [String(item._id), item.count]));
  const data = jobRecords.map((job) => ({ ...serializeJobWindow(job, now), applicantCount: countByJob.get(String(job._id)) || 0 }));
  res.json({ data, serverTime: now.toISOString() });
}));

router.post('/', asyncHandler(async (req, res) => {
  const body = req.body || {};
  const title = requiredString(body.title, 'title');
  const department = optionalString(body.department, 'department', 100);
  const description = optionalString(body.description, 'description', 5000);
  const employmentType = body.employmentType || 'Full-time';
  if (!employmentTypes.has(employmentType)) throw new HttpError(400, 'VALIDATION_ERROR', 'employmentType must be Full-time, Part-time, Contract, or Internship.');
  const applicationStartAt = parseApplicationDate(body.applicationStartAt, 'applicationStartAt');
  const applicationEndAt = parseApplicationDate(body.applicationEndAt, 'applicationEndAt');
  if (applicationEndAt <= applicationStartAt) throw new HttpError(400, 'VALIDATION_ERROR', 'Application closing date-time must be later than opening date-time.');
  const job = await Job.create({ title, department, description, employmentType, status: 'Open', applicationStartAt, applicationEndAt, criteria: criteriaFrom(body) });
  return res.status(201).json({ data: job });
}));

router.get('/:jobId', asyncHandler(async (req, res) => res.json({ data: await findJob(req.params.jobId) })));

router.patch('/:jobId', asyncHandler(async (req, res) => {
  const job = await findJob(req.params.jobId);
  const body = req.body || {};
  if ('title' in body) job.title = requiredString(body.title, 'title');
  if ('department' in body) job.department = optionalString(body.department, 'department', 100);
  if ('description' in body) job.description = optionalString(body.description, 'description', 5000);
  if ('employmentType' in body) {
    if (!employmentTypes.has(body.employmentType)) throw new HttpError(400, 'VALIDATION_ERROR', 'employmentType must be Full-time, Part-time, Contract, or Internship.');
    job.employmentType = body.employmentType;
  }
  if ('status' in body) {
    if (!jobStatuses.has(body.status)) throw new HttpError(400, 'VALIDATION_ERROR', 'status must be Open, Paused, or Closed.');
    job.status = body.status;
  }
  if ('applicationStartAt' in body) job.applicationStartAt = parseApplicationDate(body.applicationStartAt, 'applicationStartAt');
  if ('applicationEndAt' in body) job.applicationEndAt = parseApplicationDate(body.applicationEndAt, 'applicationEndAt');
  if ((job.applicationStartAt && !job.applicationEndAt) || (!job.applicationStartAt && job.applicationEndAt)) {
    throw new HttpError(400, 'VALIDATION_ERROR', 'Application opening and closing date-times must be provided together.');
  }
  if (job.applicationStartAt && job.applicationEndAt && job.applicationEndAt <= job.applicationStartAt) {
    throw new HttpError(400, 'VALIDATION_ERROR', 'Application closing date-time must be later than opening date-time.');
  }
  job.criteria = criteriaFrom(body, job.criteria);
  await job.save();
  return res.json({ data: job });
}));

router.delete('/:jobId', asyncHandler(async (req, res) => {
  const job = await findJob(req.params.jobId);
  if (await Candidate.exists({ jobId: job._id })) throw new HttpError(409, 'JOB_HAS_CANDIDATES', 'This job has candidates. Close the job instead of deleting it.');
  await job.deleteOne();
  return res.status(204).end();
}));

router.get('/:jobId/candidates', asyncHandler(async (req, res) => {
  const job = await findJob(req.params.jobId);
  const [data, total, totalApplicants] = await Promise.all([
    Candidate.find({ jobId: job._id, 'evaluation.overallScore': { $type: 'number' } }).select('-extractedText').sort({ 'evaluation.overallScore': -1, createdAt: 1 }).limit(10),
    Candidate.countDocuments({ jobId: job._id, 'evaluation.overallScore': { $type: 'number' } }),
    Candidate.countDocuments({ jobId: job._id }),
  ]);
  return res.json({ data, total, totalApplicants, limit: 10 });
}));

export default router;
