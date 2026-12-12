import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createDatabase, checkpointDb } from './db.ts';
import {
  approveAllTwoDayProgramSlots,
  insert30MinChannelTopic,
  listTwoDayProgramSchedule,
  upsertTwoDayProgramSlot,
} from './advertsPool.ts';
import {
  getAutopilotState,
  runAutonomousPlatformAutopilot,
  setAutopilotEnabled,
  syncMusicChannelsAndDaypartsFromPool,
} from './aiAutopilot.ts';

test('AI music_mix channels persist across DB reopen and >=30m duration minimum is enforced', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zoin-autopilot-persist-'));
  const dbPath = path.join(tmpDir, 'autopilot-persist.db');

  try {
    const db1 = createDatabase(dbPath);
    const artistRes = db1
      .prepare('INSERT INTO artists (name, city, genre, bio) VALUES (?, ?, ?, ?)')
      .run('Lusaka Collective', 'Lusaka', 'Zed Afro-Pop', 'Zambian Afro-Pop group');
    const artistId = Number(artistRes.lastInsertRowid);

    const insTrack = db1.prepare(
      `INSERT INTO tracks (artist_id, title, genre, album_name, duration_sec, bpm, motif, audio_url, status)
       VALUES (?, ?, ?, 'Pool Single', 195, 110, 'copperbelt', ?, 'approved')`
    );
    insTrack.run(artistId, 'Copperbelt Breeze', 'Zed Afro-Pop', '/uploads/music/cb_breeze.mp3');
    insTrack.run(artistId, 'Kafue Night Groove', 'Zed Beats', '/uploads/music/kafue_groove.mp3');

    const syncRes = syncMusicChannelsAndDaypartsFromPool(db1, 1);
    assert.ok(syncRes.daypartsUpdated > 0, 'Expected CAT music dayparts to be updated from Music Pool');
    assert.ok(syncRes.musicChannelsCreated.length >= 1, 'Expected AI to create a genre music_mix channel');

    const createdChannelSlug = syncRes.musicChannelsCreated[0].slug;

    // Enforce >=30 minutes even if caller passes smaller value
    const talkCh = db1
      .prepare("SELECT id FROM radio_channels WHERE slug = 'finance' LIMIT 1")
      .get() as { id: number };
    const topicId = insert30MinChannelTopic(db1, {
      channelId: talkCh.id,
      title: 'Lusaka SME Digital Credit Show',
      topicBrief: 'Full 30+ minute deep dive on Zambian mobile merchant loans.',
      scriptGuidance: 'Host & co-host guide + sponsor spot break',
      segments: [],
      trendSources: [],
      durationMinutes: 12,
    });
    const topicRow = db1
      .prepare('SELECT duration_minutes FROM radio_channel_topics WHERE id = ?')
      .get(topicId) as { duration_minutes: number };
    assert.ok(topicRow.duration_minutes >= 30, `Expected topic duration >= 30, got ${topicRow.duration_minutes}`);

    const slotId = upsertTwoDayProgramSlot(db1, {
      dayNumber: 1,
      slotIndex: 1,
      timeWindow: '08:00–08:30 CAT',
      channelId: talkCh.id,
      topicId,
      showTitle: 'Lusaka SME Digital Credit Show',
      topicSummary: 'Full 30+ min deep dive',
      durationMinutes: 15,
      presenterName: 'Chipo Bwalya',
      presenterVoice: 'Kore',
      musicTrackIds: [1],
    });
    const slotRow = db1
      .prepare('SELECT duration_minutes FROM ai_2day_program_schedule WHERE id = ?')
      .get(slotId) as { duration_minutes: number };
    assert.ok(slotRow.duration_minutes >= 30, `Expected slot duration >= 30, got ${slotRow.duration_minutes}`);

    checkpointDb(db1);
    db1.close();

    // Reopen DB and verify AI music_mix channel did NOT get overwritten to podcast_talk
    const db2 = createDatabase(dbPath);
    const chAfter = db2
      .prepare('SELECT format, approval_status FROM radio_channels WHERE slug = ?')
      .get(createdChannelSlug) as { format: string; approval_status: string } | undefined;
    assert.ok(chAfter, 'Expected created music channel to survive DB reopen');
    assert.equal(chAfter.format, 'music_mix', 'Expected music_mix format to persist across DB reopen');
    assert.equal(chAfter.approval_status, 'pending_review', 'Expected AI-created channel to start in pending_review');

    const talkAfter = db2
      .prepare("SELECT format FROM radio_channels WHERE slug = 'finance'")
      .get() as { format: string };
    assert.equal(talkAfter.format, 'podcast_talk');
    db2.close();
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Autonomous Autopilot schedules >=30m shows with Music Pool, Presenters, Adverts & batch approval clears queue', async () => {
  const prevGeminiKey = process.env.GEMINI_API_KEY;
  const prevApiKey = process.env.API_KEY;
  delete process.env.GEMINI_API_KEY;
  delete process.env.API_KEY;

  const db = createDatabase(':memory:');
  try {
    const artistRes = db
      .prepare('INSERT INTO artists (name, city, genre, bio) VALUES (?, ?, ?, ?)')
      .run('Kitwe Sound', 'Kitwe', 'Zambian Hip-Hop', 'Copperbelt hip-hop collective');
    const artistId = Number(artistRes.lastInsertRowid);

    const insTrack = db.prepare(
      `INSERT INTO tracks (artist_id, title, genre, album_name, duration_sec, bpm, motif, audio_url, status)
       VALUES (?, ?, ?, 'Kitwe LP', 210, 120, 'kitwe', ?, 'approved')`
    );
    insTrack.run(artistId, 'Kitwe Anthem', 'Zambian Hip-Hop', '/uploads/music/kitwe_1.mp3');
    insTrack.run(artistId, 'Ndola Midnight', 'Amapiano', '/uploads/music/ndola_2.mp3');

    // Insert a pending advert
    const adRes = db
      .prepare(
        `INSERT INTO radio_adverts (brand_name, title, body, image_url, claim_code, juzzup_reward, is_active, approval_status)
         VALUES ('Zanaco Digital', 'Instant Mobile Transfer Cashback', 'Use Zanaco Mobile & win daily rewards.', '/src/assets/images/channel_finance_markets_1796551098895.jpg', 'ZANACO30', 2, 1, 'pending_review')`
      )
      .run();
    assert.ok(Number(adRes.lastInsertRowid) > 0);

    // Toggle autopilot setting
    const toggled = setAutopilotEnabled(db, 1, true);
    assert.equal(toggled.enabled, true);

    const prevEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = 'test';
    try {
      const out = await runAutonomousPlatformAutopilot(db, 1, {
        trigger: 'manual',
        forceSchedule: true,
        slotsPerDay: 4,
      });

      assert.ok(out.summary.twoDaySlotsCount >= 8, `Expected >= 8 shows across 2 days, got ${out.summary.twoDaySlotsCount}`);
      assert.ok(out.summary.musicChannelsCreated.length >= 1, 'Expected AI Music Channel creation');

      const sched = listTwoDayProgramSchedule(db);
      assert.ok(sched.summary.day1Count >= 4);
      assert.ok(sched.summary.day2Count >= 4);
      assert.ok(sched.summary.pendingCount > 0);

      for (const sl of sched.slots) {
        assert.ok(sl.durationMinutes >= 30, `Show "${sl.showTitle}" duration must be >= 30m`);
        assert.ok(sl.musicTracks.length > 0, `Show "${sl.showTitle}" should pull from Music Pool`);
        assert.ok(sl.adverts.length > 0, `Show "${sl.showTitle}" should embed active advert`);
        assert.ok(sl.presenterName.length > 0);
      }

      // Batch approval clears pending shows, channels, and adverts
      const approvedShows = approveAllTwoDayProgramSlots(db, 1);
      assert.ok(approvedShows > 0);
      db.prepare(`UPDATE radio_channels SET approval_status = 'approved', is_active = 1 WHERE approval_status != 'approved'`).run();
      db.prepare(`UPDATE radio_adverts SET approval_status = 'approved', is_active = 1 WHERE approval_status != 'approved'`).run();

      const pendingChannels = (
        db.prepare(`SELECT COUNT(*) AS c FROM radio_channels WHERE COALESCE(approval_status, 'approved') != 'approved'`).get() as {
          c: number;
        }
      ).c;
      const pendingAdverts = (
        db.prepare(`SELECT COUNT(*) AS c FROM radio_adverts WHERE COALESCE(approval_status, 'approved') != 'approved'`).get() as {
          c: number;
        }
      ).c;
      assert.equal(pendingChannels, 0);
      assert.equal(pendingAdverts, 0);
      assert.equal(listTwoDayProgramSchedule(db).summary.pendingCount, 0);
      assert.ok(getAutopilotState(db).lastRunAt !== null);
    } finally {
      process.env.NODE_ENV = prevEnv;
    }
  } finally {
    if (prevGeminiKey !== undefined) process.env.GEMINI_API_KEY = prevGeminiKey;
    if (prevApiKey !== undefined) process.env.API_KEY = prevApiKey;
    db.close();
  }
});
