import test from 'node:test';
import assert from 'node:assert/strict';
import { createDatabase } from './db.ts';
import {
  addImagesToAdvertPool,
  approveAllTwoDayProgramSlots,
  buildRadioEcosystemSnapshot,
  deleteAdvertPoolItem,
  getLusakaCatDateYmd,
  insert30MinChannelTopic,
  listAdvertImagePool,
  listTwoDayProgramSchedule,
  markAdvertPoolItemUsed,
  updateAdvertPoolItem,
  updateTwoDayProgramSlot,
  upsertTwoDayProgramSlot,
} from './advertsPool.ts';

test('advert_image_pool lifecycle: add, mark used with placement rationale, reset, delete', () => {
  const db = createDatabase(':memory:');
  try {
    const adminRes = db
      .prepare(
        `INSERT INTO users (display_name, email, role, password_hash, password_salt, qr_token)
         VALUES ('Test Admin', 'admin@zoin.zm', 'admin', 'hash', 'salt', 'ZOIN-TEST-ADMIN-1')`
      )
      .run();
    const adminId = Number(adminRes.lastInsertRowid);

    const added = addImagesToAdvertPool(db, adminId, [
      {
        imageUrl: '/uploads/adverts/sample_drink.jpg',
        label: 'Maheu Chill Can',
        brandHint: 'Trade Kings',
        notes: 'Summer commuter promo',
      },
      {
        imageUrl: 'https://example.com/solar_kit.jpg',
        label: 'Copper Solar Kit',
        brandHint: 'SunTech ZM',
      },
    ]);

    assert.equal(added.length, 2);
    assert.equal(added[0].status, 'available');

    const availableList = listAdvertImagePool(db, { status: 'available' });
    assert.equal(availableList.length, 2);

    const advRes = db
      .prepare(
        `INSERT INTO radio_adverts (
           brand_name, title, body, image_url, claim_code, juzzup_reward,
           target_channel_slugs_json, placement_rationale, is_active, created_by
         ) VALUES ('Trade Kings', 'Beat Lusaka Heat', 'Grab a chilled Maheu today.', '/uploads/adverts/sample_drink.jpg', 'MAHEU30', 2, '["campus-youth","zoin-music"]', 'Best youth commuter fit.', 1, ?)`
      )
      .run(adminId);
    const advertId = Number(advRes.lastInsertRowid);

    const targetPool = added.find((a) => a.label === 'Maheu Chill Can')!;
    markAdvertPoolItemUsed(db, targetPool.id, {
      advertId,
      placementChannelSlugs: ['campus-youth', 'zoin-music'],
      placementRationale: 'Best youth commuter fit during drive time.',
      aiAnalysis: { matchedGenres: ['Zed Hip-Hop', 'Zed Afro-Pop'] },
    });

    const usedItems = listAdvertImagePool(db, { status: 'used' });
    assert.equal(usedItems.length, 1);
    assert.equal(usedItems[0].assignedAdvertId, advertId);
    assert.deepEqual(usedItems[0].placementChannelSlugs, ['campus-youth', 'zoin-music']);
    assert.equal(usedItems[0].placementRationale, 'Best youth commuter fit during drive time.');

    const reset = updateAdvertPoolItem(db, adminId, targetPool.id, { status: 'available' });
    assert.ok(reset);
    assert.equal(reset!.status, 'available');
    assert.equal(reset!.assignedAdvertId, null);

    const deleted = deleteAdvertPoolItem(db, adminId, targetPool.id);
    assert.equal(deleted, true);
    assert.equal(listAdvertImagePool(db, { status: 'all' }).length, 1);
  } finally {
    db.close();
  }
});

test('30-minute radio topics & ecosystem snapshot reflect scheduled trending content', () => {
  const db = createDatabase(':memory:');
  try {
    const adminRes = db
      .prepare(
        `INSERT INTO users (display_name, email, role, password_hash, password_salt, qr_token)
         VALUES ('Manager Admin', 'mgr@zoin.zm', 'admin', 'hash', 'salt', 'ZOIN-TEST-ADMIN-2')`
      )
      .run();
    const adminId = Number(adminRes.lastInsertRowid);

    const ch = db.prepare(`SELECT id, slug FROM radio_channels WHERE slug = 'tech-startups'`).get() as {
      id: number;
      slug: string;
    };
    assert.ok(ch);

    const topicId = insert30MinChannelTopic(db, {
      channelId: ch.id,
      title: 'Zambia Mobile Money Instant Payments Wave (30m Special)',
      topicBrief: 'Unpacking this week’s Lusaka TikTok & X conversation on digital SME payments.',
      scriptGuidance: '=== 30-MINUTE SHOW RUNDOWN ===\nOpen strong on mobile interoperability.',
      segments: [
        { window: '00:00–06:00', title: 'Viral Hook', durationMinutes: 6, talkingPoints: ['TikTok merchant reactions'], presenterCue: 'Open briskly' },
        { window: '06:00–16:00', title: 'Deep Dive', durationMinutes: 10, talkingPoints: ['Fee comparisons'], presenterCue: 'Break down numbers' },
        { window: '16:00–24:00', title: 'Caller Debate', durationMinutes: 8, talkingPoints: ['Market trader calls'], presenterCue: 'Read shoutouts' },
        { window: '24:00–30:00', title: 'Action Plan', durationMinutes: 6, talkingPoints: ['3 checklist tips'], presenterCue: 'Close cleanly' },
      ],
      trendSources: [{ title: 'Zambia Tech Pulse', uri: 'https://example.com/zm-tech' }],
      hourSlot: '18:00–18:30 CAT',
      createdBy: adminId,
      durationMinutes: 30,
    });

    assert.ok(topicId > 0);

    const row = db
      .prepare('SELECT title, duration_minutes, segments_json, trend_sources_json FROM radio_channel_topics WHERE id = ?')
      .get(topicId) as { title: string; duration_minutes: number; segments_json: string; trend_sources_json: string };
    assert.equal(row.duration_minutes, 30);
    const parsedSegments = JSON.parse(row.segments_json) as Array<{ durationMinutes: number }>;
    assert.equal(
      parsedSegments.reduce((s, x) => s + x.durationMinutes, 0),
      30
    );

    const eco = buildRadioEcosystemSnapshot(db);
    assert.ok(eco.channels.length >= 10);
    assert.ok(eco.recentTopics.some((t) => Number(t.id) === topicId && Number(t.duration_minutes) === 30));
  } finally {
    db.close();
  }
});

test('2-day advance schedule attaches real music pool tracks, assigns presenters, supports swaps & approval', () => {
  const db = createDatabase(':memory:');
  try {
    const adminRes = db
      .prepare(
        `INSERT INTO users (display_name, email, role, password_hash, password_salt, qr_token)
         VALUES ('Schedule Admin', 'sched@zoin.zm', 'admin', 'hash', 'salt', 'ZOIN-TEST-ADMIN-3')`
      )
      .run();
    const adminId = Number(adminRes.lastInsertRowid);

    const artistRes = db
      .prepare(
        `INSERT INTO artists (name, city, genre, bio) VALUES ('Chef 187 Test', 'Kitwe', 'Zed Hip-Hop', 'Kitwe hip-hop headliner.')`
      )
      .run();
    const artistId = Number(artistRes.lastInsertRowid);

    const t1 = Number(
      db
        .prepare(
          `INSERT INTO tracks (artist_id, title, genre, bpm, duration_sec, status)
           VALUES (?, 'Copperbelt Anthem', 'Zed Hip-Hop', 102, 195, 'approved')`
        )
        .run(artistId).lastInsertRowid
    );
    const t2 = Number(
      db
        .prepare(
          `INSERT INTO tracks (artist_id, title, genre, bpm, duration_sec, status)
           VALUES (?, 'Lusaka Sunset', 'Zed Afro-Pop', 112, 210, 'approved')`
        )
        .run(artistId).lastInsertRowid
    );

    const ch = db.prepare(`SELECT id, slug FROM radio_channels WHERE slug = 'campus-youth'`).get() as {
      id: number;
      slug: string;
    };
    assert.ok(ch);

    const day1Date = getLusakaCatDateYmd(0);
    const day2Date = getLusakaCatDateYmd(1);

    const slot1 = upsertTwoDayProgramSlot(db, {
      dayNumber: 1,
      scheduleDate: day1Date,
      slotIndex: 1,
      timeWindow: '08:00–08:30 CAT',
      channelId: ch.id,
      showTitle: 'Day 1 Copperbelt Campus Pulse',
      topicSummary: 'Trending university startup & music wave in Kitwe.',
      presenterName: 'DJ Mwape',
      presenterVoice: 'Puck',
      cohostName: 'Tasha Phiri',
      cohostVoice: 'Zephyr',
      musicTrackIds: [t1, t2],
      musicGenreFocus: 'Zed Hip-Hop',
      musicRationale: 'Matches morning commuter energy.',
      adminStatus: 'pending_review',
      createdBy: adminId,
    });

    const slot2 = upsertTwoDayProgramSlot(db, {
      dayNumber: 2,
      scheduleDate: day2Date,
      slotIndex: 1,
      timeWindow: '17:00–17:30 CAT',
      channelId: ch.id,
      showTitle: 'Day 2 Lusaka Drive Music Debate',
      topicSummary: 'Tomorrow drive-time top hits breakdown.',
      presenterName: 'Chipo Bwalya',
      presenterVoice: 'Kore',
      musicTrackIds: [t2],
      musicGenreFocus: 'Zed Afro-Pop',
      adminStatus: 'pending_review',
      createdBy: adminId,
    });

    assert.ok(slot1 > 0 && slot2 > 0);

    const initial = listTwoDayProgramSchedule(db);
    assert.equal(initial.summary.totalSlots, 2);
    assert.equal(initial.summary.day1Count, 1);
    assert.equal(initial.summary.day2Count, 1);
    assert.equal(initial.summary.pendingCount, 2);

    const hydrated1 = initial.slots.find((s) => s.id === slot1)!;
    assert.equal(hydrated1.presenterName, 'DJ Mwape');
    assert.equal(hydrated1.cohostName, 'Tasha Phiri');
    assert.equal(hydrated1.musicTracks.length, 2);
    assert.equal(hydrated1.musicTracks[0].title, 'Copperbelt Anthem');

    const updatedOk = updateTwoDayProgramSlot(db, adminId, slot1, {
      presenterName: 'Musonda Tembo',
      presenterVoice: 'Fenrir',
      musicTrackIds: [t2],
      adminStatus: 'approved',
      adminNote: 'Approved with classic host intro',
    });
    assert.equal(updatedOk, true);

    const afterPatch = listTwoDayProgramSchedule(db);
    assert.equal(afterPatch.summary.approvedCount, 1);
    assert.equal(afterPatch.slots.find((s) => s.id === slot1)!.presenterName, 'Musonda Tembo');
    assert.deepEqual(afterPatch.slots.find((s) => s.id === slot1)!.musicTrackIds, [t2]);

    const bulkApproved = approveAllTwoDayProgramSlots(db, adminId);
    assert.equal(bulkApproved, 1);

    const finalSchedule = listTwoDayProgramSchedule(db);
    assert.equal(finalSchedule.summary.approvedCount, 2);
    assert.equal(finalSchedule.summary.pendingCount, 0);
  } finally {
    db.close();
  }
});

test('2-day slot redo resets approval state to pending_review and supports Music Show track swaps', () => {
  const db = createDatabase(':memory:');
  try {
    const adminRes = db
      .prepare(
        `INSERT INTO users (display_name, email, role, password_hash, password_salt, qr_token)
         VALUES ('Director Admin', 'dir@zoin.zm', 'admin', 'hash', 'salt', 'ZOIN-TEST-ADMIN-4')`
      )
      .run();
    const adminId = Number(adminRes.lastInsertRowid);

    const artistRes = db
      .prepare(
        `INSERT INTO artists (name, city, genre, bio) VALUES ('Yo Maps Test', 'Lusaka', 'Zed Afro-Pop', 'Lusaka pop star.')`
      )
      .run();
    const artistId = Number(artistRes.lastInsertRowid);

    const t1 = Number(
      db
        .prepare(
          `INSERT INTO tracks (artist_id, title, genre, bpm, duration_sec, status)
           VALUES (?, 'Kaleza Vibes', 'Zed Afro-Pop', 110, 204, 'approved')`
        )
        .run(artistId).lastInsertRowid
    );
    const t2 = Number(
      db
        .prepare(
          `INSERT INTO tracks (artist_id, title, genre, bpm, duration_sec, status)
           VALUES (?, 'Zed Night Mix', 'Kalindula Fusion', 116, 188, 'approved')`
        )
        .run(artistId).lastInsertRowid
    );

    const musicChannel = db.prepare(`SELECT id FROM radio_channels WHERE slug = 'zoin-music'`).get() as {
      id: number;
    };
    assert.ok(musicChannel);

    const day1Date = getLusakaCatDateYmd(0);
    const slotId = upsertTwoDayProgramSlot(db, {
      dayNumber: 1,
      scheduleDate: day1Date,
      slotIndex: 1,
      timeWindow: '07:00–07:30 CAT',
      channelId: musicChannel.id,
      showTitle: 'Morning Music Pool Rotation',
      topicSummary: 'Curated Zed Afro-Pop straight from the admin Music Pool.',
      presenterName: 'DJ Mwape',
      presenterVoice: 'Puck',
      musicTrackIds: [t1],
      musicGenreFocus: 'Zed Afro-Pop',
      adminStatus: 'approved',
      createdBy: adminId,
    });

    // Simulate AI redo replacing content and resetting adminStatus to pending_review
    const replacedId = upsertTwoDayProgramSlot(db, {
      dayNumber: 1,
      scheduleDate: day1Date,
      slotIndex: 1,
      timeWindow: '07:00–07:30 CAT',
      channelId: musicChannel.id,
      showTitle: 'Fresh Kalindula & Afro-Pop Morning Mix',
      topicSummary: 'Rebuilt by AI per admin redo note for higher energy.',
      presenterName: 'DJ Mwape',
      presenterVoice: 'Puck',
      musicTrackIds: [t1, t2],
      musicGenreFocus: 'Kalindula Fusion',
      adminStatus: 'pending_review',
      createdBy: adminId,
    });
    assert.equal(replacedId, slotId);

    const refreshed = listTwoDayProgramSchedule(db);
    assert.equal(refreshed.slots.length, 1);
    assert.equal(refreshed.slots[0].adminStatus, 'pending_review');
    assert.equal(refreshed.slots[0].showTitle, 'Fresh Kalindula & Afro-Pop Morning Mix');
    assert.deepEqual(refreshed.slots[0].musicTrackIds, [t1, t2]);
    assert.equal(refreshed.summary.pendingCount, 1);
    assert.equal(refreshed.summary.approvedCount, 0);
  } finally {
    db.close();
  }
});


