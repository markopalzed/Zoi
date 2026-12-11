import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { NextFunction, Request, Response } from 'express';
import { rateLimit } from 'express-rate-limit';
import { z, type ZodType } from 'zod';
import { resolvePersistentStorageDir } from './storage.ts';

export const SESSION_COOKIE_NAME = 'zoin_session';
export const SESSION_TTL_SECONDS = 7 * 24 * 60 * 60;
export const COOKIE_SENTINEL_TOKEN = '__cookie__';

export function parseCookieValue(cookieHeader: string | undefined, name: string): string | undefined {
  if (!cookieHeader) return undefined;
  const pairs = cookieHeader.split(';');
  for (const pair of pairs) {
    const idx = pair.indexOf('=');
    if (idx <= 0) continue;
    const key = pair.slice(0, idx).trim();
    if (key === name) {
      try {
        return decodeURIComponent(pair.slice(idx + 1).trim());
      } catch {
        return pair.slice(idx + 1).trim();
      }
    }
  }
  return undefined;
}

function isHttpsRequest(req: Request): boolean {
  if (req.secure) return true;
  const proto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim().toLowerCase();
  return proto === 'https';
}

export function setSessionCookie(req: Request, res: Response, token: string): void {
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    `Max-Age=${SESSION_TTL_SECONDS}`,
  ];
  if (isHttpsRequest(req)) {
    parts.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.append('Set-Cookie', parts.join('; '));
}

export function clearSessionCookie(req: Request, res: Response): void {
  const parts = [
    `${SESSION_COOKIE_NAME}=`,
    'Path=/',
    'HttpOnly',
    'Max-Age=0',
  ];
  if (isHttpsRequest(req)) {
    parts.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.append('Set-Cookie', parts.join('; '));
}

export function isValidSameOriginCookieRequest(req: Request): boolean {
  const method = req.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
    return true;
  }
  // Custom request header mitigates simple cross-site form submissions
  if (req.headers['x-requested-with']) {
    return true;
  }
  const expectedHost = String(req.headers['x-forwarded-host'] || req.headers.host || '')
    .split(',')[0]
    .trim()
    .toLowerCase();
  if (!expectedHost) return false;

  const origin = req.headers.origin;
  if (origin) {
    try {
      return new URL(origin).host.toLowerCase() === expectedHost;
    } catch {
      return false;
    }
  }
  const referer = req.headers.referer;
  if (referer) {
    try {
      return new URL(referer).host.toLowerCase() === expectedHost;
    } catch {
      return false;
    }
  }
  // Allow non-browser / direct API calls without Origin/Referer
  return true;
}

export function validateBody<T>(schema: ZodType<T>) {
  return (req: Request, res: Response, next: NextFunction) => {
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      const first = parsed.error.issues[0];
      res.status(400).json({
        error: first?.message || 'Invalid request payload',
      });
      return;
    }
    req.body = parsed.data;
    next();
  };
}

// ==================== ZOD REQUEST SCHEMAS ====================

export const registerSchema = z.object({
  displayName: z.string().trim().min(2, 'Display name must be at least 2 characters').max(80),
  email: z.string().trim().email('Enter a valid email address').optional().or(z.literal('')),
  phone: z.string().trim().max(24).optional().or(z.literal('')),
  password: z.string().min(6, 'Password must be at least 6 characters').max(128),
  role: z.enum(['shopper', 'brand']).optional(),
  companyName: z.string().trim().max(120).optional(),
  companySector: z.string().trim().max(80).optional(),
});

export const loginSchema = z.object({
  identifier: z.string().trim().min(2, 'Phone or email is required').max(120),
  password: z.string().min(1, 'Password is required').max(128),
});

export const adminClaimSchema = z.object({
  displayName: z.string().trim().min(2).max(80).optional(),
  password: z.string().min(6, 'Admin password must be at least 6 characters').max(128),
});

export const adminLoginSchema = z.object({
  password: z.string().min(1, 'Password required').max(128),
});

export const sendOtpSchema = z.object({
  phone: z.string().trim().max(24).optional(),
});

export const verifyOtpSchema = z.object({
  phone: z.string().trim().min(6).max(24),
  otp: z.string().trim().regex(/^\d{6}$/, 'Enter the 6-digit verification code'),
});

export const placeBidSchema = z.object({
  itemId: z.coerce.number().int().positive('Valid marketplace item ID required'),
  amountGbuzz: z.coerce.number().int().positive('Bid amount must be a positive whole number'),
});

export const cashoutSchema = z.object({
  provider: z.enum(['MTN', 'AIRTEL']).optional(),
  phone: z.string().trim().max(24).optional(),
  gbuzzAmount: z.coerce.number().int().positive('Cash-out GBuzz amount must be positive'),
});

export const createCampaignSchema = z.object({
  title: z.string().trim().min(2, 'Campaign title is required').max(140),
  description: z.string().trim().min(2, 'Campaign description is required').max(2000),
  budgetKwacha: z.coerce.number().positive('Budget must be positive'),
  juzzupPurchased: z.coerce.number().int().positive('Juzzup quantity must be positive'),
  startsAt: z.string().trim().optional(),
  endsAt: z.string().trim().optional(),
  products: z
    .array(
      z.object({
        productName: z.string().trim().min(1).max(120),
        aliases: z.array(z.string().trim().max(120)).default([]),
        juzzupPerUnit: z.coerce.number().int().positive().optional(),
      })
    )
    .min(1, 'At least one tracked product is required'),
  sponsorSlideTitle: z.string().trim().max(140).optional(),
  sponsorSlideBody: z.string().trim().max(500).optional(),
  sponsorAudioCopy: z.string().trim().max(1000).optional(),
});

export const createAdBookingSchema = z.object({
  campaignId: z.coerce.number().int().positive().nullable().optional(),
  brandName: z.string().trim().max(120).optional(),
  packageCode: z.string().trim().max(60).nullable().optional(),
  channelId: z.coerce.number().int().positive().nullable().optional(),
  daypartTier: z.enum(['off_peak', 'standard', 'lunch_peak', 'morning_peak', 'evening_peak']).optional(),
  durationSec: z.union([z.literal(15), z.literal(30), z.literal(60), z.literal(90)]).optional(),
  spotCount: z.coerce.number().int().min(1).max(500).optional(),
  isLiveRead: z.boolean().optional(),
  ctaType: z.enum(['USSD', 'WHATSAPP', 'MOMO_PAY', 'CODE']).optional(),
  ctaValue: z.string().trim().max(120).optional(),
});

// ==================== RATE LIMITERS ====================

export const authRateLimiter = rateLimit({
  windowMs: 15 * 60_000,
  limit: 30,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: 'Too many authentication attempts. Please try again in a few minutes.' },
});

export const otpRateLimiter = rateLimit({
  windowMs: 15 * 60_000,
  limit: 8,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: 'Too many verification code requests. Please wait before trying again.' },
});

export const aiScanRateLimiter = rateLimit({
  windowMs: 15 * 60_000,
  limit: 40,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: 'Too many AI/scan requests. Please slow down and try again shortly.' },
});

// ==================== PRIVATE RECEIPT DISK STORAGE ====================

export function resolvePrivateReceiptsDir(): string {
  const baseDir = process.env.ZOIN_DB_PATH?.trim()
    ? path.dirname(path.resolve(process.env.ZOIN_DB_PATH.trim()))
    : resolvePersistentStorageDir();
  const dir = path.resolve(baseDir, 'private_receipts');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

export async function savePrivateReceiptImage(
  base64Data: string,
  mimeType: string
): Promise<string> {
  const dir = resolvePrivateReceiptsDir();
  const extRaw = (mimeType.split('/')[1] || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '');
  const ext = extRaw === 'jpeg' ? 'jpg' : ['jpg', 'png', 'webp'].includes(extRaw) ? extRaw : 'jpg';
  const fileName = `rcpt_${crypto.randomUUID()}.${ext}`;
  const target = path.resolve(dir, fileName);
  if (!target.startsWith(dir + path.sep)) {
    throw new Error('Invalid receipt storage path');
  }
  await fs.promises.writeFile(target, Buffer.from(base64Data, 'base64'));
  return fileName;
}

export async function readPrivateReceiptDataUrl(
  imagePath: string | null | undefined,
  legacyDataUrl: string | null | undefined
): Promise<string | null> {
  if (imagePath) {
    const dir = resolvePrivateReceiptsDir();
    const resolved = path.resolve(dir, path.basename(imagePath));
    if (resolved.startsWith(dir + path.sep)) {
      try {
        const buf = await fs.promises.readFile(resolved);
        const ext = path.extname(resolved).toLowerCase();
        const mime = ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg';
        return `data:${mime};base64,${buf.toString('base64')}`;
      } catch {
        // Fall through to legacy column if file is missing
      }
    }
  }
  return legacyDataUrl || null;
}

export function isDemoAuthAllowed(): boolean {
  return process.env.NODE_ENV !== 'production' || process.env.ALLOW_DEMO_AUTH === 'true';
}

export function isSandboxOtpAllowed(): boolean {
  return process.env.NODE_ENV !== 'production' || process.env.ALLOW_SANDBOX_OTP === 'true';
}
