import { HttpError } from './validation.js';

const ISO_DATETIME_WITH_ZONE = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/;

export function parseApplicationDate(value, field) {
  if (typeof value !== 'string') {
    throw new HttpError(400, 'VALIDATION_ERROR', `${field} must be an ISO date-time with a timezone.`);
  }
  const parts = value.match(ISO_DATETIME_WITH_ZONE);
  if (!parts) throw new HttpError(400, 'VALIDATION_ERROR', `${field} must be an ISO date-time with a timezone.`);
  const [, year, month, day, hour, minute, second] = parts.map(Number);
  const calendarDate = new Date(0);
  calendarDate.setUTCFullYear(year, month - 1, day);
  calendarDate.setUTCHours(hour, minute, second, 0);
  if (calendarDate.getUTCFullYear() !== year || calendarDate.getUTCMonth() !== month - 1 || calendarDate.getUTCDate() !== day || hour > 23 || minute > 59 || second > 59) {
    throw new HttpError(400, 'VALIDATION_ERROR', `${field} must be a valid date-time.`);
  }
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) {
    throw new HttpError(400, 'VALIDATION_ERROR', `${field} must be a valid date-time.`);
  }
  return date;
}

export function applicationStatus(job, now = new Date()) {
  if (job.isDeleted || job.status !== 'Open') return 'Expired';
  const start = job.applicationStartAt ? new Date(job.applicationStartAt).getTime() : null;
  const end = job.applicationEndAt ? new Date(job.applicationEndAt).getTime() : null;

  // Jobs created before the application window feature remain available.
  if (start === null && end === null) return 'Active';
  if (start === null || end === null) return 'Expired';
  if (now.getTime() < start) return 'Upcoming';
  if (now.getTime() >= end) return 'Expired';
  return 'Active';
}

export function assertApplicationsOpen(job, now = new Date()) {
  if (job.status !== 'Open') {
    throw new HttpError(410, 'JOB_UNAVAILABLE', 'This job is no longer accepting applications.');
  }

  const status = applicationStatus(job, now);
  if (status === 'Upcoming') {
    throw new HttpError(409, 'APPLICATIONS_NOT_OPEN', 'Applications are not open yet.');
  }
  if (status === 'Expired') {
    throw new HttpError(410, 'APPLICATION_CLOSED', 'Application closed — the deadline for this job has passed.');
  }
}

export function serializeJobWindow(job, now = new Date()) {
  return {
    ...(typeof job.toJSON === 'function' ? job.toJSON() : job),
    applicationStatus: applicationStatus(job, now),
  };
}
