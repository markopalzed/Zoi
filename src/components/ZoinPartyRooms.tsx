import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Users,
  Disc3,
  Radio,
  Sparkles,
  MessageSquare,
  ThumbsUp,
  Wifi,
  WifiOff,
  Download,
  Check,
  Play,
  Plus,
  Trash2,
  ListMusic,
  AlertCircle,
} from 'lucide-react';
import { BootstrapResponse, Track } from '../types';
import { CANONICAL_MUSIC_GENRES } from '../../shared/musicGenres';

const OFFLINE_AUDIO_CACHE_NAME = 'zoin-offline-audio-v1';

interface ZoinPartyRoomsProps {
  data: BootstrapResponse;
  token?: string | null;
  lowData: boolean;
  onSelectTrack: (track: Track) => void;
  onOpenAuth?: (mode: 'login' | 'verify_phone') => void;
}

interface PartyRoomQueueEntry {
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

interface PartyRoomMessageEntry {
  id: number;
  roomId: number;
  authorName: string;
  body: string;
  createdAt: string;
}

interface PartyRoomRecord {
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

function deriveCamelotKey(track: { id: number; bpm?: number | null; genre?: string | null }): string {
  const genreStr = String(track.genre || 'Zed Afro-Pop').toLowerCase();
  let genreOffset = 0;
  for (let i = 0; i < genreStr.length; i += 1) {
    genreOffset = (genreOffset + genreStr.charCodeAt(i)) % 12;
  }
  const bpmNum = Number(track.bpm || 108);
  const modeOffset = bpmNum >= 112 || genreStr.includes('gospel') || genreStr.includes('kalindula') ? 1 : 0;
  const wheelNum = ((genreOffset + (Number(track.id || 0) % 3)) % 12) + 1;
  return `${wheelNum}${modeOffset === 1 ? 'B' : 'A'}`;
}

function isCamelotCompatible(anchorKey: string, candidateKey: string): boolean {
  const parse = (k: string) => {
    const match = /^(\d{1,2})([AB])$/.exec(k);
    return match ? { num: Number(match[1]), mode: match[2] } : null;
  };
  const a = parse(anchorKey);
  const b = parse(candidateKey);
  if (!a || !b) return false;
  if (a.num === b.num) return true;
  if (a.mode !== b.mode) return false;
  const diff = Math.abs(a.num - b.num);
  return diff === 1 || diff === 11;
}

export const ZoinPartyRooms: React.FC<ZoinPartyRoomsProps> = ({
  data,
  token,
  lowData,
  onSelectTrack,
  onOpenAuth,
}) => {
  const [rooms, setRooms] = useState<PartyRoomRecord[]>([]);
  const [loadingRooms, setLoadingRooms] = useState(true);
  const [activeRoomId, setActiveRoomId] = useState<number | null>(null);
  const [activeTab, setActiveTab] = useState<'rooms' | 'harmonic' | 'offline'>('rooms');

  const [newRoomName, setNewRoomName] = useState('');
  const [newRoomGenre, setNewRoomGenre] = useState<string>(CANONICAL_MUSIC_GENRES[0]);
  const [showCreateRoom, setShowCreateRoom] = useState(false);
  const [selectedQueueTrackId, setSelectedQueueTrackId] = useState<string>('');
  const [chatInput, setChatInput] = useState('');
  const [roomActionBusy, setRoomActionBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [harmonicAnchorId, setHarmonicAnchorId] = useState<number | null>(
    data.tracks[0]?.id ?? null
  );

  // Real Cache API offline audio storage accounting
  const [cachedBytesByTrack, setCachedBytesByTrack] = useState<Record<number, number>>({});
  const [cachingTrackId, setCachingTrackId] = useState<number | null>(null);

  const authHeaders = useCallback((): Record<string, string> => {
    const h: Record<string, string> = {};
    if (token && token !== '__cookie__') {
      h.Authorization = `Bearer ${token}`;
    }
    return h;
  }, [token]);

  const loadRooms = useCallback(async () => {
    try {
      const res = await fetch('/api/radio/party-rooms', { credentials: 'include' });
      const out = (await res.json().catch(() => ({}))) as { rooms?: PartyRoomRecord[] };
      if (res.ok && Array.isArray(out.rooms)) {
        setRooms(out.rooms);
      }
    } catch {
      // ignore transient network errors on background poll
    } finally {
      setLoadingRooms(false);
    }
  }, []);

  useEffect(() => {
    void loadRooms();
    const timer = window.setInterval(() => {
      void loadRooms();
    }, 12000);
    return () => window.clearInterval(timer);
  }, [loadRooms]);

  // Scan browser Cache API on mount & when catalog changes
  const refreshOfflineCacheStats = useCallback(async () => {
    if (typeof window === 'undefined' || !('caches' in window)) return;
    try {
      const cache = await window.caches.open(OFFLINE_AUDIO_CACHE_NAME);
      const next: Record<number, number> = {};
      for (const track of data.tracks) {
        const urls = [track.low_data_audio_url, track.audio_url].filter((u): u is string => Boolean(u));
        for (const u of urls) {
          const match = await cache.match(u);
          if (match) {
            const blob = await match.clone().blob();
            next[track.id] = blob.size;
            break;
          }
        }
      }
      setCachedBytesByTrack(next);
    } catch {
      // Cache API unavailable in restricted contexts
    }
  }, [data.tracks]);

  useEffect(() => {
    void refreshOfflineCacheStats();
  }, [refreshOfflineCacheStats]);

  const activeRoom = rooms.find((r) => r.id === activeRoomId) || null;

  const findCatalogTrack = (trackId: number): Track | undefined =>
    data.tracks.find((t) => t.id === trackId);

  const handlePlayCatalogTrack = (trackId: number) => {
    const tr = findCatalogTrack(trackId);
    if (!tr) {
      setFeedback({ type: 'err', text: 'Track is not currently in the active broadcast rotation.' });
      return;
    }
    onSelectTrack(tr);
  };

  const handleCreateRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) {
      onOpenAuth?.('login');
      return;
    }
    if (newRoomName.trim().length < 3) {
      setFeedback({ type: 'err', text: 'Room name must be at least 3 characters.' });
      return;
    }
    setRoomActionBusy(true);
    setFeedback(null);
    try {
      const firstTrack = data.tracks.find((t) => t.genre === newRoomGenre) || data.tracks[0];
      const res = await fetch('/api/radio/party-rooms', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', ...authHeaders() },
        body: JSON.stringify({
          name: newRoomName.trim(),
          genre: newRoomGenre,
          currentTrackId: firstTrack?.id,
        }),
      });
      const out = (await res.json().catch(() => ({}))) as {
        room?: PartyRoomRecord;
        rooms?: PartyRoomRecord[];
        error?: string;
      };
      if (!res.ok) throw new Error(out.error || 'Could not create party room');
      if (Array.isArray(out.rooms)) setRooms(out.rooms);
      if (out.room) setActiveRoomId(out.room.id);
      setNewRoomName('');
      setShowCreateRoom(false);
      setFeedback({ type: 'ok', text: `Opened live party room "${out.room?.name || newRoomName.trim()}".` });
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Failed to create room' });
    } finally {
      setRoomActionBusy(false);
    }
  };

  const handleVote = async (roomId: number, queueItemId: number) => {
    try {
      const res = await fetch(`/api/radio/party-rooms/${roomId}/vote`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', ...authHeaders() },
        body: JSON.stringify({ queueItemId }),
      });
      const out = (await res.json().catch(() => ({}))) as { rooms?: PartyRoomRecord[]; error?: string };
      if (res.ok && Array.isArray(out.rooms)) {
        setRooms(out.rooms);
      } else if (!res.ok) {
        setFeedback({ type: 'err', text: out.error || 'Vote failed' });
      }
    } catch {
      setFeedback({ type: 'err', text: 'Network error recording vote' });
    }
  };

  const handleAddTrackToRoomQueue = async (roomId: number) => {
    if (!token) {
      onOpenAuth?.('login');
      return;
    }
    const trackId = Number(selectedQueueTrackId);
    if (!trackId) return;
    setRoomActionBusy(true);
    setFeedback(null);
    try {
      const res = await fetch(`/api/radio/party-rooms/${roomId}/queue`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', ...authHeaders() },
        body: JSON.stringify({ trackId }),
      });
      const out = (await res.json().catch(() => ({}))) as { rooms?: PartyRoomRecord[]; error?: string };
      if (!res.ok) throw new Error(out.error || 'Failed to add track to queue');
      if (Array.isArray(out.rooms)) setRooms(out.rooms);
      setSelectedQueueTrackId('');
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Could not add track' });
    } finally {
      setRoomActionBusy(false);
    }
  };

  const handleSendMessage = async (e: React.FormEvent, roomId: number) => {
    e.preventDefault();
    const clean = chatInput.trim();
    if (!clean) return;
    setRoomActionBusy(true);
    try {
      const res = await fetch(`/api/radio/party-rooms/${roomId}/messages`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', ...authHeaders() },
        body: JSON.stringify({ body: clean }),
      });
      const out = (await res.json().catch(() => ({}))) as { rooms?: PartyRoomRecord[]; error?: string };
      if (!res.ok) throw new Error(out.error || 'Failed to post message');
      if (Array.isArray(out.rooms)) setRooms(out.rooms);
      setChatInput('');
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Message failed' });
    } finally {
      setRoomActionBusy(false);
    }
  };

  const handleToggleOfflinePin = async (track: Track) => {
    if (typeof window === 'undefined' || !('caches' in window)) {
      setFeedback({ type: 'err', text: 'Offline Cache API is not supported in this browser context.' });
      return;
    }
    const targetUrl = lowData
      ? track.low_data_audio_url || track.audio_url
      : track.audio_url || track.low_data_audio_url;

    if (!targetUrl) {
      setFeedback({ type: 'err', text: `"${track.title}" does not have an audio file attached yet.` });
      return;
    }

    setCachingTrackId(track.id);
    setFeedback(null);
    try {
      const cache = await window.caches.open(OFFLINE_AUDIO_CACHE_NAME);
      if (cachedBytesByTrack[track.id] !== undefined) {
        for (const u of [track.low_data_audio_url, track.audio_url].filter((x): x is string => Boolean(x))) {
          await cache.delete(u);
        }
        setCachedBytesByTrack((prev) => {
          const copy = { ...prev };
          delete copy[track.id];
          return copy;
        });
      } else {
        const res = await fetch(targetUrl);
        if (!res.ok) throw new Error(`Audio stream returned status ${res.status}`);
        const cloned = res.clone();
        const blob = await res.blob();
        await cache.put(targetUrl, cloned);
        setCachedBytesByTrack((prev) => ({ ...prev, [track.id]: blob.size }));
      }
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Failed caching track offline' });
    } finally {
      setCachingTrackId(null);
    }
  };

  const harmonicTracks = useMemo(() => {
    return data.tracks.map((tr) => ({
      track: tr,
      camelot: deriveCamelotKey(tr),
      bpm: Number(tr.bpm || 108),
    }));
  }, [data.tracks]);

  const anchorEntry =
    harmonicTracks.find((x) => x.track.id === harmonicAnchorId) || harmonicTracks[0] || null;

  const totalCachedBytes = Object.values(cachedBytesByTrack).reduce((sum, b) => sum + b, 0);
  const pinnedCount = Object.keys(cachedBytesByTrack).length;

  return (
    <div className="rounded-3xl bg-gradient-to-b from-slate-900/95 to-slate-950 border border-white/10 p-5 sm:p-6 text-white space-y-5 shadow-2xl">
      {/* Header & Sub-Nav */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-white/10 pb-5">
        <div>
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center justify-center h-8 w-8 rounded-xl bg-amber-400/20 text-amber-300">
              <Users className="h-4 w-4" />
            </span>
            <h2 className="text-lg font-extrabold tracking-tight">Zoin Party Rooms &amp; Harmonic Studio</h2>
          </div>
          <p className="text-xs text-white/60 mt-1">
            Persistent co-listening rooms, collaborative queue voting, Camelot harmonic mixing, and browser Cache API offline downloads.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 bg-white/5 p-1 rounded-2xl border border-white/10">
          {[
            { id: 'rooms' as const, label: 'Live Party Rooms', icon: Users },
            { id: 'harmonic' as const, label: 'Harmonic Key & BPM', icon: Disc3 },
            { id: 'offline' as const, label: 'Offline Cache', icon: Download },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`min-h-[38px] px-3.5 rounded-xl text-xs font-bold flex items-center gap-1.5 transition ${
                  active
                    ? 'bg-amber-400 text-slate-950 shadow-md shadow-amber-400/20'
                    : 'text-white/70 hover:text-white hover:bg-white/5'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {feedback && (
        <div
          className={`rounded-2xl p-3 text-xs font-semibold flex items-center gap-2 ${
            feedback.type === 'ok'
              ? 'bg-emerald-500/15 border border-emerald-400/35 text-emerald-200'
              : 'bg-rose-500/15 border border-rose-400/35 text-rose-200'
          }`}
        >
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{feedback.text}</span>
        </div>
      )}

      {/* Tab 1: Live Persistent Party Rooms */}
      {activeTab === 'rooms' && (
        <div className="space-y-4">
          {activeRoom ? (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 bg-amber-400/10 border border-amber-400/30 p-4 rounded-2xl">
                <div className="flex items-center gap-3">
                  <div className="h-10 w-10 rounded-xl bg-amber-400 text-slate-950 font-black flex items-center justify-center text-xs shrink-0">
                    LIVE
                  </div>
                  <div>
                    <h3 className="font-bold text-sm text-amber-200">{activeRoom.name}</h3>
                    <p className="text-xs text-white/70">
                      Hosted by {activeRoom.hostName} · {activeRoom.genre}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveRoomId(null)}
                  className="min-h-[36px] px-3.5 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-bold"
                >
                  All Rooms
                </button>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                <div className="lg:col-span-2 space-y-4">
                  <div className="rounded-2xl bg-white/5 border border-white/10 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="space-y-1">
                      <div className="text-xs font-bold uppercase tracking-wider text-amber-300 flex items-center gap-2">
                        <Radio className="h-4 w-4 animate-pulse text-amber-400" />
                        <span>Spinning in Room</span>
                      </div>
                      <div className="text-base font-extrabold text-white">
                        {activeRoom.currentTrack
                          ? `${activeRoom.currentTrack.artistName} — ${activeRoom.currentTrack.title}`
                          : 'Queue open — pick a track below'}
                      </div>
                      {activeRoom.currentTrack && (
                        <div className="text-xs text-white/60 font-mono-num">
                          Camelot {activeRoom.currentTrack.camelotKey} · {activeRoom.currentTrack.bpm} BPM
                        </div>
                      )}
                    </div>
                    {activeRoom.currentTrack && (
                      <button
                        type="button"
                        onClick={() => handlePlayCatalogTrack(activeRoom.currentTrack!.id)}
                        className="min-h-[40px] px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs flex items-center gap-1.5 shrink-0"
                      >
                        <Play className="h-3.5 w-3.5 fill-current" />
                        <span>Tune Player Here</span>
                      </button>
                    )}
                  </div>

                  <div className="rounded-2xl bg-white/5 border border-white/10 p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-bold uppercase tracking-wider text-white/65 flex items-center gap-1.5">
                        <ListMusic className="h-3.5 w-3.5 text-amber-300" />
                        <span>Collaborative Room Queue</span>
                      </span>
                      <div className="flex items-center gap-1.5">
                        <select
                          value={selectedQueueTrackId}
                          onChange={(e) => setSelectedQueueTrackId(e.target.value)}
                          className="min-h-[34px] max-w-[190px] rounded-xl bg-[#161224] border border-white/15 px-2.5 text-xs text-white"
                        >
                          <option value="">Add catalog track...</option>
                          {data.tracks.map((tr) => (
                            <option key={tr.id} value={String(tr.id)}>
                              {tr.title} — {tr.artist_name}
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          disabled={roomActionBusy || !selectedQueueTrackId}
                          onClick={() => void handleAddTrackToRoomQueue(activeRoom.id)}
                          className="min-h-[34px] px-3 rounded-xl bg-amber-400 text-slate-950 font-bold text-xs disabled:opacity-45 flex items-center gap-1"
                        >
                          <Plus className="h-3.5 w-3.5" />
                          <span>Queue</span>
                        </button>
                      </div>
                    </div>

                    {activeRoom.queue.length === 0 ? (
                      <div className="text-xs text-white/55 py-4 text-center">No tracks queued yet.</div>
                    ) : (
                      <div className="space-y-2">
                        {activeRoom.queue.map((q) => (
                          <div
                            key={q.id}
                            className="flex items-center justify-between gap-2 rounded-xl bg-white/[0.04] border border-white/10 p-3 hover:bg-white/[0.08]"
                          >
                            <div className="min-w-0 flex-1">
                              <div className="text-sm font-bold text-white truncate">{q.title}</div>
                              <div className="text-xs text-white/60 truncate">
                                {q.artistName} · Camelot{' '}
                                <span className="text-amber-300 font-mono-num">{q.camelotKey}</span> · {q.bpm} BPM
                              </div>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={() => handlePlayCatalogTrack(q.trackId)}
                                className="min-h-[34px] min-w-[34px] rounded-xl bg-white/10 hover:bg-white/20 text-white flex items-center justify-center"
                                aria-label={`Play ${q.title}`}
                              >
                                <Play className="h-3.5 w-3.5 fill-current" />
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleVote(activeRoom.id, q.id)}
                                className="min-h-[34px] px-3 rounded-xl bg-amber-400/20 border border-amber-400/40 text-amber-200 text-xs font-bold flex items-center gap-1.5 hover:bg-amber-400/30"
                              >
                                <ThumbsUp className="h-3.5 w-3.5" />
                                <span className="font-mono-num">{q.votes}</span>
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                {/* Persistent Room Chat */}
                <div className="rounded-2xl bg-white/5 border border-white/10 p-4 flex flex-col justify-between h-[340px]">
                  <div className="space-y-2.5 min-h-0 flex-1 flex flex-col">
                    <div className="text-xs font-bold uppercase tracking-wider text-white/60 flex items-center gap-1.5">
                      <MessageSquare className="h-3.5 w-3.5 text-amber-300" />
                      <span>Room Chat</span>
                    </div>
                    <div className="space-y-2 overflow-y-auto flex-1 pr-1">
                      {activeRoom.messages.length === 0 ? (
                        <div className="text-xs text-white/50 py-6 text-center">Be the first to drop a note in this room.</div>
                      ) : (
                        activeRoom.messages.map((msg) => (
                          <div key={msg.id} className="rounded-xl bg-white/5 p-2.5 text-xs">
                            <div className="flex items-center justify-between text-[10px] text-white/50 mb-0.5">
                              <span className="font-bold text-amber-200">{msg.authorName}</span>
                              <span className="font-mono-num">{msg.createdAt.slice(11, 16) || 'Live'}</span>
                            </div>
                            <p className="text-white/90">{msg.body}</p>
                          </div>
                        ))
                      )}
                    </div>
                  </div>

                  <form
                    onSubmit={(e) => void handleSendMessage(e, activeRoom.id)}
                    className="flex gap-2 pt-2.5 border-t border-white/10"
                  >
                    <input
                      type="text"
                      value={chatInput}
                      onChange={(e) => setChatInput(e.target.value)}
                      placeholder="Say something to the room..."
                      className="flex-1 min-h-[38px] rounded-xl bg-white/5 border border-white/15 px-3 text-xs text-white placeholder:text-white/40"
                    />
                    <button
                      type="submit"
                      disabled={roomActionBusy || !chatInput.trim()}
                      className="min-h-[38px] px-3.5 rounded-xl bg-amber-400 text-slate-950 font-bold text-xs disabled:opacity-45"
                    >
                      Send
                    </button>
                  </form>
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs text-white/65">
                  {loadingRooms ? 'Loading live rooms...' : `${rooms.length} active listening rooms`}
                </span>
                <button
                  type="button"
                  onClick={() => setShowCreateRoom((v) => !v)}
                  className="min-h-[36px] px-3.5 rounded-xl bg-amber-400/20 border border-amber-400/40 text-amber-200 text-xs font-bold flex items-center gap-1.5"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>{showCreateRoom ? 'Cancel' : 'Open New Party Room'}</span>
                </button>
              </div>

              {showCreateRoom && (
                <form
                  onSubmit={(e) => void handleCreateRoom(e)}
                  className="rounded-2xl bg-white/5 border border-amber-400/30 p-4 flex flex-col sm:flex-row gap-2.5"
                >
                  <input
                    type="text"
                    required
                    value={newRoomName}
                    onChange={(e) => setNewRoomName(e.target.value)}
                    placeholder="Room name (e.g. Friday Lusaka House)"
                    className="flex-1 min-h-[40px] rounded-xl bg-[#161224] border border-white/15 px-3 text-xs text-white"
                  />
                  <select
                    value={newRoomGenre}
                    onChange={(e) => setNewRoomGenre(e.target.value)}
                    className="min-h-[40px] rounded-xl bg-[#161224] border border-white/15 px-3 text-xs text-white"
                  >
                    {CANONICAL_MUSIC_GENRES.map((g) => (
                      <option key={g} value={g}>
                        {g}
                      </option>
                    ))}
                  </select>
                  <button
                    type="submit"
                    disabled={roomActionBusy}
                    className="min-h-[40px] px-4 rounded-xl bg-amber-400 text-slate-950 font-bold text-xs shrink-0"
                  >
                    {roomActionBusy ? 'Opening...' : 'Launch Room'}
                  </button>
                </form>
              )}

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {rooms.map((room) => (
                  <div
                    key={room.id}
                    className="rounded-2xl bg-white/5 border border-white/10 p-5 flex flex-col justify-between hover:border-amber-400/50 transition group cursor-pointer"
                    onClick={() => setActiveRoomId(room.id)}
                  >
                    <div className="space-y-3">
                      <div className="flex items-center justify-between">
                        <span className="inline-flex items-center px-2.5 py-1 rounded-lg bg-amber-400/15 text-amber-300 text-[10px] font-bold">
                          {room.genre}
                        </span>
                        <span className="flex items-center gap-1 text-xs text-white/60 font-mono-num">
                          <ListMusic className="h-3.5 w-3.5 text-amber-400" />
                          <span>{room.queue.length} queued</span>
                        </span>
                      </div>
                      <div>
                        <h3 className="font-bold text-base text-white group-hover:text-amber-300 transition">{room.name}</h3>
                        <p className="text-xs text-white/60 mt-1">Hosted by {room.hostName}</p>
                      </div>
                      <div className="rounded-xl bg-black/30 p-2.5 text-xs text-white/80 border border-white/5">
                        <span className="text-[10px] uppercase text-white/40 block mb-0.5">Spinning Now</span>
                        <span className="font-medium truncate block">
                          {room.currentTrack
                            ? `${room.currentTrack.artistName} — ${room.currentTrack.title}`
                            : 'Open deck'}
                        </span>
                      </div>
                    </div>

                    <button
                      type="button"
                      className="mt-4 w-full min-h-[40px] rounded-xl bg-amber-400/20 group-hover:bg-amber-400 border border-amber-400/40 group-hover:text-slate-950 text-amber-200 font-bold text-xs flex items-center justify-center gap-2 transition"
                    >
                      <Radio className="h-4 w-4" />
                      <span>Enter Room</span>
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Tab 2: Harmonic Key & BPM Curation */}
      {activeTab === 'harmonic' && (
        <div className="space-y-4">
          <div className="rounded-2xl bg-amber-400/10 border border-amber-400/20 p-4 text-xs text-amber-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <Sparkles className="h-5 w-5 text-amber-300 shrink-0 mt-0.5" />
              <div>
                <span className="font-bold block mb-0.5">Camelot Harmonic Wheel &amp; Real BPM Matching</span>
                <span>
                  Adjacent Camelot keys (e.g. 8B ↔ 8A or 9B) transition cleanly. Click any track to anchor harmonic matches or play directly.
                </span>
              </div>
            </div>
            {anchorEntry && (
              <span className="px-3 py-1.5 rounded-xl bg-black/40 border border-amber-400/40 text-amber-200 font-mono-num font-bold shrink-0">
                Anchor: {anchorEntry.camelot} · {anchorEntry.bpm} BPM
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 max-h-[380px] overflow-y-auto pr-1">
            {harmonicTracks.map(({ track, camelot, bpm }) => {
              const isAnchor = anchorEntry?.track.id === track.id;
              const harmonicMatch = anchorEntry ? isCamelotCompatible(anchorEntry.camelot, camelot) : false;
              return (
                <div
                  key={track.id}
                  onClick={() => setHarmonicAnchorId(track.id)}
                  className={`rounded-2xl border p-3.5 flex items-center justify-between gap-3 cursor-pointer transition ${
                    isAnchor
                      ? 'bg-amber-400/15 border-amber-400/50'
                      : harmonicMatch
                      ? 'bg-emerald-500/10 border-emerald-400/35'
                      : 'bg-white/5 border-white/10 hover:bg-white/10'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="font-bold text-sm text-white truncate">{track.title}</div>
                    <div className="text-xs text-white/60 truncate">
                      {track.artist_name} · {track.genre || 'Zed Afro-Pop'}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className="px-2 py-1 rounded-lg bg-emerald-500/20 border border-emerald-400/30 text-emerald-300 text-xs font-mono-num font-bold">
                      {camelot}
                    </span>
                    <span className="px-2 py-1 rounded-lg bg-amber-400/20 border border-amber-400/30 text-amber-300 text-xs font-mono-num font-bold">
                      {bpm} BPM
                    </span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onSelectTrack(track);
                      }}
                      className="h-8 w-8 rounded-lg bg-white/15 hover:bg-white/25 text-white flex items-center justify-center"
                      aria-label={`Play ${track.title}`}
                    >
                      <Play className="h-3.5 w-3.5 fill-current" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Tab 3: Real Browser Cache API Offline Storage */}
      {activeTab === 'offline' && (
        <div className="space-y-4">
          <div className="rounded-2xl bg-white/5 border border-white/10 p-4 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div
                className={`h-10 w-10 rounded-xl flex items-center justify-center ${
                  lowData ? 'bg-amber-400/20 text-amber-300' : 'bg-emerald-500/20 text-emerald-300'
                }`}
              >
                {lowData ? <WifiOff className="h-5 w-5" /> : <Wifi className="h-5 w-5" />}
              </div>
              <div>
                <div className="font-bold text-sm">
                  Browser Audio Cache ({pinnedCount} {pinnedCount === 1 ? 'track' : 'tracks'})
                </div>
                <p className="text-xs text-white/60">
                  Stores {lowData ? '20k low-data' : '64k standard'} audio streams directly in browser cache storage.
                </p>
              </div>
            </div>
            <span className="text-xs font-mono-num text-amber-300 font-bold shrink-0">
              {(totalCachedBytes / (1024 * 1024)).toFixed(2)} MB Cached
            </span>
          </div>

          <div className="space-y-2 max-h-[380px] overflow-y-auto pr-1">
            {data.tracks.slice(0, 12).map((track) => {
              const cachedBytes = cachedBytesByTrack[track.id];
              const isCached = cachedBytes !== undefined;
              const isBusy = cachingTrackId === track.id;
              const estBytes = lowData
                ? track.low_data_size_bytes || track.audio_size_bytes
                : track.audio_size_bytes || track.low_data_size_bytes;
              const sizeLabel = cachedBytes
                ? `${Math.round(cachedBytes / 1024)} KB cached`
                : estBytes
                ? `~${Math.round(estBytes / 1024)} KB (${lowData ? '20k' : '64k'})`
                : track.audio_url || track.low_data_audio_url
                ? 'Stream ready'
                : 'No audio attached';

              return (
                <div
                  key={track.id}
                  className="rounded-xl bg-white/[0.04] border border-white/10 p-3.5 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="font-bold text-sm text-white truncate">{track.title}</div>
                    <div className="text-xs text-white/60 truncate">
                      {track.artist_name} · {sizeLabel}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {isCached && (
                      <button
                        type="button"
                        onClick={() => onSelectTrack(track)}
                        className="min-h-[36px] min-w-[36px] rounded-xl bg-white/10 hover:bg-white/20 text-white flex items-center justify-center"
                        aria-label={`Play ${track.title}`}
                      >
                        <Play className="h-3.5 w-3.5 fill-current" />
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={isBusy || (!track.audio_url && !track.low_data_audio_url)}
                      onClick={() => void handleToggleOfflinePin(track)}
                      className={`min-h-[36px] px-3.5 rounded-xl text-xs font-bold flex items-center gap-1.5 transition disabled:opacity-45 ${
                        isCached
                          ? 'bg-emerald-500/20 border border-emerald-400/40 text-emerald-200 hover:bg-rose-500/20 hover:border-rose-400/40 hover:text-rose-200'
                          : 'bg-white/10 border border-white/15 text-white/85 hover:bg-white/20'
                      }`}
                    >
                      {isBusy ? (
                        <span>Caching...</span>
                      ) : isCached ? (
                        <>
                          <Check className="h-3.5 w-3.5" />
                          <span>Cached</span>
                          <Trash2 className="h-3 w-3 ml-0.5 opacity-70" />
                        </>
                      ) : (
                        <>
                          <Download className="h-3.5 w-3.5" />
                          <span>Cache Offline</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
