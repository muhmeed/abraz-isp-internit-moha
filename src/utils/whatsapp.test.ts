import test from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeIraqiPhone,
  buildWhatsAppMessage,
  buildWhatsAppClickToChatUrl,
  detectWhatsAppMessageType,
} from './whatsapp.ts';

test('normalizeIraqiPhone formats Iraqi numbers to international digits', () => {
  assert.equal(normalizeIraqiPhone('0770 123 4567'), '9647701234567');
  assert.equal(normalizeIraqiPhone('+964 780-555-9999'), '9647805559999');
  assert.equal(normalizeIraqiPhone('009647501112222'), '9647501112222');
  assert.equal(normalizeIraqiPhone('7719998888'), '9647719998888');
  assert.equal(normalizeIraqiPhone('96407701234567'), '9647701234567');
});

test('buildWhatsAppMessage adapts to subscription and debt status', () => {
  const base = {
    subscriberName: 'علي حسين',
    subscriberNumber: 'ABZ-1001',
    region: 'المنصور',
    towerName: 'برج المنصور 1',
    packageName: 'باقة فايبر بلس',
    startDate: '2026-12-01',
    endDate: '2026-12-25',
    monthlyPriceIqd: 35000,
    totalDueIqd: 35000,
    totalPaidIqd: 20000,
    remainingIqd: 15000,
    serviceStatus: 'expiring',
  };
  assert.equal(detectWhatsAppMessageType(base), 'expiring');
  const msg = buildWhatsAppMessage(base);
  assert.match(msg, /علي حسين/);
  assert.match(msg, /ABZ-1001/);
  assert.match(msg, /15,000 د\.ع/);
  assert.match(msg, /على وشك الانتهاء/);

  const url = buildWhatsAppClickToChatUrl('0770 123 4567', msg);
  assert.ok(url.startsWith('https://wa.me/9647701234567?text='));
  assert.ok(decodeURIComponent(url.split('?text=')[1]).includes('علي حسين'));
});
