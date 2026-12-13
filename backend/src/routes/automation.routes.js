import { Router } from 'express';
import Candidate from '../models/Candidate.js';
import Job from '../models/Job.js';
import { asyncHandler } from '../middleware/async-handler.js';

const router = Router();

router.get('/daily-shortlist', asyncHandler(async (_req, res) => {
  const jobs = await Job.find({ status: 'Open', isDeleted: { $ne: true } }).sort({ createdAt: -1 }).select('title department employmentType');
  const data = await Promise.all(jobs.map(async (job) => {
    const filter = { jobId: job._id };
    const scoredFilter = { ...filter, 'evaluation.overallScore': { $type: 'number' } };
    const [candidates, totalApplicants, totalScored] = await Promise.all([
      Candidate.find(scoredFilter)
        .select('name email currentTitle location decision evaluation.overallScore evaluation.criteriaCoverage evaluation.summary evaluation.evaluatedAt')
        .sort({ 'evaluation.overallScore': -1, createdAt: 1 })
        .limit(10)
        .lean(),
      Candidate.countDocuments(filter),
      Candidate.countDocuments(scoredFilter),
    ]);
    return {
      job: { id: String(job._id), title: job.title, department: job.department, employmentType: job.employmentType },
      totalApplicants,
      totalScored,
      candidates: candidates.map((candidate) => ({
        name: candidate.name,
        email: candidate.email,
        currentTitle: candidate.currentTitle || '',
        location: candidate.location || '',
        score: candidate.evaluation.overallScore,
        criteriaCoverage: candidate.evaluation.criteriaCoverage,
        summary: candidate.evaluation.summary || '',
        decision: candidate.decision,
        evaluatedAt: candidate.evaluation.evaluatedAt,
      })),
    };
  }));

  const withShortlist = data.filter((item) => item.candidates.length > 0);
  return res.json({
    data: {
      generatedAt: new Date().toISOString(),
      openJobs: jobs.length,
      jobsWithShortlist: withShortlist.length,
      shortlistedCandidates: withShortlist.reduce((total, item) => total + item.candidates.length, 0),
      jobs: withShortlist,
      note: 'AI scores are advisory. HR must review the evidence and make all hiring decisions.',
    },
  });
}));

export default router;
