import { DatabaseSync } from 'node:sqlite';
import { checkpointDb } from './db.ts';
import { getSettingString, writeAuditLog } from './ledger.ts';
import {
  buildRadioEcosystemSnapshot,
  getLusakaCatDateYmd,
  insert30MinChannelTopic,
  listAdvertImagePool,
  listTwoDayProgramSchedule,
  TopicSegmentBlock,
  upsertTwoDayProgramSlot,
} from './advertsPool.ts';
import {
  analyzeAndPlacePoolAdvertWithGemini,
  generateRadioAdvertWithGemini,
  generateTwoDayProgramPlanWithGemini,
  RADIO_PRESENTERS,
} from './ai.ts';
import { normalizeCanonicalGenre } from '../shared/musicGenres.ts';
import { getCatClockSnapshot } from './clock.ts';
import { composeAndStoreMainNewsEdition, getLatestMainNewsEdition } from './newsScraper.ts';

export interface AutopilotRunSummary {
  ranAt: string;
  trigger: 'manual' | 'auto_scheduler' | 'api';
  daypartsUpdated: number;
  musicChannelsCreated: Array<{ id: number; slug: string; name: string; genreFocus: string }>;
  advertsCreated: Array<{ id: number; brandName: string; title: string; source: 'pool' | 'ai_trend' }>;
  twoDaySlotsCount: number;
  onlineTrendsCount: number;
  usedFallbackPlanner: boolean;
  mainNewsRefreshed?: boolean;
  mainNewsHourWindow?: string;
  mainNewsSourcesCount?: number;
  notes: string[];
}

export interface AutopilotStateSnapshot {
  enabled: boolean;
  isRunning: boolean;
  lastRunAt: string | null;
  lastSummary: AutopilotRunSummary | null;
}

let autopilotInFlight = false;
let schedulerHandle: ReturnType<typeof setInterval> | null = null;
let startupTimeoutHandle: ReturnType<typeof setTimeout> | null = null;

function upsertSetting(db: DatabaseSync, key: string, value: string, description: string) {
  db.prepare(
    `INSERT INTO settings (key, value, description, updated_at)
     VALUES (?, ?, ?, datetime('now'))
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`
  ).run(key, value, description);
}

function hasGeminiKey(): boolean {
  return Boolean(process.env.GEMINI_API_KEY?.trim() || process.env.API_KEY?.trim());
}

export function getAutopilotState(db: DatabaseSync): AutopilotStateSnapshot {
  const enabled = getSettingString(db, 'ai_autopilot_enabled', '1') !== '0';
  const lastRunRaw = getSettingString(db, 'ai_autopilot_last_run_at', '').trim();
  const summaryRaw = getSettingString(db, 'ai_autopilot_last_summary_json', '{}').trim();
  let lastSummary: AutopilotRunSummary | null = null;
  if (summaryRaw && summaryRaw !== '{}') {
    try {
      const parsed = JSON.parse(summaryRaw) as AutopilotRunSummary;
      if (parsed && typeof parsed === 'object' && typeof parsed.ranAt === 'string') {
        lastSummary = parsed;
      }
    } catch {
      lastSummary = null;
    }
  }
  return {
    enabled,
    isRunning: autopilotInFlight,
    lastRunAt: lastRunRaw || null,
    lastSummary,
  };
}

export function setAutopilotEnabled(db: DatabaseSync, adminId: number, enabled: boolean): AutopilotStateSnapshot {
  upsertSetting(
    db,
    'ai_autopilot_enabled',
    enabled ? '1' : '0',
    'When 1, Zoin AI autonomously generates music channels, 2-day >=30m talk shows, and adverts on autopilot'
  );
  writeAuditLog(db, adminId, 'admin', 'TOGGLE_AI_AUTOPILOT', 'settings', 'ai_autopilot_enabled', { enabled });
  checkpointDb(db);
  return getAutopilotState(db);
}

interface MusicChannelTemplate {
  slug: string;
  name: string;
  category: string;
  description: string;
  topicPrompt: string;
  genres: string[];
  hostOneName: string;
  hostOneVoice: string;
  hostTwoName: string;
  hostTwoVoice: string;
  accentColor: string;
  coverImageUrl: string;
  minTracksRequired: number;
}

const CURATED_MUSIC_CHANNEL_TEMPLATES: MusicChannelTemplate[] = [
  {
    slug: 'zed-afropop-fm',
    name: 'Zed Afro-Pop & Beats FM',
    category: 'Music & DJ',
    description: 'AI-curated nonstop Zed Afro-Pop, Kalindula grooves & Lusaka party cuts pulled directly from the Music Pool.',
    topicPrompt: 'High-energy Zambian Afro-Pop, Kalindula & Zed Beats countdowns with DJ shout-outs and trivia.',
    genres: ['Zed Afro-Pop', 'Zed Beats', 'Afrobeats', 'Kalindula'],
    hostOneName: 'DJ Mwape',
    hostOneVoice: 'Puck',
    hostTwoName: 'Tasha Phiri',
    hostTwoVoice: 'Zephyr',
    accentColor: '#F59E0B',
    coverImageUrl: '/src/assets/images/album_cairo_sunset_1796492241983.jpg',
    minTracksRequired: 2,
  },
  {
    slug: 'copperbelt-urban-mix',
    name: 'Copperbelt Urban & Amapiano',
    category: 'Music & DJ',
    description: 'AI-mixed Zambian Hip-Hop, Amapiano log-drums, and Dancehall bangers sourced fresh from Music Pool uploads.',
    topicPrompt: 'Copperbelt Hip-Hop bars, Lusaka Amapiano exclusives, and youth club rotation.',
    genres: ['Zambian Hip-Hop', 'Amapiano', 'Zed Dancehall'],
    hostOneName: 'Bungu Mutale',
    hostOneVoice: 'Charon',
    hostTwoName: 'DJ Mwape',
    hostTwoVoice: 'Puck',
    accentColor: '#EC4899',
    coverImageUrl: '/src/assets/images/album_kitwe_lights_1796492243101.jpg',
    minTracksRequired: 2,
  },
  {
    slug: 'zoin-soul-gospel-mix',
    name: 'Zoin Gospel & Soul Uplift',
    category: 'Music & DJ',
    description: 'Soothing Zambian Gospel, R&B Soul, and classic Zamrock curated automatically for uplifting daily listening.',
    topicPrompt: 'Uplifting Zambian gospel harmonies, acoustic soul, and reflective melodies from the Music Pool.',
    genres: ['Gospel', 'R&B / Soul', 'Zamrock'],
    hostOneName: 'Chipo Bwalya',
    hostOneVoice: 'Kore',
    hostTwoName: 'Musonda Tembo',
    hostTwoVoice: 'Fenrir',
    accentColor: '#10B981',
    coverImageUrl: '/src/assets/images/album_zambezi_echo_1796492242480.jpg',
    minTracksRequired: 2,
  },
];

export function syncMusicChannelsAndDaypartsFromPool(
  db: DatabaseSync,
  adminId: number | null = null
): {
  daypartsUpdated: number;
  musicChannelsCreated: Array<{ id: number; slug: string; name: string; genreFocus: string }>;
} {
  const tracks = db
    .prepare(
      `SELECT id, title, COALESCE(genre, 'Zed Afro-Pop') AS genre, COALESCE(bpm, 108) AS bpm
       FROM tracks
       WHERE COALESCE(status, 'approved') = 'approved'
       ORDER BY plays_count DESC, id DESC
       LIMIT 300`
    )
    .all() as Array<{ id: number; title: string; genre: string; bpm: number }>;

  if (tracks.length === 0) {
    return { daypartsUpdated: 0, musicChannelsCreated: [] };
  }

  // 1. Keep radio_music_dayparts synchronized with actual uploaded Music Pool track IDs
  const dayparts = db
    .prepare('SELECT id, name, genres_json, track_ids_json FROM radio_music_dayparts WHERE is_active = 1 ORDER BY sort_order ASC, id ASC')
    .all() as Array<{ id: number; name: string; genres_json: string; track_ids_json: string }>;

  const updateDaypartStmt = db.prepare(
    `UPDATE radio_music_dayparts SET track_ids_json = ?, updated_at = datetime('now') WHERE id = ?`
  );

  let daypartsUpdated = 0;
  for (let dIdx = 0; dIdx < dayparts.length; dIdx += 1) {
    const dp = dayparts[dIdx];
    let dpGenres: string[] = [];
    try {
      const parsed = JSON.parse(dp.genres_json || '[]') as unknown[];
      dpGenres = Array.isArray(parsed) ? parsed.map((g) => normalizeCanonicalGenre(String(g)).toLowerCase()) : [];
    } catch {
      dpGenres = [];
    }

    const genreMatchedIds = tracks
      .filter((tr) => {
        const norm = normalizeCanonicalGenre(tr.genre).toLowerCase();
        const raw = tr.genre.toLowerCase();
        return dpGenres.some((g) => norm === g || raw.includes(g) || g.includes(norm));
      })
      .map((t) => t.id);

    const rotatedFallback = tracks.map((_, i) => tracks[(i + dIdx * 2) % tracks.length].id);
    const chosen = Array.from(new Set([...genreMatchedIds, ...rotatedFallback])).slice(0, 12);

    let prevIds: number[] = [];
    try {
      prevIds = JSON.parse(dp.track_ids_json || '[]') as number[];
    } catch {}
    if (JSON.stringify(prevIds) !== JSON.stringify(chosen)) {
      updateDaypartStmt.run(JSON.stringify(chosen), dp.id);
      daypartsUpdated += 1;
    }
  }

  // 2. Create AI-curated music_mix channels matched to uploaded Music Pool genres (marked pending_review for Admin 1-click approve)
  const existingSlugs = new Set(
    (db.prepare('SELECT slug FROM radio_channels').all() as Array<{ slug: string }>).map((r) => String(r.slug).toLowerCase())
  );
  let maxSort = (db.prepare('SELECT COALESCE(MAX(sort_order), 0) AS m FROM radio_channels').get() as { m: number }).m;
  const createdChannels: Array<{ id: number; slug: string; name: string; genreFocus: string }> = [];

  for (const tpl of CURATED_MUSIC_CHANNEL_TEMPLATES) {
    if (existingSlugs.has(tpl.slug)) continue;
    const targetNormGenres = tpl.genres.map((g) => normalizeCanonicalGenre(g).toLowerCase());
    const matchingTracks = tracks.filter((tr) => {
      const canon = normalizeCanonicalGenre(tr.genre).toLowerCase();
      const raw = tr.genre.toLowerCase();
      return targetNormGenres.some((g) => canon === g || raw.includes(g) || g.includes(canon));
    });

    if (matchingTracks.length >= tpl.minTracksRequired) {
      maxSort += 1;
      const ins = db
        .prepare(
          `INSERT INTO radio_channels (
             slug, name, category, description, format, interaction_mode, dual_host,
             host_one_name, host_one_voice, host_two_name, host_two_voice,
             topic_prompt, accent_color, cover_image_url, sponsor_name, language_focus,
             active_listeners, music_interval_sec, is_active, approval_status, sort_order
           ) VALUES (?, ?, ?, ?, 'music_mix', 'ai_dual', 1, ?, ?, ?, ?, ?, ?, ?, NULL, 'English / Bemba / Nyanja', 34, 180, 1, 'pending_review', ?)`
        )
        .run(
          tpl.slug,
          tpl.name,
          tpl.category,
          tpl.description,
          tpl.hostOneName,
          tpl.hostOneVoice,
          tpl.hostTwoName,
          tpl.hostTwoVoice,
          tpl.topicPrompt,
          tpl.accentColor,
          tpl.coverImageUrl,
          maxSort
        );
      const channelId = Number(ins.lastInsertRowid);
      createdChannels.push({
        id: channelId,
        slug: tpl.slug,
        name: tpl.name,
        genreFocus: tpl.genres[0],
      });
      existingSlugs.add(tpl.slug);

      if (adminId) {
        writeAuditLog(db, adminId, 'admin_ai', 'AI_AUTOPILOT_CREATE_MUSIC_CHANNEL', 'radio_channel', channelId, {
          slug: tpl.slug,
          name: tpl.name,
          matchingTrackCount: matchingTracks.length,
        });
      }
    }
  }

  // If tracks were uploaded (>= 2) in genres outside templates and only zoin-music exists, create a Pool Spotlight music channel
  if (createdChannels.length === 0) {
    const musicChannelsCount = (
      db.prepare(`SELECT COUNT(*) AS c FROM radio_channels WHERE format = 'music_mix'`).get() as { c: number }
    ).c;
    if (musicChannelsCount <= 1 && tracks.length >= 2 && !existingSlugs.has('zoin-pool-hits')) {
      const topGenre = normalizeCanonicalGenre(tracks[0]?.genre || 'Zed Afro-Pop');
      maxSort += 1;
      const ins = db
        .prepare(
          `INSERT INTO radio_channels (
             slug, name, category, description, format, interaction_mode, dual_host,
             host_one_name, host_one_voice, host_two_name, host_two_voice,
             topic_prompt, accent_color, cover_image_url, sponsor_name, language_focus,
             active_listeners, music_interval_sec, is_active, approval_status, sort_order
           ) VALUES (?, ?, 'Music & DJ', ?, 'music_mix', 'ai_dual', 1, 'DJ Mwape', 'Puck', 'Tasha Phiri', 'Zephyr', ?, '#F59E0B', '/src/assets/images/album_cairo_sunset_1796492241983.jpg', NULL, 'English / Bemba / Nyanja', 32, 180, 1, 'pending_review', ?)`
        )
        .run(
          'zoin-pool-hits',
          `${topGenre} Pool FM`,
          `Autonomous AI Music Pool channel showcasing ${topGenre} and top listener picks across Zambia.`,
          `Play nonstop ${topGenre} hits from the admin Music Pool with energetic DJ transitions.`,
          maxSort
        );
      createdChannels.push({
        id: Number(ins.lastInsertRowid),
        slug: 'zoin-pool-hits',
        name: `${topGenre} Pool FM`,
        genreFocus: topGenre,
      });
    }
  }

  if (daypartsUpdated > 0 || createdChannels.length > 0) {
    checkpointDb(db);
  }

  return { daypartsUpdated, musicChannelsCreated: createdChannels };
}

function createDeterministicBaselineSchedule(
  db: DatabaseSync,
  adminId: number,
  slotsPerDay = 5
): number {
  const eco = buildRadioEcosystemSnapshot(db);
  const activeChannels = eco.channels.filter(
    (c) => Number(c.is_active) === 1 && String(c.slug) !== 'zoin-main-news'
  );
  if (activeChannels.length === 0) return 0;

  const musicChannels = activeChannels.filter((c) => String(c.format) === 'music_mix');
  const talkChannels = activeChannels.filter((c) => String(c.format) === 'podcast_talk');
  const dayWindows = ['07:00–07:35 CAT', '10:00–10:35 CAT', '13:00–13:35 CAT', '17:00–17:35 CAT', '20:00–20:35 CAT'];
  const fallbackTalkAngles = [
    'Mobile Money, Retail Savings & Daily Kwacha Smart Moves',
    'Youth Hustles, Lusaka Creators & Local Digital Careers',
    'Zambian Football Derby Watch & Copperbelt Community Pride',
    'Agri-Tech Harvest Markets, Solar Cooling & SME Growth',
    'City Night Vibes, Listener Dedications & Weekend Events',
  ];

  let count = 0;
  for (const dayNum of [1, 2] as const) {
    const scheduleDate = getLusakaCatDateYmd(dayNum - 1);
    for (let sIdx = 1; sIdx <= Math.min(5, Math.max(3, slotsPerDay)); sIdx += 1) {
      const useMusic = sIdx % 3 === 1 && musicChannels.length > 0;
      const channel = useMusic
        ? musicChannels[(dayNum + sIdx) % musicChannels.length]
        : (talkChannels.length > 0 ? talkChannels : activeChannels)[(dayNum * 3 + sIdx) % Math.max(1, (talkChannels.length > 0 ? talkChannels : activeChannels).length)];
      if (!channel) continue;

      const presenter = RADIO_PRESENTERS[(dayNum + sIdx) % RADIO_PRESENTERS.length];
      const cohost = RADIO_PRESENTERS[(dayNum + sIdx + 1) % RADIO_PRESENTERS.length];
      const trackIds = eco.musicPoolTracks
        .slice(0, 12)
        .map((t) => Number(t.id))
        .filter((id) => Number.isInteger(id) && id > 0)
        .slice(0, 4);
      const advertIds = eco.activeAdverts
        .filter((a) => Number(a.is_active) === 1)
        .slice(0, 2)
        .map((a) => Number(a.id));

      const isMusic = String(channel.format) === 'music_mix';
      const showTitle = isMusic
        ? `${String(channel.name)} — Day ${dayNum} Countdown Mix`
        : `${String(channel.name)}: ${fallbackTalkAngles[(dayNum + sIdx) % fallbackTalkAngles.length]}`;
      const topicSummary = isMusic
        ? `Curated Music Pool rotation hosted by ${presenter.name} & ${cohost.name} with live advert promos and listener call-ins.`
        : `Complete 35-minute discussion mixed with sponsor advert breaks and Music Pool bridges on ${String(channel.name)}.`;

      const segments: TopicSegmentBlock[] = [
        {
          window: '00:00–08:00',
          title: 'Show Open & Music Intro',
          durationMinutes: 8,
          talkingPoints: [showTitle, topicSummary],
          presenterCue: `${presenter.name} greets listeners across Zambia and cues opening music.`,
        },
        {
          window: '08:00–19:00',
          title: 'Deep Dive Discussion & Real Examples',
          durationMinutes: 11,
          talkingPoints: ['Provincial impact across Lusaka, Copperbelt & rural centres'],
          presenterCue: `${presenter.name} & ${cohost.name} exchange insights and practical stories.`,
        },
        {
          window: '19:00–28:00',
          title: 'Mid-Show Advert Spot & Music Bridge',
          durationMinutes: 9,
          talkingPoints: ['Run sponsor advert spot + play selected Music Pool rotation'],
          presenterCue: 'Deliver sponsor advert highlight and spin top Music Pool track.',
        },
        {
          window: '28:00–35:00',
          title: 'Listener Takeaway & Closing Promo',
          durationMinutes: 7,
          talkingPoints: ['Audience shout-outs, claim-code recap & next show handover'],
          presenterCue: 'Summarize key takeaways cleanly.',
        },
      ];

      const topicId = insert30MinChannelTopic(db, {
        channelId: Number(channel.id),
        title: showTitle,
        topicBrief: topicSummary,
        scriptGuidance: segments.map((sg) => `[${sg.window} · ${sg.durationMinutes}m] ${sg.title}: ${sg.presenterCue}`).join('\n'),
        segments,
        trendSources: [],
        hourSlot: `Day ${dayNum} · ${dayWindows[(sIdx - 1) % dayWindows.length]}`,
        interactionMode: 'ai_dual',
        createdBy: adminId,
        durationMinutes: 35,
        presenterName: presenter.name,
        presenterVoice: presenter.voice,
        cohostName: cohost.name,
        cohostVoice: cohost.voice,
        scheduledDate: scheduleDate,
        scheduledDayIndex: dayNum,
        musicTrackIds: trackIds,
      });

      upsertTwoDayProgramSlot(db, {
        dayNumber: dayNum,
        scheduleDate,
        slotIndex: sIdx,
        timeWindow: dayWindows[(sIdx - 1) % dayWindows.length],
        channelId: Number(channel.id),
        topicId,
        showTitle,
        topicSummary,
        durationMinutes: 35,
        presenterName: presenter.name,
        presenterVoice: presenter.voice,
        cohostName: cohost.name,
        cohostVoice: cohost.voice,
        interactionMode: 'ai_dual',
        musicTrackIds: trackIds,
        musicGenreFocus: 'Zed Afro-Pop',
        musicRationale: `Matched top Music Pool tracks for ${dayWindows[(sIdx - 1) % dayWindows.length]}.`,
        advertIds,
        trendSourceNote: 'Autonomous baseline station programming',
        adminStatus: 'pending_review',
        createdBy: adminId,
      });
      count += 1;
    }
  }
  return count;
}

export async function runAutonomousPlatformAutopilot(
  db: DatabaseSync,
  adminId: number,
  options?: {
    trigger?: 'manual' | 'auto_scheduler' | 'api';
    forceSchedule?: boolean;
    focusArea?: string;
    slotsPerDay?: number;
    synthesizeAudio?: boolean;
  }
): Promise<{
  skippedBecauseRunning?: boolean;
  state: AutopilotStateSnapshot;
  summary: AutopilotRunSummary;
}> {
  if (autopilotInFlight) {
    const curState = getAutopilotState(db);
    return {
      skippedBecauseRunning: true,
      state: curState,
      summary: curState.lastSummary || {
        ranAt: new Date().toISOString(),
        trigger: options?.trigger || 'api',
        daypartsUpdated: 0,
        musicChannelsCreated: [],
        advertsCreated: [],
        twoDaySlotsCount: listTwoDayProgramSchedule(db).summary.totalSlots,
        onlineTrendsCount: 0,
        usedFallbackPlanner: false,
        notes: ['Autopilot run is already in progress.'],
      },
    };
  }

  autopilotInFlight = true;
  const notes: string[] = [];
  const advertsCreated: AutopilotRunSummary['advertsCreated'] = [];
  let onlineTrendsCount = 0;
  let usedFallbackPlanner = false;

  try {
    // Step 1: Sync uploaded Music Pool tracks into CAT dayparts & create genre-focused music channels
    const musicSync = syncMusicChannelsAndDaypartsFromPool(db, adminId);
    if (musicSync.daypartsUpdated > 0) {
      notes.push(`Synchronized ${musicSync.daypartsUpdated} CAT music daypart(s) with uploaded Music Pool songs.`);
    }
    if (musicSync.musicChannelsCreated.length > 0) {
      notes.push(
        `Created ${musicSync.musicChannelsCreated.length} AI Music Channel(s): ${musicSync.musicChannelsCreated.map((c) => c.name).join(', ')}.`
      );
    }

    // Step 2: Process available images in Adverts Image Pool via Gemini Vision + placement intelligence
    const availablePool = listAdvertImagePool(db, { status: 'available', limit: 3 });
    if (availablePool.length > 0 && hasGeminiKey()) {
      const ecoForAds = buildRadioEcosystemSnapshot(db);
      for (const poolItem of availablePool) {
        try {
          const placed = await analyzeAndPlacePoolAdvertWithGemini({
            db,
            adminId,
            poolItem,
            ecosystem: ecoForAds,
            synthesizeAudio: Boolean(options?.synthesizeAudio),
          });
          advertsCreated.push({
            id: placed.advertId,
            brandName: placed.brandName,
            title: placed.title,
            source: 'pool',
          });
        } catch (err) {
          notes.push(`Skipped pool image #${poolItem.id}: ${err instanceof Error ? err.message : 'AI error'}`);
        }
      }
    } else if (availablePool.length > 0) {
      notes.push(`${availablePool.length} image(s) queued in Adverts Pool waiting for AI key availability.`);
    }

    // Step 3: If zero active adverts exist on platform, autonomously generate 1 contextual advert so shows mix in promos
    const activeAdCount = (
      db.prepare('SELECT COUNT(*) AS c FROM radio_adverts WHERE is_active = 1').get() as { c: number }
    ).c;
    if (activeAdCount === 0 && hasGeminiKey()) {
      try {
        const draft = await generateRadioAdvertWithGemini({
          topic: 'Zoin Verified Zambia Rewards & Local Shopping Cashback',
          brandName: 'Zoin Rewards Zambia',
          claimCode: 'ZOIN2026',
          targetGenres: ['Zed Afro-Pop', 'Zed Beats'],
        });
        const channels = buildRadioEcosystemSnapshot(db).channels.slice(0, 3).map((c) => String(c.slug));
        const insAd = db
          .prepare(
            `INSERT INTO radio_adverts (
               brand_name, title, body, image_url, audio_url, duration_sec, claim_code, juzzup_reward,
               source_urls_json, gallery_images_json, matched_genres_json, music_correlation_note,
               target_channel_slugs_json, placement_rationale, ai_prompt, is_active, approval_status, created_by
             ) VALUES (?, ?, ?, ?, NULL, 30, ?, 2, ?, '[]', ?, ?, ?, ?, 'autopilot_auto_advert', 1, 'pending_review', ?)`
          )
          .run(
            draft.brandName || 'Zoin Partner Spotlight',
            draft.title || 'Shop Smart & Earn Double Juzzup',
            draft.body || 'Scan verified supermarket receipts across Lusaka & Copperbelt to unlock live radio rewards.',
            '/src/assets/images/channel_finance_markets_1796551098895.jpg',
            (draft.suggestedCode || 'ZOIN2026').slice(0, 12).toUpperCase(),
            JSON.stringify(draft.sourceUrls || []),
            JSON.stringify(draft.matchedGenres || ['Zed Afro-Pop', 'Zed Beats']),
            draft.musicCorrelationNote || 'Matches high-engagement midday and evening shows.',
            JSON.stringify(channels),
            'Autonomously created by Zoin AI Director so talk and music broadcasts include live sponsor breaks.',
            adminId
          );
        advertsCreated.push({
          id: Number(insAd.lastInsertRowid),
          brandName: draft.brandName || 'Zoin Partner Spotlight',
          title: draft.title || 'Shop Smart & Earn Double Juzzup',
          source: 'ai_trend',
        });
        notes.push('Created an autonomous sponsor advert so scheduled shows have live promo breaks.');
      } catch (err) {
        notes.push(`Autonomous sponsor advert creation deferred: ${err instanceof Error ? err.message : 'unavailable'}`);
      }
    }

    // Step 4: Ensure 2-day advance broadcast schedule (Day 1 + Day 2) is populated with >=30m shows + Music Pool + Presenters
    const existing2Day = listTwoDayProgramSchedule(db);
    const needs2Day =
      Boolean(options?.forceSchedule) ||
      existing2Day.summary.day1Count < 2 ||
      existing2Day.summary.day2Count < 2;

    if (needs2Day) {
      if (hasGeminiKey()) {
        try {
          const plan = await generateTwoDayProgramPlanWithGemini(db, adminId, {
            focusArea: options?.focusArea || 'all',
            slotsPerDay: options?.slotsPerDay || 5,
          });
          onlineTrendsCount = plan.sources.length;
          notes.push(
            `Planned ${plan.createdSlots.length} shows across Day 1 (${plan.day1Date}) & Day 2 (${plan.day2Date}) with presenters, >=30m topics & Music Pool picks.`
          );
        } catch (err) {
          usedFallbackPlanner = true;
          const fallbackCount = createDeterministicBaselineSchedule(db, adminId, options?.slotsPerDay || 5);
          notes.push(
            `Gemini planner fallback triggered (${err instanceof Error ? err.message : 'error'}); built ${fallbackCount} baseline 35-minute shows from station catalog.`
          );
        }
      } else {
        usedFallbackPlanner = true;
        const fallbackCount = createDeterministicBaselineSchedule(db, adminId, options?.slotsPerDay || 5);
        notes.push(`Prepared ${fallbackCount} baseline >=30-minute shows across Day 1 & Day 2 (no Gemini API key set).`);
      }
    } else {
      notes.push(`2-Day lineup already active (${existing2Day.summary.totalSlots} shows scheduled across Today & Tomorrow CAT).`);
    }

    // Step 5: Scrape major Zambia, Africa & World news channels and compile the 15-min Zoin Main News edition (:00–:15 CAT) with 2 advert slots
    let mainNewsRefreshed = false;
    let mainNewsHourWindow: string | undefined;
    let mainNewsSourcesCount = 0;
    try {
      const newsEdition = await composeAndStoreMainNewsEdition(db, adminId, {
        trigger: options?.trigger || 'autopilot',
      });
      mainNewsRefreshed = true;
      mainNewsHourWindow = newsEdition.hourWindow;
      mainNewsSourcesCount = newsEdition.scrapedOutlets.length || newsEdition.sources.length;
      notes.push(
        `Compiled Zoin Main News (${newsEdition.hourWindow} · 15m): Zambia → Africa → World across ${Math.max(
          1,
          mainNewsSourcesCount
        )} news source(s) with 2 advert slots.`
      );
    } catch (err) {
      notes.push(`Zoin Main News scrape deferred: ${err instanceof Error ? err.message : 'unavailable'}`);
    }

    const final2Day = listTwoDayProgramSchedule(db);
    const ranAt = new Date().toISOString();
    const summary: AutopilotRunSummary = {
      ranAt,
      trigger: options?.trigger || 'api',
      daypartsUpdated: musicSync.daypartsUpdated,
      musicChannelsCreated: musicSync.musicChannelsCreated,
      advertsCreated,
      twoDaySlotsCount: final2Day.summary.totalSlots,
      onlineTrendsCount,
      usedFallbackPlanner,
      mainNewsRefreshed,
      mainNewsHourWindow,
      mainNewsSourcesCount,
      notes,
    };

    upsertSetting(db, 'ai_autopilot_last_run_at', ranAt, 'ISO timestamp of the most recent autonomous AI director run');
    upsertSetting(
      db,
      'ai_autopilot_last_summary_json',
      JSON.stringify(summary),
      'JSON summary of actions prepared by the most recent autonomous AI director run'
    );
    writeAuditLog(db, adminId, 'admin_ai', 'AI_AUTOPILOT_CYCLE', 'platform', 'autopilot', {
      trigger: summary.trigger,
      daypartsUpdated: summary.daypartsUpdated,
      musicChannelsCreated: summary.musicChannelsCreated.length,
      advertsCreated: summary.advertsCreated.length,
      twoDaySlotsCount: summary.twoDaySlotsCount,
    });
    checkpointDb(db);

    return {
      state: getAutopilotState(db),
      summary,
    };
  } finally {
    autopilotInFlight = false;
  }
}

export function startAutopilotScheduler(db: DatabaseSync): void {
  if (process.env.NODE_ENV === 'test') return;
  if (schedulerHandle || startupTimeoutHandle) return;

  const maybeRunCycle = async () => {
    try {
      const state = getAutopilotState(db);
      if (!state.enabled || autopilotInFlight) return;
      const sched = listTwoDayProgramSchedule(db);
      const poolReady = listAdvertImagePool(db, { status: 'available', limit: 1 }).length;
      const adminRow = db.prepare(`SELECT id FROM users WHERE role = 'admin' ORDER BY id ASC LIMIT 1`).get() as
        | { id: number }
        | undefined;
      const actorId = adminRow?.id || 1;

      const latestNews = getLatestMainNewsEdition(db);
      const curHour = getCatClockSnapshot(new Date()).catHour;
      const newsStaleForHour = !latestNews || latestNews.hourIndex !== curHour;

      const needsWork = sched.summary.day1Count < 2 || sched.summary.day2Count < 2 || poolReady > 0;
      if (needsWork) {
        await runAutonomousPlatformAutopilot(db, actorId, {
          trigger: 'auto_scheduler',
          forceSchedule: false,
          slotsPerDay: 5,
          synthesizeAudio: false,
        });
      } else {
        // Still sync any newly uploaded Music Pool songs & keep hourly :00-:15 Main News fresh on the dot
        syncMusicChannelsAndDaypartsFromPool(db, actorId);
        if (newsStaleForHour) {
          await composeAndStoreMainNewsEdition(db, actorId, { trigger: 'hourly_cat_rollover' });
        }
      }
    } catch {
      // Non-fatal background autopilot check
    }
  };

  startupTimeoutHandle = setTimeout(() => {
    startupTimeoutHandle = null;
    void maybeRunCycle();
  }, 12_000);

  schedulerHandle = setInterval(() => {
    void maybeRunCycle();
  }, 10 * 60 * 1000);
}

export function stopAutopilotScheduler(): void {
  if (startupTimeoutHandle) {
    clearTimeout(startupTimeoutHandle);
    startupTimeoutHandle = null;
  }
  if (schedulerHandle) {
    clearInterval(schedulerHandle);
    schedulerHandle = null;
  }
}
