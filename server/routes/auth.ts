import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { Router, type NextFunction, type Request, type Response } from 'express';
import type { DatabaseSync } from 'node:sqlite';
import {
  checkpointDb,
  hashPasswordAsync,
  verifyPasswordAsync,
  type UserRole,
} from '../db.ts';
import {
  adminClaimSchema,
  adminLoginSchema,
  authRateLimiter,
  clearSessionCookie,
  isDemoAuthAllowed,
  isSandboxOtpAllowed,
  loginSchema,
  otpRateLimiter,
  registerSchema,
  sendOtpSchema,
  setSessionCookie,
  validateBody,
  verifyOtpSchema,
} from '../security.ts';
import { writeAuditLog } from '../ledger.ts';

export interface AuthUser {
  id: number;
  display_name: string;
  email: string | null;
  phone: string | null;
  phone_verified: number;
  role: UserRole;
  language: 'en' | 'bem' | 'nya';
  low_data_mode: number;
  main_gbuzz_balance: number;
  company_name: string | null;
  company_sector: string | null;
  is_flagged: number;
  qr_token: string;
}

export interface AuthRequest extends Request {
  user?: AuthUser;
  sessionToken?: string;
  authSource?: 'bearer' | 'cookie';
}

export interface AuthRouterDeps {
  db: DatabaseSync;
  createSession: (userId: number) => string;
  getUserByToken: (token: string | undefined) => AuthUser | undefined;
  requireAuth: (req: AuthRequest, res: Response, next: NextFunction) => void;
  normalizeZambianPhone: (input: string) => string;
}

export function createAuthAndPhoneRouters(deps: AuthRouterDeps) {
  const { db, createSession, getUserByToken, requireAuth, normalizeZambianPhone } = deps;
  const authRouter = Router();
  const phoneRouter = Router();

  authRouter.get('/admin-status', (_req, res) => {
    const adminRow = db.prepare(`SELECT id FROM users WHERE role = 'admin' LIMIT 1`).get();
    res.json({
      hasAdminAccount: Boolean(adminRow),
      envPasscodeConfigured: Boolean(process.env.ADMIN_PASSCODE && process.env.ADMIN_PASSCODE.trim().length > 0),
    });
  });

  authRouter.post('/admin-claim', authRateLimiter, validateBody(adminClaimSchema), async (req, res) => {
    try {
      if (process.env.ADMIN_PASSCODE && process.env.ADMIN_PASSCODE.trim().length > 0) {
        res.status(403).json({ error: 'Admin access is managed via configured environment passcode' });
        return;
      }
      const existingAdmin = db.prepare(`SELECT id FROM users WHERE role = 'admin' LIMIT 1`).get();
      if (existingAdmin) {
        res.status(409).json({ error: 'Admin access has already been claimed' });
        return;
      }
      const { displayName, password } = req.body as { displayName?: string; password: string };
      const { hash, salt } = await hashPasswordAsync(password);
      const adminRes = db.prepare(`
        INSERT INTO users (display_name, email, phone, phone_verified, role, password_hash, password_salt, qr_token)
        VALUES (?, 'admin@zoin.zm', NULL, 1, 'admin', ?, ?, ?)
      `).run(displayName?.trim() || 'Zoin Admin', hash, salt, `ZOIN-ADM-${crypto.randomBytes(4).toString('hex')}`);

      const userId = Number(adminRes.lastInsertRowid);
      const token = createSession(userId);
      setSessionCookie(req, res, token);
      writeAuditLog(db, userId, 'admin', 'ADMIN_ACCOUNT_CLAIMED', 'user', userId, {});
      res.json({ token, user: getUserByToken(token) });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to claim admin' });
    }
  });

  authRouter.post('/admin-login', authRateLimiter, validateBody(adminLoginSchema), async (req, res) => {
    try {
      const { password } = req.body as { password: string };
      const envPass = process.env.ADMIN_PASSCODE?.trim();
      let admin = db.prepare(`SELECT * FROM users WHERE role = 'admin' LIMIT 1`).get() as
        | (AuthUser & { password_hash: string; password_salt: string })
        | undefined;

      if (envPass) {
        const passBuf = Buffer.from(password, 'utf8');
        const envBuf = Buffer.from(envPass, 'utf8');
        if (passBuf.length !== envBuf.length || !crypto.timingSafeEqual(passBuf, envBuf)) {
          res.status(401).json({ error: 'Invalid admin passcode' });
          return;
        }
        if (!admin) {
          const { hash, salt } = await hashPasswordAsync(password);
          const r = db.prepare(`
            INSERT INTO users (display_name, email, phone_verified, role, password_hash, password_salt, qr_token)
            VALUES ('Zoin Admin', 'admin@zoin.zm', 1, 'admin', ?, ?, ?)
          `).run(hash, salt, `ZOIN-ADM-${crypto.randomBytes(4).toString('hex')}`);
          admin = db.prepare('SELECT * FROM users WHERE id = ?').get(Number(r.lastInsertRowid)) as unknown as (AuthUser & {
            password_hash: string;
            password_salt: string;
          });
        }
      } else {
        if (!admin) {
          res.status(404).json({ error: 'Admin account not claimed yet' });
          return;
        }
        const ok = await verifyPasswordAsync(password, admin.password_hash, admin.password_salt);
        if (!ok) {
          res.status(401).json({ error: 'Invalid admin password' });
          return;
        }
      }

      const token = createSession(admin.id);
      setSessionCookie(req, res, token);
      res.json({ token, user: getUserByToken(token) });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Login failed' });
    }
  });

  authRouter.post('/register', authRateLimiter, validateBody(registerSchema), async (req, res) => {
    try {
      const { displayName, email, phone, password, role, companyName, companySector } = req.body as {
        displayName: string;
        email?: string;
        phone?: string;
        password: string;
        role?: 'shopper' | 'brand';
        companyName?: string;
        companySector?: string;
      };

      const cleanEmail = email?.trim().toLowerCase() || null;
      // Public self-registration only permits 'shopper' or 'brand' roles (never auto-admin)
      const targetRole: UserRole = role === 'brand' ? 'brand' : 'shopper';

      const rawPhone = phone && phone.trim() !== '+260' && phone.trim() !== '' ? phone.trim() : null;
      const normPhone = rawPhone ? normalizeZambianPhone(rawPhone) : null;
      if (normPhone && !/^\+260(9[567]|7[567])\d{7}$/.test(normPhone)) {
        res.status(400).json({ error: 'Enter a valid Zambian +260 phone number' });
        return;
      }
      if (!cleanEmail && !normPhone) {
        res.status(400).json({ error: 'Provide either an email or +260 phone number' });
        return;
      }
      if (targetRole === 'brand' && !companyName?.trim()) {
        res.status(400).json({ error: 'Company name is required for Brand accounts' });
        return;
      }

      const { hash, salt } = await hashPasswordAsync(password);

      if (cleanEmail) {
        const existingByEmail = db.prepare('SELECT id FROM users WHERE lower(email) = ?').get(cleanEmail) as { id: number } | undefined;
        if (existingByEmail) {
          res.status(409).json({ error: 'An account with this email already exists.' });
          return;
        }
      }

      const qrToken = `ZOIN-${targetRole === 'brand' ? 'BRD' : 'USR'}-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;

      const r = db.prepare(`
        INSERT INTO users (display_name, email, phone, phone_verified, role, password_hash, password_salt, company_name, company_sector, qr_token)
        VALUES (?, ?, ?, 0, ?, ?, ?, ?, ?, ?)
      `).run(
        displayName.trim(),
        cleanEmail,
        normPhone,
        targetRole,
        hash,
        salt,
        companyName?.trim() || null,
        companySector?.trim() || null,
        qrToken
      );

      const token = createSession(Number(r.lastInsertRowid));
      setSessionCookie(req, res, token);
      res.json({ token, user: getUserByToken(token) });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Registration failed';
      if (msg.includes('UNIQUE')) {
        res.status(409).json({ error: 'An account with this phone number or email already exists (1 account per phone)' });
        return;
      }
      res.status(400).json({ error: msg });
    }
  });

  authRouter.post('/login', authRateLimiter, validateBody(loginSchema), async (req, res) => {
    try {
      const { identifier, password } = req.body as { identifier: string; password: string };
      const cleanId = identifier.trim().toLowerCase();
      const normPhone = normalizeZambianPhone(identifier.trim());

      const user = db.prepare(`
        SELECT * FROM users WHERE (lower(email) = ? OR phone = ?) AND role IN ('shopper', 'brand', 'admin')
      `).get(cleanId, normPhone) as (AuthUser & { password_hash: string; password_salt: string }) | undefined;

      if (!user || !(await verifyPasswordAsync(password, user.password_hash, user.password_salt))) {
        res.status(401).json({ error: 'Invalid credentials' });
        return;
      }

      const token = createSession(user.id);
      setSessionCookie(req, res, token);
      res.json({ token, user: getUserByToken(token) });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Login failed' });
    }
  });

  authRouter.post('/demo', authRateLimiter, (req, res) => {
    if (!isDemoAuthAllowed()) {
      res.status(403).json({ error: 'Demo sign-in is disabled in production' });
      return;
    }
    const { role } = req.body as { role?: 'shopper' | 'brand' };
    const targetEmail = role === 'brand' ? 'campaigns@tradekings.zm' : 'chanda@zoin.zm';
    const user = db.prepare('SELECT id FROM users WHERE email = ?').get(targetEmail) as { id: number } | undefined;
    if (!user) {
      res.status(404).json({ error: 'Demo account unavailable' });
      return;
    }
    const token = createSession(user.id);
    setSessionCookie(req, res, token);
    res.json({ token, user: getUserByToken(token) });
  });

  authRouter.post('/firebase-google', authRateLimiter, async (req, res) => {
    try {
      const idToken = typeof req.body?.idToken === 'string' ? req.body.idToken.trim() : '';
      if (!idToken) {
        res.status(400).json({ error: 'Firebase ID token is required' });
        return;
      }

      const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
      if (!fs.existsSync(configPath)) {
        res.status(503).json({ error: 'Firebase configuration missing on server' });
        return;
      }
      const fbConfig = JSON.parse(fs.readFileSync(configPath, 'utf8')) as { apiKey?: string };
      if (!fbConfig.apiKey) {
        res.status(503).json({ error: 'Firebase API key unavailable' });
        return;
      }

      const lookupRes = await fetch(
        `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(fbConfig.apiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ idToken }),
        }
      );
      const lookupData = (await lookupRes.json().catch(() => ({}))) as {
        users?: Array<{
          localId?: string;
          email?: string;
          emailVerified?: boolean;
          displayName?: string;
        }>;
        error?: { message?: string };
      };
      const fbUser = lookupData.users?.[0];
      if (!lookupRes.ok || !fbUser?.email || fbUser.emailVerified === false) {
        res.status(401).json({ error: lookupData.error?.message || 'Unable to verify Google account' });
        return;
      }

      const cleanEmail = fbUser.email.trim().toLowerCase();
      let existing = db
        .prepare(`SELECT id FROM users WHERE lower(email) = ? LIMIT 1`)
        .get(cleanEmail) as { id: number } | undefined;

      if (!existing) {
        const displayName = (fbUser.displayName || cleanEmail.split('@')[0] || 'Zoin Listener').trim().slice(0, 80);
        const { hash, salt } = await hashPasswordAsync(crypto.randomBytes(24).toString('hex'));
        const qrToken = `ZOIN-USR-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
        const ins = db
          .prepare(
            `INSERT INTO users (display_name, email, phone, phone_verified, role, password_hash, password_salt, qr_token)
             VALUES (?, ?, NULL, 0, 'shopper', ?, ?, ?)`
          )
          .run(displayName, cleanEmail, hash, salt, qrToken);
        existing = { id: Number(ins.lastInsertRowid) };
      }

      const token = createSession(existing.id);
      setSessionCookie(req, res, token);
      checkpointDb(db);
      res.json({ token, user: getUserByToken(token) });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Google sign-in failed' });
    }
  });

  authRouter.post('/logout', requireAuth, (req: AuthRequest, res) => {
    if (req.sessionToken) {
      db.prepare('DELETE FROM sessions WHERE token = ?').run(req.sessionToken);
      checkpointDb(db);
    }
    clearSessionCookie(req, res);
    res.json({ ok: true });
  });

  authRouter.get('/me', requireAuth, (req: AuthRequest, res) => {
    res.json({ user: req.user });
  });

  authRouter.patch('/preferences', requireAuth, (req: AuthRequest, res) => {
    const { language, lowDataMode, displayName } = req.body as {
      language?: 'en' | 'bem' | 'nya';
      lowDataMode?: boolean;
      displayName?: string;
    };
    if (language && ['en', 'bem', 'nya'].includes(language)) {
      db.prepare('UPDATE users SET language = ? WHERE id = ?').run(language, req.user!.id);
    }
    if (typeof lowDataMode === 'boolean') {
      db.prepare('UPDATE users SET low_data_mode = ? WHERE id = ?').run(lowDataMode ? 1 : 0, req.user!.id);
    }
    if (displayName && displayName.trim().length >= 2 && displayName.trim().length <= 80) {
      db.prepare('UPDATE users SET display_name = ? WHERE id = ?').run(displayName.trim(), req.user!.id);
    }
    res.json({ user: getUserByToken(req.sessionToken) });
  });

  // ==================== SMS PHONE VERIFICATION (+260) ====================

  phoneRouter.post('/send-otp', requireAuth, otpRateLimiter, validateBody(sendOtpSchema), async (req: AuthRequest, res) => {
    try {
      const rawPhone = (req.body as { phone?: string }).phone || req.user!.phone || '';
      const phone = normalizeZambianPhone(rawPhone);
      if (!/^\+260(9[567]|7[567])\d{7}$/.test(phone)) {
        res.status(400).json({ error: 'Enter a valid Zambian MTN, Airtel, or Zamtel +260 number (e.g. +260971234567)' });
        return;
      }

      const otherUser = db.prepare('SELECT id FROM users WHERE phone = ? AND id != ?').get(phone, req.user!.id);
      if (otherUser) {
        res.status(409).json({ error: 'This +260 number is already linked to another zoin account (1 account per phone)' });
        return;
      }

      const hasSmsProvider = Boolean(process.env.AFRICAS_TALKING_API_KEY && process.env.AFRICAS_TALKING_USERNAME);
      if (!hasSmsProvider && !isSandboxOtpAllowed()) {
        res.status(503).json({ error: 'SMS verification provider is not configured on this server.' });
        return;
      }

      const otp = String(crypto.randomInt(100000, 999999));
      const otpHash = crypto.createHash('sha256').update(`${phone}:${otp}`).digest('hex');
      const expiresAt = new Date(Date.now() + 10 * 60_000).toISOString();

      db.prepare(`
        INSERT INTO phone_verifications (user_id, phone, otp_hash, expires_at)
        VALUES (?, ?, ?, ?)
      `).run(req.user!.id, phone, otpHash, expiresAt);

      let providerMode: 'africas_talking_live' | 'africas_talking_pending' = 'africas_talking_pending';
      if (hasSmsProvider) {
        const form = new URLSearchParams({
          username: process.env.AFRICAS_TALKING_USERNAME!,
          to: phone,
          message: `Your zoin verification code is ${otp}. Valid for 10 minutes.`,
        });
        const atRes = await fetch('https://api.africastalking.com/version1/messaging', {
          method: 'POST',
          headers: {
            apiKey: process.env.AFRICAS_TALKING_API_KEY!,
            Accept: 'application/json',
            'Content-Type': 'application/x-www-form-urlencoded',
          },
          body: form.toString(),
        });
        if (atRes.ok) {
          providerMode = 'africas_talking_live';
        } else if (!isSandboxOtpAllowed()) {
          res.status(502).json({ error: 'Unable to dispatch SMS verification code right now.' });
          return;
        }
      }

      res.json({
        sent: true,
        phone,
        providerMode,
        sandboxOtp: providerMode === 'africas_talking_pending' && isSandboxOtpAllowed() ? otp : undefined,
        message:
          providerMode === 'africas_talking_live'
            ? `SMS code sent via Africa's Talking to ${phone}`
            : `Africa's Talking SMS provider ready to connect — use verification code ${otp} to complete this step.`,
      });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to send OTP' });
    }
  });

  phoneRouter.post('/verify-otp', requireAuth, otpRateLimiter, validateBody(verifyOtpSchema), (req: AuthRequest, res) => {
    try {
      const { phone: rawPhone, otp } = req.body as { phone: string; otp: string };
      const phone = normalizeZambianPhone(rawPhone);

      const latest = db.prepare(`
        SELECT * FROM phone_verifications
        WHERE user_id = ? AND phone = ? AND verified_at IS NULL
        ORDER BY id DESC LIMIT 1
      `).get(req.user!.id, phone) as
        | { id: number; otp_hash: string; attempts: number; expires_at: string }
        | undefined;

      if (!latest) {
        res.status(400).json({ error: 'No pending OTP request found for this number' });
        return;
      }
      if (latest.attempts >= 5) {
        res.status(429).json({ error: 'Too many invalid attempts; request a new code' });
        return;
      }
      if (new Date(latest.expires_at).getTime() <= Date.now()) {
        res.status(400).json({ error: 'Verification code expired; request a new one' });
        return;
      }

      const expectedHash = crypto.createHash('sha256').update(`${phone}:${otp.trim()}`).digest('hex');
      if (expectedHash !== latest.otp_hash) {
        db.prepare('UPDATE phone_verifications SET attempts = attempts + 1 WHERE id = ?').run(latest.id);
        res.status(400).json({ error: 'Incorrect verification code' });
        return;
      }

      db.exec('BEGIN IMMEDIATE;');
      try {
        db.prepare(`UPDATE phone_verifications SET verified_at = datetime('now') WHERE id = ?`).run(latest.id);
        db.prepare(`UPDATE users SET phone = ?, phone_verified = 1 WHERE id = ?`).run(phone, req.user!.id);
        db.exec('COMMIT;');
      } catch (txErr) {
        try { db.exec('ROLLBACK;'); } catch {}
        throw txErr;
      }

      res.json({ verified: true, user: getUserByToken(req.sessionToken) });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Verification failed' });
    }
  });

  return { authRouter, phoneRouter };
}
