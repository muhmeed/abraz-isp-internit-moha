export type ServiceStatus = 'active' | 'expiring' | 'expired' | 'suspended' | 'needs_sync';
export type FinancialStatus = 'paid' | 'partial' | 'unpaid' | 'overdue';
export type PaymentType = 'full' | 'partial' | 'debt_payment';

/**
 * Calculates remaining debt cleanly.
 * Never returns negative debt as "owed"; credit balance is reported separately.
 */
export function calculateRemainingBalance(totalDueIqd: number, totalPaidIqd: number): {
  remainingIqd: number;
  creditIqd: number;
} {
  const due = Math.max(0, Math.round(totalDueIqd));
  const paid = Math.max(0, Math.round(totalPaidIqd));
  const diff = due - paid;
  return {
    remainingIqd: diff > 0 ? diff : 0,
    creditIqd: diff < 0 ? Math.abs(diff) : 0,
  };
}

/**
 * Computes days remaining between reference date (YYYY-MM-DD) and end date (YYYY-MM-DD).
 */
export function calculateDaysRemaining(endDateStr: string, referenceDateStr?: string): number {
  const end = parseIsoDateUtc(endDateStr);
  const ref = referenceDateStr ? parseIsoDateUtc(referenceDateStr) : getTodayUtc();
  const msPerDay = 86_400_000;
  return Math.floor((end.getTime() - ref.getTime()) / msPerDay);
}

/**
 * Determines SERVICE status independently of financial debt.
 * Debt NEVER automatically marks a subscription as expired or suspended.
 */
export function computeServiceStatus(params: {
  endDate: string;
  currentStatus?: ServiceStatus | string;
  referenceDate?: string;
}): ServiceStatus {
  if (params.currentStatus === 'suspended') {
    return 'suspended';
  }
  if (params.currentStatus === 'needs_sync') {
    return 'needs_sync';
  }
  const days = calculateDaysRemaining(params.endDate, params.referenceDate);
  if (days < 0) return 'expired';
  if (days <= 3) return 'expiring';
  return 'active';
}

/**
 * Determines FINANCIAL status strictly from amounts and due date.
 */
export function computeFinancialStatus(params: {
  totalDueIqd: number;
  totalPaidIqd: number;
  endDate: string;
  referenceDate?: string;
}): FinancialStatus {
  const { remainingIqd } = calculateRemainingBalance(params.totalDueIqd, params.totalPaidIqd);
  if (remainingIqd === 0) return 'paid';

  const daysRemaining = calculateDaysRemaining(params.endDate, params.referenceDate);
  if (params.totalPaidIqd > 0) {
    return daysRemaining < 0 ? 'overdue' : 'partial';
  }
  return daysRemaining < 0 ? 'overdue' : 'unpaid';
}

/**
 * Classifies a receipt payment strictly so partial payments never appear as full.
 */
export function classifyReceiptPayment(params: {
  paidAmountIqd: number;
  remainingAfterPaymentIqd: number;
  isDebtRepayment?: boolean;
}): PaymentType {
  if (params.isDebtRepayment) return 'debt_payment';
  if (params.remainingAfterPaymentIqd > 0) return 'partial';
  return 'full';
}

/**
 * Adds months cleanly to an ISO date (YYYY-MM-DD), handling renewal from either
 * today (if already expired) or the current end date (if still active).
 */
export function calculateRenewalEndDate(params: {
  currentEndDate: string;
  monthsCount: number;
  referenceDate?: string;
}): { startDate: string; newEndDate: string } {
  const months = Math.max(1, Math.min(24, Math.floor(params.monthsCount)));
  const today = params.referenceDate ? parseIsoDateUtc(params.referenceDate) : getTodayUtc();
  const currentEnd = parseIsoDateUtc(params.currentEndDate);
  const baseDate = currentEnd.getTime() > today.getTime() ? currentEnd : today;

  const target = new Date(Date.UTC(baseDate.getUTCFullYear(), baseDate.getUTCMonth(), baseDate.getUTCDate()));
  const targetDay = target.getUTCDate();
  target.setUTCMonth(target.getUTCMonth() + months);
  // Handle end-of-month rollover (e.g. Jan 31 + 1 month -> Feb 28)
  if (target.getUTCDate() !== targetDay) {
    target.setUTCDate(0);
  }

  return {
    startDate: formatIsoDateUtc(baseDate),
    newEndDate: formatIsoDateUtc(target),
  };
}

/**
 * Calculates end date automatically from an explicit start date and number of months.
 * Used when adding a new subscriber so operators never have to calculate dates manually.
 */
export function calculateEndDateFromStart(startDateStr: string, monthsCount: number): string {
  const months = Math.max(1, Math.min(36, Math.floor(monthsCount || 1)));
  const start = parseIsoDateUtc(startDateStr);
  const target = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), start.getUTCDate()));
  const targetDay = target.getUTCDate();
  target.setUTCMonth(target.getUTCMonth() + months);
  if (target.getUTCDate() !== targetDay) {
    target.setUTCDate(0);
  }
  return formatIsoDateUtc(target);
}

/**
 * Estimates elapsed subscription months between start and end date (minimum 1).
 */
export function estimateMonthsBetweenDates(startDateStr: string, endDateStr: string): number {
  const days = calculateDaysRemaining(endDateStr, startDateStr);
  if (days <= 0) return 1;
  return Math.max(1, Math.round(days / 30));
}

export function formatIqd(amount: number): string {
  return `${new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 }).format(Math.round(amount))} د.ع`;
}

export function getServiceStatusLabel(status: string): string {
  switch (status) {
    case 'active':
      return 'نشط';
    case 'expiring':
      return 'قريب الانتهاء';
    case 'expired':
      return 'منتهي';
    case 'suspended':
      return 'موقوف';
    case 'needs_sync':
      return 'يحتاج مزامنة';
    default:
      return 'غير معروف';
  }
}

export function getFinancialStatusLabel(status: string): string {
  switch (status) {
    case 'paid':
      return 'مسدد';
    case 'partial':
      return 'مدفوع جزئياً';
    case 'unpaid':
      return 'غير مسدد';
    case 'overdue':
      return 'متأخر مالياً';
    default:
      return 'غير محدد';
  }
}

export function getPaymentMethodLabel(method: string): string {
  switch (method) {
    case 'cash':
      return 'نقداً';
    case 'bank_transfer':
      return 'تحويل إلكتروني';
    case 'e_wallet':
      return 'محفظة إلكترونية';
    case 'other':
      return 'أخرى';
    default:
      return method;
  }
}

export function formatTodayIso(): string {
  return formatIsoDateUtc(getTodayUtc());
}

function getTodayUtc(): Date {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
}

function parseIsoDateUtc(dateStr: string): Date {
  const [y, m, d] = dateStr.slice(0, 10).split('-').map(Number);
  return new Date(Date.UTC(y, (m || 1) - 1, d || 1));
}

function formatIsoDateUtc(d: Date): string {
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}
