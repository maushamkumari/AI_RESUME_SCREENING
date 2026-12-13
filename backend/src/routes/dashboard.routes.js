import { Router } from 'express';
import Candidate from '../models/Candidate.js';
import Job from '../models/Job.js';
import { asyncHandler } from '../middleware/async-handler.js';

const router = Router();
router.get('/summary', asyncHandler(async (_req, res) => {
  const [activeJobs, totalApplicants, toReview, rankedCount, decisionGroups, topCandidates] = await Promise.all([
    Job.countDocuments({ status: 'Open', isDeleted: { $ne: true } }),
    Candidate.countDocuments(),
    Candidate.countDocuments({ decision: { $in: ['New', 'Reviewing'] } }),
    Candidate.countDocuments({ 'evaluation.overallScore': { $type: 'number' } }),
    Candidate.aggregate([{ $group: { _id: '$decision', count: { $sum: 1 } } }]),
    Candidate.find({ 'evaluation.overallScore': { $type: 'number' } }).select('-extractedText').sort({ 'evaluation.overallScore': -1, createdAt: 1 }).limit(10),
  ]);
  const decisions = Object.fromEntries(decisionGroups.map((group) => [group._id, group.count]));
  return res.json({ data: { activeJobs, totalApplicants, toReview, rankedCount, decisions, topCandidates } });
}));

export default router;
