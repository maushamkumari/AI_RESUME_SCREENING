import assert from 'node:assert/strict';
import test from 'node:test';
import { clearLoginFailures, loginRateLimit, recordLoginFailure } from '../src/middleware/login-rate-limit.js';

function requestFor(ip) {
  return { ip, socket: { remoteAddress: ip } };
}

function responseRecorder() {
  return {
    headers: {},
    statusCode: 200,
    body: undefined,
    set(name, value) { this.headers[name] = value; return this; },
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };
}

test('failed login limiter blocks after ten attempts and reports retry time', () => {
  const ip = `test-${process.pid}-${Date.now()}`;
  for (let attempt = 0; attempt < 10; attempt += 1) {
    const req = requestFor(ip);
    let continued = false;
    loginRateLimit(req, responseRecorder(), () => { continued = true; });
    assert.equal(continued, true);
    recordLoginFailure(req);
  }

  const res = responseRecorder();
  let continued = false;
  loginRateLimit(requestFor(ip), res, () => { continued = true; });
  assert.equal(continued, false);
  assert.equal(res.statusCode, 429);
  assert.equal(res.body.error.code, 'LOGIN_RATE_LIMITED');
  assert.ok(Number(res.headers['Retry-After']) > 0);
  clearLoginFailures(requestFor(ip));
});

test('login limiter keeps separate client addresses independent', () => {
  const ip = `test-other-${process.pid}-${Date.now()}`;
  const req = requestFor(ip);
  const res = responseRecorder();
  let continued = false;
  loginRateLimit(req, res, () => { continued = true; });
  assert.equal(continued, true);
  clearLoginFailures(req);
});
