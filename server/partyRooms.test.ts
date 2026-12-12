import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createDatabase } from './db.ts';
import {
  deriveCamelotKeyFromTrack,
  ensurePartyRoomTablesAndSeed,
  listPartyRooms,
} from './partyRooms.ts';

test('Party rooms seed with real approved catalog tracks and persist votes and chat messages', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zoin-party-'));
  const dbPath = path.join(tmpDir, 'party.db');
  const db = createDatabase(dbPath);

  try {
    ensurePartyRoomTablesAndSeed(db);
    const rooms = listPartyRooms(db);
    assert.ok(rooms.length >= 3, 'Should seed initial community listening rooms');

    const firstRoom = rooms[0];
    assert.ok(firstRoom.queue.length > 0, 'Seeded rooms must reference real tracks from catalog');

    const firstQueueItem = firstRoom.queue[0];
    const initialVotes = firstQueueItem.votes;
    db.prepare('UPDATE party_room_queue SET votes = votes + 1 WHERE id = ?').run(firstQueueItem.id);
    db.prepare(
      `INSERT INTO party_room_messages (room_id, author_name, body) VALUES (?, 'Chanda', 'Big tune in Lusaka!')`
    ).run(firstRoom.id);

    const updatedRooms = listPartyRooms(db);
    const updatedFirst = updatedRooms.find((r) => r.id === firstRoom.id)!;
    const updatedItem = updatedFirst.queue.find((q) => q.id === firstQueueItem.id)!;
    assert.equal(updatedItem.votes, initialVotes + 1);
    assert.equal(updatedFirst.messages.length, 1);
    assert.equal(updatedFirst.messages[0].body, 'Big tune in Lusaka!');
  } finally {
    db.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('deriveCamelotKeyFromTrack generates valid deterministic Camelot keys', () => {
  const k1 = deriveCamelotKeyFromTrack({ id: 7, bpm: 118, genre: 'Kalindula' });
  const k2 = deriveCamelotKeyFromTrack({ id: 7, bpm: 118, genre: 'Kalindula' });
  assert.equal(k1, k2);
  assert.match(k1, /^(1[0-2]|[1-9])[AB]$/);
});
