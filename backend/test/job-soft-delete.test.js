import test from 'node:test';
import assert from 'node:assert/strict';
import Job from '../src/models/Job.js';
import Candidate from '../src/models/Candidate.js';

test('jobs default to active, undeleted state and retain owner/archive timestamps', async () => {
  const job = new Job({ title: 'Soft delete schema check' });
  await job.validate();
  assert.equal(job.isDeleted, false);
  assert.equal(job.deletedAt, null);
  assert.equal(job.ownerEmail, null);

  const deletedAt = new Date('2030-01-01T00:00:00.000Z');
  const archived = new Job({ title: 'Archived job', ownerEmail: 'hr@example.invalid', isDeleted: true, deletedAt });
  await archived.validate();
  assert.equal(archived.isDeleted, true);
  assert.equal(archived.deletedAt.toISOString(), deletedAt.toISOString());
});

test('candidate history still references its job and keeps resume and score fields', () => {
  assert.equal(Candidate.schema.path('jobId').options.ref, 'Job');
  assert.ok(Candidate.schema.path('resume.storageKey'));
  assert.ok(Candidate.schema.path('evaluation.overallScore'));
  assert.ok(Candidate.schema.path('evaluation.criteria'));
});
