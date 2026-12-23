import { formatIqd, getServiceStatusLabel } from './billing.ts';

/**
 * Cleans and normalizes Iraqi phone numbers to international E.164 digits without `+`.
 * Examples:
 * - "0770 123 4567" -> "9647701234567"
 * - "+964 780-123-4567" -> "9647801234567"
 * - "009647501234567" -> "9647501234567"
 * - "7701234567" -> "9647701234567"
 */
export function normalizeIraqiPhone(rawPhone: string): string {
  let digits = rawPhone.replace(/\D+/g, '');
  if (digits.startsWith('00964')) {
    digits = digits.slice(2);
  } else if (digits.startsWith('9640')) {
    digits = '964' + digits.slice(4);
  } else if (digits.startsWith('964')) {
    // already normalized
  } else if (digits.startsWith('0')) {
    digits = '964' + digits.slice(1);
  } else if (digits.length === 10 && digits.startsWith('7')) {
    digits = '964' + digits;
  }
  return digits;
}

export interface WhatsAppTemplateInput {
  subscriberName: string;
  subscriberNumber: string;
  region: string;
  towerName?: string;
  packageName?: string;
  startDate: string;
  endDate: string;
  monthlyPriceIqd: number;
  totalDueIqd: number;
  totalPaidIqd: number;
  remainingIqd: number;
  serviceStatus: string;
  businessName?: string;
}

export function detectWhatsAppMessageType(input: Pick<WhatsAppTemplateInput, 'serviceStatus' | 'remainingIqd'>): 'active' | 'expiring' | 'expired' | 'debt' {
  if (input.serviceStatus === 'expired') return 'expired';
  if (input.serviceStatus === 'expiring') return 'expiring';
  if (input.remainingIqd > 0) return 'debt';
  return 'active';
}

export function buildWhatsAppMessage(
  input: WhatsAppTemplateInput,
  type?: 'active' | 'expiring' | 'expired' | 'debt' | 'receipt',
): string {
  const effectiveType = type ?? detectWhatsAppMessageType(input);
  const statusText = getServiceStatusLabel(input.serviceStatus);
  const brand = input.businessName || 'نظام الأبرز لإدارة خدمات الإنترنت';

  let closingNote = 'اشتراككم ساري المفعول حالياً. نتمنى لكم تجربة تصفح ممتازة.';
  if (effectiveType === 'expiring') {
    closingNote = 'تذكير ودي: اشتراككم على وشك الانتهاء قريباً، يرجى التواصل معنا لتجديد الخدمة دون انقطاع.';
  } else if (effectiveType === 'expired') {
    closingNote = 'إشعار: لقد انتهت مدة اشتراككم، يرجى التواصل لتجديد الاشتراك وإعادة تفعيل الخدمة.';
  } else if (effectiveType === 'debt') {
    closingNote = `تذكير مالي: يوجد مبلغ متبقٍ قدره ${formatIqd(input.remainingIqd)} بذمتكم، نرجو التسديد في أقرب وقت.`;
  } else if (effectiveType === 'receipt') {
    closingNote = 'تم تثبيت الدفعة في سجلاتنا المالية وإصدار الوصل الخاص بكم.';
  }

  const lines = [
    `مرحباً الأستاذ/ ${input.subscriberName}`,
    '',
    'نود إعلامكم بتفاصيل اشتراك الإنترنت الخاص بكم:',
    `رقم المشترك: ${input.subscriberNumber}`,
    `المنطقة: ${input.region}`,
    input.towerName ? `البرج: ${input.towerName}` : null,
    input.packageName ? `الباقة: ${input.packageName}` : null,
    '',
    'تفاصيل الاشتراك:',
    `تاريخ البداية: ${input.startDate}`,
    `تاريخ الانتهاء: ${input.endDate}`,
    `قيمة الاشتراك الشهري: ${formatIqd(input.monthlyPriceIqd)}`,
    `الحالة: ${statusText}`,
    '',
    'التفاصيل المالية:',
    `المبلغ المستحق: ${formatIqd(input.totalDueIqd)}`,
    `المبلغ الواصل: ${formatIqd(input.totalPaidIqd)}`,
    `المبلغ المتبقي: ${formatIqd(input.remainingIqd)}`,
    '',
    closingNote,
    '',
    `شكراً لثقتكم بنا — ${brand}.`,
  ];

  return lines.filter((line): line is string => line !== null).join('\n');
}

export function buildWhatsAppClickToChatUrl(rawPhone: string, message: string): string {
  const normalizedPhone = normalizeIraqiPhone(rawPhone);
  return `https://wa.me/${normalizedPhone}?text=${encodeURIComponent(message)}`;
}
