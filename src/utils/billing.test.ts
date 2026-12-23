import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateRemainingBalance,
  calculateDaysRemaining,
  computeServiceStatus,
  computeFinancialStatus,
  classifyReceiptPayment,
  calculateRenewalEndDate,
} from './billing.ts';

test('calculateRemainingBalance computes debt and credit accurately', () => {
  assert.deepEqual(calculateRemainingBalance(35000, 20000), { remainingIqd: 15000, creditIqd: 0 });
  assert.deepEqual(calculateRemainingBalance(35000, 35000), { remainingIqd: 0, creditIqd: 0 });
  assert.deepEqual(calculateRemainingBalance(35000, 40000), { remainingIqd: 0, creditIqd: 5000 });
});

test('service status stays independent of financial debt', () => {
  const status = computeServiceStatus({ endDate: '2026-12-30', referenceDate: '2026-12-23' });
  assert.equal(status, 'active');

  const finStatus = computeFinancialStatus({
    totalDueIqd: 45000,
    totalPaidIqd: 0,
    endDate: '2026-12-30',
    referenceDate: '2026-12-23',
  });
  assert.equal(finStatus, 'unpaid');
});

test('expiring triggers at 3 days or less and expired below 0', () => {
  assert.equal(calculateDaysRemaining('2026-12-26', '2026-12-23'), 3);
  assert.equal(computeServiceStatus({ endDate: '2026-12-26', referenceDate: '2026-12-23' }), 'expiring');
  assert.equal(computeServiceStatus({ endDate: '2026-12-22', referenceDate: '2026-12-23' }), 'expired');
  assert.equal(
    computeServiceStatus({ endDate: '2026-12-30', currentStatus: 'suspended', referenceDate: '2026-12-23' }),
    'suspended',
  );
});

test('partial receipts never classify as full payment', () => {
  assert.equal(classifyReceiptPayment({ paidAmountIqd: 20000, remainingAfterPaymentIqd: 15000 }), 'partial');
  assert.equal(classifyReceiptPayment({ paidAmountIqd: 35000, remainingAfterPaymentIqd: 0 }), 'full');
  assert.equal(classifyReceiptPayment({ paidAmountIqd: 15000, remainingAfterPaymentIqd: 0, isDebtRepayment: true }), 'debt_payment');
});

test('calculateRenewalEndDate handles active extension, expired reset, and month rollover', () => {
  assert.deepEqual(
    calculateRenewalEndDate({ currentEndDate: '2026-12-30', monthsCount: 1, referenceDate: '2026-12-23' }),
    { startDate: '2026-12-30', newEndDate: '2027-01-30' },
  );
  assert.deepEqual(
    calculateRenewalEndDate({ currentEndDate: '2026-12-10', monthsCount: 3, referenceDate: '2026-12-23' }),
    { startDate: '2026-12-23', newEndDate: '2027-03-23' },
  );
  assert.deepEqual(
    calculateRenewalEndDate({ currentEndDate: '2027-01-31', monthsCount: 1, referenceDate: '2027-01-10' }),
    { startDate: '2027-01-31', newEndDate: '2027-02-28' },
  );
});

test('calculateEndDateFromStart and estimateMonthsBetweenDates compute accurately', async () => {
  const { calculateEndDateFromStart, estimateMonthsBetweenDates } = await import('./billing.ts');
  assert.equal(calculateEndDateFromStart('2026-12-23', 1), '2027-01-23');
  assert.equal(calculateEndDateFromStart('2026-12-23', 3), '2027-03-23');
  assert.equal(calculateEndDateFromStart('2027-01-31', 1), '2027-02-28');
  assert.equal(estimateMonthsBetweenDates('2026-12-01', '2027-03-01'), 3);
  assert.equal(estimateMonthsBetweenDates('2026-12-01', '2026-12-31'), 1);
});
