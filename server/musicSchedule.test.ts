import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createDatabase } from './db.ts';
import { resolveLiveMusicSchedule } from './musicSchedule.ts';

test('resolveLiveMusicSchedule seeds CAT dayparts and respects manual queue order and track timing', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zoin-sched-'));
  const dbPath = path.join(tmpDir, 'sched.db');
  const db = createDatabase(dbPath);

  try {
    const initial = resolveLiveMusicSchedule(db);
    assert.ok(initial.dayparts.length >= 4, 'Expected seeded CAT dayparts');
    assert.ok(initial.orderedTrackIds.length > 0, 'Expected tracks in rotation');
    assert.ok(initial.currentTrackId !== null, 'Expected a synchronized current track ID');
    assert.ok(initial.trackElapsedSec >= 0, 'Elapsed seconds should be non-negative');

    const lastTrackId = initial.orderedTrackIds[initial.orderedTrackIds.length - 1];
    db.prepare("UPDATE settings SET value = 'manual' WHERE key = 'live_music_queue_mode'").run();
    db.prepare("UPDATE settings SET value = ? WHERE key = 'live_music_manual_queue'").run(
      JSON.stringify([lastTrackId])
    );
    db.prepare("UPDATE settings SET value = ? WHERE key = 'live_music_anchor_epoch'").run(
      String(Math.floor(Date.now() / 1000))
    );

    const updated = resolveLiveMusicSchedule(db);
    assert.equal(updated.mode, 'manual');
    assert.equal(updated.orderedTrackIds[0], lastTrackId);
    assert.equal(updated.currentTrackId, lastTrackId);
    assert.ok(updated.trackElapsedSec < 5, 'Just-anchored live track should start near 0s');
  } finally {
    db.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('resolveLiveMusicSchedule resolves seeded CAT daypart presenters and falls back to zoin-music hosts', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zoin-sched-pres-'));
  const dbPath = path.join(tmpDir, 'sched-pres.db');
  const db = createDatabase(dbPath);

  try {
    const initial = resolveLiveMusicSchedule(db);
    assert.ok(initial.dayparts.length >= 4, 'Expected seeded CAT dayparts');
    const breakfast = initial.dayparts.find((d) => d.name.startsWith('Breakfast Drive'));
    assert.ok(breakfast, 'Expected Breakfast Drive (CAT) daypart');
    assert.equal(breakfast.presenterName, 'DJ Mwape');
    assert.equal(breakfast.cohostName, 'Chipo Bwalya');

    // Pin the active daypart override to Breakfast Drive and customize its presenter + co-host
    db.prepare(
      `INSERT INTO settings (key, value, description, updated_at)
       VALUES ('live_music_daypart_override_id', ?, 'test override', datetime('now'))
       ON CONFLICT(key) DO UPDATE SET value = excluded.value`
    ).run(String(breakfast.id));

    db.prepare(
      `UPDATE radio_music_dayparts
       SET presenter_name = 'Tasha Phiri', presenter_voice = 'Aoede', cohost_name = 'Musonda Tembo', cohost_voice = 'Charon'
       WHERE id = ?`
    ).run(breakfast.id);

    const withDaypartPresenter = resolveLiveMusicSchedule(db);
    assert.equal(withDaypartPresenter.activeDaypart?.id, breakfast.id);
    assert.equal(withDaypartPresenter.activePresenterName, 'Tasha Phiri');
    assert.equal(withDaypartPresenter.activePresenterVoice, 'Aoede');
    assert.equal(withDaypartPresenter.activeCohostName, 'Musonda Tembo');
    assert.equal(withDaypartPresenter.activeCohostVoice, 'Charon');

    // Clear the daypart override presenter and verify fallback to station zoin-music hosts
    db.prepare(
      `UPDATE radio_music_dayparts
       SET presenter_name = NULL, presenter_voice = NULL, cohost_name = NULL, cohost_voice = NULL
       WHERE id = ?`
    ).run(breakfast.id);
    db.prepare(
      `UPDATE radio_channels
       SET host_one_name = 'Bungu Mutale', host_one_voice = 'Orus', host_two_name = 'Chipo Bwalya', host_two_voice = 'Kore', dual_host = 1
       WHERE slug = 'zoin-music'`
    ).run();

    const withStationFallback = resolveLiveMusicSchedule(db);
    assert.equal(withStationFallback.stationPresenterName, 'Bungu Mutale');
    assert.equal(withStationFallback.stationCohostName, 'Chipo Bwalya');
    assert.equal(withStationFallback.activePresenterName, 'Bungu Mutale');
    assert.equal(withStationFallback.activePresenterVoice, 'Orus');
    assert.equal(withStationFallback.activeCohostName, 'Chipo Bwalya');
    assert.equal(withStationFallback.activeCohostVoice, 'Kore');
  } finally {
    db.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

