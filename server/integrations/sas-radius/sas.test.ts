import test from 'node:test';
import assert from 'node:assert/strict';
import { renewSasSubscription, fetchSasProfiles } from './sasOperations.ts';
import { getSasConfigStatus } from './sasAuth.ts';

test('SAS config defaults to mock mode with missing requirements disclosed', () => {
  const status = getSasConfigStatus();
  assert.equal(status.mode, 'mock');
  assert.equal(status.version, 'v4.60.0');
  assert.equal(status.docsAttached, false);
  assert.ok(status.missingRequirements.length > 0);
});

test('SAS renewal adapter handles simulated failure cleanly without faking success', async () => {
  const failRes = await renewSasSubscription({
    idempotencyKey: 'TEST-FAIL-1',
    sasUsername: 'test.user',
    newEndDate: '2027-01-30',
    simulateFailure: true,
  });
  assert.equal(failRes.ok, false);
  assert.ok(failRes.errorCode);

  const okRes = await renewSasSubscription({
    idempotencyKey: 'TEST-OK-1',
    sasUsername: 'test.user',
    newEndDate: '2027-01-30',
    simulateFailure: false,
  });
  assert.equal(okRes.ok, true);
  assert.equal(okRes.data?.confirmedEndDate, '2027-01-30');
});

test('SAS profiles adapter returns structured mock profiles', async () => {
  const res = await fetchSasProfiles('TEST-PROF-1');
  assert.equal(res.ok, true);
  assert.ok(Array.isArray(res.data) && res.data.length > 0);
});
