import type { DatabaseSync } from 'node:sqlite';
import {
  BROADCAST_PACK_DATE_DEFAULT,
  DEC_10_2026_V21_BROADCAST_PACK,
  DEFAULT_24H_BROADCAST_PACK,
  DEFAULT_BROADCAST_DYNAMIC_TOKENS,
  STANDARD_60MIN_CLOCK_DEFAULT,
  VERIFIED_DEC_2026_FACTS,
  getLusakaCatParts,
  parseSchemaV21BroadcastPack,
  type HourlyBroadcastScriptBlock,
  type SchemaV21AdvertInput,
  type SixtyMinClockSegment,
} from './broadcastSchedulePack.ts';
import { checkpointDb } from './db.ts';

export const DYNAMIC_TOKENS_SETTING_KEY = 'broadcast_dynamic_tokens_json';

export function getDynamicBroadcastTokens(db: DatabaseSync): Record<string, string> {
  try {
    const row = db
      .prepare(`SELECT value FROM settings WHERE key = ?`)
      .get(DYNAMIC_TOKENS_SETTING_KEY) as { value: string } | undefined;
    if (!row?.value) {
      return { ...DEFAULT_BROADCAST_DYNAMIC_TOKENS };
    }
    const parsed = JSON.parse(row.value) as Record<string, unknown>;
    const clean: Record<string, string> = { ...DEFAULT_BROADCAST_DYNAMIC_TOKENS };
    for (const [k, v] of Object.entries(parsed || {})) {
      if (typeof v === 'string' && v.trim()) {
        clean[k.trim()] = v.trim();
      }
    }
    return clean;
  } catch {
    return { ...DEFAULT_BROADCAST_DYNAMIC_TOKENS };
  }
}

export function setDynamicBroadcastTokens(
  db: DatabaseSync,
  updates: Record<string, string | null | undefined>
): Record<string, string> {
  const current = getDynamicBroadcastTokens(db);
  for (const [rawKey, rawVal] of Object.entries(updates)) {
    const cleanKey = rawKey.replace(/^\{\{|\}\}$/g, '').replace(/[^a-zA-Z0-9_]/g, '_').trim();
    if (!cleanKey) continue;
    if (rawVal === null || rawVal === '') {
      delete current[cleanKey];
    } else if (typeof rawVal === 'string') {
      current[cleanKey] = rawVal.trim().slice(0, 320);
    }
  }
  db.prepare(`
    INSERT INTO settings (key, value, description, updated_at)
    VALUES (?, ?, 'Dynamic broadcast token values (e.g. usd_zmw_rate, inflation_rate, mtn_ussd_code)', datetime('now'))
    ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')
  `).run(DYNAMIC_TOKENS_SETTING_KEY, JSON.stringify(current));
  checkpointDb(db);
  return current;
}

export function invalidateHourAudioCache(
  db: DatabaseSync,
  hourIndex: number,
  channelSlug?: string
): void {
  const hp = getLusakaCatParts(new Date(), hourIndex);
  if (channelSlug) {
    const ch = db.prepare(`SELECT id FROM radio_channels WHERE slug = ?`).get(channelSlug) as
      | { id: number }
      | undefined;
    if (ch) {
      db.prepare(`DELETE FROM radio_channel_episodes WHERE channel_id = ? AND (hour_slot = ? OR hour_slot LIKE ?)`).run(
        ch.id,
        hp.hourSlotKey,
        `${hp.hourSlotKey}#%`
      );
    }
  } else {
    db.prepare(`DELETE FROM radio_channel_episodes WHERE hour_slot = ? OR hour_slot LIKE ?`).run(
      hp.hourSlotKey,
      `${hp.hourSlotKey}#%`
    );
  }
  db.prepare(`DELETE FROM radio_shows WHERE hour_slot = ?`).run(hp.hourSlotKey);
}

export function upsertHourScheduleRow(db: DatabaseSync, h: HourlyBroadcastScriptBlock): void {
  db.prepare(`
    INSERT INTO radio_24h_schedule (
      hour_index, time_window, channel_slug, show_title, hosts_label,
      host_one_name, host_two_name, is_voice_track, interaction_mode, language_focus,
      segment1_script, segment2_script, segment3_script, segment4_script,
      pod_a, pod_b, pod_c, verified_facts_json, use_verbatim, is_active, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
    ON CONFLICT(hour_index) DO UPDATE SET
      time_window = excluded.time_window,
      channel_slug = excluded.channel_slug,
      show_title = excluded.show_title,
      hosts_label = excluded.hosts_label,
      host_one_name = excluded.host_one_name,
      host_two_name = excluded.host_two_name,
      is_voice_track = excluded.is_voice_track,
      interaction_mode = excluded.interaction_mode,
      language_focus = excluded.language_focus,
      segment1_script = excluded.segment1_script,
      segment2_script = excluded.segment2_script,
      segment3_script = excluded.segment3_script,
      segment4_script = excluded.segment4_script,
      pod_a = excluded.pod_a,
      pod_b = excluded.pod_b,
      pod_c = excluded.pod_c,
      verified_facts_json = excluded.verified_facts_json,
      use_verbatim = excluded.use_verbatim,
      is_active = excluded.is_active,
      updated_at = datetime('now')
  `).run(
    h.hourIndex,
    h.timeWindowLabel,
    h.channelSlug,
    h.showTitle,
    h.hostsLabel,
    h.hostOneName,
    h.hostTwoName,
    h.isVoiceTrack ? 1 : 0,
    h.interactionMode,
    h.languageFocus,
    h.segment1Script,
    h.segment2Script,
    h.segment3Script,
    h.segment4Script,
    h.podA,
    h.podB,
    h.podC,
    JSON.stringify(h.verifiedFactRefs || []),
    h.useVerbatim ? 1 : 0,
    h.isActive ? 1 : 0
  );
  invalidateHourAudioCache(db, h.hourIndex, h.channelSlug);
}

export function upsertVerifiedNewsBulletin(
  db: DatabaseSync,
  input: { headline: string; body: string; region?: string }
): { id: number; headline: string; created: boolean } {
  const headline = input.headline.trim().slice(0, 180);
  const body = input.body.trim().slice(0, 900);
  const region = (input.region || 'Zambia National').trim().slice(0, 60);
  const existing = db
    .prepare(`SELECT id FROM news_bulletins WHERE lower(headline) = lower(?) LIMIT 1`)
    .get(headline) as { id: number } | undefined;
  if (existing) {
    db.prepare(`UPDATE news_bulletins SET body = ?, region = ?, published_at = datetime('now') WHERE id = ?`).run(
      body,
      region,
      existing.id
    );
    checkpointDb(db);
    return { id: existing.id, headline, created: false };
  }
  const res = db
    .prepare(`INSERT INTO news_bulletins (headline, body, region) VALUES (?, ?, ?)`)
    .run(headline, body, region);
  checkpointDb(db);
  return { id: Number(res.lastInsertRowid), headline, created: true };
}

export function upsertBroadcastPackAdverts(
  db: DatabaseSync,
  adverts: SchemaV21AdvertInput[],
  adminId?: number | null
): Array<{ campaignCode: string; advertiser: string; advertId: number }> {
  const results: Array<{ campaignCode: string; advertiser: string; advertId: number }> = [];
  for (const ad of adverts) {
    const code = String(ad.campaign_code || '').trim().toUpperCase().slice(0, 20);
    const brand = String(ad.advertiser || 'Zoin Partner').trim().slice(0, 80);
    if (!code) continue;

    const spot30 = ad.spots['30s'] || ad.spots['45s'] || ad.spots['15s'] || Object.values(ad.spots)[0] || '';
    const spot15 = ad.spots['15s'] || ad.spots['15s_soft'] || spot30;
    const spot45 = ad.spots['45s'] || spot30;
    const combinedBody = [
      spot30,
      spot15 && spot15 !== spot30 ? `[15s Spot] ${spot15}` : '',
      spot45 && spot45 !== spot30 ? `[45s Spot] ${spot45}` : '',
    ]
      .filter(Boolean)
      .join(' ')
      .slice(0, 1200);

    const existing = db
      .prepare(`SELECT id FROM radio_adverts WHERE upper(claim_code) = ? LIMIT 1`)
      .get(code) as { id: number } | undefined;

    const defaultImage = /mtn|yello/i.test(`${brand} ${code}`)
      ? '/src/assets/images/channel_tech_startups_1796551098623.jpg'
      : '/src/assets/images/channel_zoin_music_1796551042159.jpg';

    const matchedGenres = /boom|trade kings/i.test(`${brand} ${code}`)
      ? ['Kalindula', 'Zed Afro-Pop', 'Zed Beats']
      : ['Zed Beats', 'Zed Hip-Hop', 'Amapiano'];

    const activeCamp = db
      .prepare(`SELECT id FROM campaigns WHERE status = 'active' AND lower(brand_name) LIKE ? LIMIT 1`)
      .get(`%${brand.split(/\s+/)[0].toLowerCase()}%`) as { id: number } | undefined;

    if (existing) {
      db.prepare(`
        UPDATE radio_adverts
        SET brand_name = ?, title = ?, body = ?, duration_sec = 30,
            matched_genres_json = ?, music_correlation_note = ?, is_active = 1
        WHERE id = ?
      `).run(
        brand,
        `${brand} (${code})`,
        combinedBody,
        JSON.stringify(matchedGenres),
        `Rotates cleanly inside Ad Pods A/B/C across ${matchedGenres.join(', ')} hours.`,
        existing.id
      );
      results.push({ campaignCode: code, advertiser: brand, advertId: existing.id });
    } else {
      const ins = db.prepare(`
        INSERT INTO radio_adverts (
          campaign_id, brand_name, title, body, image_url, duration_sec,
          voice_style, cta_type, cta_value, daypart_tier, claim_code, juzzup_reward,
          gallery_images_json, matched_genres_json, music_correlation_note, source_urls_json, is_active, created_by
        ) VALUES (?, ?, ?, ?, ?, 30, 'energetic', 'CODE', ?, 'evening_drive', ?, 2, ?, ?, ?, '[]', 1, ?)
      `).run(
        activeCamp?.id ?? null,
        brand,
        `${brand} (${code})`,
        combinedBody,
        defaultImage,
        code,
        code,
        JSON.stringify([defaultImage]),
        JSON.stringify(matchedGenres),
        `Rotates cleanly inside Ad Pods A/B/C across ${matchedGenres.join(', ')} hours.`,
        adminId ?? null
      );
      results.push({ campaignCode: code, advertiser: brand, advertId: Number(ins.lastInsertRowid) });
    }
  }
  return results;
}

export function apply24hBroadcastPackImport(
  db: DatabaseSync,
  opts: {
    preset?: 'default' | 'dec_2026_v21';
    rawPackJson?: unknown;
    hours?: HourlyBroadcastScriptBlock[];
    adverts?: SchemaV21AdvertInput[];
    packDate?: string;
    verbatimMode?: boolean;
    sixtyMinClock?: SixtyMinClockSegment[];
    tokenUpdates?: Record<string, string>;
    adminId?: number | null;
  }
): {
  packDate: string;
  hoursUpdated: number;
  advertsUpdated: number;
  tokens: Record<string, string>;
} {
  let targetHours: HourlyBroadcastScriptBlock[] = opts.hours || [];
  let targetAdverts: SchemaV21AdvertInput[] = opts.adverts || [];
  let targetPackDate = opts.packDate?.trim() || '';

  if (opts.rawPackJson !== undefined) {
    const parsed = parseSchemaV21BroadcastPack(opts.rawPackJson);
    targetHours = parsed.hours;
    if (parsed.adverts.length > 0) targetAdverts = parsed.adverts;
    if (!targetPackDate) targetPackDate = parsed.packDate;
  } else if (opts.preset === 'dec_2026_v21') {
    targetHours = DEC_10_2026_V21_BROADCAST_PACK.hours;
    targetAdverts = DEC_10_2026_V21_BROADCAST_PACK.adverts;
    if (!targetPackDate) targetPackDate = DEC_10_2026_V21_BROADCAST_PACK.packDate;
  } else if (opts.preset === 'default') {
    targetHours = DEFAULT_24H_BROADCAST_PACK;
    if (!targetPackDate) targetPackDate = BROADCAST_PACK_DATE_DEFAULT;
  }

  for (const h of targetHours) {
    upsertHourScheduleRow(db, h);
  }

  const upsertedAdverts = targetAdverts.length > 0 ? upsertBroadcastPackAdverts(db, targetAdverts, opts.adminId) : [];

  if (targetPackDate) {
    db.prepare(`
      INSERT INTO settings (key, value, description, updated_at)
      VALUES ('broadcast_pack_date', ?, 'Display broadcast date label for active 24-hour script pack', datetime('now'))
      ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')
    `).run(targetPackDate.slice(0, 90));
  }

  if (opts.verbatimMode !== undefined) {
    db.prepare(`
      INSERT INTO settings (key, value, description, updated_at)
      VALUES ('broadcast_verbatim_mode', ?, 'Verbatim TTS mode toggle', datetime('now'))
      ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')
    `).run(opts.verbatimMode ? '1' : '0');
  }

  if (Array.isArray(opts.sixtyMinClock) && opts.sixtyMinClock.length > 0) {
    db.prepare(`
      INSERT INTO settings (key, value, description, updated_at)
      VALUES ('broadcast_clock_json', ?, '60-minute hourly broadcast clock', datetime('now'))
      ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')
    `).run(JSON.stringify(opts.sixtyMinClock));
  } else if (opts.preset === 'default' || opts.preset === 'dec_2026_v21') {
    db.prepare(`
      INSERT INTO settings (key, value, description, updated_at)
      VALUES ('broadcast_clock_json', ?, '60-minute hourly broadcast clock', datetime('now'))
      ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')
    `).run(JSON.stringify(STANDARD_60MIN_CLOCK_DEFAULT));
  }

  for (const fact of VERIFIED_DEC_2026_FACTS) {
    const exists = db.prepare(`SELECT id FROM news_bulletins WHERE headline = ? LIMIT 1`).get(fact.headline);
    if (!exists) {
      db.prepare(`INSERT INTO news_bulletins (headline, body, region) VALUES (?, ?, ?)`).run(
        fact.headline,
        fact.body,
        fact.region
      );
    }
  }

  const tokens = opts.tokenUpdates
    ? setDynamicBroadcastTokens(db, opts.tokenUpdates)
    : getDynamicBroadcastTokens(db);

  checkpointDb(db);
  return {
    packDate: targetPackDate || BROADCAST_PACK_DATE_DEFAULT,
    hoursUpdated: targetHours.length,
    advertsUpdated: upsertedAdverts.length,
    tokens,
  };
}
