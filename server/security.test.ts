import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Request } from 'express';
import { TtlCache } from './cache.ts';
import { hashPasswordAsync, verifyPasswordAsync } from './db.ts';
import {
  cashoutSchema,
  isValidSameOriginCookieRequest,
  parseCookieValue,
  placeBidSchema,
  readPrivateReceiptDataUrl,
  registerSchema,
  savePrivateReceiptImage,
  verifyOtpSchema,
} from './security.ts';

test('TtlCache bounds entry count and expires stale entries', async () => {
  const cache = new TtlCache<string, number>(2, 40);
  cache.set('a', 1);
  cache.set('b', 2);
  assert.equal(cache.get('a'), 1); // 'a' refreshed; 'b' is oldest
  cache.set('c', 3); // evicts 'b'
  assert.equal(cache.get('b'), undefined);
  assert.equal(cache.get('a'), 1);
  assert.equal(cache.get('c'), 3);

  await new Promise((r) => setTimeout(r, 60));
  assert.equal(cache.get('a'), undefined);
  assert.equal(cache.size, 0);
});

test('hashPasswordAsync and verifyPasswordAsync validate passwords without blocking', async () => {
  const { hash, salt } = await hashPasswordAsync('Lusaka2026!');
  assert.equal(await verifyPasswordAsync('Lusaka2026!', hash, salt), true);
  assert.equal(await verifyPasswordAsync('WrongPassword', hash, salt), false);
});

test('Zod request schemas reject invalid payloads and non-shopper/brand roles', () => {
  assert.equal(registerSchema.safeParse({
    displayName: 'Test Admin',
    email: 'evil@zoin.zm',
    password: 'password123',
    role: 'admin',
  }).success, false);

  assert.equal(placeBidSchema.safeParse({ itemId: 1, amountGbuzz: -50 }).success, false);
  assert.equal(placeBidSchema.safeParse({ itemId: 1, amountGbuzz: 100 }).success, true);

  assert.equal(cashoutSchema.safeParse({ provider: 'MTN', gbuzzAmount: 0 }).success, false);
  assert.equal(verifyOtpSchema.safeParse({ phone: '+260971234567', otp: 'abc' }).success, false);
  assert.equal(verifyOtpSchema.safeParse({ phone: '+260971234567', otp: '123456' }).success, true);
});

test('Cookie parser and origin CSRF guard enforce same-origin on cookie mutations', () => {
  assert.equal(parseCookieValue('foo=bar; zoin_session=tok123%3D1', 'zoin_session'), 'tok123=1');

  const crossOriginPost = {
    method: 'POST',
    headers: {
      host: 'zoin.zm',
      origin: 'https://attacker.example',
    },
  } as unknown as Request;
  assert.equal(isValidSameOriginCookieRequest(crossOriginPost), false);

  const sameOriginPost = {
    method: 'POST',
    headers: {
      host: 'zoin.zm',
      origin: 'https://zoin.zm',
    },
  } as unknown as Request;
  assert.equal(isValidSameOriginCookieRequest(sameOriginPost), true);
});

test('Private receipt disk storage saves outside public uploads and reads back cleanly', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zoin-rcpt-'));
  const prevDataDir = process.env.ZOIN_DATA_DIR;
  const prevDbPath = process.env.ZOIN_DB_PATH;
  process.env.ZOIN_DATA_DIR = tmpDir;
  delete process.env.ZOIN_DB_PATH;
  try {
    const payload = Buffer.from('fake-jpeg-bytes').toString('base64');
    const savedName = await savePrivateReceiptImage(payload, 'image/jpeg');
    assert.ok(savedName.endsWith('.jpg'));
    const roundTrip = await readPrivateReceiptDataUrl(savedName, null);
    assert.equal(roundTrip, `data:image/jpeg;base64,${payload}`);
  } finally {
    if (prevDataDir === undefined) delete process.env.ZOIN_DATA_DIR;
    else process.env.ZOIN_DATA_DIR = prevDataDir;
    if (prevDbPath === undefined) delete process.env.ZOIN_DB_PATH;
    else process.env.ZOIN_DB_PATH = prevDbPath;
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
