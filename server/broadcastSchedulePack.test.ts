import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createDatabase, ensure24HourBroadcastSchedule, get24HourScheduleRows, getEffectiveCatHourOverride } from './db.ts';
import {
  DEC_10_2026_V21_BROADCAST_PACK,
  DEC_10_2026_V21_PACK_JSON,
  DEFAULT_24H_BROADCAST_PACK,
  STANDARD_60MIN_CLOCK_DEFAULT,
  VERIFIED_DEC_2026_FACTS,
  composeFullPodcastScriptsFromHourBlock,
  findActiveScheduleBlockForChannel,
  getLusakaCatParts,
  interpolateBroadcastTokens,
  parseSchemaV21BroadcastPack,
} from './broadcastSchedulePack.ts';
import {
  apply24hBroadcastPackImport,
  getDynamicBroadcastTokens,
  setDynamicBroadcastTokens,
  upsertVerifiedNewsBulletin,
} from './broadcastPackTools.ts';
import { getCatClockSnapshot } from './clock.ts';
import { resolveLiveMusicSchedule } from './musicSchedule.ts';

test('DEFAULT_24H_BROADCAST_PACK covers all 24 hours CAT, all 10 channels, and Ad Pods A/B/C', () => {
  assert.equal(DEFAULT_24H_BROADCAST_PACK.length, 24);
  const hourSet = new Set(DEFAULT_24H_BROADCAST_PACK.map((h) => h.hourIndex));
  for (let i = 0; i < 24; i += 1) {
    assert.ok(hourSet.has(i), `Missing CAT hour ${i}`);
  }

  const requiredChannels = [
    'zoin-music',
    'finance',
    'agribusiness',
    'tech-startups',
    'campus-youth',
    'copper-energy',
    'sports-arena',
    'gospel-inspiration',
    'wellness-hustle',
    'town-hall',
  ];
  const coveredChannels = new Set(DEFAULT_24H_BROADCAST_PACK.map((h) => h.channelSlug));
  for (const slug of requiredChannels) {
    assert.ok(coveredChannels.has(slug), `Missing official channel coverage for ${slug}`);
  }

  for (const blk of DEFAULT_24H_BROADCAST_PACK) {
    assert.ok(blk.segment1Script.length > 40, `Hour ${blk.hourIndex} segment1 empty`);
    assert.ok(blk.segment2Script.length > 40, `Hour ${blk.hourIndex} segment2 empty`);
    assert.ok(blk.segment3Script.length > 40, `Hour ${blk.hourIndex} segment3 empty`);
    assert.ok(blk.segment4Script.length > 40, `Hour ${blk.hourIndex} segment4 empty`);
    assert.ok(blk.podA.length > 5 && blk.podB.length > 5 && blk.podC.length > 5);
  }

  assert.equal(STANDARD_60MIN_CLOCK_DEFAULT.length, 7);
});

test('Verified December 2026 Zambian facts appear in pack and facts array', () => {
  const combinedFactsText = VERIFIED_DEC_2026_FACTS.map((f) => `${f.headline} ${f.body}`).join(' ');
  const combinedScriptsText = DEFAULT_24H_BROADCAST_PACK.map(
    (h) => `${h.segment1Script} ${h.segment2Script} ${h.segment3Script} ${h.segment4Script}`
  ).join(' ');

  for (const needle of [
    'K21.1420',
    '6.4%',
    '10.75%',
    '44 Starlink kits',
    'Children First Software',
    '$250 million',
    'Mercuria',
    'Nkana FC',
    '25 points',
    'Green Eagles',
    '22 points',
    'ZESCO United',
  ]) {
    assert.ok(combinedFactsText.includes(needle), `Fact bullet missing "${needle}"`);
  }

  for (const spokenNeedle of [
    'K21.1420',
    '6.4 percent',
    '10.75 percent',
    '44 Starlink kits',
    'Children First Software',
    '250 million dollar',
    'Mercuria',
    'Nkana FC',
    '25 points',
    'Green Eagles',
    '22 points',
    'ZESCO United',
  ]) {
    assert.ok(combinedScriptsText.includes(spokenNeedle), `24h script pack missing "${spokenNeedle}"`);
  }
});

test('Database seeds 24h broadcast schedule, verified bulletins, and MTN advert idempotently', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zoin-24h-'));
  const dbPath = path.join(tmpDir, 'pack.db');
  const db = createDatabase(dbPath);

  try {
    ensure24HourBroadcastSchedule(db);
    ensure24HourBroadcastSchedule(db);

    const rows = get24HourScheduleRows(db);
    assert.equal(rows.length, 24);
    assert.equal(rows[0].showTitle, 'Midnight Roots & Kalindula: After-Midnight Session');
    assert.equal(rows[0].channelSlug, 'gospel-inspiration');
    assert.equal(rows[9].channelSlug, 'finance');
    assert.equal(rows[19].channelSlug, 'sports-arena');

    const bozBulletins = db
      .prepare(`SELECT COUNT(*) as c FROM news_bulletins WHERE headline = ?`)
      .get(VERIFIED_DEC_2026_FACTS[0].headline) as { c: number };
    assert.equal(bozBulletins.c, 1, 'Verified bulletin should never be duplicated');

    const demoAdverts = db
      .prepare(`SELECT COUNT(*) as c FROM radio_adverts WHERE claim_code IN ('BOOMZOIN', 'ZAMFRESH', 'MTNZOIN')`)
      .get() as { c: number };
    assert.equal(demoAdverts.c, 0, 'No starter demo adverts should be auto-seeded');

    assert.equal(getEffectiveCatHourOverride(db), null);
    db.prepare(`UPDATE settings SET value = '14' WHERE key = 'broadcast_cat_hour_override'`).run();
    assert.equal(getEffectiveCatHourOverride(db), 14);
  } finally {
    db.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('CAT clock helpers and script composer respect hour override and preserve speakers', () => {
  const parts = getLusakaCatParts(new Date('2026-12-10T01:15:00Z'), 12);
  assert.equal(parts.catHour, 12);
  assert.equal(parts.shortHourStr, '12:00');
  assert.equal(parts.timeWindowLabel, '12:00 – 13:00 CAT');

  const snap = getCatClockSnapshot(new Date('2026-12-10T01:15:00Z'), 12);
  assert.equal(snap.catHour, 12);
  assert.equal(snap.currentBlock.tierKey, 'lunch_peak');

  const composed = composeFullPodcastScriptsFromHourBlock(DEFAULT_24H_BROADCAST_PACK[0]);
  assert.ok(composed.part1Script.includes('Bungu:'));
  assert.ok(composed.part1Script.includes('Chipo:'));
  assert.ok(composed.part2Script.includes('Bungu:'));
  assert.ok(composed.fullTranscript.includes('Ad Pod A'));
});

test('Channel schedule block lookup and off-slot liveSync preserve exact CAT time shouts', () => {
  const financeAt9 = findActiveScheduleBlockForChannel('finance', 9, DEFAULT_24H_BROADCAST_PACK);
  assert.ok(financeAt9);
  assert.equal(financeAt9.hourIndex, 9);

  const agriAt9 = findActiveScheduleBlockForChannel('agribusiness', 9, DEFAULT_24H_BROADCAST_PACK);
  assert.ok(agriAt9);
  assert.equal(agriAt9.hourIndex, 5);

  const sportsBlock = DEFAULT_24H_BROADCAST_PACK[19];
  assert.equal(sportsBlock.channelSlug, 'sports-arena');

  const offSlotComposed = composeFullPodcastScriptsFromHourBlock(sportsBlock, null, {
    catHour: 9,
    catMinute: 8,
    catTimeStr: '09:08 CAT',
  });
  assert.ok(offSlotComposed.part1Script.includes('09:08 Central African Time'));
  assert.ok(offSlotComposed.part1Script.includes('scheduled at 19:00 – 20:00 CAT'));
  assert.equal(/Nineteen hours Central African Time/i.test(offSlotComposed.part1Script), false);

  const exactSlotComposed = composeFullPodcastScriptsFromHourBlock(sportsBlock, null, {
    catHour: 19,
    catMinute: 5,
    catTimeStr: '19:05 CAT',
  });
  assert.ok(exactSlotComposed.part1Script.includes('Nineteen hours Central African Time'));
});

test('resolveLiveMusicSchedule honors broadcast_cat_hour_override setting', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zoin-musicsync-'));
  const dbPath = path.join(tmpDir, 'sched.db');
  const db = createDatabase(dbPath);
  try {
    db.prepare(`UPDATE settings SET value = '17' WHERE key = 'broadcast_cat_hour_override'`).run();
    const state = resolveLiveMusicSchedule(db);
    assert.equal(state.catHour, 17);
    assert.ok(state.catTimeLabel.startsWith('17:'));
  } finally {
    db.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('interpolateBroadcastTokens and composeFullPodcastScriptsFromHourBlock resolve live {{tokens}}', () => {
  const customTokens = {
    usd_zmw_rate: 'K20.9500',
    inflation_rate: '6.1%',
    mtn_ussd_code: '*117*2026#',
  };
  const resolved = interpolateBroadcastTokens(
    'Mid-rate {{usd_zmw_rate}}, inflation {{inflation_rate}}, dial {{mtn_ussd_code}}, unknown {{kept_raw}}.',
    customTokens
  );
  assert.ok(resolved.includes('K20.9500'));
  assert.ok(resolved.includes('6.1%'));
  assert.ok(resolved.includes('*117*2026#'));
  assert.ok(resolved.includes('{{kept_raw}}'));

  const hour9 = DEC_10_2026_V21_BROADCAST_PACK.hours[9];
  const composed = composeFullPodcastScriptsFromHourBlock(hour9, null, null, customTokens);
  assert.ok(composed.part1Script.includes('K20.9500'));
  assert.ok(composed.part1Script.includes('6.1%'));
  assert.equal(/\{\{usd_zmw_rate\}\}/.test(composed.part1Script), false);
});

test('parseSchemaV21BroadcastPack parses DEC_10_2026_V21_PACK_JSON across 24h, all 10 channels, and YELLO48/BOOM48 adverts', () => {
  const parsed = parseSchemaV21BroadcastPack(DEC_10_2026_V21_PACK_JSON);
  assert.equal(parsed.hours.length, 24);
  const hourSet = new Set(parsed.hours.map((h) => h.hourIndex));
  for (let i = 0; i < 24; i += 1) {
    assert.ok(hourSet.has(i), `Missing v2.1.0 CAT hour ${i}`);
  }

  const requiredChannels = [
    'zoin-music',
    'finance',
    'agribusiness',
    'tech-startups',
    'campus-youth',
    'copper-energy',
    'sports-arena',
    'gospel-inspiration',
    'wellness-hustle',
    'town-hall',
  ];
  const slugs = new Set(parsed.hours.map((h) => h.channelSlug));
  for (const slug of requiredChannels) {
    assert.ok(slugs.has(slug), `v2.1.0 pack missing channel slug ${slug}`);
  }

  const adCodes = parsed.adverts.map((a) => a.campaign_code);
  assert.ok(adCodes.includes('YELLO48'));
  assert.ok(adCodes.includes('BOOM48'));
  assert.ok(parsed.referencedTokens.includes('usd_zmw_rate'));
});

test('apply24hBroadcastPackImport, setDynamicBroadcastTokens, and upsertVerifiedNewsBulletin persist cleanly', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zoin-v21-import-'));
  const dbPath = path.join(tmpDir, 'import.db');
  const db = createDatabase(dbPath);
  try {
    ensure24HourBroadcastSchedule(db);

    const imp = apply24hBroadcastPackImport(db, {
      preset: 'dec_2026_v21',
      tokenUpdates: { usd_zmw_rate: 'K21.0500' },
    });
    assert.equal(imp.hoursUpdated, 24);
    assert.ok(imp.advertsUpdated >= 2);

    const rows = get24HourScheduleRows(db);
    assert.equal(rows.length, 24);
    assert.equal(rows[21].channelSlug, 'sports-arena');

    const yello = db
      .prepare(`SELECT claim_code, brand_name, body FROM radio_adverts WHERE upper(claim_code) = 'YELLO48'`)
      .get() as { claim_code: string; brand_name: string; body: string } | undefined;
    assert.ok(yello);
    assert.ok(yello.body.includes('MTN'));

    const tokens = setDynamicBroadcastTokens(db, { copper_price: '$9,420/tonne LME' });
    assert.equal(tokens.usd_zmw_rate, 'K21.0500');
    assert.equal(tokens.copper_price, '$9,420/tonne LME');
    assert.equal(getDynamicBroadcastTokens(db).copper_price, '$9,420/tonne LME');

    const b1 = upsertVerifiedNewsBulletin(db, {
      headline: 'BoZ Mid-Rate Steady at K21.0500',
      body: 'Verified update from Lusaka money markets.',
      region: 'Lusaka',
    });
    const b2 = upsertVerifiedNewsBulletin(db, {
      headline: 'BoZ Mid-Rate Steady at K21.0500',
      body: 'Updated verified bulletin body.',
      region: 'Zambia Macro',
    });
    assert.equal(b1.created, true);
    assert.equal(b2.created, false);
    assert.equal(b1.id, b2.id);
  } finally {
    db.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
