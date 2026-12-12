import { DatabaseSync } from 'node:sqlite';
import { checkpointDb } from './db.ts';
import { writeAuditLog } from './ledger.ts';

export type AdvertPoolStatus = 'available' | 'used' | 'archived';

export interface AdvertImagePoolItem {
  id: number;
  imageUrl: string;
  label: string;
  brandHint: string | null;
  notes: string | null;
  status: AdvertPoolStatus;
  assignedAdvertId: number | null;
  assignedAdvertTitle: string | null;
  assignedAdvertBrand: string | null;
  placementChannelSlugs: string[];
  placementRationale: string | null;
  aiAnalysis: Record<string, unknown>;
  createdBy: number | null;
  createdAt: string;
  usedAt: string | null;
}

export interface TopicSegmentBlock {
  window: string;
  title: string;
  durationMinutes: number;
  talkingPoints: string[];
  presenterCue: string;
}

export interface TrendSourceLink {
  title: string;
  uri: string;
}

function safeParseJson<T>(raw: unknown, fallback: T): T {
  try {
    if (typeof raw !== 'string' || !raw.trim()) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function mapPoolRow(row: Record<string, unknown>): AdvertImagePoolItem {
  return {
    id: Number(row.id),
    imageUrl: String(row.image_url || ''),
    label: String(row.label || ''),
    brandHint: row.brand_hint ? String(row.brand_hint) : null,
    notes: row.notes ? String(row.notes) : null,
    status: (String(row.status || 'available') as AdvertPoolStatus),
    assignedAdvertId: row.assigned_advert_id ? Number(row.assigned_advert_id) : null,
    assignedAdvertTitle: row.assigned_advert_title ? String(row.assigned_advert_title) : null,
    assignedAdvertBrand: row.assigned_advert_brand ? String(row.assigned_advert_brand) : null,
    placementChannelSlugs: safeParseJson<string[]>(row.placement_channel_slugs_json, []),
    placementRationale: row.placement_rationale ? String(row.placement_rationale) : null,
    aiAnalysis: safeParseJson<Record<string, unknown>>(row.ai_analysis_json, {}),
    createdBy: row.created_by ? Number(row.created_by) : null,
    createdAt: String(row.created_at || ''),
    usedAt: row.used_at ? String(row.used_at) : null,
  };
}

export function listAdvertImagePool(
  db: DatabaseSync,
  options?: { status?: AdvertPoolStatus | 'all'; limit?: number }
): AdvertImagePoolItem[] {
  const statusFilter = options?.status && options.status !== 'all' ? options.status : null;
  const limit = Math.max(1, Math.min(250, Number(options?.limit || 60)));

  const sql = `
    SELECT p.*,
           a.title AS assigned_advert_title,
           a.brand_name AS assigned_advert_brand
    FROM advert_image_pool p
    LEFT JOIN radio_adverts a ON a.id = p.assigned_advert_id
    ${statusFilter ? 'WHERE p.status = ?' : ''}
    ORDER BY CASE p.status WHEN 'available' THEN 0 WHEN 'used' THEN 1 ELSE 2 END, p.id DESC
    LIMIT ?
  `;

  const rows = (statusFilter
    ? db.prepare(sql).all(statusFilter, limit)
    : db.prepare(sql).all(limit)) as Array<Record<string, unknown>>;

  return rows.map(mapPoolRow);
}

export function addImagesToAdvertPool(
  db: DatabaseSync,
  adminId: number,
  items: Array<{
    imageUrl: string;
    label?: string | null;
    brandHint?: string | null;
    notes?: string | null;
  }>
): AdvertImagePoolItem[] {
  const createdIds: number[] = [];
  const stmt = db.prepare(`
    INSERT INTO advert_image_pool (image_url, label, brand_hint, notes, status, created_by)
    VALUES (?, ?, ?, ?, 'available', ?)
  `);

  for (const item of items) {
    const cleanUrl = String(item.imageUrl || '').trim();
    if (!cleanUrl) continue;
    const label = (item.label || '').trim() || `Pool Asset ${new Date().toISOString().slice(0, 10)}`;
    const brandHint = item.brandHint ? String(item.brandHint).trim() : null;
    const notes = item.notes ? String(item.notes).trim() : null;
    const res = stmt.run(cleanUrl, label.slice(0, 140), brandHint, notes, adminId);
    createdIds.push(Number(res.lastInsertRowid));
  }

  if (createdIds.length > 0) {
    writeAuditLog(db, adminId, 'admin', 'ADD_ADVERT_POOL_IMAGES', 'advert_image_pool', createdIds.join(','), {
      count: createdIds.length,
    });
    checkpointDb(db);
  }

  if (createdIds.length === 0) return [];
  const rows = db
    .prepare(
      `SELECT p.*, a.title AS assigned_advert_title, a.brand_name AS assigned_advert_brand
       FROM advert_image_pool p
       LEFT JOIN radio_adverts a ON a.id = p.assigned_advert_id
       WHERE p.id IN (${createdIds.map(() => '?').join(',')})
       ORDER BY p.id DESC`
    )
    .all(...createdIds) as Array<Record<string, unknown>>;
  return rows.map(mapPoolRow);
}

export function updateAdvertPoolItem(
  db: DatabaseSync,
  adminId: number,
  poolId: number,
  patch: {
    status?: AdvertPoolStatus;
    label?: string;
    brandHint?: string | null;
    notes?: string | null;
  }
): AdvertImagePoolItem | null {
  const existing = db.prepare('SELECT * FROM advert_image_pool WHERE id = ?').get(poolId) as
    | Record<string, unknown>
    | undefined;
  if (!existing) return null;

  const nextStatus: AdvertPoolStatus =
    patch.status === 'available' || patch.status === 'used' || patch.status === 'archived'
      ? patch.status
      : (String(existing.status) as AdvertPoolStatus);

  const nextAssignedId: number | null =
    nextStatus === 'available'
      ? null
      : existing.assigned_advert_id != null
      ? Number(existing.assigned_advert_id)
      : null;
  const nextUsedAt: string | null =
    nextStatus === 'available' ? null : existing.used_at ? String(existing.used_at) : null;
  const nextBrandHint: string | null =
    patch.brandHint !== undefined
      ? patch.brandHint
        ? patch.brandHint.trim()
        : null
      : existing.brand_hint
      ? String(existing.brand_hint)
      : null;
  const nextNotes: string | null =
    patch.notes !== undefined
      ? patch.notes
        ? patch.notes.trim()
        : null
      : existing.notes
      ? String(existing.notes)
      : null;

  db.prepare(`
    UPDATE advert_image_pool
    SET status = ?, label = ?, brand_hint = ?, notes = ?, assigned_advert_id = ?, used_at = ?
    WHERE id = ?
  `).run(
    nextStatus,
    patch.label !== undefined ? patch.label.trim().slice(0, 140) : String(existing.label || ''),
    nextBrandHint,
    nextNotes,
    nextAssignedId,
    nextUsedAt,
    poolId
  );

  writeAuditLog(db, adminId, 'admin', 'UPDATE_ADVERT_POOL_ITEM', 'advert_image_pool', poolId, patch);
  checkpointDb(db);

  const updated = db
    .prepare(
      `SELECT p.*, a.title AS assigned_advert_title, a.brand_name AS assigned_advert_brand
       FROM advert_image_pool p
       LEFT JOIN radio_adverts a ON a.id = p.assigned_advert_id
       WHERE p.id = ?`
    )
    .get(poolId) as Record<string, unknown> | undefined;
  return updated ? mapPoolRow(updated) : null;
}

export function markAdvertPoolItemUsed(
  db: DatabaseSync,
  poolId: number,
  params: {
    advertId: number;
    placementChannelSlugs: string[];
    placementRationale: string;
    aiAnalysis?: Record<string, unknown>;
  }
): void {
  db.prepare(`
    UPDATE advert_image_pool
    SET status = 'used',
        assigned_advert_id = ?,
        placement_channel_slugs_json = ?,
        placement_rationale = ?,
        ai_analysis_json = ?,
        used_at = datetime('now')
    WHERE id = ?
  `).run(
    params.advertId,
    JSON.stringify(params.placementChannelSlugs || []),
    params.placementRationale,
    JSON.stringify(params.aiAnalysis || {}),
    poolId
  );
  checkpointDb(db);
}

export function deleteAdvertPoolItem(db: DatabaseSync, adminId: number, poolId: number): boolean {
  const existing = db.prepare('SELECT id, image_url FROM advert_image_pool WHERE id = ?').get(poolId) as
    | { id: number; image_url: string }
    | undefined;
  if (!existing) return false;
  db.prepare('DELETE FROM advert_image_pool WHERE id = ?').run(poolId);
  writeAuditLog(db, adminId, 'admin', 'DELETE_ADVERT_POOL_ITEM', 'advert_image_pool', poolId, {
    imageUrl: existing.image_url,
  });
  checkpointDb(db);
  return true;
}

export function getLusakaCatDateYmd(dayOffset = 0): string {
  // Zambia Central Africa Time (CAT) is strictly UTC+2 year-round
  const catMs = Date.now() + 2 * 3600_000 + dayOffset * 86400_000;
  return new Date(catMs).toISOString().slice(0, 10);
}

export interface ScheduledMusicTrackRef {
  id: number;
  title: string;
  artistName: string;
  genre: string;
  bpm: number;
  durationSec: number;
  coverImageUrl: string | null;
  audioUrl: string | null;
}

export interface HydratedTwoDaySlot {
  id: number;
  dayNumber: 1 | 2;
  scheduleDate: string;
  slotIndex: number;
  timeWindow: string;
  channelId: number;
  channelSlug: string;
  channelName: string;
  channelCategory: string;
  channelCoverUrl: string | null;
  channelAccentColor: string;
  topicId: number | null;
  showTitle: string;
  topicSummary: string;
  durationMinutes: number;
  presenterName: string;
  presenterVoice: string;
  cohostName: string | null;
  cohostVoice: string | null;
  interactionMode: 'ai_dual' | 'ai_live_interview';
  musicTrackIds: number[];
  musicTracks: ScheduledMusicTrackRef[];
  musicGenreFocus: string | null;
  musicRationale: string | null;
  advertIds: number[];
  adverts: Array<{
    id: number;
    brandName: string;
    title: string;
    imageUrl: string;
    claimCode: string | null;
  }>;
  topicSegments: TopicSegmentBlock[];
  trendSourceNote: string | null;
  adminStatus: 'pending_review' | 'approved' | 'needs_edit';
  adminNote: string | null;
  updatedAt: string;
}

export function insert30MinChannelTopic(
  db: DatabaseSync,
  params: {
    channelId: number;
    title: string;
    topicBrief: string;
    scriptGuidance: string;
    segments: TopicSegmentBlock[];
    trendSources: TrendSourceLink[];
    hourSlot?: string | null;
    interactionMode?: 'ai_dual' | 'ai_live_interview' | null;
    coverImageUrl?: string | null;
    createdBy?: number | null;
    durationMinutes?: number;
    presenterName?: string | null;
    presenterVoice?: string | null;
    cohostName?: string | null;
    cohostVoice?: string | null;
    scheduledDate?: string | null;
    scheduledDayIndex?: number;
    musicTrackIds?: number[];
  }
): number {
  const durationMinutes = Math.max(30, Math.min(90, Number(params.durationMinutes || 30)));
  const minOrderRow = db
    .prepare('SELECT COALESCE(MIN(sort_order), 1) as m FROM radio_channel_topics WHERE channel_id = ?')
    .get(params.channelId) as { m: number };

  const cleanTrackIds = Array.isArray(params.musicTrackIds)
    ? Array.from(new Set(params.musicTrackIds.map(Number).filter((n) => Number.isInteger(n) && n > 0)))
    : [];

  const ins = db
    .prepare(
      `INSERT INTO radio_channel_topics (
         channel_id, title, topic_brief, script_guidance, duration_minutes,
         segments_json, trend_sources_json, hour_slot, interaction_mode,
         cover_image_url, sort_order, is_active, created_by,
         presenter_name, presenter_voice, cohost_name, cohost_voice,
         scheduled_date, scheduled_day_index, music_track_ids_json
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      params.channelId,
      params.title.trim().slice(0, 180),
      params.topicBrief.trim(),
      params.scriptGuidance.trim(),
      durationMinutes,
      JSON.stringify(params.segments || []),
      JSON.stringify(params.trendSources || []),
      params.hourSlot?.trim() || null,
      params.interactionMode || null,
      params.coverImageUrl || null,
      minOrderRow.m - 1,
      params.createdBy ?? null,
      params.presenterName?.trim() || null,
      params.presenterVoice?.trim() || null,
      params.cohostName?.trim() || null,
      params.cohostVoice?.trim() || null,
      params.scheduledDate?.trim() || null,
      params.scheduledDayIndex ? Number(params.scheduledDayIndex) : 1,
      JSON.stringify(cleanTrackIds)
    );

  db.prepare('DELETE FROM radio_channel_episodes WHERE channel_id = ?').run(params.channelId);
  checkpointDb(db);
  return Number(ins.lastInsertRowid);
}

export function upsertTwoDayProgramSlot(
  db: DatabaseSync,
  params: {
    dayNumber: 1 | 2;
    scheduleDate?: string;
    slotIndex: number;
    timeWindow: string;
    channelId: number;
    topicId?: number | null;
    showTitle: string;
    topicSummary: string;
    durationMinutes?: number;
    presenterName: string;
    presenterVoice: string;
    cohostName?: string | null;
    cohostVoice?: string | null;
    interactionMode?: 'ai_dual' | 'ai_live_interview';
    musicTrackIds: number[];
    musicGenreFocus?: string | null;
    musicRationale?: string | null;
    advertIds?: number[];
    trendSourceNote?: string | null;
    adminStatus?: 'pending_review' | 'approved' | 'needs_edit';
    createdBy?: number | null;
  }
): number {
  const dayNum: 1 | 2 = params.dayNumber === 2 ? 2 : 1;
  const dateStr = (params.scheduleDate || getLusakaCatDateYmd(dayNum - 1)).trim();
  const cleanTrackIds = Array.from(
    new Set((params.musicTrackIds || []).map(Number).filter((n) => Number.isInteger(n) && n > 0))
  ).slice(0, 8);
  const cleanAdvertIds = Array.from(
    new Set((params.advertIds || []).map(Number).filter((n) => Number.isInteger(n) && n > 0))
  ).slice(0, 4);

  const res = db
    .prepare(
      `INSERT INTO ai_2day_program_schedule (
         day_number, schedule_date, slot_index, time_window, channel_id, topic_id,
         show_title, topic_summary, duration_minutes, presenter_name, presenter_voice,
         cohost_name, cohost_voice, interaction_mode, music_track_ids_json,
         music_genre_focus, music_rationale, advert_ids_json, trend_source_note,
         admin_status, created_by, updated_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
       ON CONFLICT(schedule_date, slot_index, channel_id) DO UPDATE SET
         day_number = excluded.day_number,
         time_window = excluded.time_window,
         topic_id = COALESCE(excluded.topic_id, ai_2day_program_schedule.topic_id),
         show_title = excluded.show_title,
         topic_summary = excluded.topic_summary,
         duration_minutes = excluded.duration_minutes,
         presenter_name = excluded.presenter_name,
         presenter_voice = excluded.presenter_voice,
         cohost_name = excluded.cohost_name,
         cohost_voice = excluded.cohost_voice,
         interaction_mode = excluded.interaction_mode,
         music_track_ids_json = excluded.music_track_ids_json,
         music_genre_focus = excluded.music_genre_focus,
         music_rationale = excluded.music_rationale,
         advert_ids_json = excluded.advert_ids_json,
         trend_source_note = excluded.trend_source_note,
         admin_status = 'pending_review',
         updated_at = datetime('now')`
    )
    .run(
      dayNum,
      dateStr,
      Math.max(1, Number(params.slotIndex || 1)),
      params.timeWindow.trim(),
      params.channelId,
      params.topicId ?? null,
      params.showTitle.trim().slice(0, 180),
      params.topicSummary.trim(),
      Math.max(30, Math.min(120, Number(params.durationMinutes || 30))),
      params.presenterName.trim(),
      params.presenterVoice.trim(),
      params.cohostName?.trim() || null,
      params.cohostVoice?.trim() || null,
      params.interactionMode === 'ai_live_interview' ? 'ai_live_interview' : 'ai_dual',
      JSON.stringify(cleanTrackIds),
      params.musicGenreFocus?.trim() || null,
      params.musicRationale?.trim() || null,
      JSON.stringify(cleanAdvertIds),
      params.trendSourceNote?.trim() || null,
      params.adminStatus || 'pending_review',
      params.createdBy ?? null
    );

  checkpointDb(db);
  if (res.lastInsertRowid && Number(res.lastInsertRowid) > 0) {
    return Number(res.lastInsertRowid);
  }
  const existing = db
    .prepare('SELECT id FROM ai_2day_program_schedule WHERE schedule_date = ? AND slot_index = ? AND channel_id = ?')
    .get(dateStr, Math.max(1, Number(params.slotIndex || 1)), params.channelId) as { id: number } | undefined;
  return existing?.id || 0;
}

export function listTwoDayProgramSchedule(db: DatabaseSync): {
  day1Date: string;
  day2Date: string;
  slots: HydratedTwoDaySlot[];
  summary: {
    totalSlots: number;
    approvedCount: number;
    pendingCount: number;
    day1Count: number;
    day2Count: number;
  };
} {
  const day1Date = getLusakaCatDateYmd(0);
  const day2Date = getLusakaCatDateYmd(1);

  const rawSlots = db
    .prepare(
      `SELECT s.*,
              c.slug AS channel_slug, c.name AS channel_name, c.category AS channel_category,
              c.cover_image_url AS channel_cover_url, c.accent_color AS channel_accent_color,
              t.segments_json AS topic_segments_json
       FROM ai_2day_program_schedule s
       JOIN radio_channels c ON c.id = s.channel_id
       LEFT JOIN radio_channel_topics t ON t.id = s.topic_id
       WHERE s.schedule_date IN (?, ?) OR s.day_number IN (1, 2)
       ORDER BY s.day_number ASC, s.slot_index ASC, s.id ASC
       LIMIT 60`
    )
    .all(day1Date, day2Date) as Array<Record<string, unknown>>;

  const trackRows = db
    .prepare(
      `SELECT t.id, t.title, COALESCE(a.name, 'Zambian Artist') AS artist_name,
              COALESCE(t.genre, 'Zed Afro-Pop') AS genre, COALESCE(t.bpm, 108) AS bpm,
              COALESCE(t.duration_sec, 180) AS duration_sec, t.cover_image_url, t.audio_url
       FROM tracks t
       LEFT JOIN artists a ON a.id = t.artist_id
       WHERE COALESCE(t.status, 'approved') = 'approved'`
    )
    .all() as Array<Record<string, unknown>>;
  const trackMap = new Map<number, ScheduledMusicTrackRef>();
  for (const tr of trackRows) {
    trackMap.set(Number(tr.id), {
      id: Number(tr.id),
      title: String(tr.title),
      artistName: String(tr.artist_name),
      genre: String(tr.genre),
      bpm: Number(tr.bpm || 108),
      durationSec: Number(tr.duration_sec || 180),
      coverImageUrl: tr.cover_image_url ? String(tr.cover_image_url) : null,
      audioUrl: tr.audio_url ? String(tr.audio_url) : null,
    });
  }

  const advertRows = db
    .prepare('SELECT id, brand_name, title, image_url, claim_code FROM radio_adverts')
    .all() as Array<Record<string, unknown>>;
  const advertMap = new Map<
    number,
    { id: number; brandName: string; title: string; imageUrl: string; claimCode: string | null }
  >();
  for (const ad of advertRows) {
    advertMap.set(Number(ad.id), {
      id: Number(ad.id),
      brandName: String(ad.brand_name),
      title: String(ad.title),
      imageUrl: String(ad.image_url),
      claimCode: ad.claim_code ? String(ad.claim_code) : null,
    });
  }

  const slots: HydratedTwoDaySlot[] = rawSlots.map((r) => {
    const trackIds = safeParseJson<number[]>(r.music_track_ids_json, []).filter((id) => trackMap.has(Number(id)));
    const advertIds = safeParseJson<number[]>(r.advert_ids_json, []).filter((id) => advertMap.has(Number(id)));
    const segments = safeParseJson<TopicSegmentBlock[]>(r.topic_segments_json, []);
    return {
      id: Number(r.id),
      dayNumber: Number(r.day_number) === 2 ? 2 : 1,
      scheduleDate: String(r.schedule_date || day1Date),
      slotIndex: Number(r.slot_index || 1),
      timeWindow: String(r.time_window || '08:00–08:30 CAT'),
      channelId: Number(r.channel_id),
      channelSlug: String(r.channel_slug || ''),
      channelName: String(r.channel_name || ''),
      channelCategory: String(r.channel_category || ''),
      channelCoverUrl: r.channel_cover_url ? String(r.channel_cover_url) : null,
      channelAccentColor: String(r.channel_accent_color || '#FB923C'),
      topicId: r.topic_id ? Number(r.topic_id) : null,
      showTitle: String(r.show_title || ''),
      topicSummary: String(r.topic_summary || ''),
      durationMinutes: Number(r.duration_minutes || 30),
      presenterName: String(r.presenter_name || 'DJ Mwape'),
      presenterVoice: String(r.presenter_voice || 'Puck'),
      cohostName: r.cohost_name ? String(r.cohost_name) : null,
      cohostVoice: r.cohost_voice ? String(r.cohost_voice) : null,
      interactionMode: String(r.interaction_mode) === 'ai_live_interview' ? 'ai_live_interview' : 'ai_dual',
      musicTrackIds: trackIds,
      musicTracks: trackIds.map((id) => trackMap.get(Number(id))!).filter(Boolean),
      musicGenreFocus: r.music_genre_focus ? String(r.music_genre_focus) : null,
      musicRationale: r.music_rationale ? String(r.music_rationale) : null,
      advertIds,
      adverts: advertIds.map((id) => advertMap.get(Number(id))!).filter(Boolean),
      topicSegments: Array.isArray(segments) ? segments : [],
      trendSourceNote: r.trend_source_note ? String(r.trend_source_note) : null,
      adminStatus: (String(r.admin_status || 'pending_review') as 'pending_review' | 'approved' | 'needs_edit'),
      adminNote: r.admin_note ? String(r.admin_note) : null,
      updatedAt: String(r.updated_at || ''),
    };
  });

  return {
    day1Date,
    day2Date,
    slots,
    summary: {
      totalSlots: slots.length,
      approvedCount: slots.filter((s) => s.adminStatus === 'approved').length,
      pendingCount: slots.filter((s) => s.adminStatus === 'pending_review').length,
      day1Count: slots.filter((s) => s.dayNumber === 1).length,
      day2Count: slots.filter((s) => s.dayNumber === 2).length,
    },
  };
}

export function updateTwoDayProgramSlot(
  db: DatabaseSync,
  adminId: number,
  slotId: number,
  patch: {
    adminStatus?: 'pending_review' | 'approved' | 'needs_edit';
    adminNote?: string | null;
    presenterName?: string;
    presenterVoice?: string;
    cohostName?: string | null;
    cohostVoice?: string | null;
    musicTrackIds?: number[];
    timeWindow?: string;
  }
): boolean {
  const existing = db.prepare('SELECT * FROM ai_2day_program_schedule WHERE id = ?').get(slotId) as
    | Record<string, unknown>
    | undefined;
  if (!existing) return false;

  const nextStatus =
    patch.adminStatus === 'approved' || patch.adminStatus === 'pending_review' || patch.adminStatus === 'needs_edit'
      ? patch.adminStatus
      : String(existing.admin_status || 'pending_review');
  const nextNote: string | null =
    patch.adminNote !== undefined
      ? patch.adminNote
        ? patch.adminNote.trim()
        : null
      : existing.admin_note
      ? String(existing.admin_note)
      : null;
  const nextPresenter = patch.presenterName ? patch.presenterName.trim() : String(existing.presenter_name);
  const nextVoice = patch.presenterVoice ? patch.presenterVoice.trim() : String(existing.presenter_voice);
  const nextCohost: string | null =
    patch.cohostName !== undefined
      ? patch.cohostName
        ? patch.cohostName.trim()
        : null
      : existing.cohost_name
      ? String(existing.cohost_name)
      : null;
  const nextCohostVoice: string | null =
    patch.cohostVoice !== undefined
      ? patch.cohostVoice
        ? patch.cohostVoice.trim()
        : null
      : existing.cohost_voice
      ? String(existing.cohost_voice)
      : null;
  const nextTrackJson =
    patch.musicTrackIds !== undefined
      ? JSON.stringify(
          Array.from(new Set(patch.musicTrackIds.map(Number).filter((n) => Number.isInteger(n) && n > 0))).slice(0, 8)
        )
      : String(existing.music_track_ids_json || '[]');
  const nextTimeWindow = patch.timeWindow ? patch.timeWindow.trim() : String(existing.time_window);

  db.prepare(
    `UPDATE ai_2day_program_schedule
     SET admin_status = ?, admin_note = ?, presenter_name = ?, presenter_voice = ?,
         cohost_name = ?, cohost_voice = ?, music_track_ids_json = ?, time_window = ?,
         updated_at = datetime('now')
     WHERE id = ?`
  ).run(nextStatus, nextNote, nextPresenter, nextVoice, nextCohost, nextCohostVoice, nextTrackJson, nextTimeWindow, slotId);

  writeAuditLog(db, adminId, 'admin', 'UPDATE_2DAY_SCHEDULE_SLOT', 'ai_2day_program_schedule', slotId, patch);
  checkpointDb(db);
  return true;
}

export function approveAllTwoDayProgramSlots(db: DatabaseSync, adminId: number, dayNumber?: 1 | 2): number {
  const res = dayNumber
    ? db
        .prepare(
          `UPDATE ai_2day_program_schedule
           SET admin_status = 'approved', updated_at = datetime('now')
           WHERE day_number = ? AND admin_status != 'approved'`
        )
        .run(dayNumber)
    : db
        .prepare(
          `UPDATE ai_2day_program_schedule
           SET admin_status = 'approved', updated_at = datetime('now')
           WHERE admin_status != 'approved'`
        )
        .run();

  writeAuditLog(db, adminId, 'admin', 'APPROVE_2DAY_SCHEDULE', 'ai_2day_program_schedule', dayNumber || 'all', {
    changes: Number(res.changes || 0),
  });
  checkpointDb(db);
  return Number(res.changes || 0);
}

export function buildRadioEcosystemSnapshot(db: DatabaseSync) {
  const channels = db
    .prepare(
      `SELECT c.id, c.slug, c.name, c.category, c.description, c.format, c.interaction_mode,
              c.host_one_name, c.host_two_name, c.sponsor_name, c.language_focus,
              c.active_listeners, c.is_active, COALESCE(c.approval_status, 'approved') AS approval_status,
              (SELECT COUNT(*) FROM radio_channel_topics t WHERE t.channel_id = c.id AND t.is_active = 1) AS active_topics_count,
              (SELECT COUNT(*) FROM radio_channel_episodes e WHERE e.channel_id = c.id) AS episodes_count
       FROM radio_channels c
       ORDER BY c.sort_order ASC, c.id ASC`
    )
    .all() as Array<Record<string, unknown>>;

  const recentTopics = db
    .prepare(
      `SELECT t.id, t.channel_id, c.slug AS channel_slug, t.title, t.duration_minutes,
              t.presenter_name, t.cohost_name, t.scheduled_date, t.scheduled_day_index,
              t.music_track_ids_json, t.hour_slot, t.is_active, t.created_at
       FROM radio_channel_topics t
       JOIN radio_channels c ON c.id = t.channel_id
       ORDER BY t.id DESC
       LIMIT 40`
    )
    .all() as Array<Record<string, unknown>>;

  const musicPoolTracks = db
    .prepare(
      `SELECT t.id, t.title, COALESCE(a.name, 'Zambian Artist') AS artist_name,
              COALESCE(a.city, 'Lusaka') AS artist_city,
              COALESCE(t.genre, 'Zed Afro-Pop') AS genre, COALESCE(t.bpm, 108) AS bpm,
              COALESCE(t.duration_sec, 180) AS duration_sec, t.plays_count,
              t.cover_image_url, t.audio_url
       FROM tracks t
       LEFT JOIN artists a ON a.id = t.artist_id
       WHERE COALESCE(t.status, 'approved') = 'approved'
       ORDER BY t.plays_count DESC, t.id DESC
       LIMIT 250`
    )
    .all() as Array<Record<string, unknown>>;

  const genreStats = db
    .prepare(
      `SELECT COALESCE(genre, 'Zed Afro-Pop') AS genre, COUNT(*) AS track_count, COALESCE(SUM(plays_count), 0) AS total_plays
       FROM tracks
       WHERE COALESCE(status, 'approved') = 'approved'
       GROUP BY COALESCE(genre, 'Zed Afro-Pop')
       ORDER BY total_plays DESC, track_count DESC`
    )
    .all() as Array<Record<string, unknown>>;

  const activeAdverts = db
    .prepare(
      `SELECT id, brand_name, title, claim_code, juzzup_reward, matched_genres_json,
              target_channel_slugs_json, placement_rationale, impressions_count, clicks_count, is_active,
              COALESCE(approval_status, 'approved') AS approval_status
       FROM radio_adverts
       ORDER BY id DESC
       LIMIT 20`
    )
    .all() as Array<Record<string, unknown>>;

  const activeCampaigns = db
    .prepare(
      `SELECT id, brand_name, title, description, status
       FROM campaigns
       WHERE status = 'active'
       ORDER BY id DESC
       LIMIT 15`
    )
    .all() as Array<Record<string, unknown>>;

  const poolSummary = db
    .prepare(
      `SELECT status, COUNT(*) AS count
       FROM advert_image_pool
       GROUP BY status`
    )
    .all() as Array<{ status: string; count: number }>;

  const twoDaySummary = listTwoDayProgramSchedule(db).summary;

  return {
    channels,
    recentTopics,
    musicPoolTracks,
    genreStats,
    activeAdverts,
    activeCampaigns,
    advertPoolCounts: {
      available: poolSummary.find((p) => p.status === 'available')?.count || 0,
      used: poolSummary.find((p) => p.status === 'used')?.count || 0,
      archived: poolSummary.find((p) => p.status === 'archived')?.count || 0,
    },
    twoDayScheduleSummary: twoDaySummary,
  };
}

