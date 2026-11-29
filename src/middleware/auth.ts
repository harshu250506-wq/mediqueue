import crypto from 'crypto';
import { Request, Response, NextFunction } from 'express';
import { eq } from 'drizzle-orm';
import { adminAuth } from '../lib/firebase-admin.ts';
import { db } from '../db/index.ts';
import { users } from '../db/schema.ts';

const SESSION_SECRET =
  process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');

export interface SessionUser {
  id: number;
  uid: string | null;
  email: string;
  fullName: string;
  role: 'admin' | 'doctor' | 'receptionist' | 'patient';
  phone: string | null;
  notificationPrefs: string;
}

export interface AuthRequest extends Request {
  user?: SessionUser;
}

interface TokenPayload {
  userId: number;
  email: string;
  role: string;
  exp: number;
}

export function signSessionToken(user: {
  id: number;
  email: string;
  role: string;
}): string {
  const payload: TokenPayload = {
    userId: user.id,
    email: user.email,
    role: user.role,
    exp: Date.now() + 1000 * 60 * 60 * 24 * 7, // 7 days
  };
  const encoded = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encoded)
    .digest('base64url');
  return `mq.${encoded}.${sig}`;
}

export function verifySessionToken(token: string): TokenPayload | null {
  if (!token.startsWith('mq.')) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [, encoded, sig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encoded)
    .digest('base64url');

  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length) return null;
  if (!crypto.timingSafeEqual(sigBuf, expBuf)) return null;

  try {
    const parsed = JSON.parse(
      Buffer.from(encoded, 'base64url').toString('utf8')
    ) as TokenPayload;
    if (!parsed.exp || Date.now() > parsed.exp) return null;
    return parsed;
  } catch {
    return null;
  }
}

async function resolveUserFromToken(token: string): Promise<SessionUser | null> {
  // 1. Try MediQueue signed session token
  const localPayload = verifySessionToken(token);
  if (localPayload) {
    const rows = await db
      .select()
      .from(users)
      .where(eq(users.id, localPayload.userId))
      .limit(1);
    if (!rows[0] || rows[0].status !== 'active') return null;
    const u = rows[0];
    return {
      id: u.id,
      uid: u.uid,
      email: u.email,
      fullName: u.fullName,
      role: u.role as SessionUser['role'],
      phone: u.phone,
      notificationPrefs: u.notificationPrefs,
    };
  }

  // 2. Try Firebase ID token
  const decoded = await adminAuth.verifyIdToken(token);
  const email = (decoded.email || `${decoded.uid}@firebase.local`).toLowerCase();
  const fullName = decoded.name || email.split('@')[0];

  let existing = await db
    .select()
    .from(users)
    .where(eq(users.uid, decoded.uid))
    .limit(1);

  if (!existing[0]) {
    existing = await db
      .select()
      .from(users)
      .where(eq(users.email, email))
      .limit(1);
  }

  if (existing[0]) {
    const u = existing[0];
    if (!u.uid) {
      await db.update(users).set({ uid: decoded.uid }).where(eq(users.id, u.id));
    }
    return {
      id: u.id,
      uid: decoded.uid,
      email: u.email,
      fullName: u.fullName,
      role: u.role as SessionUser['role'],
      phone: u.phone,
      notificationPrefs: u.notificationPrefs,
    };
  }

  // Provision patient user automatically on first Google Sign-In
  const inserted = await db
    .insert(users)
    .values({
      uid: decoded.uid,
      email,
      fullName,
      role: 'patient',
      status: 'active',
    })
    .returning();
  const u = inserted[0];
  return {
    id: u.id,
    uid: u.uid,
    email: u.email,
    fullName: u.fullName,
    role: u.role as SessionUser['role'],
    phone: u.phone,
    notificationPrefs: u.notificationPrefs,
  };
}

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Authentication required' });
  }
  const token = authHeader.slice(7).trim();
  try {
    const user = await resolveUserFromToken(token);
    if (!user) {
      return res.status(401).json({ error: 'Invalid or expired session token' });
    }
    req.user = user;
    next();
  } catch (err) {
    console.error('Auth verification error:', err);
    return res.status(401).json({ error: 'Authentication failed' });
  }
};

export const optionalAuth = async (
  req: AuthRequest,
  _res: Response,
  next: NextFunction
) => {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    try {
      const user = await resolveUserFromToken(authHeader.slice(7).trim());
      if (user) req.user = user;
    } catch {
      // Ignore invalid optional token
    }
  }
  next();
};

export const requireRole = (...allowedRoles: SessionUser['role'][]) => {
  return (req: AuthRequest, res: Response, next: NextFunction) => {
    if (!req.user) {
      return res.status(401).json({ error: 'Authentication required' });
    }
    if (!allowedRoles.includes(req.user.role)) {
      return res.status(403).json({ error: 'Insufficient permissions for this action' });
    }
    next();
  };
};
