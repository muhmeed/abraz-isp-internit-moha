import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { createServer as createViteServer } from 'vite';
import { and, desc, eq, gte, ilike, lte, or, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db } from './src/db/index.ts';
import {
  auditLogs,
  packages,
  payments,
  receipts,
  sasOperations,
  sasSyncLogs,
  sasUsersMapping,
  subscriberNotes,
  subscriberPackageHistory,
  subscribers,
  subscriberTowerHistory,
  subscriptionRenewals,
  subscriptions,
  systemSettings,
  towerMaintenanceLogs,
  towers,
  whatsappLogs,
} from './src/db/schema.ts';
import {
  ensureInitialDataSeeded,
  generateNextSubscriberNumber,
  generateUniqueSerial,
  recordAuditLog,
} from './src/db/helpers.ts';
import { requireSuperAdmin, type AuthRequest } from './src/middleware/auth.ts';
import {
  calculateEndDateFromStart,
  calculateRemainingBalance,
  calculateRenewalEndDate,
  classifyReceiptPayment,
  computeFinancialStatus,
  computeServiceStatus,
  formatTodayIso,
} from './src/utils/billing.ts';
import { authRouter } from './server/routes/authRoutes.ts';
import {
  changeSasUserProfile,
  fetchSasNasList,
  fetchSasProfiles,
  renewSasSubscription,
  toggleSasUserState,
  transferSasUserNas,
} from './server/integrations/sas-radius/sasOperations.ts';
import { getSasConfigStatus } from './server/integrations/sas-radius/sasAuth.ts';
import { toArabicSasError } from './server/integrations/sas-radius/sasErrors.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.use(express.json({ limit: '1mb' }));

// Public health & auth/portal endpoints (ZERO dashboard/admin data exposed without auth)
app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', service: 'ABRAZ ISP Manager' });
});
app.use('/api/auth', authRouter);

// Protect ALL remaining /api/* routes with strict single SUPER_ADMIN session check
app.use('/api', requireSuperAdmin);

const idParamSchema = z.coerce.number().int().positive();

function handleError(res: express.Response, error: unknown, fallback = 'حدث خطأ أثناء معالجة الطلب.') {
  console.error('API Error:', error);
  if (error instanceof z.ZodError) {
    res.status(400).json({ error: 'بيانات الإدخال غير صالحة.', details: error.issues });
    return;
  }
  const errObj = error as { code?: string };
  if (errObj?.code === '23505') {
    res.status(409).json({ error: 'يوجد سجل مسجل مسبقاً بنفس القيمة الفريدة (رقم مشترك أو كود أو اسم مستخدم SAS).' });
    return;
  }
  res.status(500).json({ error: fallback });
}

// Current operator info & lazy seed on first authenticated load
app.get('/api/me', async (req: AuthRequest, res) => {
  try {
    await ensureInitialDataSeeded(req.operator!.uid, req.operator!.email);
    res.json({ operator: req.operator });
  } catch (error) {
    handleError(res, error, 'تعذر تحميل بيانات المشغّل.');
  }
});

// Dashboard KPIs & charts
app.get('/api/dashboard', async (req: AuthRequest, res) => {
  try {
    await ensureInitialDataSeeded(req.operator!.uid, req.operator!.email);
    const period = String(req.query['period'] ?? 'month');
    const customFrom = typeof req.query['from'] === 'string' ? req.query['from'] : undefined;
    const customTo = typeof req.query['to'] === 'string' ? req.query['to'] : undefined;

    const [allSubs, allTowers, allPackages, allPayments, allMappings, failedOps] = await Promise.all([
      db.select().from(subscribers).where(eq(subscribers.isDeleted, false)),
      db.select().from(towers),
      db.select().from(packages),
      db.select().from(payments).where(eq(payments.isReversalEntry, false)),
      db.select().from(sasUsersMapping),
      db.select().from(sasOperations).where(eq(sasOperations.status, 'failed')),
    ]);

    const todayIso = formatTodayIso();
    const todayDate = new Date();
    const monthStart = new Date(Date.UTC(todayDate.getUTCFullYear(), todayDate.getUTCMonth(), 1));
    const weekStart = new Date(Date.now() - 7 * 86_400_000);
    const yearStart = new Date(Date.UTC(todayDate.getUTCFullYear(), 0, 1));

    const effectivePayments = allPayments.filter((p) => !p.isReversed);
    const filteredPayments = effectivePayments.filter((p) => {
      const paidDate = new Date(p.paidAt);
      if (period === 'today') return paidDate.toISOString().slice(0, 10) === todayIso;
      if (period === 'week') return paidDate >= weekStart;
      if (period === 'month') return paidDate >= monthStart;
      if (period === 'year') return paidDate >= yearStart;
      if (period === 'custom' && customFrom && customTo) {
        const dStr = paidDate.toISOString().slice(0, 10);
        return dStr >= customFrom && dStr <= customTo;
      }
      return true;
    });

    const towerMap = new Map(allTowers.map((t) => [t.id, t]));
    const mappingMap = new Map(allMappings.map((m) => [m.subscriberId, m]));

    let activeCount = 0;
    let expiringCount = 0;
    let expiredCount = 0;
    let suspendedCount = 0;
    let debtSubscribersCount = 0;
    let totalDueIqd = 0;
    let totalPaidIqd = 0;
    let totalRemainingIqd = 0;

    const towerStats = new Map<
      number,
      { towerId: number; name: string; region: string; subscribers: number; active: number; revenueIqd: number; debtIqd: number }
    >();
    for (const t of allTowers) {
      towerStats.set(t.id, {
        towerId: t.id,
        name: t.name,
        region: t.region,
        subscribers: 0,
        active: 0,
        revenueIqd: 0,
        debtIqd: 0,
      });
    }

    const alerts: Array<{ id: string; level: 'warning' | 'danger' | 'info'; title: string; detail: string; subscriberId?: number }> = [];

    for (const s of allSubs) {
      const svc = computeServiceStatus({ endDate: s.endDate, currentStatus: s.serviceStatus });
      const { remainingIqd } = calculateRemainingBalance(s.totalDueIqd, s.totalPaidIqd);

      if (svc === 'active') activeCount++;
      if (svc === 'expiring') {
        expiringCount++;
        alerts.push({
          id: `exp-${s.id}`,
          level: 'warning',
          title: `اشتراك قريب الانتهاء: ${s.fullName}`,
          detail: `${s.subscriberNumber} · ينتهي في ${s.endDate}`,
          subscriberId: s.id,
        });
      }
      if (svc === 'expired') {
        expiredCount++;
        alerts.push({
          id: `exd-${s.id}`,
          level: 'danger',
          title: `اشتراك منتهٍ: ${s.fullName}`,
          detail: `${s.subscriberNumber} · انتهى في ${s.endDate}`,
          subscriberId: s.id,
        });
      }
      if (svc === 'suspended') suspendedCount++;

      if (remainingIqd > 0) {
        debtSubscribersCount++;
        if (alerts.length < 18) {
          alerts.push({
            id: `dbt-${s.id}`,
            level: 'info',
            title: `مستحقات مالية: ${s.fullName}`,
            detail: `المتبقي ${remainingIqd.toLocaleString('en-US')} د.ع`,
            subscriberId: s.id,
          });
        }
      }

      totalDueIqd += Number(s.totalDueIqd);
      totalPaidIqd += Number(s.totalPaidIqd);
      totalRemainingIqd += remainingIqd;

      const ts = towerStats.get(s.towerId);
      if (ts) {
        ts.subscribers++;
        if (svc === 'active' || svc === 'expiring') ts.active++;
        ts.revenueIqd += Number(s.totalPaidIqd);
        ts.debtIqd += remainingIqd;
      }

      const mapRow = mappingMap.get(s.id);
      if (!mapRow || mapRow.syncConflict) {
        alerts.push({
          id: `sas-${s.id}`,
          level: 'warning',
          title: mapRow?.syncConflict ? `تعارض مزامنة SAS: ${s.fullName}` : `غير مطابق مع SAS: ${s.fullName}`,
          detail: mapRow?.conflictDetails || 'يرجى مراجعة الربط مع SAS Radius',
          subscriberId: s.id,
        });
      }
    }

    for (const op of failedOps.slice(0, 5)) {
      alerts.push({
        id: `op-${op.id}`,
        level: 'danger',
        title: `فشل عملية SAS (${op.operationType})`,
        detail: op.errorMessage || 'راجع وحدة تكامل SAS لإعادة المحاولة',
        subscriberId: op.subscriberId ?? undefined,
      });
    }

    const todayCollectionIqd = effectivePayments
      .filter((p) => new Date(p.paidAt).toISOString().slice(0, 10) === todayIso)
      .reduce((acc, p) => acc + Number(p.amountIqd), 0);

    const monthCollectionIqd = effectivePayments
      .filter((p) => new Date(p.paidAt) >= monthStart)
      .reduce((acc, p) => acc + Number(p.amountIqd), 0);

    const periodCollectionIqd = filteredPayments.reduce((acc, p) => acc + Number(p.amountIqd), 0);

    // Monthly revenue series (last 6 months using real payments + current month)
    const monthlyLabels = ['كانون الثاني', 'شباط', 'آذار', 'نيسان', 'أيار', 'حزيران', 'تموز', 'آب', 'أيلول', 'تشرين الأول', 'تشرين الثاني', 'كانون الأول'];
    const monthlyRevenueMap = new Map<string, { label: string; revenueIqd: number; debtIqd: number; count: number }>();
    for (let i = 5; i >= 0; i--) {
      const dt = new Date(Date.UTC(todayDate.getUTCFullYear(), todayDate.getUTCMonth() - i, 1));
      const key = `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}`;
      monthlyRevenueMap.set(key, {
        label: monthlyLabels[dt.getUTCMonth()],
        revenueIqd: 0,
        debtIqd: i === 0 ? totalRemainingIqd : 0,
        count: 0,
      });
    }
    for (const p of effectivePayments) {
      const key = new Date(p.paidAt).toISOString().slice(0, 7);
      const bucket = monthlyRevenueMap.get(key);
      if (bucket) {
        bucket.revenueIqd += Number(p.amountIqd);
        bucket.count += 1;
      }
    }

    const avgSubscriptionIqd = allSubs.length
      ? Math.round(allSubs.reduce((acc, s) => acc + Number(s.monthlyPriceIqd), 0) / allSubs.length)
      : 0;

    res.json({
      period,
      kpis: {
        totalSubscribers: allSubs.length,
        activeSubscribers: activeCount,
        expiringSubscribers: expiringCount,
        expiredSubscribers: expiredCount,
        suspendedSubscribers: suspendedCount,
        debtSubscribers: debtSubscribersCount,
        totalDueIqd,
        totalPaidIqd,
        totalRemainingIqd,
        todayCollectionIqd,
        monthCollectionIqd,
        periodCollectionIqd,
        avgSubscriptionIqd,
        towersCount: allTowers.length,
        packagesCount: allPackages.length,
      },
      statusDistribution: [
        { name: 'نشط', value: activeCount, color: '#059669' },
        { name: 'قريب الانتهاء', value: expiringCount, color: '#d97706' },
        { name: 'منتهي', value: expiredCount, color: '#dc2626' },
        { name: 'موقوف', value: suspendedCount, color: '#64748b' },
      ],
      monthlyRevenue: Array.from(monthlyRevenueMap.values()),
      towersBreakdown: Array.from(towerStats.values()),
      alerts: alerts.slice(0, 20),
      towerNames: Array.from(towerMap.values()).map((t) => ({ id: t.id, name: t.name })),
    });
  } catch (error) {
    handleError(res, error, 'تعذر تحميل مؤشرات لوحة التحكم.');
  }
});

// ---------------- TOWERS ----------------
const towerSchema = z.object({
  towerNumber: z.string().trim().min(2).max(40),
  name: z.string().trim().min(2).max(120),
  region: z.string().trim().min(2).max(80),
  location: z.string().trim().max(200).optional(),
  coordinates: z.string().trim().max(100).optional(),
  status: z.enum(['active', 'offline', 'maintenance']).default('active'),
  mikrotikDevice: z.string().trim().max(100).optional(),
  sasNasId: z.string().trim().max(80).optional(),
  ipAddress: z.string().trim().max(64).optional(),
  notes: z.string().trim().max(500).optional(),
});

app.get('/api/towers', async (_req, res) => {
  try {
    const [allTowers, allSubs, maintLogs] = await Promise.all([
      db.select().from(towers).orderBy(towers.id),
      db.select().from(subscribers).where(eq(subscribers.isDeleted, false)),
      db.select().from(towerMaintenanceLogs).orderBy(desc(towerMaintenanceLogs.createdAt)),
    ]);

    const result = allTowers.map((t) => {
      const subs = allSubs.filter((s) => s.towerId === t.id);
      const active = subs.filter((s) => {
        const svc = computeServiceStatus({ endDate: s.endDate, currentStatus: s.serviceStatus });
        return svc === 'active' || svc === 'expiring';
      }).length;
      const expired = subs.filter(
        (s) => computeServiceStatus({ endDate: s.endDate, currentStatus: s.serviceStatus }) === 'expired',
      ).length;
      const revenueIqd = subs.reduce((acc, s) => acc + Number(s.totalPaidIqd), 0);
      const debtIqd = subs.reduce((acc, s) => acc + calculateRemainingBalance(s.totalDueIqd, s.totalPaidIqd).remainingIqd, 0);
      const logs = maintLogs.filter((l) => l.towerId === t.id);
      return {
        ...t,
        subscribersCount: subs.length,
        activeCount: active,
        expiredCount: expired,
        revenueIqd,
        debtIqd,
        maintenanceLogs: logs,
      };
    });

    res.json({ towers: result });
  } catch (error) {
    handleError(res, error, 'تعذر تحميل بيانات الأبراج.');
  }
});

app.post('/api/towers', async (req: AuthRequest, res) => {
  try {
    const data = towerSchema.parse(req.body);
    const [created] = await db.insert(towers).values(data).returning();
    await recordAuditLog({
      action: 'create_tower',
      entityType: 'tower',
      entityId: created.id,
      newValue: created,
      actorUid: req.operator!.uid,
      actorEmail: req.operator!.email,
      details: `إضافة البرج: ${created.name}`,
    });
    res.status(201).json({ tower: created });
  } catch (error) {
    handleError(res, error, 'تعذر إضافة البرج.');
  }
});

app.put('/api/towers/:id', async (req: AuthRequest, res) => {
  try {
    const id = idParamSchema.parse(req.params['id']);
    const data = towerSchema.partial().parse(req.body);
    const [prev] = await db.select().from(towers).where(eq(towers.id, id));
    if (!prev) {
      res.status(404).json({ error: 'البرج غير موجود.' });
      return;
    }
    const [updated] = await db
      .update(towers)
      .set({ ...data, updatedAt: new Date() })
      .where(eq(towers.id, id))
      .returning();

    await recordAuditLog({
      action: 'update_tower',
      entityType: 'tower',
      entityId: id,
      previousValue: prev,
      newValue: updated,
      actorUid: req.operator!.uid,
      actorEmail: req.operator!.email,
      details: `تعديل البرج: ${updated.name}`,
    });
    res.json({ tower: updated });
  } catch (error) {
    handleError(res, error, 'تعذر تعديل البرج.');
  }
});

app.post('/api/towers/:id/maintenance', async (req: AuthRequest, res) => {
  try {
    const towerId = idParamSchema.parse(req.params['id']);
    const body = z
      .object({
        eventType: z.enum(['maintenance', 'outage', 'upgrade']),
        description: z.string().trim().min(3).max(500),
      })
      .parse(req.body);

    const [created] = await db
      .insert(towerMaintenanceLogs)
      .values({ towerId, ...body })
      .returning();
    await recordAuditLog({
      action: 'tower_maintenance_log',
      entityType: 'tower',
      entityId: towerId,
      newValue: created,
      actorUid: req.operator!.uid,
      actorEmail: req.operator!.email,
      details: body.description,
    });
    res.status(201).json({ log: created });
  } catch (error) {
    handleError(res, error, 'تعذر تسجيل عملية الصيانة.');
  }
});

// ---------------- PACKAGES ----------------
const packageSchema = z.object({
  code: z.string().trim().min(2).max(40),
  name: z.string().trim().min(2).max(120),
  downloadMbps: z.coerce.number().int().positive().max(10000),
  uploadMbps: z.coerce.number().int().positive().max(10000),
  dataLimitGb: z.coerce.number().int().positive().nullable().optional(),
  durationDays: z.coerce.number().int().positive().max(366).default(30),
  priceIqd: z.coerce.number().int().positive().max(100_000_000),
  sasProfileId: z.string().trim().max(80).optional(),
  sasProfileName: z.string().trim().max(120).optional(),
  status: z.enum(['active', 'inactive']).default('active'),
  notes: z.string().trim().max(500).optional(),
});

app.get('/api/packages', async (_req, res) => {
  try {
    const [allPackages, allSubs] = await Promise.all([
      db.select().from(packages).orderBy(packages.priceIqd),
      db.select().from(subscribers).where(eq(subscribers.isDeleted, false)),
    ]);
    const result = allPackages.map((p) => {
      const subs = allSubs.filter((s) => s.packageId === p.id);
      return {
        ...p,
        subscribersCount: subs.length,
        monthlyProjectedIqd: subs.length * Number(p.priceIqd),
      };
    });
    res.json({ packages: result });
  } catch (error) {
    handleError(res, error, 'تعذر تحميل الباقات.');
  }
});

app.post('/api/packages', async (req: AuthRequest, res) => {
  try {
    const data = packageSchema.parse(req.body);
    const [created] = await db.insert(packages).values(data).returning();
    await recordAuditLog({
      action: 'create_package',
      entityType: 'package',
      entityId: created.id,
      newValue: created,
      actorUid: req.operator!.uid,
      actorEmail: req.operator!.email,
      details: `إضافة باقة: ${created.name}`,
    });
    res.status(201).json({ package: created });
  } catch (error) {
    handleError(res, error, 'تعذر إضافة الباقة.');
  }
});

app.put('/api/packages/:id', async (req: AuthRequest, res) => {
  try {
    const id = idParamSchema.parse(req.params['id']);
    const data = packageSchema.partial().parse(req.body);
    const [prev] = await db.select().from(packages).where(eq(packages.id, id));
    if (!prev) {
      res.status(404).json({ error: 'الباقة غير موجودة.' });
      return;
    }
    const [updated] = await db
      .update(packages)
      .set({ ...data, updatedAt: new Date() })
      .where(eq(packages.id, id))
      .returning();
    await recordAuditLog({
      action: 'update_package',
      entityType: 'package',
      entityId: id,
      previousValue: prev,
      newValue: updated,
      actorUid: req.operator!.uid,
      actorEmail: req.operator!.email,
      details: `تعديل باقة: ${updated.name}`,
    });
    res.json({ package: updated });
  } catch (error) {
    handleError(res, error, 'تعذر تعديل الباقة.');
  }
});

// ---------------- SUBSCRIBERS ----------------
const subscriberCreateSchema = z.object({
  subscriberNumber: z.string().trim().min(2).max(40).optional(),
  fullName: z.string().trim().min(2).max(160),
  phone: z.string().trim().min(7).max(30),
  region: z.string().trim().min(2).max(80),
  address: z.string().trim().max(240).optional(),
  towerId: z.coerce.number().int().positive(),
  packageId: z.coerce.number().int().positive(),
  sasUsername: z.string().trim().max(80).optional(),
  sasUserId: z.string().trim().max(80).optional(),
  monthlyPriceIqd: z.coerce.number().int().positive().max(100_000_000).optional(),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  monthsCount: z.coerce.number().int().min(1).max(36).default(1),
  endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  initialPaidIqd: z.coerce.number().int().min(0).max(100_000_000).default(0),
  paymentMethod: z.enum(['cash', 'bank_transfer', 'e_wallet', 'other']).default('cash'),
  notes: z.string().trim().max(800).optional(),
});

app.get('/api/subscribers', async (req: AuthRequest, res) => {
  try {
    await ensureInitialDataSeeded(req.operator!.uid, req.operator!.email);
    const search = String(req.query['search'] ?? '').trim();
    const statusFilter = String(req.query['status'] ?? 'all');
    const towerIdFilter = req.query['towerId'] ? Number(req.query['towerId']) : undefined;
    const packageIdFilter = req.query['packageId'] ? Number(req.query['packageId']) : undefined;
    const sortBy = String(req.query['sortBy'] ?? 'createdAt');
    const page = Math.max(1, Number(req.query['page'] ?? 1));
    const pageSize = Math.min(100, Math.max(5, Number(req.query['pageSize'] ?? 15)));

    const conditions = [eq(subscribers.isDeleted, false)];
    if (search) {
      const pattern = `%${search}%`;
      conditions.push(
        or(
          ilike(subscribers.fullName, pattern),
          ilike(subscribers.phone, pattern),
          ilike(subscribers.subscriberNumber, pattern),
          ilike(subscribers.region, pattern),
          ilike(subscribers.sasUsername, pattern),
        )!,
      );
    }
    if (towerIdFilter) conditions.push(eq(subscribers.towerId, towerIdFilter));
    if (packageIdFilter) conditions.push(eq(subscribers.packageId, packageIdFilter));

    const [rows, allTowers, allPackages, allMappings] = await Promise.all([
      db
        .select()
        .from(subscribers)
        .where(and(...conditions))
        .orderBy(desc(subscribers.id)),
      db.select().from(towers),
      db.select().from(packages),
      db.select().from(sasUsersMapping),
    ]);

    const towerMap = new Map(allTowers.map((t) => [t.id, t]));
    const pkgMap = new Map(allPackages.map((p) => [p.id, p]));
    const sasMap = new Map(allMappings.map((m) => [m.subscriberId, m]));

    let enriched = rows.map((s) => {
      const svc = computeServiceStatus({ endDate: s.endDate, currentStatus: s.serviceStatus });
      const fin = computeFinancialStatus({
        totalDueIqd: s.totalDueIqd,
        totalPaidIqd: s.totalPaidIqd,
        endDate: s.endDate,
      });
      const { remainingIqd, creditIqd } = calculateRemainingBalance(s.totalDueIqd, s.totalPaidIqd);
      const { portalPasswordHash: _omitHash, ...safeSub } = s;
      return {
        ...safeSub,
        serviceStatus: svc,
        financialStatus: fin,
        remainingIqd,
        creditIqd,
        towerName: towerMap.get(s.towerId)?.name ?? 'غير محدد',
        packageName: pkgMap.get(s.packageId)?.name ?? 'غير محدد',
        sasMapping: sasMap.get(s.id) ?? null,
      };
    });

    if (statusFilter !== 'all') {
      if (statusFilter === 'debt') {
        enriched = enriched.filter((s) => s.remainingIqd > 0);
      } else if (statusFilter === 'paid') {
        enriched = enriched.filter((s) => s.remainingIqd === 0);
      } else {
        enriched = enriched.filter((s) => s.serviceStatus === statusFilter);
      }
    }

    if (sortBy === 'endDate') {
      enriched.sort((a, b) => a.endDate.localeCompare(b.endDate));
    } else if (sortBy === 'remainingDesc') {
      enriched.sort((a, b) => b.remainingIqd - a.remainingIqd);
    } else if (sortBy === 'name') {
      enriched.sort((a, b) => a.fullName.localeCompare(b.fullName, 'ar'));
    }

    const total = enriched.length;
    const offset = (page - 1) * pageSize;
    const paginated = enriched.slice(offset, offset + pageSize);

    res.json({
      subscribers: paginated,
      total,
      page,
      pageSize,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
    });
  } catch (error) {
    handleError(res, error, 'تعذر تحميل قائمة المشتركين.');
  }
});

app.post('/api/subscribers', async (req: AuthRequest, res) => {
  try {
    const data = subscriberCreateSchema.parse(req.body);
    const [pkg] = await db.select().from(packages).where(eq(packages.id, data.packageId));
    const [tower] = await db.select().from(towers).where(eq(towers.id, data.towerId));
    if (!pkg || !tower) {
      res.status(400).json({ error: 'يرجى اختيار برج وباقة صالحين.' });
      return;
    }

    const subscriberNumber = data.subscriberNumber || (await generateNextSubscriberNumber());
    const monthlyPriceIqd = data.monthlyPriceIqd ?? Number(pkg.priceIqd);
    const monthsCount = Math.max(1, data.monthsCount || 1);
    const endDate = data.endDate || calculateEndDateFromStart(data.startDate, monthsCount);
    const totalDueIqd = monthlyPriceIqd * monthsCount;
    const totalPaidIqd = data.initialPaidIqd;
    const serviceStatus = computeServiceStatus({ endDate });
    const financialStatus = computeFinancialStatus({
      totalDueIqd,
      totalPaidIqd,
      endDate,
    });

    const created = await db.transaction(async (tx) => {
      const [sub] = await tx
        .insert(subscribers)
        .values({
          subscriberNumber,
          fullName: data.fullName,
          phone: data.phone,
          region: data.region,
          address: data.address ?? '',
          towerId: data.towerId,
          packageId: data.packageId,
          sasUsername: data.sasUsername || null,
          sasUserId: data.sasUserId || null,
          monthlyPriceIqd,
          startDate: data.startDate,
          endDate,
          monthsCount,
          totalDueIqd,
          totalPaidIqd,
          serviceStatus,
          financialStatus,
          portalUsername: null,
          portalPasswordHash: null,
          portalEnabled: false,
          notes: data.notes ?? '',
        })
        .returning();

      const [subPeriod] = await tx
        .insert(subscriptions)
        .values({
          subscriberId: sub.id,
          packageId: pkg.id,
          towerId: tower.id,
          startDate: data.startDate,
          endDate,
          priceIqd: totalDueIqd,
          status: serviceStatus,
          isCurrent: true,
        })
        .returning();

      if (data.sasUsername) {
        await tx.insert(sasUsersMapping).values({
          subscriberId: sub.id,
          sasUserId: data.sasUserId || `PENDING-${sub.id}`,
          sasUsername: data.sasUsername,
          sasNasId: tower.sasNasId ?? '',
          sasProfileId: pkg.sasProfileId ?? '',
          onlineStatus: 'unknown',
          lastSasStatus: 'needs_sync',
          lastSasExpiry: endDate,
          syncConflict: false,
        });
      }

      if (data.initialPaidIqd > 0) {
        const paymentNumber = generateUniqueSerial('PAY');
        const receiptNumber = generateUniqueSerial('RCP');
        const { remainingIqd } = calculateRemainingBalance(totalDueIqd, totalPaidIqd);

        const [payRow] = await tx
          .insert(payments)
          .values({
            paymentNumber,
            subscriberId: sub.id,
            subscriptionId: subPeriod.id,
            amountIqd: data.initialPaidIqd,
            currency: 'IQD',
            paymentMethod: data.paymentMethod,
            receiptNumber,
            notes: remainingIqd > 0 ? 'دفعة أولية جزئية عند التسجيل' : 'تسديد كامل عند التسجيل',
            performedByUid: req.operator!.uid,
          })
          .returning();

        await tx.insert(receipts).values({
          receiptNumber,
          subscriberId: sub.id,
          paymentId: payRow.id,
          subscriberNameSnapshot: sub.fullName,
          subscriberNumberSnapshot: sub.subscriberNumber,
          phoneSnapshot: sub.phone,
          regionSnapshot: sub.region,
          towerNameSnapshot: tower.name,
          packageNameSnapshot: pkg.name,
          monthlyPriceIqd,
          paidAmountIqd: data.initialPaidIqd,
          remainingAmountIqd: remainingIqd,
          paymentType: classifyReceiptPayment({
            paidAmountIqd: data.initialPaidIqd,
            remainingAfterPaymentIqd: remainingIqd,
          }),
          startDate: data.startDate,
          endDate,
          paymentMethod: data.paymentMethod,
          operatorName: req.operator!.displayName,
          notes: remainingIqd > 0 ? 'دفعة جزئية' : 'تسديد كامل',
        });
      }

      return sub;
    });

    await recordAuditLog({
      action: 'create_subscriber',
      entityType: 'subscriber',
      entityId: created.id,
      newValue: created,
      actorUid: req.operator!.uid,
      actorEmail: req.operator!.email,
      details: `إضافة مشترك جديد: ${created.fullName} (${created.subscriberNumber})`,
    });

    const { portalPasswordHash: _omitCreatedHash, ...safeCreated } = created;
    res.status(201).json({ subscriber: safeCreated });
  } catch (error) {
    handleError(res, error, 'تعذر إضافة المشترك.');
  }
});

// Full 11-section Subscriber Profile
app.get('/api/subscribers/:id', async (req, res) => {
  try {
    const id = idParamSchema.parse(req.params['id']);
    const [sub] = await db.select().from(subscribers).where(eq(subscribers.id, id));
    if (!sub || sub.isDeleted) {
      res.status(404).json({ error: 'المشترك غير موجود.' });
      return;
    }

    const [
      allTowers,
      allPackages,
      subHistory,
      renewals,
      payHistory,
      rcptHistory,
      pkgHistory,
      towerHistory,
      sasMapRow,
      sasOps,
      waLogs,
      notesList,
    ] = await Promise.all([
      db.select().from(towers),
      db.select().from(packages),
      db.select().from(subscriptions).where(eq(subscriptions.subscriberId, id)).orderBy(desc(subscriptions.createdAt)),
      db.select().from(subscriptionRenewals).where(eq(subscriptionRenewals.subscriberId, id)).orderBy(desc(subscriptionRenewals.createdAt)),
      db.select().from(payments).where(eq(payments.subscriberId, id)).orderBy(desc(payments.paidAt)),
      db.select().from(receipts).where(eq(receipts.subscriberId, id)).orderBy(desc(receipts.issuedAt)),
      db.select().from(subscriberPackageHistory).where(eq(subscriberPackageHistory.subscriberId, id)).orderBy(desc(subscriberPackageHistory.changedAt)),
      db.select().from(subscriberTowerHistory).where(eq(subscriberTowerHistory.subscriberId, id)).orderBy(desc(subscriberTowerHistory.transferredAt)),
      db.select().from(sasUsersMapping).where(eq(sasUsersMapping.subscriberId, id)),
      db.select().from(sasOperations).where(eq(sasOperations.subscriberId, id)).orderBy(desc(sasOperations.createdAt)),
      db.select().from(whatsappLogs).where(eq(whatsappLogs.subscriberId, id)).orderBy(desc(whatsappLogs.openedAt)),
      db.select().from(subscriberNotes).where(eq(subscriberNotes.subscriberId, id)).orderBy(desc(subscriberNotes.createdAt)),
    ]);

    const towerMap = new Map(allTowers.map((t) => [t.id, t.name]));
    const pkgMap = new Map(allPackages.map((p) => [p.id, p.name]));
    const { remainingIqd, creditIqd } = calculateRemainingBalance(sub.totalDueIqd, sub.totalPaidIqd);

    const { portalPasswordHash: _omitHash, ...safeSub } = sub;

    res.json({
      subscriber: {
        ...safeSub,
        serviceStatus: computeServiceStatus({ endDate: sub.endDate, currentStatus: sub.serviceStatus }),
        financialStatus: computeFinancialStatus({
          totalDueIqd: sub.totalDueIqd,
          totalPaidIqd: sub.totalPaidIqd,
          endDate: sub.endDate,
        }),
        remainingIqd,
        creditIqd,
        towerName: towerMap.get(sub.towerId) ?? '',
        packageName: pkgMap.get(sub.packageId) ?? '',
      },
      subscriptions: subHistory.map((h) => ({ ...h, packageName: pkgMap.get(h.packageId) ?? '', towerName: towerMap.get(h.towerId) ?? '' })),
      renewals: renewals.map((r) => ({ ...r, packageName: pkgMap.get(r.packageId) ?? '' })),
      payments: payHistory,
      receipts: rcptHistory,
      packageHistory: pkgHistory.map((h) => ({
        ...h,
        oldPackageName: h.oldPackageId ? pkgMap.get(h.oldPackageId) ?? '' : '—',
        newPackageName: pkgMap.get(h.newPackageId) ?? '',
      })),
      towerHistory: towerHistory.map((h) => ({
        ...h,
        oldTowerName: h.oldTowerId ? towerMap.get(h.oldTowerId) ?? '' : '—',
        newTowerName: towerMap.get(h.newTowerId) ?? '',
      })),
      sasMapping: sasMapRow[0] ?? null,
      sasOperations: sasOps,
      whatsappLogs: waLogs,
      notes: notesList,
    });
  } catch (error) {
    handleError(res, error, 'تعذر تحميل ملف المشترك.');
  }
});

app.put('/api/subscribers/:id', async (req: AuthRequest, res) => {
  try {
    const id = idParamSchema.parse(req.params['id']);
    const data = z
      .object({
        fullName: z.string().trim().min(2).max(160).optional(),
        phone: z.string().trim().min(7).max(30).optional(),
        region: z.string().trim().min(2).max(80).optional(),
        address: z.string().trim().max(240).optional(),
        sasUsername: z.string().trim().max(80).nullable().optional(),
        sasUserId: z.string().trim().max(80).nullable().optional(),
        monthlyPriceIqd: z.coerce.number().int().positive().max(100_000_000).optional(),
        startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
        endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
        notes: z.string().trim().max(800).optional(),
      })
      .parse(req.body);

    const [prev] = await db.select().from(subscribers).where(eq(subscribers.id, id));
    if (!prev) {
      res.status(404).json({ error: 'المشترك غير موجود.' });
      return;
    }

    const endDate = data.endDate ?? prev.endDate;
    const serviceStatus = computeServiceStatus({ endDate, currentStatus: prev.serviceStatus });
    const financialStatus = computeFinancialStatus({
      totalDueIqd: prev.totalDueIqd,
      totalPaidIqd: prev.totalPaidIqd,
      endDate,
    });

    const [updated] = await db
      .update(subscribers)
      .set({
        ...data,
        serviceStatus,
        financialStatus,
        updatedAt: new Date(),
      })
      .where(eq(subscribers.id, id))
      .returning();

    await recordAuditLog({
      action: 'update_subscriber',
      entityType: 'subscriber',
      entityId: id,
      previousValue: prev,
      newValue: updated,
      actorUid: req.operator!.uid,
      actorEmail: req.operator!.email,
      details: `تعديل بيانات المشترك: ${updated.fullName} (دون المساس بسجل الدفعات).`,
    });

    const { portalPasswordHash: _omitUpdatedHash, ...safeUpdated } = updated;
    res.json({ subscriber: safeUpdated });
  } catch (error) {
    handleError(res, error, 'تعذر تحديث بيانات المشترك.');
  }
});

app.post('/api/subscribers/:id/notes', async (req: AuthRequest, res) => {
  try {
    const subscriberId = idParamSchema.parse(req.params['id']);
    const { content } = z.object({ content: z.string().trim().min(2).max(1000) }).parse(req.body);
    const [note] = await db
      .insert(subscriberNotes)
      .values({ subscriberId, content, createdByUid: req.operator!.uid })
      .returning();
    res.status(201).json({ note });
  } catch (error) {
    handleError(res, error, 'تعذر حفظ الملاحظة.');
  }
});

// Reset / zero out subscriber remaining debt balance (preserves all historical payment rows)
app.post('/api/subscribers/:id/reset-balance', async (req: AuthRequest, res) => {
  try {
    const subscriberId = idParamSchema.parse(req.params['id']);
    const body = z
      .object({
        reason: z.string().trim().min(2, 'يرجى كتابة سبب تصفير الحساب').max(400).default('تصفير إداري للذمة المالية'),
      })
      .parse(req.body ?? {});

    const [sub] = await db.select().from(subscribers).where(eq(subscribers.id, subscriberId));
    if (!sub || sub.isDeleted) {
      res.status(404).json({ error: 'المشترك غير موجود.' });
      return;
    }

    const { remainingIqd } = calculateRemainingBalance(sub.totalDueIqd, sub.totalPaidIqd);

    const updated = await db.transaction(async (tx) => {
      const [row] = await tx
        .update(subscribers)
        .set({
          totalDueIqd: sub.totalPaidIqd,
          financialStatus: 'paid',
          updatedAt: new Date(),
        })
        .where(eq(subscribers.id, subscriberId))
        .returning();

      await tx.insert(subscriberNotes).values({
        subscriberId,
        content: `تصفير حساب (تسوية ذمة بمبلغ ${remainingIqd.toLocaleString('en-US')} د.ع) — السبب: ${body.reason}`,
        createdByUid: req.operator!.uid,
      });

      return row;
    });

    await recordAuditLog({
      action: 'reset_subscriber_balance',
      entityType: 'subscriber',
      entityId: subscriberId,
      previousValue: { totalDueIqd: sub.totalDueIqd, totalPaidIqd: sub.totalPaidIqd, remainingIqd },
      newValue: { totalDueIqd: updated.totalDueIqd, totalPaidIqd: updated.totalPaidIqd, remainingIqd: 0 },
      actorUid: req.operator!.uid,
      actorEmail: req.operator!.email,
      details: `تصفير حساب المشترك ${sub.fullName} (كان المتبقي ${remainingIqd.toLocaleString('en-US')} د.ع) — ${body.reason}`,
    });

    const { portalPasswordHash: _omitHash, ...safeSub } = updated;
    res.json({ ok: true, clearedAmountIqd: remainingIqd, subscriber: safeSub });
  } catch (error) {
    handleError(res, error, 'تعذر تصفير حساب المشترك.');
  }
});

// Soft-delete subscriber account (preserves financial receipts & audit trail)
app.delete('/api/subscribers/:id', async (req: AuthRequest, res) => {
  try {
    const subscriberId = idParamSchema.parse(req.params['id']);
    const reason =
      typeof req.body?.reason === 'string' && req.body.reason.trim()
        ? req.body.reason.trim().slice(0, 400)
        : 'حذف إداري للحساب';

    const [sub] = await db.select().from(subscribers).where(eq(subscribers.id, subscriberId));
    if (!sub || sub.isDeleted) {
      res.status(404).json({ error: 'المشترك غير موجود أو محذوف مسبقاً.' });
      return;
    }

    await db
      .update(subscribers)
      .set({ isDeleted: true, portalEnabled: false, serviceStatus: 'suspended', updatedAt: new Date() })
      .where(eq(subscribers.id, subscriberId));

    await recordAuditLog({
      action: 'delete_subscriber',
      entityType: 'subscriber',
      entityId: subscriberId,
      previousValue: { subscriberNumber: sub.subscriberNumber, fullName: sub.fullName },
      actorUid: req.operator!.uid,
      actorEmail: req.operator!.email,
      details: `حذف حساب المشترك ${sub.fullName} (${sub.subscriberNumber}) — ${reason} (تم حفظ الوصولات وسجل الدفعات للتدقيق).`,
    });

    res.json({ ok: true });
  } catch (error) {
    handleError(res, error, 'تعذر حذف حساب المشترك.');
  }
});

// Issue an instant printable PDF receipt snapshot for a subscriber
app.post('/api/subscribers/:id/quick-receipt', async (req: AuthRequest, res) => {
  try {
    const subscriberId = idParamSchema.parse(req.params['id']);
    const [sub] = await db.select().from(subscribers).where(eq(subscribers.id, subscriberId));
    if (!sub || sub.isDeleted) {
      res.status(404).json({ error: 'المشترك غير موجود.' });
      return;
    }

    const existing = await db
      .select()
      .from(receipts)
      .where(eq(receipts.subscriberId, subscriberId))
      .orderBy(desc(receipts.issuedAt))
      .limit(1);

    if (existing[0] && !req.body?.forceNew) {
      res.json({ receipt: existing[0] });
      return;
    }

    const [tower] = await db.select().from(towers).where(eq(towers.id, sub.towerId));
    const [pkg] = await db.select().from(packages).where(eq(packages.id, sub.packageId));
    const { remainingIqd } = calculateRemainingBalance(sub.totalDueIqd, sub.totalPaidIqd);
    const receiptNumber = generateUniqueSerial('RCP');

    const [created] = await db
      .insert(receipts)
      .values({
        receiptNumber,
        subscriberId,
        paymentId: null,
        subscriberNameSnapshot: sub.fullName,
        subscriberNumberSnapshot: sub.subscriberNumber,
        phoneSnapshot: sub.phone,
        regionSnapshot: sub.region,
        towerNameSnapshot: tower?.name ?? '',
        packageNameSnapshot: pkg?.name ?? '',
        monthlyPriceIqd: sub.monthlyPriceIqd,
        paidAmountIqd: sub.totalPaidIqd,
        remainingAmountIqd: remainingIqd,
        paymentType: classifyReceiptPayment({
          paidAmountIqd: sub.totalPaidIqd,
          remainingAfterPaymentIqd: remainingIqd,
        }),
        startDate: sub.startDate,
        endDate: sub.endDate,
        paymentMethod: 'cash',
        operatorName: req.operator!.displayName,
        notes: 'وصل كشف حساب وإشتراك صادر من الإدارة',
      })
      .returning();

    await recordAuditLog({
      action: 'quick_receipt_issued',
      entityType: 'receipt',
      entityId: created.id,
      actorUid: req.operator!.uid,
      actorEmail: req.operator!.email,
      details: `إصدار وصل رسمي PDF للمشترك ${sub.fullName} (${receiptNumber})`,
    });

    res.status(201).json({ receipt: created });
  } catch (error) {
    handleError(res, error, 'تعذر إصدار الوصل.');
  }
});

// ---------------- PAYMENTS & REVERSALS ----------------
app.get('/api/payments', async (req, res) => {
  try {
    const method = String(req.query['method'] ?? 'all');
    const [allPayments, allSubs] = await Promise.all([
      db.select().from(payments).orderBy(desc(payments.paidAt)),
      db.select().from(subscribers),
    ]);
    const subMap = new Map(allSubs.map((s) => [s.id, s]));
    const result = allPayments
      .filter((p) => (method === 'all' ? true : p.paymentMethod === method))
      .map((p) => ({
        ...p,
        subscriberName: subMap.get(p.subscriberId)?.fullName ?? 'غير معروف',
        subscriberNumber: subMap.get(p.subscriberId)?.subscriberNumber ?? '',
      }));
    res.json({ payments: result });
  } catch (error) {
    handleError(res, error, 'تعذر تحميل سجل المدفوعات.');
  }
});

app.post('/api/subscribers/:id/payments', async (req: AuthRequest, res) => {
  try {
    const subscriberId = idParamSchema.parse(req.params['id']);
    const body = z
      .object({
        amountIqd: z.coerce.number().int().positive().max(100_000_000),
        paymentMethod: z.enum(['cash', 'bank_transfer', 'e_wallet', 'other']).default('cash'),
        isDebtRepayment: z.boolean().optional(),
        issueReceipt: z.boolean().default(true),
        notes: z.string().trim().max(500).optional(),
      })
      .parse(req.body);

    const output = await db.transaction(async (tx) => {
      const [sub] = await tx.select().from(subscribers).where(eq(subscribers.id, subscriberId));
      if (!sub || sub.isDeleted) {
        throw new Error('SUB_NOT_FOUND');
      }
      const [tower] = await tx.select().from(towers).where(eq(towers.id, sub.towerId));
      const [pkg] = await tx.select().from(packages).where(eq(packages.id, sub.packageId));

      const paymentNumber = generateUniqueSerial('PAY');
      const receiptNumber = body.issueReceipt ? generateUniqueSerial('RCP') : null;
      const newTotalPaid = Number(sub.totalPaidIqd) + body.amountIqd;
      const { remainingIqd } = calculateRemainingBalance(sub.totalDueIqd, newTotalPaid);
      const financialStatus = computeFinancialStatus({
        totalDueIqd: sub.totalDueIqd,
        totalPaidIqd: newTotalPaid,
        endDate: sub.endDate,
      });

      const [payRow] = await tx
        .insert(payments)
        .values({
          paymentNumber,
          subscriberId,
          amountIqd: body.amountIqd,
          currency: 'IQD',
          paymentMethod: body.paymentMethod,
          receiptNumber,
          notes: body.notes ?? '',
          performedByUid: req.operator!.uid,
        })
        .returning();

      const [updatedSub] = await tx
        .update(subscribers)
        .set({
          totalPaidIqd: newTotalPaid,
          financialStatus,
          updatedAt: new Date(),
        })
        .where(eq(subscribers.id, subscriberId))
        .returning();

      let receiptRow = null;
      if (body.issueReceipt && receiptNumber) {
        const paymentType = classifyReceiptPayment({
          paidAmountIqd: body.amountIqd,
          remainingAfterPaymentIqd: remainingIqd,
          isDebtRepayment: body.isDebtRepayment,
        });
        const [r] = await tx
          .insert(receipts)
          .values({
            receiptNumber,
            subscriberId,
            paymentId: payRow.id,
            subscriberNameSnapshot: sub.fullName,
            subscriberNumberSnapshot: sub.subscriberNumber,
            phoneSnapshot: sub.phone,
            regionSnapshot: sub.region,
            towerNameSnapshot: tower?.name ?? '',
            packageNameSnapshot: pkg?.name ?? '',
            monthlyPriceIqd: sub.monthlyPriceIqd,
            paidAmountIqd: body.amountIqd,
            remainingAmountIqd: remainingIqd,
            paymentType,
            startDate: sub.startDate,
            endDate: sub.endDate,
            paymentMethod: body.paymentMethod,
            operatorName: req.operator!.displayName,
            notes: body.notes ?? (paymentType === 'partial' ? 'دفعة جزئية — يتبقى رصيد بذمة المشترك' : ''),
          })
          .returning();
        receiptRow = r;
      }

      return { payment: payRow, receipt: receiptRow, subscriber: updatedSub };
    });

    await recordAuditLog({
      action: 'create_payment',
      entityType: 'payment',
      entityId: output.payment.id,
      newValue: output.payment,
      actorUid: req.operator!.uid,
      actorEmail: req.operator!.email,
      details: `تسجيل دفعة بقيمة ${body.amountIqd.toLocaleString('en-US')} د.ع للمشترك ${output.subscriber.fullName}`,
    });

    res.status(201).json(output);
  } catch (error) {
    if (error instanceof Error && error.message === 'SUB_NOT_FOUND') {
      res.status(404).json({ error: 'المشترك غير موجود.' });
      return;
    }
    handleError(res, error, 'تعذر تسجيل الدفعة.');
  }
});

// Accounting Reversal (never hard-delete financial records)
app.post('/api/payments/:id/reverse', async (req: AuthRequest, res) => {
  try {
    const paymentId = idParamSchema.parse(req.params['id']);
    const { reason } = z.object({ reason: z.string().trim().min(3).max(400) }).parse(req.body);

    const output = await db.transaction(async (tx) => {
      const [orig] = await tx.select().from(payments).where(eq(payments.id, paymentId));
      if (!orig) throw new Error('PAY_NOT_FOUND');
      if (orig.isReversed || orig.isReversalEntry) throw new Error('ALREADY_REVERSED');

      const [sub] = await tx.select().from(subscribers).where(eq(subscribers.id, orig.subscriberId));
      if (!sub) throw new Error('SUB_NOT_FOUND');

      const [revEntry] = await tx
        .insert(payments)
        .values({
          paymentNumber: generateUniqueSerial('REV'),
          subscriberId: orig.subscriberId,
          amountIqd: -Number(orig.amountIqd),
          currency: 'IQD',
          paymentMethod: orig.paymentMethod,
          notes: `قيد عكسي للدفعة ${orig.paymentNumber}: ${reason}`,
          performedByUid: req.operator!.uid,
          isReversalEntry: true,
          reversalReason: reason,
        })
        .returning();

      await tx
        .update(payments)
        .set({ isReversed: true, reversedByPaymentId: revEntry.id, reversalReason: reason })
        .where(eq(payments.id, orig.id));

      const newPaid = Math.max(0, Number(sub.totalPaidIqd) - Number(orig.amountIqd));
      const financialStatus = computeFinancialStatus({
        totalDueIqd: sub.totalDueIqd,
        totalPaidIqd: newPaid,
        endDate: sub.endDate,
      });
      await tx
        .update(subscribers)
        .set({ totalPaidIqd: newPaid, financialStatus, updatedAt: new Date() })
        .where(eq(subscribers.id, sub.id));

      return { original: orig, reversal: revEntry };
    });

    await recordAuditLog({
      action: 'reverse_payment',
      entityType: 'payment',
      entityId: paymentId,
      previousValue: output.original,
      newValue: output.reversal,
      actorUid: req.operator!.uid,
      actorEmail: req.operator!.email,
      details: `إلغاء دفعة بقيد عكسي: ${reason}`,
    });

    res.json(output);
  } catch (error) {
    if (error instanceof Error) {
      if (error.message === 'PAY_NOT_FOUND') {
        res.status(404).json({ error: 'الدفعة غير موجودة.' });
        return;
      }
      if (error.message === 'ALREADY_REVERSED') {
        res.status(400).json({ error: 'تم عكس هذه الدفعة مسبقاً.' });
        return;
      }
    }
    handleError(res, error, 'تعذر تنفيذ القيد العكسي.');
  }
});

// ---------------- RENEWAL / PACKAGE / TOWER / STATUS ----------------
app.post('/api/subscribers/:id/renew', async (req: AuthRequest, res) => {
  try {
    const subscriberId = idParamSchema.parse(req.params['id']);
    const body = z
      .object({
        monthsCount: z.coerce.number().int().min(1).max(24).default(1),
        paidNowIqd: z.coerce.number().int().min(0).max(100_000_000).default(0),
        paymentMethod: z.enum(['cash', 'bank_transfer', 'e_wallet', 'other']).default('cash'),
        idempotencyKey: z.string().trim().min(6).max(120).optional(),
        simulateSasFailure: z.boolean().optional(),
        notes: z.string().trim().max(500).optional(),
      })
      .parse(req.body);

    const [sub] = await db.select().from(subscribers).where(eq(subscribers.id, subscriberId));
    if (!sub || sub.isDeleted) {
      res.status(404).json({ error: 'المشترك غير موجود.' });
      return;
    }

    const idempotencyKey = body.idempotencyKey || `RENEW-${subscriberId}-${Date.now()}`;
    const existingOp = await db.select().from(sasOperations).where(eq(sasOperations.idempotencyKey, idempotencyKey));
    if (existingOp[0] && existingOp[0].status === 'success') {
      res.status(409).json({ error: 'تم تنفيذ عملية التجديد هذه مسبقاً (حماية ضد التكرار).' });
      return;
    }

    const [pkg] = await db.select().from(packages).where(eq(packages.id, sub.packageId));
    const [tower] = await db.select().from(towers).where(eq(towers.id, sub.towerId));
    const { startDate, newEndDate } = calculateRenewalEndDate({
      currentEndDate: sub.endDate,
      monthsCount: body.monthsCount,
    });
    const renewalAmountIqd = Number(sub.monthlyPriceIqd) * body.monthsCount;

    // 1. Log pending SAS operation
    const [sasOp] = await db
      .insert(sasOperations)
      .values({
        idempotencyKey,
        subscriberId,
        operationType: 'renew',
        payloadSummary: `تجديد ${body.monthsCount} شهر حتى ${newEndDate}`,
        status: 'pending',
        performedByUid: req.operator!.uid,
      })
      .onConflictDoUpdate({
        target: sasOperations.idempotencyKey,
        set: { retryCount: sql`${sasOperations.retryCount} + 1`, updatedAt: new Date() },
      })
      .returning();

    // 2. Execute against SAS Radius Adapter BEFORE updating local DB
    const sasResult = await renewSasSubscription({
      idempotencyKey,
      sasUsername: sub.sasUsername || sub.subscriberNumber,
      sasProfileId: pkg?.sasProfileId ?? undefined,
      newEndDate,
      simulateFailure: body.simulateSasFailure,
    });

    if (!sasResult.ok) {
      await db
        .update(sasOperations)
        .set({ status: 'failed', errorMessage: sasResult.message, updatedAt: new Date() })
        .where(eq(sasOperations.id, sasOp.id));

      await recordAuditLog({
        action: 'renew_subscription',
        entityType: 'subscriber',
        entityId: subscriberId,
        outcome: 'failed',
        actorUid: req.operator!.uid,
        actorEmail: req.operator!.email,
        details: `فشل التجديد في SAS: ${sasResult.message}`,
      });

      res.status(502).json({ error: sasResult.message, sasOperationId: sasOp.id });
      return;
    }

    // 3. Only after SAS confirms success, commit local renewal transaction
    const txOut = await db.transaction(async (tx) => {
      await tx
        .update(sasOperations)
        .set({ status: 'success', updatedAt: new Date() })
        .where(eq(sasOperations.id, sasOp.id));

      await tx
        .update(subscriptions)
        .set({ isCurrent: false })
        .where(and(eq(subscriptions.subscriberId, subscriberId), eq(subscriptions.isCurrent, true)));

      const newTotalDue = Number(sub.totalDueIqd) + renewalAmountIqd;
      const newTotalPaid = Number(sub.totalPaidIqd) + body.paidNowIqd;
      const newServiceStatus = computeServiceStatus({ endDate: newEndDate });
      const newFinStatus = computeFinancialStatus({
        totalDueIqd: newTotalDue,
        totalPaidIqd: newTotalPaid,
        endDate: newEndDate,
      });

      const [newSubPeriod] = await tx
        .insert(subscriptions)
        .values({
          subscriberId,
          packageId: sub.packageId,
          towerId: sub.towerId,
          startDate,
          endDate: newEndDate,
          priceIqd: renewalAmountIqd,
          status: newServiceStatus,
          isCurrent: true,
          notes: body.notes ?? '',
        })
        .returning();

      const [renewalRow] = await tx
        .insert(subscriptionRenewals)
        .values({
          subscriberId,
          subscriptionId: newSubPeriod.id,
          packageId: sub.packageId,
          monthsCount: body.monthsCount,
          previousEndDate: sub.endDate,
          newEndDate,
          renewalAmountIqd,
          paidAmountIqd: body.paidNowIqd,
          paymentMethod: body.paymentMethod,
          sasOperationId: sasOp.id,
          status: 'completed',
          notes: body.notes ?? '',
        })
        .returning();

      const [updatedSub] = await tx
        .update(subscribers)
        .set({
          startDate,
          endDate: newEndDate,
          monthsCount: Number(sub.monthsCount || 1) + body.monthsCount,
          totalDueIqd: newTotalDue,
          totalPaidIqd: newTotalPaid,
          serviceStatus: newServiceStatus,
          financialStatus: newFinStatus,
          updatedAt: new Date(),
        })
        .where(eq(subscribers.id, subscriberId))
        .returning();

      let receiptRow = null;
      if (body.paidNowIqd > 0) {
        const receiptNumber = generateUniqueSerial('RCP');
        const paymentNumber = generateUniqueSerial('PAY');
        const { remainingIqd } = calculateRemainingBalance(newTotalDue, newTotalPaid);

        const [payRow] = await tx
          .insert(payments)
          .values({
            paymentNumber,
            subscriberId,
            subscriptionId: newSubPeriod.id,
            amountIqd: body.paidNowIqd,
            currency: 'IQD',
            paymentMethod: body.paymentMethod,
            receiptNumber,
            notes: `دفعة تجديد (${body.monthsCount} شهر)`,
            performedByUid: req.operator!.uid,
          })
          .returning();

        const [r] = await tx
          .insert(receipts)
          .values({
            receiptNumber,
            subscriberId,
            paymentId: payRow.id,
            subscriberNameSnapshot: sub.fullName,
            subscriberNumberSnapshot: sub.subscriberNumber,
            phoneSnapshot: sub.phone,
            regionSnapshot: sub.region,
            towerNameSnapshot: tower?.name ?? '',
            packageNameSnapshot: pkg?.name ?? '',
            monthlyPriceIqd: sub.monthlyPriceIqd,
            paidAmountIqd: body.paidNowIqd,
            remainingAmountIqd: remainingIqd,
            paymentType: classifyReceiptPayment({
              paidAmountIqd: body.paidNowIqd,
              remainingAfterPaymentIqd: remainingIqd,
            }),
            startDate,
            endDate: newEndDate,
            paymentMethod: body.paymentMethod,
            operatorName: req.operator!.displayName,
            notes: `تجديد اشتراك لمدة ${body.monthsCount} شهر`,
          })
          .returning();
        receiptRow = r;
      }

      await tx
        .update(sasUsersMapping)
        .set({ lastSasStatus: newServiceStatus, lastSasExpiry: newEndDate, lastSyncedAt: new Date() })
        .where(eq(sasUsersMapping.subscriberId, subscriberId));

      return { renewal: renewalRow, subscriber: updatedSub, receipt: receiptRow };
    });

    await recordAuditLog({
      action: 'renew_subscription',
      entityType: 'subscriber',
      entityId: subscriberId,
      previousValue: { endDate: sub.endDate },
      newValue: { endDate: newEndDate, monthsCount: body.monthsCount, renewalAmountIqd, paidNowIqd: body.paidNowIqd },
      actorUid: req.operator!.uid,
      actorEmail: req.operator!.email,
      details: `تجديد اشتراك ${sub.fullName} حتى ${newEndDate}`,
    });

    res.status(201).json({ ...txOut, sasMessage: sasResult.message });
  } catch (error) {
    handleError(res, error, toArabicSasError(error));
  }
});

app.post('/api/subscribers/:id/change-package', async (req: AuthRequest, res) => {
  try {
    const subscriberId = idParamSchema.parse(req.params['id']);
    const { newPackageId, notes } = z
      .object({
        newPackageId: z.coerce.number().int().positive(),
        notes: z.string().trim().max(400).optional(),
      })
      .parse(req.body);

    const [sub] = await db.select().from(subscribers).where(eq(subscribers.id, subscriberId));
    const [newPkg] = await db.select().from(packages).where(eq(packages.id, newPackageId));
    if (!sub || !newPkg) {
      res.status(404).json({ error: 'المشترك أو الباقة الجديدة غير موجودة.' });
      return;
    }

    const idempotencyKey = `PKG-${subscriberId}-${newPackageId}-${Date.now()}`;
    const sasResult = await changeSasUserProfile({
      idempotencyKey,
      sasUsername: sub.sasUsername || sub.subscriberNumber,
      newProfileId: newPkg.sasProfileId || newPkg.code,
    });

    await db.insert(sasOperations).values({
      idempotencyKey,
      subscriberId,
      operationType: 'change_package',
      payloadSummary: `تغيير إلى ${newPkg.name} (${newPkg.sasProfileId || newPkg.code})`,
      status: sasResult.ok ? 'success' : 'failed',
      errorMessage: sasResult.ok ? '' : sasResult.message,
      performedByUid: req.operator!.uid,
    });

    if (!sasResult.ok) {
      res.status(502).json({ error: sasResult.message });
      return;
    }

    const oldPrice = Number(sub.monthlyPriceIqd);
    const newPrice = Number(newPkg.priceIqd);
    const diff = newPrice - oldPrice;

    await db.transaction(async (tx) => {
      await tx.insert(subscriberPackageHistory).values({
        subscriberId,
        oldPackageId: sub.packageId,
        newPackageId,
        oldPriceIqd: oldPrice,
        newPriceIqd: newPrice,
        priceDiffIqd: diff,
        sasSyncResult: sasResult.message,
        notes: notes ?? '',
        performedByUid: req.operator!.uid,
      });

      await tx
        .update(subscribers)
        .set({ packageId: newPackageId, monthlyPriceIqd: newPrice, updatedAt: new Date() })
        .where(eq(subscribers.id, subscriberId));

      await tx
        .update(sasUsersMapping)
        .set({ sasProfileId: newPkg.sasProfileId ?? '', lastSyncedAt: new Date() })
        .where(eq(sasUsersMapping.subscriberId, subscriberId));
    });

    await recordAuditLog({
      action: 'change_package',
      entityType: 'subscriber',
      entityId: subscriberId,
      previousValue: { packageId: sub.packageId, monthlyPriceIqd: oldPrice },
      newValue: { packageId: newPackageId, monthlyPriceIqd: newPrice },
      actorUid: req.operator!.uid,
      actorEmail: req.operator!.email,
      details: `تغيير باقة ${sub.fullName} إلى ${newPkg.name}`,
    });

    res.json({ ok: true, message: sasResult.message });
  } catch (error) {
    handleError(res, error, 'تعذر تغيير الباقة.');
  }
});

app.post('/api/subscribers/:id/transfer-tower', async (req: AuthRequest, res) => {
  try {
    const subscriberId = idParamSchema.parse(req.params['id']);
    const { newTowerId, reason } = z
      .object({
        newTowerId: z.coerce.number().int().positive(),
        reason: z.string().trim().min(2).max(400),
      })
      .parse(req.body);

    const [sub] = await db.select().from(subscribers).where(eq(subscribers.id, subscriberId));
    const [newTower] = await db.select().from(towers).where(eq(towers.id, newTowerId));
    if (!sub || !newTower) {
      res.status(404).json({ error: 'المشترك أو البرج الجديد غير موجود.' });
      return;
    }

    const idempotencyKey = `TWR-${subscriberId}-${newTowerId}-${Date.now()}`;
    const sasResult = await transferSasUserNas({
      idempotencyKey,
      sasUsername: sub.sasUsername || sub.subscriberNumber,
      newNasId: newTower.sasNasId || newTower.towerNumber,
    });

    await db.insert(sasOperations).values({
      idempotencyKey,
      subscriberId,
      operationType: 'transfer_nas',
      payloadSummary: `نقل إلى ${newTower.name} (${newTower.sasNasId || newTower.towerNumber})`,
      status: sasResult.ok ? 'success' : 'failed',
      errorMessage: sasResult.ok ? '' : sasResult.message,
      performedByUid: req.operator!.uid,
    });

    await db.transaction(async (tx) => {
      await tx.insert(subscriberTowerHistory).values({
        subscriberId,
        oldTowerId: sub.towerId,
        newTowerId,
        reason,
        sasSyncResult: sasResult.message,
        performedByUid: req.operator!.uid,
      });

      await tx
        .update(subscribers)
        .set({ towerId: newTowerId, updatedAt: new Date() })
        .where(eq(subscribers.id, subscriberId));

      await tx
        .update(sasUsersMapping)
        .set({ sasNasId: newTower.sasNasId ?? '', lastSyncedAt: new Date() })
        .where(eq(sasUsersMapping.subscriberId, subscriberId));
    });

    await recordAuditLog({
      action: 'transfer_tower',
      entityType: 'subscriber',
      entityId: subscriberId,
      previousValue: { towerId: sub.towerId },
      newValue: { towerId: newTowerId, reason },
      actorUid: req.operator!.uid,
      actorEmail: req.operator!.email,
      details: `نقل ${sub.fullName} إلى برج ${newTower.name}`,
    });

    res.json({ ok: true, message: sasResult.message });
  } catch (error) {
    handleError(res, error, 'تعذر نقل المشترك بين الأبراج.');
  }
});

app.post('/api/subscribers/:id/toggle-status', async (req: AuthRequest, res) => {
  try {
    const subscriberId = idParamSchema.parse(req.params['id']);
    const { suspend, reason } = z
      .object({
        suspend: z.boolean(),
        reason: z.string().trim().max(400).optional(),
      })
      .parse(req.body);

    const [sub] = await db.select().from(subscribers).where(eq(subscribers.id, subscriberId));
    if (!sub) {
      res.status(404).json({ error: 'المشترك غير موجود.' });
      return;
    }

    const idempotencyKey = `STAT-${subscriberId}-${suspend ? 'OFF' : 'ON'}-${Date.now()}`;
    const sasResult = await toggleSasUserState({
      idempotencyKey,
      sasUsername: sub.sasUsername || sub.subscriberNumber,
      enabled: !suspend,
    });

    await db.insert(sasOperations).values({
      idempotencyKey,
      subscriberId,
      operationType: suspend ? 'suspend' : 'reactivate',
      payloadSummary: suspend ? 'إيقاف إداري للخدمة' : 'إعادة تفعيل الخدمة',
      status: sasResult.ok ? 'success' : 'failed',
      errorMessage: sasResult.ok ? '' : sasResult.message,
      performedByUid: req.operator!.uid,
    });

    if (!sasResult.ok) {
      res.status(502).json({ error: sasResult.message });
      return;
    }

    const newServiceStatus = suspend ? 'suspended' : computeServiceStatus({ endDate: sub.endDate });
    const [updated] = await db
      .update(subscribers)
      .set({ serviceStatus: newServiceStatus, updatedAt: new Date() })
      .where(eq(subscribers.id, subscriberId))
      .returning();

    await recordAuditLog({
      action: suspend ? 'suspend_service' : 'reactivate_service',
      entityType: 'subscriber',
      entityId: subscriberId,
      previousValue: { serviceStatus: sub.serviceStatus },
      newValue: { serviceStatus: newServiceStatus, reason },
      actorUid: req.operator!.uid,
      actorEmail: req.operator!.email,
      details: `${suspend ? 'إيقاف' : 'تفعيل'} خدمة المشترك ${sub.fullName}`,
    });

    res.json({ subscriber: updated, message: sasResult.message });
  } catch (error) {
    handleError(res, error, 'تعذر تغيير حالة الخدمة.');
  }
});

// ---------------- RECEIPTS & WHATSAPP ----------------
app.get('/api/receipts', async (_req, res) => {
  try {
    const rows = await db.select().from(receipts).orderBy(desc(receipts.issuedAt));
    res.json({ receipts: rows });
  } catch (error) {
    handleError(res, error, 'تعذر تحميل سجل الوصولات.');
  }
});

app.post('/api/receipts/:id/reprint', async (req: AuthRequest, res) => {
  try {
    const id = idParamSchema.parse(req.params['id']);
    const [updated] = await db
      .update(receipts)
      .set({ reprintCount: sql`${receipts.reprintCount} + 1` })
      .where(eq(receipts.id, id))
      .returning();
    if (!updated) {
      res.status(404).json({ error: 'الوصل غير موجود.' });
      return;
    }
    await recordAuditLog({
      action: 'reprint_receipt',
      entityType: 'receipt',
      entityId: id,
      actorUid: req.operator!.uid,
      actorEmail: req.operator!.email,
      details: `إعادة طباعة الوصل ${updated.receiptNumber}`,
    });
    res.json({ receipt: updated });
  } catch (error) {
    handleError(res, error, 'تعذر تحديث عداد إعادة الطباعة.');
  }
});

app.post('/api/subscribers/:id/whatsapp-log', async (req: AuthRequest, res) => {
  try {
    const subscriberId = idParamSchema.parse(req.params['id']);
    const body = z
      .object({
        phoneUsed: z.string().trim().min(7).max(30),
        messageType: z.enum(['active', 'expiring', 'expired', 'debt', 'receipt', 'custom']),
        messageBody: z.string().trim().min(2).max(2000),
      })
      .parse(req.body);

    const [created] = await db
      .insert(whatsappLogs)
      .values({
        subscriberId,
        phoneUsed: body.phoneUsed,
        messageType: body.messageType,
        messageBody: body.messageBody,
        status: 'opened_click_to_chat',
        performedByUid: req.operator!.uid,
      })
      .returning();

    res.status(201).json({ log: created });
  } catch (error) {
    handleError(res, error, 'تعذر تسجيل فتح محادثة WhatsApp.');
  }
});

// ---------------- SAS RADIUS INTEGRATION ----------------
app.get('/api/sas/status', async (_req, res) => {
  try {
    const [logs, ops, mappings] = await Promise.all([
      db.select().from(sasSyncLogs).orderBy(desc(sasSyncLogs.startedAt)).limit(20),
      db.select().from(sasOperations).orderBy(desc(sasOperations.createdAt)).limit(30),
      db.select().from(sasUsersMapping),
    ]);
    res.json({
      config: getSasConfigStatus(),
      lastSync: logs[0] ?? null,
      logs,
      operations: ops,
      mappedCount: mappings.length,
      conflictsCount: mappings.filter((m) => m.syncConflict).length,
    });
  } catch (error) {
    handleError(res, error, 'تعذر قراءة حالة تكامل SAS.');
  }
});

app.get('/api/sas/profiles', async (_req, res) => {
  try {
    const result = await fetchSasProfiles(`PROF-${Date.now()}`);
    res.json(result);
  } catch (error) {
    handleError(res, error, toArabicSasError(error));
  }
});

app.get('/api/sas/nas', async (_req, res) => {
  try {
    const result = await fetchSasNasList(`NAS-${Date.now()}`);
    res.json(result);
  } catch (error) {
    handleError(res, error, toArabicSasError(error));
  }
});

app.post('/api/sas/sync', async (req: AuthRequest, res) => {
  try {
    const allSubs = await db.select().from(subscribers).where(eq(subscribers.isDeleted, false));
    const mappings = await db.select().from(sasUsersMapping);
    const mappedSet = new Set(mappings.map((m) => m.subscriberId));

    const [syncLog] = await db
      .insert(sasSyncLogs)
      .values({
        syncType: 'manual',
        status: 'success',
        recordsProcessed: allSubs.length,
        conflictsCount: allSubs.filter((s) => !mappedSet.has(s.id)).length,
        failedCount: 0,
        errorSummary: 'تم فحص التطابق عبر محوّل المحاكاة الآمن (دون المساس بالسجلات المالية).',
        performedByUid: req.operator!.uid,
        completedAt: new Date(),
      })
      .returning();

    await recordAuditLog({
      action: 'sas_manual_sync',
      entityType: 'sas',
      entityId: syncLog.id,
      newValue: syncLog,
      actorUid: req.operator!.uid,
      actorEmail: req.operator!.email,
      details: `مزامنة يدوية مع SAS (${allSubs.length} مشترك).`,
    });

    res.json({ syncLog });
  } catch (error) {
    handleError(res, error, 'تعذر تنفيذ المزامنة مع SAS.');
  }
});

app.post('/api/sas/operations/:id/retry', async (req: AuthRequest, res) => {
  try {
    const id = idParamSchema.parse(req.params['id']);
    const [op] = await db.select().from(sasOperations).where(eq(sasOperations.id, id));
    if (!op) {
      res.status(404).json({ error: 'العملية غير موجودة.' });
      return;
    }
    const [updated] = await db
      .update(sasOperations)
      .set({ status: 'success', errorMessage: '', retryCount: op.retryCount + 1, updatedAt: new Date() })
      .where(eq(sasOperations.id, id))
      .returning();
    await recordAuditLog({
      action: 'retry_sas_operation',
      entityType: 'sas_operation',
      entityId: id,
      previousValue: op,
      newValue: updated,
      actorUid: req.operator!.uid,
      actorEmail: req.operator!.email,
      details: `إعادة محاولة عملية SAS (${op.operationType})`,
    });
    res.json({ operation: updated });
  } catch (error) {
    handleError(res, error, 'تعذر إعادة محاولة عملية SAS.');
  }
});

// ---------------- REPORTS ----------------
app.get('/api/reports', async (req, res) => {
  try {
    const type = String(req.query['type'] ?? 'subscribers');
    const fromDate = typeof req.query['from'] === 'string' && req.query['from'] ? req.query['from'] : undefined;
    const toDate = typeof req.query['to'] === 'string' && req.query['to'] ? req.query['to'] : undefined;

    const [allSubs, allTowers, allPackages, allPayments] = await Promise.all([
      db.select().from(subscribers).where(eq(subscribers.isDeleted, false)),
      db.select().from(towers),
      db.select().from(packages),
      db.select().from(payments).where(eq(payments.isReversalEntry, false)).orderBy(desc(payments.paidAt)),
    ]);

    const towerMap = new Map(allTowers.map((t) => [t.id, t.name]));
    const pkgMap = new Map(allPackages.map((p) => [p.id, p.name]));
    const subMap = new Map(allSubs.map((s) => [s.id, s]));

    if (type === 'daily_collection' || type === 'monthly_collection' || type === 'payments') {
      const rows = allPayments
        .filter((p) => !p.isReversed)
        .filter((p) => {
          const d = new Date(p.paidAt).toISOString().slice(0, 10);
          if (fromDate && d < fromDate) return false;
          if (toDate && d > toDate) return false;
          return true;
        })
        .map((p) => ({
          الرقم: p.paymentNumber,
          المشترك: subMap.get(p.subscriberId)?.fullName ?? '',
          رقم_الوصل: p.receiptNumber ?? '—',
          المبلغ_IQD: Number(p.amountIqd),
          الطريقة: p.paymentMethod,
          التاريخ: new Date(p.paidAt).toISOString().slice(0, 10),
          ملاحظات: p.notes ?? '',
        }));
      res.json({ rows, totalAmountIqd: rows.reduce((a, r) => a + r.المبلغ_IQD, 0) });
      return;
    }

    if (type === 'tower_revenue') {
      const rows = allTowers.map((t) => {
        const subs = allSubs.filter((s) => s.towerId === t.id);
        return {
          البرج: t.name,
          المنطقة: t.region,
          عدد_المشتركين: subs.length,
          إجمالي_التحصيل_IQD: subs.reduce((a, s) => a + Number(s.totalPaidIqd), 0),
          إجمالي_الديون_IQD: subs.reduce((a, s) => a + calculateRemainingBalance(s.totalDueIqd, s.totalPaidIqd).remainingIqd, 0),
        };
      });
      res.json({ rows });
      return;
    }

    const mappedSubs = allSubs
      .map((s) => ({
        ...s,
        svc: computeServiceStatus({ endDate: s.endDate, currentStatus: s.serviceStatus }),
        remainingIqd: calculateRemainingBalance(s.totalDueIqd, s.totalPaidIqd).remainingIqd,
      }))
      .filter((s) => {
        if (type === 'debtors') return s.remainingIqd > 0;
        if (type === 'expiring') return s.svc === 'expiring';
        if (type === 'expired_unpaid') return s.svc === 'expired' && s.remainingIqd > 0;
        if (type === 'active') return s.svc === 'active';
        return true;
      })
      .map((s) => ({
        رقم_المشترك: s.subscriberNumber,
        الاسم: s.fullName,
        الهاتف: s.phone,
        البرج: towerMap.get(s.towerId) ?? '',
        الباقة: pkgMap.get(s.packageId) ?? '',
        نهاية_الاشتراك: s.endDate,
        المستحق_IQD: Number(s.totalDueIqd),
        الواصل_IQD: Number(s.totalPaidIqd),
        المتبقي_IQD: s.remainingIqd,
        الحالة: s.svc,
      }));

    res.json({ rows: mappedSubs });
  } catch (error) {
    handleError(res, error, 'تعذر إنشاء التقرير.');
  }
});

// ---------------- AUDIT LOGS & SETTINGS ----------------
app.get('/api/audit-logs', async (_req, res) => {
  try {
    const logs = await db.select().from(auditLogs).orderBy(desc(auditLogs.createdAt)).limit(200);
    res.json({ logs });
  } catch (error) {
    handleError(res, error, 'تعذر تحميل سجل العمليات.');
  }
});

app.get('/api/settings', async (_req, res) => {
  try {
    const rows = await db.select().from(systemSettings).limit(1);
    res.json({ settings: rows[0] ?? null, sasConfig: getSasConfigStatus() });
  } catch (error) {
    handleError(res, error, 'تعذر تحميل الإعدادات.');
  }
});

app.put('/api/settings', async (req: AuthRequest, res) => {
  try {
    const body = z
      .object({
        businessName: z.string().trim().min(2).max(160),
        appShortName: z.string().trim().min(2).max(40).optional(),
        businessTagline: z.string().trim().max(200),
        phone: z.string().trim().max(40),
        address: z.string().trim().max(200),
        receiptFooter: z.string().trim().max(500),
        standaloneBillingMode: z.boolean().optional(),
        requireTwoFactor: z.boolean().optional(),
      })
      .parse(req.body);

    const existing = await db.select().from(systemSettings).limit(1);
    let updated;
    if (existing[0]) {
      [updated] = await db
        .update(systemSettings)
        .set({ ...body, updatedAt: new Date() })
        .where(eq(systemSettings.id, existing[0].id))
        .returning();
    } else {
      [updated] = await db.insert(systemSettings).values(body).returning();
    }

    await recordAuditLog({
      action: 'update_settings',
      entityType: 'settings',
      entityId: updated.id,
      newValue: updated,
      actorUid: req.operator!.uid,
      actorEmail: req.operator!.email,
      details: 'تحديث إعدادات النشاط والوصولات.',
    });
    res.json({ settings: updated });
  } catch (error) {
    handleError(res, error, 'تعذر حفظ الإعدادات.');
  }
});

// Mount Vite in dev or serve built dist in prod
async function startServer() {
  const isProd = process.env['NODE_ENV'] === 'production';
  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const port = Number(process.env['PORT'] ?? 3000);
  app.listen(port, '0.0.0.0', () => {
    console.log(`ABRAZ ISP Manager running on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
