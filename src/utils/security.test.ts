import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildOtpAuthUri,
  computeTotpCode,
  generateBase32Secret,
  hashPassword,
  signSessionToken,
  verifyPassword,
  verifySessionToken,
  verifyTotpCode,
} from './security.ts';

test('scrypt password hashing verifies correct password and rejects wrong one', () => {
  const hash = hashPassword('StrongP@ss2026');
  assert.notEqual(hash, 'StrongP@ss2026');
  assert.equal(verifyPassword('StrongP@ss2026', hash), true);
  assert.equal(verifyPassword('wrong', hash), false);
});

test('TOTP secret generates valid otpauth URI and verifies 6-digit code within window', () => {
  const secret = generateBase32Secret();
  const uri = buildOtpAuthUri('admin@abraz.iq', secret, 'ABRAZ ISP');
  assert.ok(uri.startsWith('otpauth://totp/'));
  assert.ok(uri.includes(secret));

  const nowMs = 1_760_000_000_000;
  const step = Math.floor(nowMs / 1000 / 30);
  const code = computeTotpCode(secret, step);
  assert.match(code, /^\d{6}$/);
  assert.equal(verifyTotpCode(secret, code, 1, nowMs), true);
  assert.equal(verifyTotpCode(secret, '000000', 0, nowMs), code === '000000');
});

test('session tokens round-trip and reject tampering', () => {
  const tok = signSessionToken({ kind: 'subscriber', sub: '42', subscriberId: 42, subscriberNumber: 'ABZ-1042' }, 600);
  const parsed = verifySessionToken(tok);
  assert.equal(parsed?.kind, 'subscriber');
  assert.equal(parsed?.subscriberId, 42);
  assert.equal(verifySessionToken(tok + 'x'), null);
});
