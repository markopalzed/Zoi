import { Router, type NextFunction, type Response } from 'express';
import type { DatabaseSync } from 'node:sqlite';
import { z } from 'zod';
import { checkpointDb } from './db.ts';
import type { AuthRequest } from './routes/auth.ts';

const CAMELOT_WHEEL_KEYS = [
  '1A', '1B', '2A', '2B', '3A', '3B', '4A', '4B', '5A', '5B', '6A', '6B',
  '7A', '7B', '8A', '8B', '9A', '9B', '10A', '10B', '11A', '11B', '12A', '12B',
] as const;

export function deriveCamelotKeyFromTrack(track: {
  id: number;
  bpm?: number | null;
  genre?: string | null;
}): string {
  const genreStr = String(track.genre || 'Zed Afro-Pop').toLowerCase();
  let genreOffset = 0;
  for (let i = 0; i < genreStr.length; i += 1) {
    genreOffset = (genreOffset + genreStr.charCodeAt(i)) % 12;
  }
  const bpmNum = Number(track.bpm || 108);
  const modeOffset = bpmNum >= 112 || genreStr.includes('gospel') || genreStr.includes('kalindula') ? 1 : 0;
  const wheelNum = ((genreOffset + (Number(track.id || 0) % 3)) % 12) + 1;
  const key = `${wheelNum}${modeOffset === 1 ? 'B' : 'A'}`;
  return CAMELOT_WHEEL_KEYS.includes(key as (typeof CAMELOT_WHEEL_KEYS)[number]) ? key : '8B';
}

export interface PartyRoomQueueEntry {
  id: number;
  roomId: number;
  trackId: number;
  title: string;
  artistName: string;
  artistCity: string;
  genre: string;
  bpm: number;
  camelotKey: string;
  durationSec: number;
  audioUrl: string | null;
  lowDataAudioUrl: string | null;
  coverImageUrl: string | null;
  votes: number;
}

export interface PartyRoomMessageEntry {
  id: number;
  roomId: number;
  authorName: string;
  body: string;
  createdAt: string;
}

export interface PartyRoomRecord {
  id: number;
  slug: string;
  name: string;
  hostName: string;
  genre: string;
  listenersCount: number;
  currentTrack: {
    id: number;
    title: string;
    artistName: string;
    genre: string;
    bpm: number;
    camelotKey: string;
    coverImageUrl: string | null;
  } | null;
  queue: PartyRoomQueueEntry[];
  messages: PartyRoomMessageEntry[];
}

export function ensurePartyRoomTablesAndSeed(db: DatabaseSync): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS party_rooms (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      slug TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      host_name TEXT NOT NULL,
      genre TEXT NOT NULL,
      listeners_count INTEGER NOT NULL DEFAULT 1,
      current_track_id INTEGER,
      created_by INTEGER,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS party_room_queue (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      room_id INTEGER NOT NULL REFERENCES party_rooms(id) ON DELETE CASCADE,
      track_id INTEGER NOT NULL REFERENCES tracks(id) ON DELETE CASCADE,
      votes INTEGER NOT NULL DEFAULT 1,
      added_by INTEGER,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(room_id, track_id)
    );

    CREATE TABLE IF NOT EXISTS party_room_messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      room_id INTEGER NOT NULL REFERENCES party_rooms(id) ON DELETE CASCADE,
      user_id INTEGER,
      author_name TEXT NOT NULL,
      body TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);

  const count = (db.prepare('SELECT COUNT(*) as c FROM party_rooms').get() as { c: number }).c;
  if (count > 0) return;

  const catalogTracks = db
    .prepare(
      `SELECT t.id, t.title, t.genre, t.bpm, a.name as artist_name
       FROM tracks t
       JOIN artists a ON a.id = t.artist_id
       WHERE t.status = 'approved'
       ORDER BY t.plays_count DESC, t.id ASC
       LIMIT 12`
    )
    .all() as Array<{ id: number; title: string; genre: string | null; bpm: number; artist_name: string }>;

  const templates = [
    {
      slug: 'kalindula-sunset-sessions',
      name: 'Kalindula & Roots Sessions',
      hostName: 'DJ Kaleza Lusaka',
      genre: 'Kalindula',
      listenersCount: 24,
    },
    {
      slug: 'zed-hiphop-cypher',
      name: 'Zed Beats & Afro-Pop Cypher',
      hostName: 'Bungu & Chipo Room',
      genre: 'Zed Afro-Pop',
      listenersCount: 19,
    },
    {
      slug: 'copperbelt-gospel-praise',
      name: 'Copperbelt Praise & Soul',
      hostName: 'Kitwe Worship Hub',
      genre: 'Gospel',
      listenersCount: 31,
    },
  ];

  const insRoom = db.prepare(
    `INSERT OR IGNORE INTO party_rooms (slug, name, host_name, genre, listeners_count, current_track_id)
     VALUES (?, ?, ?, ?, ?, ?)`
  );
  const insQueue = db.prepare(
    `INSERT OR IGNORE INTO party_room_queue (room_id, track_id, votes) VALUES (?, ?, ?)`
  );

  templates.forEach((tpl, idx) => {
    const primaryTrack = catalogTracks[idx] || catalogTracks[0] || null;
    const res = insRoom.run(
      tpl.slug,
      tpl.name,
      tpl.hostName,
      tpl.genre,
      tpl.listenersCount,
      primaryTrack ? primaryTrack.id : null
    );
    const roomId = Number(res.lastInsertRowid);
    if (!roomId) return;

    const matchingTracks = catalogTracks.filter((_, tIdx) => tIdx % templates.length === idx);
    const seedTracks = matchingTracks.length > 0 ? matchingTracks : catalogTracks.slice(0, 2);
    seedTracks.slice(0, 4).forEach((tr, qIdx) => {
      insQueue.run(roomId, tr.id, Math.max(1, 5 - qIdx));
    });
  });

  checkpointDb(db);
}

export function listPartyRooms(db: DatabaseSync): PartyRoomRecord[] {
  ensurePartyRoomTablesAndSeed(db);

  const roomRows = db
    .prepare(
      `SELECT r.*, t.id as cur_id, t.title as cur_title, t.genre as cur_genre, t.bpm as cur_bpm,
              t.cover_image_url as cur_cover, a.name as cur_artist
       FROM party_rooms r
       LEFT JOIN tracks t ON t.id = r.current_track_id
       LEFT JOIN artists a ON a.id = t.artist_id
       ORDER BY r.id ASC`
    )
    .all() as Array<{
    id: number;
    slug: string;
    name: string;
    host_name: string;
    genre: string;
    listeners_count: number;
    cur_id: number | null;
    cur_title: string | null;
    cur_genre: string | null;
    cur_bpm: number | null;
    cur_cover: string | null;
    cur_artist: string | null;
  }>;

  const queueStmt = db.prepare(
    `SELECT q.id, q.room_id, q.track_id, q.votes,
            t.title, t.genre, t.bpm, t.duration_sec, t.audio_url, t.low_data_audio_url, t.cover_image_url,
            a.name as artist_name, a.city as artist_city
     FROM party_room_queue q
     JOIN tracks t ON t.id = q.track_id
     JOIN artists a ON a.id = t.artist_id
     WHERE q.room_id = ?
     ORDER BY q.votes DESC, q.id ASC`
  );

  const msgStmt = db.prepare(
    `SELECT id, room_id, author_name, body, created_at
     FROM party_room_messages
     WHERE room_id = ?
     ORDER BY id DESC
     LIMIT 30`
  );

  return roomRows.map((room) => {
    const queueRows = queueStmt.all(room.id) as Array<{
      id: number;
      room_id: number;
      track_id: number;
      votes: number;
      title: string;
      genre: string | null;
      bpm: number;
      duration_sec: number;
      audio_url: string | null;
      low_data_audio_url: string | null;
      cover_image_url: string | null;
      artist_name: string;
      artist_city: string;
    }>;

    const msgRows = (msgStmt.all(room.id) as Array<{
      id: number;
      room_id: number;
      author_name: string;
      body: string;
      created_at: string;
    }>).reverse();

    return {
      id: room.id,
      slug: room.slug,
      name: room.name,
      hostName: room.host_name,
      genre: room.genre,
      listenersCount: room.listeners_count,
      currentTrack: room.cur_id
        ? {
            id: room.cur_id,
            title: room.cur_title || 'Zoin Live Mix',
            artistName: room.cur_artist || 'Zambian Artist',
            genre: room.cur_genre || room.genre,
            bpm: Number(room.cur_bpm || 108),
            camelotKey: deriveCamelotKeyFromTrack({
              id: room.cur_id,
              bpm: room.cur_bpm,
              genre: room.cur_genre || room.genre,
            }),
            coverImageUrl: room.cur_cover,
          }
        : null,
      queue: queueRows.map((q) => ({
        id: q.id,
        roomId: q.room_id,
        trackId: q.track_id,
        title: q.title,
        artistName: q.artist_name,
        artistCity: q.artist_city,
        genre: q.genre || 'Zed Afro-Pop',
        bpm: Number(q.bpm || 108),
        camelotKey: deriveCamelotKeyFromTrack({ id: q.track_id, bpm: q.bpm, genre: q.genre }),
        durationSec: Number(q.duration_sec || 180),
        audioUrl: q.audio_url,
        lowDataAudioUrl: q.low_data_audio_url,
        coverImageUrl: q.cover_image_url,
        votes: Number(q.votes || 0),
      })),
      messages: msgRows.map((m) => ({
        id: m.id,
        roomId: m.room_id,
        authorName: m.author_name,
        body: m.body,
        createdAt: m.created_at,
      })),
    };
  });
}

const createRoomSchema = z.object({
  name: z.string().trim().min(3, 'Room name must be at least 3 characters').max(80),
  genre: z.string().trim().min(2).max(40).default('Zed Afro-Pop'),
  currentTrackId: z.coerce.number().int().positive().optional(),
});

const addQueueSchema = z.object({
  trackId: z.coerce.number().int().positive(),
});

const voteSchema = z.object({
  queueItemId: z.coerce.number().int().positive(),
});

const chatMessageSchema = z.object({
  body: z.string().trim().min(1, 'Message cannot be empty').max(280),
  authorName: z.string().trim().min(1).max(60).optional(),
});

export function createPartyRoomsRouter(deps: {
  db: DatabaseSync;
  requireAuth: (req: AuthRequest, res: Response, next: NextFunction) => void;
  optionalAuth: (req: AuthRequest, res: Response, next: NextFunction) => void;
}) {
  const { db, requireAuth, optionalAuth } = deps;
  const router = Router();

  router.get('/', (_req, res) => {
    try {
      res.json({ ok: true, rooms: listPartyRooms(db) });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to load party rooms' });
    }
  });

  router.post('/', requireAuth, (req: AuthRequest, res) => {
    try {
      const parsed = createRoomSchema.safeParse(req.body || {});
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid room details' });
        return;
      }
      const { name, genre, currentTrackId } = parsed.data;
      const slug = `${name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '')
        .slice(0, 40)}-${Date.now().toString(36).slice(-4)}`;

      let validTrackId: number | null = null;
      if (currentTrackId) {
        const tr = db.prepare(`SELECT id FROM tracks WHERE id = ? AND status = 'approved'`).get(currentTrackId) as
          | { id: number }
          | undefined;
        if (tr) validTrackId = tr.id;
      }

      const ins = db
        .prepare(
          `INSERT INTO party_rooms (slug, name, host_name, genre, listeners_count, current_track_id, created_by)
           VALUES (?, ?, ?, ?, 1, ?, ?)`
        )
        .run(slug, name, req.user!.display_name, genre, validTrackId, req.user!.id);

      const roomId = Number(ins.lastInsertRowid);
      if (validTrackId) {
        db.prepare(`INSERT OR IGNORE INTO party_room_queue (room_id, track_id, votes, added_by) VALUES (?, ?, 1, ?)`).run(
          roomId,
          validTrackId,
          req.user!.id
        );
      }

      checkpointDb(db);
      const rooms = listPartyRooms(db);
      res.json({ ok: true, room: rooms.find((r) => r.id === roomId) || null, rooms });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to create room' });
    }
  });

  router.post('/:roomId/queue', requireAuth, (req: AuthRequest, res) => {
    try {
      const roomId = Number(req.params.roomId);
      const parsed = addQueueSchema.safeParse(req.body || {});
      if (!Number.isInteger(roomId) || roomId <= 0 || !parsed.success) {
        res.status(400).json({ error: 'Valid room ID and trackId are required' });
        return;
      }
      const room = db.prepare('SELECT id, current_track_id FROM party_rooms WHERE id = ?').get(roomId) as
        | { id: number; current_track_id: number | null }
        | undefined;
      if (!room) {
        res.status(404).json({ error: 'Party room not found' });
        return;
      }
      const track = db.prepare(`SELECT id FROM tracks WHERE id = ? AND status = 'approved'`).get(parsed.data.trackId) as
        | { id: number }
        | undefined;
      if (!track) {
        res.status(404).json({ error: 'Approved catalog track not found' });
        return;
      }

      db.prepare(
        `INSERT INTO party_room_queue (room_id, track_id, votes, added_by)
         VALUES (?, ?, 1, ?)
         ON CONFLICT(room_id, track_id) DO UPDATE SET votes = votes + 1`
      ).run(roomId, track.id, req.user!.id);

      if (!room.current_track_id) {
        db.prepare('UPDATE party_rooms SET current_track_id = ? WHERE id = ?').run(track.id, roomId);
      }

      checkpointDb(db);
      const rooms = listPartyRooms(db);
      res.json({ ok: true, room: rooms.find((r) => r.id === roomId) || null, rooms });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to queue track' });
    }
  });

  router.post('/:roomId/vote', optionalAuth, (req: AuthRequest, res) => {
    try {
      const roomId = Number(req.params.roomId);
      const parsed = voteSchema.safeParse(req.body || {});
      if (!Number.isInteger(roomId) || roomId <= 0 || !parsed.success) {
        res.status(400).json({ error: 'Valid room ID and queueItemId are required' });
        return;
      }

      const item = db
        .prepare('SELECT id, track_id FROM party_room_queue WHERE id = ? AND room_id = ?')
        .get(parsed.data.queueItemId, roomId) as { id: number; track_id: number } | undefined;
      if (!item) {
        res.status(404).json({ error: 'Queued track not found in this room' });
        return;
      }

      db.prepare('UPDATE party_room_queue SET votes = votes + 1 WHERE id = ? AND room_id = ?').run(item.id, roomId);
      checkpointDb(db);
      const rooms = listPartyRooms(db);
      res.json({ ok: true, room: rooms.find((r) => r.id === roomId) || null, rooms });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Vote failed' });
    }
  });

  router.post('/:roomId/messages', optionalAuth, (req: AuthRequest, res) => {
    try {
      const roomId = Number(req.params.roomId);
      if (!Number.isInteger(roomId) || roomId <= 0) {
        res.status(400).json({ error: 'Valid room ID is required' });
        return;
      }
      const parsed = chatMessageSchema.safeParse(req.body || {});
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Message cannot be empty' });
        return;
      }

      const room = db.prepare('SELECT id FROM party_rooms WHERE id = ?').get(roomId);
      if (!room) {
        res.status(404).json({ error: 'Party room not found' });
        return;
      }

      const authorName = req.user?.display_name || parsed.data.authorName || 'Zoin Listener';
      db.prepare(
        `INSERT INTO party_room_messages (room_id, user_id, author_name, body)
         VALUES (?, ?, ?, ?)`
      ).run(roomId, req.user?.id ?? null, authorName, parsed.data.body);

      checkpointDb(db);
      const rooms = listPartyRooms(db);
      res.json({ ok: true, room: rooms.find((r) => r.id === roomId) || null, rooms });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to post room message' });
    }
  });

  return router;
}
