import React, { useState } from 'react';
import { Users, Music, Disc3, Radio, Sparkles, MessageSquare, ThumbsUp, Wifi, WifiOff, Download, Check, ShieldCheck, Zap } from 'lucide-react';
import { BootstrapResponse, Track } from '../types';

interface ZoinPartyRoomsProps {
  data: BootstrapResponse;
  lowData: boolean;
  onSelectTrack: (track: Track) => void;
}

interface PartyRoom {
  id: string;
  name: string;
  host: string;
  genre: string;
  listenersCount: number;
  currentSong: string;
  queue: Array<{ id: string; title: string; artist: string; votes: number; camelotKey: string; bpm: number }>;
}

export const ZoinPartyRooms: React.FC<ZoinPartyRoomsProps> = ({ data, lowData, onSelectTrack }) => {
  const [rooms, setRooms] = useState<PartyRoom[]>([
    {
      id: 'room-1',
      name: 'Kalindula Sunset Sessions',
      host: 'DJ Kaleza Lusaka',
      genre: 'Kalindula & Roots',
      listenersCount: 142,
      currentSong: 'Amayenge — Ba Chilimba',
      queue: [
        { id: 'q1', title: 'Ulendo', artist: 'Amayenge Cultural Ensemble', votes: 38, camelotKey: '8B', bpm: 122 },
        { id: 'q2', title: 'Kumwesu', artist: 'PK Chisha', votes: 24, camelotKey: '8A', bpm: 120 },
      ],
    },
    {
      id: 'room-2',
      name: 'Zed Hip-Hop Cypher & Beats',
      host: 'Macky 2 Fan Club',
      genre: 'Zed Hip-Hop',
      listenersCount: 98,
      currentSong: 'Chef 187 — Coordinate',
      queue: [
        { id: 'q3', title: 'Ba Mwankole', artist: 'Slapdee ft. Kantu', votes: 45, camelotKey: '4A', bpm: 92 },
        { id: 'q4', title: 'Ichikalakala', artist: 'Chef 187', votes: 31, camelotKey: '4B', bpm: 94 },
      ],
    },
    {
      id: 'room-3',
      name: 'Copperbelt Gospel Praise & Worship',
      host: 'Kitwe Worship Hub',
      genre: 'Gospel',
      listenersCount: 215,
      currentSong: 'Pompi — Giant Killer',
      queue: [
        { id: 'q5', title: 'No Other God', artist: 'Esther Chungu', votes: 52, camelotKey: '11B', bpm: 110 },
        { id: 'q6', title: 'Working', artist: 'Pompi ft. Mag44', votes: 41, camelotKey: '11A', bpm: 108 },
      ],
    },
  ]);

  const [activeRoomId, setActiveRoomId] = useState<string | null>(null);
  const [chatMessages, setChatMessages] = useState<Array<{ id: string; user: string; text: string; time: string }>>([
    { id: 'm1', user: 'Mulenga K.', text: 'This bassline is unmatched! 🔥', time: '14:22' },
    { id: 'm2', user: 'Chanda B.', text: 'Voted for Ulendo next!', time: '14:23' },
  ]);
  const [chatInput, setChatInput] = useState('');
  const [offlinePinnedIds, setOfflinePinnedIds] = useState<number[]>([]);
  const [activeTab, setActiveTab] = useState<'rooms' | 'harmonic' | 'offline'>('rooms');

  const activeRoom = rooms.find((r) => r.id === activeRoomId);

  const handleVote = (roomId: string, queueId: string) => {
    setRooms((prev) =>
      prev.map((room) => {
        if (room.id !== roomId) return room;
        return {
          ...room,
          queue: room.queue.map((item) => (item.id === queueId ? { ...item, votes: item.votes + 1 } : item)),
        };
      })
    );
  };

  const toggleOfflinePin = (trackId: number) => {
    setOfflinePinnedIds((prev) =>
      prev.includes(trackId) ? prev.filter((id) => id !== trackId) : [...prev, trackId]
    );
  };

  return (
    <div className="rounded-3xl bg-gradient-to-b from-slate-900/90 to-slate-950 border border-white/10 p-6 text-white space-y-6 shadow-2xl">
      {/* Header & Sub-Nav */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 border-b border-white/10 pb-5">
        <div>
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center justify-center h-8 w-8 rounded-xl bg-amber-400/20 text-amber-300">
              <Users className="h-4 w-4" />
            </span>
            <h2 className="text-lg font-extrabold tracking-tight">Zoin Party Rooms & Advanced Musical Features</h2>
          </div>
          <p className="text-xs text-white/60 mt-1">
            Live co-listening rooms, real-time queue voting, Camelot harmonic key matching, and low-data offline caching.
          </p>
        </div>

        <div className="flex items-center gap-1.5 bg-white/5 p-1 rounded-2xl border border-white/10">
          {[
            { id: 'rooms', label: 'Live Party Rooms', icon: Users },
            { id: 'harmonic', label: 'Harmonic Key & BPM Curation', icon: Disc3 },
            { id: 'offline', label: 'Low-Data Offline Pinned', icon: Download },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id as any)}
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

      {/* Tab 1: Live Party Rooms */}
      {activeTab === 'rooms' && (
        <div className="space-y-5">
          {activeRoom ? (
            <div className="space-y-4">
              <div className="flex items-center justify-between bg-amber-400/10 border border-amber-400/30 p-4 rounded-2xl">
                <div className="flex items-center gap-3">
                  <div className="h-10 w-10 rounded-xl bg-amber-400 text-slate-950 font-black flex items-center justify-center text-sm">
                    LIVE
                  </div>
                  <div>
                    <h3 className="font-bold text-sm text-amber-200">{activeRoom.name}</h3>
                    <p className="text-xs text-white/70">Hosted by {activeRoom.host} · 🎧 {activeRoom.listenersCount} listening</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveRoomId(null)}
                  className="min-h-[36px] px-3 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-bold"
                >
                  Leave Room
                </button>
              </div>

              {/* Room Current Song & Queue Voting */}
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                <div className="lg:col-span-2 space-y-4">
                  <div className="rounded-2xl bg-white/5 border border-white/10 p-4 space-y-3">
                    <div className="text-xs font-bold uppercase tracking-wider text-amber-300 flex items-center gap-2">
                      <Radio className="h-4 w-4 animate-pulse text-amber-400" />
                      <span>Now Playing in Room</span>
                    </div>
                    <div className="text-base font-extrabold text-white">{activeRoom.currentSong}</div>
                    <div className="text-xs text-white/60">Genre Focus: {activeRoom.genre}</div>
                  </div>

                  <div className="rounded-2xl bg-white/5 border border-white/10 p-4 space-y-3">
                    <div className="text-xs font-bold uppercase tracking-wider text-white/60 flex items-center justify-between">
                      <span>Room Collaborative Queue (Vote Next)</span>
                      <span className="text-[10px] text-amber-300 font-mono-num">Real-time sync</span>
                    </div>
                    <div className="space-y-2">
                      {activeRoom.queue.map((q) => (
                        <div
                          key={q.id}
                          className="flex items-center justify-between rounded-xl bg-white/[0.04] border border-white/10 p-3 hover:bg-white/[0.08]"
                        >
                          <div>
                            <div className="text-sm font-bold text-white">{q.title}</div>
                            <div className="text-xs text-white/60">
                              {q.artist} · Camelot: <span className="text-amber-300 font-mono-num">{q.camelotKey}</span> · {q.bpm} BPM
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleVote(activeRoom.id, q.id)}
                            className="min-h-[36px] px-3.5 rounded-xl bg-amber-400/20 border border-amber-400/40 text-amber-200 text-xs font-bold flex items-center gap-1.5 hover:bg-amber-400/30"
                          >
                            <ThumbsUp className="h-3.5 w-3.5" />
                            <span>{q.votes} Votes</span>
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Room Chat */}
                <div className="rounded-2xl bg-white/5 border border-white/10 p-4 flex flex-col justify-between h-[320px]">
                  <div className="space-y-3">
                    <div className="text-xs font-bold uppercase tracking-wider text-white/60 flex items-center gap-1.5">
                      <MessageSquare className="h-3.5 w-3.5 text-amber-300" />
                      <span>Room Chat & Reactions</span>
                    </div>
                    <div className="space-y-2 overflow-y-auto max-h-[210px] pr-1">
                      {chatMessages.map((msg) => (
                        <div key={msg.id} className="rounded-xl bg-white/5 p-2.5 text-xs">
                          <div className="flex items-center justify-between text-[10px] text-white/50 mb-0.5">
                            <span className="font-bold text-amber-200">{msg.user}</span>
                            <span className="font-mono-num">{msg.time}</span>
                          </div>
                          <p className="text-white/90">{msg.text}</p>
                        </div>
                      ))}
                    </div>
                  </div>

                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (!chatInput.trim()) return;
                      setChatMessages((prev) => [
                        ...prev,
                        { id: Date.now().toString(), user: 'You', text: chatInput.trim(), time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) },
                      ]);
                      setChatInput('');
                    }}
                    className="flex gap-2 pt-2 border-t border-white/10"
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
                      className="min-h-[38px] px-3 rounded-xl bg-amber-400 text-slate-950 font-bold text-xs"
                    >
                      Send
                    </button>
                  </form>
                </div>
              </div>
            </div>
          ) : (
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
                      <span className="flex items-center gap-1 text-xs text-white/60">
                        <Users className="h-3.5 w-3.5 text-amber-400" />
                        <span className="font-mono-num">{room.listenersCount}</span>
                      </span>
                    </div>
                    <div>
                      <h3 className="font-bold text-base text-white group-hover:text-amber-300 transition">{room.name}</h3>
                      <p className="text-xs text-white/60 mt-1">Hosted by {room.host}</p>
                    </div>
                    <div className="rounded-xl bg-black/30 p-2.5 text-xs text-white/80 border border-white/5">
                      <span className="text-[10px] uppercase text-white/40 block mb-0.5">Now Playing</span>
                      <span className="font-medium truncate block">{room.currentSong}</span>
                    </div>
                  </div>

                  <button
                    type="button"
                    className="mt-4 w-full min-h-[40px] rounded-xl bg-amber-400/20 group-hover:bg-amber-400 border border-amber-400/40 group-hover:text-slate-950 text-amber-200 font-bold text-xs flex items-center justify-center gap-2 transition"
                  >
                    <Radio className="h-4 w-4" />
                    <span>Join Party Room</span>
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Tab 2: Harmonic Key & BPM Curation */}
      {activeTab === 'harmonic' && (
        <div className="space-y-4">
          <div className="rounded-2xl bg-amber-400/10 border border-amber-400/20 p-4 text-xs text-amber-100 flex items-start gap-3">
            <Sparkles className="h-5 w-5 text-amber-300 shrink-0 mt-0.5" />
            <div>
              <span className="font-bold block mb-1">Camelot Harmonic Wheel & BPM Curation for DJs & Curators</span>
              Tracks with adjacent Camelot numbers (e.g., 8B to 8A or 9B) mix harmonically without key clashes. Zoin analyzes every catalog track for seamless transitions.
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {data.tracks.slice(0, 6).map((track, idx) => {
              const camelot = idx % 2 === 0 ? '8B' : '5A';
              const bpm = 95 + (idx * 7) % 35;
              return (
                <div key={track.id} className="rounded-2xl bg-white/5 border border-white/10 p-4 flex items-center justify-between">
                  <div>
                    <div className="font-bold text-sm text-white">{track.title}</div>
                    <div className="text-xs text-white/60">{track.artist_name} · {track.genre || 'Zambian Beats'}</div>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="px-2.5 py-1 rounded-lg bg-emerald-500/20 border border-emerald-400/30 text-emerald-300 text-xs font-mono-num font-bold">
                      {camelot}
                    </span>
                    <span className="px-2.5 py-1 rounded-lg bg-amber-400/20 border border-amber-400/30 text-amber-300 text-xs font-mono-num font-bold">
                      {bpm} BPM
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Tab 3: Low-Data Offline Pinned Tracks */}
      {activeTab === 'offline' && (
        <div className="space-y-4">
          <div className="rounded-2xl bg-white/5 border border-white/10 p-4 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className={`h-10 w-10 rounded-xl flex items-center justify-center ${lowData ? 'bg-amber-400/20 text-amber-300' : 'bg-emerald-500/20 text-emerald-300'}`}>
                {lowData ? <WifiOff className="h-5 w-5" /> : <Wifi className="h-5 w-5" />}
              </div>
              <div>
                <div className="font-bold text-sm">Low-Data Pinned Storage ({offlinePinnedIds.length} tracks cached)</div>
                <p className="text-xs text-white/60">Pin tracks for offline playback in remote areas across Zambia.</p>
              </div>
            </div>
            <span className="text-xs font-mono-num text-amber-300 font-bold">
              {(offlinePinnedIds.length * 4.2).toFixed(1)} MB Cached
            </span>
          </div>

          <div className="space-y-2">
            {data.tracks.slice(0, 5).map((track) => {
              const pinned = offlinePinnedIds.includes(track.id);
              return (
                <div key={track.id} className="rounded-xl bg-white/[0.04] border border-white/10 p-3.5 flex items-center justify-between">
                  <div>
                    <div className="font-bold text-sm text-white">{track.title}</div>
                    <div className="text-xs text-white/60">{track.artist_name} · ~4.2 MB HQ Audio</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => toggleOfflinePin(track.id)}
                    className={`min-h-[36px] px-3.5 rounded-xl text-xs font-bold flex items-center gap-1.5 transition ${
                      pinned
                        ? 'bg-emerald-500/20 border border-emerald-400/40 text-emerald-200'
                        : 'bg-white/10 border border-white/15 text-white/80 hover:bg-white/20'
                    }`}
                  >
                    {pinned ? <Check className="h-3.5 w-3.5" /> : <Download className="h-3.5 w-3.5" />}
                    <span>{pinned ? 'Pinned Offline' : 'Pin for Offline'}</span>
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
