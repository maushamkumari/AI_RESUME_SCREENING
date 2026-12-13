import test from 'node:test';
import assert from 'node:assert/strict';
import { applicationStatus, assertApplicationsOpen, parseApplicationDate } from '../src/lib/application-window.js';

const start = new Date('2030-01-01T10:00:00.000Z');
const end = new Date('2030-01-02T10:00:00.000Z');
const job = { status: 'Open', applicationStartAt: start, applicationEndAt: end };

test('future application window is Upcoming and rejects submissions before opening', () => {
  const now = new Date('2030-01-01T09:59:59.999Z');
  assert.equal(applicationStatus(job, now), 'Upcoming');
  assert.throws(() => assertApplicationsOpen(job, now), { code: 'APPLICATIONS_NOT_OPEN', status: 409 });
});

test('opening instant is inclusive and an in-window application is allowed', () => {
  assert.equal(applicationStatus(job, start), 'Active');
  assert.doesNotThrow(() => assertApplicationsOpen(job, start));
  assert.equal(applicationStatus(job, new Date('2030-01-02T09:59:59.999Z')), 'Active');
});

test('closing instant is exclusive and rejects submissions at or after the deadline', () => {
  const after = new Date(end.getTime() + 1);
  assert.equal(applicationStatus(job, end), 'Expired');
  assert.equal(applicationStatus(job, after), 'Expired');
  assert.throws(() => assertApplicationsOpen(job, end), { code: 'APPLICATION_CLOSED', status: 410 });
  assert.throws(() => assertApplicationsOpen(job, after), { code: 'APPLICATION_CLOSED', status: 410 });
});

test('legacy jobs without dates remain active and closed jobs remain unavailable', () => {
  assert.equal(applicationStatus({ status: 'Open' }, new Date()), 'Active');
  assert.equal(applicationStatus({ ...job, status: 'Closed' }, start), 'Expired');
  assert.throws(() => assertApplicationsOpen({ ...job, status: 'Closed' }, start), { code: 'JOB_UNAVAILABLE', status: 410 });
});

test('date parsing requires an explicit timezone and preserves the instant in UTC', () => {
  assert.equal(parseApplicationDate('2030-01-01T15:30:00+05:30', 'applicationStartAt').toISOString(), '2030-01-01T10:00:00.000Z');
  assert.throws(() => parseApplicationDate('2030-01-01T10:00', 'applicationStartAt'), { code: 'VALIDATION_ERROR', status: 400 });
  assert.throws(() => parseApplicationDate('not-a-date', 'applicationStartAt'), { code: 'VALIDATION_ERROR', status: 400 });
  assert.throws(() => parseApplicationDate('2030-02-30T10:00:00Z', 'applicationStartAt'), { code: 'VALIDATION_ERROR', status: 400 });
});
