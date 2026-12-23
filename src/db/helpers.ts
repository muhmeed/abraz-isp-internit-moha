import crypto from 'node:crypto';
import { desc, eq, sql } from 'drizzle-orm';
import { db } from './index.ts';
import {
  auditLogs,
  packages,
  payments,
  receipts,
  sasSyncLogs,
  sasUsersMapping,
  subscribers,
  subscriptions,
  systemSettings,
  towers,
  whatsappLogs,
} from './schema.ts';
import { computeFinancialStatus, computeServiceStatus, formatTodayIso } from '../utils/billing.ts';

export async function recordAuditLog(params: {
  action: string;
  entityType: string;
  entityId: string | number;
  previousValue?: unknown;
  newValue?: unknown;
  outcome?: 'success' | 'failed';
  actorUid: string;
  actorEmail: string;
  details?: string;
}) {
  try {
    await db.insert(auditLogs).values({
      action: params.action,
      entityType: params.entityType,
      entityId: String(params.entityId),
      previousValue: params.previousValue !== undefined ? JSON.stringify(params.previousValue) : '',
      newValue: params.newValue !== undefined ? JSON.stringify(params.newValue) : '',
      outcome: params.outcome ?? 'success',
      actorUid: params.actorUid,
      actorEmail: params.actorEmail,
      details: params.details ?? '',
    });
  } catch (err) {
    console.error('Failed to write audit log:', err);
  }
}

export async function generateNextSubscriberNumber(): Promise<string> {
  const rows = await db
    .select({ id: subscribers.id })
    .from(subscribers)
    .orderBy(desc(subscribers.id))
    .limit(1);
  const nextSeq = (rows[0]?.id ?? 0) + 1001;
  return `ABZ-${nextSeq}`;
}

export function generateUniqueSerial(prefix: string): string {
  const datePart = formatTodayIso().replaceAll('-', '');
  const rand = crypto.randomInt(1000, 9999);
  const suffix = crypto.randomBytes(2).toString('hex').toUpperCase();
  return `${prefix}-${datePart}-${rand}${suffix}`;
}

function shiftDateFromToday(deltaDays: number): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + deltaDays);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/**
 * Seeds initial realistic ISP records once when the database is completely empty.
 * Runs lazily on first authenticated API call (never on server startup).
 */
export async function ensureInitialDataSeeded(actorUid: string, actorEmail: string): Promise<void> {
  const existingTowers = await db.select({ count: sql<number>`count(*)::int` }).from(towers);
  const existingSettings = await db.select({ count: sql<number>`count(*)::int` }).from(systemSettings);

  if ((existingSettings[0]?.count ?? 0) === 0) {
    await db.insert(systemSettings).values({
      businessName: 'ABRAZ — الأبرز لخدمات الإنترنت',
      businessTagline: 'إدارة الشبكات والأبراج والاشتراكات',
      phone: '07701234567',
      address: 'بغداد — المنصور',
      currency: 'IQD',
      receiptFooter: 'شكراً لثقتكم بخدماتنا. هذا الوصل يثبت المبلغ المستلم فعلياً فقط.',
      sasMode: 'mock',
    });
  }

  if ((existingTowers[0]?.count ?? 0) > 0) {
    return;
  }

  const seededTowers = await db
    .insert(towers)
    .values([
      {
        towerNumber: 'TWR-01',
        name: 'برج المنصور الرئيسي',
        region: 'المنصور',
        location: 'تقاطع الرواد — بناية الأمل',
        coordinates: '33.3128, 44.3411',
        status: 'active',
        mikrotikDevice: 'CCR2004-Mansour-01',
        sasNasId: 'NAS-01',
        ipAddress: '10.10.1.1',
        notes: 'خط فايبر رئيسي احتياطي مزدوج',
      },
      {
        towerNumber: 'TWR-02',
        name: 'برج الكرادة الشرقية',
        region: 'الكرادة',
        location: 'شارع 62 — قرب ساحة الواثق',
        coordinates: '33.2981, 44.4265',
        status: 'active',
        mikrotikDevice: 'CCR1036-Karrada-02',
        sasNasId: 'NAS-02',
        ipAddress: '10.10.2.1',
        notes: 'تغطية عالية الكثافة للمحلات السكنية',
      },
      {
        towerNumber: 'TWR-03',
        name: 'برج الأعظمية',
        region: 'الأعظمية',
        location: 'شارع عمر بن عبد العزيز',
        coordinates: '33.3712, 44.3596',
        status: 'maintenance',
        mikrotikDevice: 'RB4011-Adhamiyah-03',
        sasNasId: 'NAS-03',
        ipAddress: '10.10.3.1',
        notes: 'صيانة مجدولة لمبدل الطاقة الاحتياطي',
      },
    ])
    .returning();

  const seededPackages = await db
    .insert(packages)
    .values([
      {
        code: 'PKG-15M',
        name: 'باقة البرونز 15 ميجا',
        downloadMbps: 15,
        uploadMbps: 5,
        durationDays: 30,
        priceIqd: 25000,
        sasProfileId: 'SAS-PROF-101',
        sasProfileName: 'Bronze-15M',
        status: 'active',
        notes: 'مناسبة للاستخدام المنزلي الخفيف',
      },
      {
        code: 'PKG-30M',
        name: 'باقة الفضة 30 ميجا',
        downloadMbps: 30,
        uploadMbps: 10,
        durationDays: 30,
        priceIqd: 35000,
        sasProfileId: 'SAS-PROF-102',
        sasProfileName: 'Silver-30M',
        status: 'active',
        notes: 'الباقة الأكثر طلباً للعائلات',
      },
      {
        code: 'PKG-50M',
        name: 'باقة الذهب 50 ميجا',
        downloadMbps: 50,
        uploadMbps: 20,
        durationDays: 30,
        priceIqd: 50000,
        sasProfileId: 'SAS-PROF-103',
        sasProfileName: 'Gold-50M',
        status: 'active',
        notes: 'للبث والألعاب والعمل عن بُعد',
      },
      {
        code: 'PKG-100M',
        name: 'باقة الفايبر 100 ميجا',
        downloadMbps: 100,
        uploadMbps: 50,
        durationDays: 30,
        priceIqd: 75000,
        sasProfileId: 'SAS-PROF-104',
        sasProfileName: 'Fiber-100M',
        status: 'active',
        notes: 'للشركات والمكاتب ذات الضغط العالي',
      },
    ])
    .returning();

  const samples = [
    { num: 'ABZ-1001', name: 'حسين علي جاسم', phone: '07701122334', region: 'المنصور', tower: seededTowers[0], pkg: seededPackages[1], sas: 'hussein.ali', start: -15, end: 15, paid: 35000, statusOverride: undefined, method: 'cash', online: 'online' },
    { num: 'ABZ-1002', name: 'أحمد كريم محمد', phone: '07802233445', region: 'المنصور', tower: seededTowers[0], pkg: seededPackages[2], sas: 'ahmed.karim', start: -28, end: 2, paid: 25000, statusOverride: undefined, method: 'e_wallet', online: 'online' },
    { num: 'ABZ-1003', name: 'زينب سعدون رضا', phone: '07713344556', region: 'الكرادة', tower: seededTowers[1], pkg: seededPackages[3], sas: 'zainab.saad', start: -20, end: 10, paid: 75000, statusOverride: undefined, method: 'bank_transfer', online: 'online' },
    { num: 'ABZ-1004', name: 'مصطفى طارق حسن', phone: '07504455667', region: 'الكرادة', tower: seededTowers[1], pkg: seededPackages[0], sas: 'mustafa.tariq', start: -35, end: -5, paid: 0, statusOverride: undefined, method: 'cash', online: 'offline' },
    { num: 'ABZ-1005', name: 'عمر فاضل عبد الله', phone: '07725566778', region: 'الأعظمية', tower: seededTowers[2], pkg: seededPackages[1], sas: 'omar.fadhil', start: -10, end: 20, paid: 15000, statusOverride: undefined, method: 'cash', online: 'online' },
    { num: 'ABZ-1006', name: 'سارة حميد ناصر', phone: '07816677889', region: 'المنصور', tower: seededTowers[0], pkg: seededPackages[0], sas: 'sara.hameed', start: -29, end: 1, paid: 25000, statusOverride: undefined, method: 'e_wallet', online: 'offline' },
    { num: 'ABZ-1007', name: 'محمد رضا كاظم', phone: '07737788990', region: 'الكرادة', tower: seededTowers[1], pkg: seededPackages[2], sas: 'mohammed.reza', start: -18, end: 12, paid: 50000, statusOverride: 'suspended', method: 'cash', online: 'offline' },
    { num: 'ABZ-1008', name: 'نور الهدى صباح', phone: '07828899001', region: 'الأعظمية', tower: seededTowers[2], pkg: seededPackages[1], sas: 'noor.sabah', start: -33, end: -3, paid: 10000, statusOverride: undefined, method: 'cash', online: 'offline' },
  ];

  for (const s of samples) {
    const startDate = shiftDateFromToday(s.start);
    const endDate = shiftDateFromToday(s.end);
    const totalDueIqd = s.pkg.priceIqd;
    const serviceStatus = computeServiceStatus({ endDate, currentStatus: s.statusOverride });
    const financialStatus = computeFinancialStatus({ totalDueIqd, totalPaidIqd: s.paid, endDate });

    const [createdSub] = await db
      .insert(subscribers)
      .values({
        subscriberNumber: s.num,
        fullName: s.name,
        phone: s.phone,
        region: s.region,
        towerId: s.tower.id,
        packageId: s.pkg.id,
        sasUsername: s.sas,
        sasUserId: `SAS-U-${s.num.split('-')[1]}`,
        monthlyPriceIqd: s.pkg.priceIqd,
        startDate,
        endDate,
        totalDueIqd,
        totalPaidIqd: s.paid,
        serviceStatus,
        financialStatus,
        notes: s.statusOverride === 'suspended' ? 'إيقاف إداري بناءً على طلب المشترك.' : '',
      })
      .returning();

    const [subPeriod] = await db
      .insert(subscriptions)
      .values({
        subscriberId: createdSub.id,
        packageId: s.pkg.id,
        towerId: s.tower.id,
        startDate,
        endDate,
        priceIqd: s.pkg.priceIqd,
        status: serviceStatus,
        isCurrent: true,
      })
      .returning();

    await db.insert(sasUsersMapping).values({
      subscriberId: createdSub.id,
      sasUserId: createdSub.sasUserId!,
      sasUsername: s.sas,
      sasNasId: s.tower.sasNasId ?? '',
      sasProfileId: s.pkg.sasProfileId ?? '',
      onlineStatus: s.online,
      lastSasStatus: serviceStatus,
      lastSasExpiry: endDate,
      syncConflict: false,
    });

    if (s.paid > 0) {
      const receiptNumber = generateUniqueSerial('RCP');
      const paymentNumber = generateUniqueSerial('PAY');
      const [payRow] = await db
        .insert(payments)
        .values({
          paymentNumber,
          subscriberId: createdSub.id,
          subscriptionId: subPeriod.id,
          amountIqd: s.paid,
          currency: 'IQD',
          paymentMethod: s.method,
          receiptNumber,
          notes: s.paid < totalDueIqd ? 'دفعة جزئية' : 'تسديد كامل الاشتراك',
          performedByUid: actorUid,
          paidAt: new Date(Date.now() - Math.abs(s.start) * 43_200_000),
        })
        .returning();

      await db.insert(receipts).values({
        receiptNumber,
        subscriberId: createdSub.id,
        paymentId: payRow.id,
        subscriberNameSnapshot: s.name,
        subscriberNumberSnapshot: s.num,
        phoneSnapshot: s.phone,
        regionSnapshot: s.region,
        towerNameSnapshot: s.tower.name,
        packageNameSnapshot: s.pkg.name,
        monthlyPriceIqd: s.pkg.priceIqd,
        paidAmountIqd: s.paid,
        remainingAmountIqd: Math.max(0, totalDueIqd - s.paid),
        paymentType: s.paid < totalDueIqd ? 'partial' : 'full',
        startDate,
        endDate,
        paymentMethod: s.method,
        operatorName: 'المشغّل العام (ABRAZ)',
        notes: s.paid < totalDueIqd ? 'دفعة جزئية — يتبقى مبلغ بذمة المشترك' : 'تسديد كامل',
        issuedAt: payRow.paidAt,
      });
    }
  }

  // Add one sample WhatsApp click-to-chat log
  const firstSub = await db.select().from(subscribers).where(eq(subscribers.subscriberNumber, 'ABZ-1002'));
  if (firstSub[0]) {
    await db.insert(whatsappLogs).values({
      subscriberId: firstSub[0].id,
      phoneUsed: '9647802233445',
      messageType: 'expiring',
      messageBody: 'تذكير ودي: اشتراككم على وشك الانتهاء قريباً.',
      status: 'opened_click_to_chat',
      performedByUid: actorUid,
    });
  }

  await db.insert(sasSyncLogs).values({
    syncType: 'manual',
    status: 'success',
    recordsProcessed: samples.length,
    conflictsCount: 0,
    failedCount: 0,
    errorSummary: 'مزامنة مبدئية عبر محوّل المحاكاة الآمن.',
    performedByUid: actorUid,
    completedAt: new Date(),
  });

  await recordAuditLog({
    action: 'seed_initial_data',
    entityType: 'system',
    entityId: 'init',
    details: 'تهيئة البيانات الأساسية للأبراج والباقات والمشتركين لأول تشغيل.',
    actorUid,
    actorEmail,
  });
}
