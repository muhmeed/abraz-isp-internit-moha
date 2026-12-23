import type { Request, Response, NextFunction } from 'express';
import { eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { users } from '../db/schema.ts';
import { verifySessionToken } from '../utils/security.ts';

export const ALLOWED_SUPER_ADMIN_EMAIL = (
  process.env['SUPER_ADMIN_EMAIL'] ?? 'zaed00238@gmail.com'
)
  .trim()
  .toLowerCase();

export interface AuthRequest extends Request {
  operator?: {
    id: number;
    uid: string;
    email: string;
    displayName: string;
    role: string;
    totpEnabled: boolean;
  };
}

/**
 * Strictly requires a verified server-issued SUPER_ADMIN session token
 * belonging to the sole allowlisted Google account (`zaed00238@gmail.com`)
 * with Google Authenticator TOTP 2FA enabled.
 */
export const requireSuperAdmin = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'غير مصرح: يرجى تسجيل الدخول بحساب Google للمشرف العام.' });
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  const payload = verifySessionToken(token);
  if (!payload || payload.kind !== 'admin') {
    res.status(401).json({ error: 'غير مصرح: جلسة الدخول منتهية أو غير صالحة.' });
    return;
  }

  try {
    const [operator] = await db.select().from(users).where(eq(users.uid, payload.sub));
    if (
      !operator ||
      operator.role !== 'SUPER_ADMIN' ||
      operator.email.trim().toLowerCase() !== ALLOWED_SUPER_ADMIN_EMAIL ||
      !operator.totpEnabled
    ) {
      res.status(403).json({
        error: 'غير مصرح: النظام محصور بحساب السوبر أدمن المعتمد مع تفعيل Google Authenticator.',
      });
      return;
    }

    req.operator = {
      id: operator.id,
      uid: operator.uid,
      email: operator.email,
      displayName: operator.displayName,
      role: operator.role,
      totpEnabled: operator.totpEnabled,
    };
    next();
  } catch (error) {
    console.error('Database error in requireSuperAdmin:', error);
    res.status(500).json({ error: 'تعذر التحقق من صلاحية المشغّل حالياً.' });
  }
};
