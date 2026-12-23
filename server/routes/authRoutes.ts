import QRCode from 'qrcode';
import { Router } from 'express';
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../../src/db/index.ts';
import { users } from '../../src/db/schema.ts';
import { adminAuth } from '../../src/lib/firebase-admin.ts';
import { ensureInitialDataSeeded, recordAuditLog } from '../../src/db/helpers.ts';
import {
  buildOtpAuthUri,
  generateBase32Secret,
  signSessionToken,
  verifyTotpCode,
} from '../../src/utils/security.ts';
import { ALLOWED_SUPER_ADMIN_EMAIL } from '../../src/middleware/auth.ts';

export const authRouter = Router();

// Simple in-memory rate limiter for auth endpoints
const attempts = new Map<string, { count: number; resetAt: number }>();
function checkRateLimit(key: string, max = 20, windowMs = 60_000): boolean {
  const now = Date.now();
  const rec = attempts.get(key);
  if (!rec || rec.resetAt < now) {
    attempts.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  rec.count += 1;
  return rec.count <= max;
}

async function verifyAllowedGoogleUser(idToken: string) {
  const decoded = await adminAuth.verifyIdToken(idToken);
  const email = (decoded.email ?? '').trim().toLowerCase();
  if (!email || !decoded.email_verified) {
    return { ok: false as const, status: 403, error: 'حساب Google غير موثّق بالبريد الإلكتروني.' };
  }
  if (email !== ALLOWED_SUPER_ADMIN_EMAIL) {
    return {
      ok: false as const,
      status: 403,
      error: 'غير مصرح: هذا النظام مخصص لحساب السوبر أدمن المعتمد فقط.',
    };
  }
  return { ok: true as const, decoded, email };
}

// Public non-sensitive boot status (reveals ZERO subscriber/financial/dashboard data or emails)
authRouter.get('/status', async (_req, res) => {
  try {
    const [admin] = await db
      .select({ id: users.id, totpEnabled: users.totpEnabled })
      .from(users)
      .where(eq(users.email, ALLOWED_SUPER_ADMIN_EMAIL))
      .limit(1);
    res.json({
      adminInitialized: Boolean(admin),
      adminTotpEnabled: Boolean(admin?.totpEnabled),
    });
  } catch (error) {
    console.error('auth/status error:', error);
    res.status(500).json({ error: 'تعذر قراءة حالة النظام.' });
  }
});

// Admin-only Google Sign-In exchange + mandatory Google Authenticator (TOTP) 2FA
authRouter.post('/admin/firebase-exchange', async (req, res) => {
  try {
    const ip = req.ip || 'local';
    if (!checkRateLimit(`fb-exchange:${ip}`, 20)) {
      res.status(429).json({ error: 'تم تجاوز عدد المحاولات المسموحة. انتظر دقيقة.' });
      return;
    }

    const body = z
      .object({
        idToken: z.string().min(10),
        totpCode: z.string().trim().optional(),
      })
      .parse(req.body);

    const check = await verifyAllowedGoogleUser(body.idToken);
    if (!check.ok) {
      res.status(check.status).json({ error: check.error });
      return;
    }

    const { decoded, email } = check;
    const [existingByEmail] = await db
      .select()
      .from(users)
      .where(eq(users.email, email))
      .limit(1);

    let admin = existingByEmail;

    if (!admin) {
      // Remove any legacy non-matching placeholder admin record if present before creating the sole super admin
      const allUsers = await db.select().from(users).limit(5);
      if (allUsers.length > 0 && allUsers[0].email.toLowerCase() !== ALLOWED_SUPER_ADMIN_EMAIL) {
        const legacy = allUsers[0];
        const secret = generateBase32Secret(20);
        const otpauthUri = buildOtpAuthUri(email, secret, 'ABRAZ ISP');
        const qrCodeDataUrl = await QRCode.toDataURL(otpauthUri, { width: 220, margin: 1 });
        [admin] = await db
          .update(users)
          .set({
            uid: decoded.uid,
            email,
            displayName: decoded.name?.trim() || 'السوبر أدمن',
            role: 'SUPER_ADMIN',
            passwordHash: null,
            totpSecret: secret,
            totpEnabled: false,
            updatedAt: new Date(),
          })
          .where(eq(users.id, legacy.id))
          .returning();

        res.json({
          requiresSetup2fa: true,
          qrCodeDataUrl,
          manualSecret: secret,
          message: 'امسح الباركود بتطبيق Google Authenticator ثم أدخل الرمز المكوّن من 6 أرقام لتفعيل الحماية.',
        });
        return;
      }

      const secret = generateBase32Secret(20);
      const otpauthUri = buildOtpAuthUri(email, secret, 'ABRAZ ISP');
      const qrCodeDataUrl = await QRCode.toDataURL(otpauthUri, { width: 220, margin: 1 });
      [admin] = await db
        .insert(users)
        .values({
          uid: decoded.uid,
          email,
          displayName: decoded.name?.trim() || 'السوبر أدمن',
          role: 'SUPER_ADMIN',
          totpSecret: secret,
          totpEnabled: false,
        })
        .returning();

      await recordAuditLog({
        action: 'admin_first_run_init',
        entityType: 'user',
        entityId: admin.uid,
        actorUid: admin.uid,
        actorEmail: email,
        details: 'تهيئة حساب السوبر أدمن المعتمد وتوليد باركود Google Authenticator.',
      });

      res.json({
        requiresSetup2fa: true,
        qrCodeDataUrl,
        manualSecret: secret,
        message: 'امسح الباركود بتطبيق Google Authenticator ثم أدخل الرمز المكوّن من 6 أرقام لتفعيل الحماية.',
      });
      return;
    }

    // Sync Firebase UID in case the row was previously created before Google link
    if (admin.uid !== decoded.uid) {
      [admin] = await db
        .update(users)
        .set({
          uid: decoded.uid,
          displayName: decoded.name?.trim() || admin.displayName,
          passwordHash: null,
          updatedAt: new Date(),
        })
        .where(eq(users.id, admin.id))
        .returning();
    }

    // Mandatory Google Authenticator setup before issuing any admin token
    if (!admin.totpEnabled || !admin.totpSecret) {
      const secret = admin.totpSecret || generateBase32Secret(20);
      if (!admin.totpSecret) {
        await db.update(users).set({ totpSecret: secret }).where(eq(users.id, admin.id));
      }
      const otpauthUri = buildOtpAuthUri(email, secret, 'ABRAZ ISP');
      const qrCodeDataUrl = await QRCode.toDataURL(otpauthUri, { width: 220, margin: 1 });
      res.json({
        requiresSetup2fa: true,
        qrCodeDataUrl,
        manualSecret: secret,
        message: 'يرجى مسح الباركود بتطبيق Google Authenticator لإكمال تفعيل الحماية.',
      });
      return;
    }

    // Returning login: require 6-digit TOTP code
    if (!body.totpCode) {
      res.json({ requiresTotp: true });
      return;
    }

    if (!verifyTotpCode(admin.totpSecret, body.totpCode)) {
      res.status(401).json({ error: 'رمز Google Authenticator غير صحيح. تأكد من وقت الهاتف ثم أعد المحاولة.' });
      return;
    }

    await ensureInitialDataSeeded(admin.uid, admin.email);
    await recordAuditLog({
      action: 'admin_login_google_totp',
      entityType: 'user',
      entityId: admin.uid,
      actorUid: admin.uid,
      actorEmail: admin.email,
      details: 'تسجيل دخول السوبر أدمن بنجاح عبر Google + Google Authenticator.',
    });

    const token = signSessionToken({ kind: 'admin', sub: admin.uid, email: admin.email });
    res.json({
      token,
      operator: {
        id: admin.id,
        uid: admin.uid,
        email: admin.email,
        displayName: admin.displayName,
        role: admin.role,
        totpEnabled: true,
      },
    });
  } catch (error) {
    console.error('firebase-exchange error:', error);
    res.status(401).json({ error: 'تعذر التحقق من حساب Google.' });
  }
});

// Verify 6-digit code from Google Authenticator during initial setup (MUST pass verified Google idToken)
authRouter.post('/admin/verify-setup-2fa', async (req, res) => {
  try {
    const ip = req.ip || 'local';
    if (!checkRateLimit(`setup-2fa:${ip}`, 15)) {
      res.status(429).json({ error: 'تم تجاوز عدد المحاولات المسموحة. انتظر دقيقة.' });
      return;
    }

    const body = z
      .object({
        idToken: z.string().min(10),
        code: z.string().trim().min(6).max(8),
      })
      .parse(req.body);

    const check = await verifyAllowedGoogleUser(body.idToken);
    if (!check.ok) {
      res.status(check.status).json({ error: check.error });
      return;
    }

    const [admin] = await db
      .select()
      .from(users)
      .where(eq(users.email, check.email))
      .limit(1);

    if (!admin || !admin.totpSecret) {
      res.status(400).json({ error: 'يرجى تسجيل الدخول بحساب Google أولاً لتوليد الباركود.' });
      return;
    }

    if (!verifyTotpCode(admin.totpSecret, body.code)) {
      res.status(401).json({ error: 'رمز Google Authenticator غير صحيح. تأكد من وقت الهاتف ثم أعد المحاولة.' });
      return;
    }

    const [updated] = await db
      .update(users)
      .set({ uid: check.decoded.uid, totpEnabled: true, updatedAt: new Date() })
      .where(eq(users.id, admin.id))
      .returning();

    await ensureInitialDataSeeded(updated.uid, updated.email);
    await recordAuditLog({
      action: 'admin_2fa_enabled',
      entityType: 'user',
      entityId: updated.uid,
      actorUid: updated.uid,
      actorEmail: updated.email,
      details: 'تم تفعيل المصادقة الثنائية عبر Google Authenticator لحساب السوبر أدمن.',
    });

    const token = signSessionToken({ kind: 'admin', sub: updated.uid, email: updated.email });
    res.json({
      token,
      operator: {
        id: updated.id,
        uid: updated.uid,
        email: updated.email,
        displayName: updated.displayName,
        role: updated.role,
        totpEnabled: true,
      },
    });
  } catch (error) {
    console.error('verify-setup-2fa error:', error);
    res.status(400).json({ error: 'تعذر تفعيل المصادقة الثنائية.' });
  }
});

// Explicitly disable subscriber login & password-based admin login routes
authRouter.all(['/subscriber/*', '/portal/*', '/admin/login', '/admin/setup'], (_req, res) => {
  res.status(403).json({
    error: 'تم تعطيل تسجيل دخول المشتركين. الدخول متاح للإدارة فقط عبر حساب Google المعتمد مع Google Authenticator.',
  });
});
