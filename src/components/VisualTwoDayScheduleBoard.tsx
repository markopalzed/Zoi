import React, { useMemo, useState } from 'react';
import {
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Disc3,
  Edit3,
  Megaphone,
  Mic,
  Music,
  RefreshCw,
  RotateCcw,
  Search,
  Sparkles,
  Users,
  Wand2,
} from 'lucide-react';

export interface ScheduledMusicTrackItem {
  id: number;
  title: string;
  artistName: string;
  genre: string;
  bpm: number;
  durationSec: number;
  coverImageUrl: string | null;
  audioUrl: string | null;
}

export interface TwoDayTopicSegment {
  window: string;
  title: string;
  durationMinutes: number;
  talkingPoints: string[];
  presenterCue: string;
}

export interface TwoDayScheduleSlot {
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
  musicTracks: ScheduledMusicTrackItem[];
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
  topicSegments: TwoDayTopicSegment[];
  trendSourceNote: string | null;
  adminStatus: 'pending_review' | 'approved' | 'needs_edit';
  adminNote: string | null;
  updatedAt: string;
}

export interface TwoDaySchedulePayload {
  day1Date: string;
  day2Date: string;
  slots: TwoDayScheduleSlot[];
  summary: {
    totalSlots: number;
    approvedCount: number;
    pendingCount: number;
    day1Count: number;
    day2Count: number;
  };
}

export interface MusicPoolCatalogItem {
  id: number;
  title: string;
  artist_name: string;
  artist_city?: string;
  genre: string;
  bpm: number;
  duration_sec: number;
  plays_count?: number;
  cover_image_url: string | null;
  audio_url: string | null;
}

export interface PresenterRosterItem {
  name: string;
  voice: string;
  tagline: string;
}

interface VisualTwoDayScheduleBoardProps {
  token: string | null;
  schedule?: TwoDaySchedulePayload;
  presenters: PresenterRosterItem[];
  musicPoolTracks: MusicPoolCatalogItem[];
  onRefresh: () => Promise<void> | void;
  onRefreshGlobal: () => void;
}

const PRESENTER_GRADIENTS: Record<string, string> = {
  'DJ Mwape': 'from-amber-400 to-orange-500 text-slate-950',
  'Chipo Bwalya': 'from-fuchsia-400 to-pink-500 text-slate-950',
  'Bungu Mutale': 'from-indigo-400 to-violet-600 text-white',
  'Tasha Phiri': 'from-emerald-400 to-teal-500 text-slate-950',
  'Musonda Tembo': 'from-sky-400 to-cyan-500 text-slate-950',
};

const REDO_SUGGESTIONS = [
  'Use a fresher trending Zambia online story',
  'Pick newer Music Pool songs with higher energy',
  'Focus on Copperbelt & youth culture',
  'Pair different presenters for this show',
];

function getInitials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('');
}

function isMusicShowSlot(slot: TwoDayScheduleSlot): boolean {
  return (
    slot.channelSlug === 'zoin-music' ||
    slot.channelCategory.toLowerCase().includes('music')
  );
}

export const VisualTwoDayScheduleBoard: React.FC<VisualTwoDayScheduleBoardProps> = ({
  token,
  schedule,
  presenters,
  musicPoolTracks,
  onRefresh,
  onRefreshGlobal,
}) => {
  const [viewMode, setViewMode] = useState<'both' | 'day1' | 'day2'>('both');
  const [statusFilter, setStatusFilter] = useState<'all' | 'pending' | 'approved'>('all');
  const [focusArea, setFocusArea] = useState('all');
  const [busyGenerate, setBusyGenerate] = useState(false);
  const [busyDayRedo, setBusyDayRedo] = useState<1 | 2 | null>(null);
  const [busySlotId, setBusySlotId] = useState<number | null>(null);

  const [expandedSegmentsSlotId, setExpandedSegmentsSlotId] = useState<number | null>(null);
  const [redoSlotId, setRedoSlotId] = useState<number | null>(null);
  const [redoFeedback, setRedoFeedback] = useState('');
  const [dayRedoTarget, setDayRedoTarget] = useState<1 | 2 | null>(null);
  const [dayRedoFeedback, setDayRedoFeedback] = useState('');

  const [editingSlotId, setEditingSlotId] = useState<number | null>(null);
  const [draftPresenter, setDraftPresenter] = useState('');
  const [draftCohost, setDraftCohost] = useState('');
  const [draftTrackIds, setDraftTrackIds] = useState<number[]>([]);
  const [draftAdminNote, setDraftAdminNote] = useState('');
  const [trackSearch, setTrackSearch] = useState('');

  const [statusBanner, setStatusBanner] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const authHeaders = (extra?: Record<string, string>): Record<string, string> => {
    const h: Record<string, string> = { ...(extra || {}) };
    if (token && token !== '__cookie__') {
      h.Authorization = `Bearer ${token}`;
    }
    return h;
  };

  const slots = schedule?.slots || [];
  const summary = schedule?.summary || {
    totalSlots: 0,
    approvedCount: 0,
    pendingCount: 0,
    day1Count: 0,
    day2Count: 0,
  };

  const filteredSlots = useMemo(() => {
    if (statusFilter === 'approved') return slots.filter((s) => s.adminStatus === 'approved');
    if (statusFilter === 'pending') return slots.filter((s) => s.adminStatus !== 'approved');
    return slots;
  }, [slots, statusFilter]);

  const day1Slots = useMemo(() => filteredSlots.filter((s) => s.dayNumber === 1), [filteredSlots]);
  const day2Slots = useMemo(() => filteredSlots.filter((s) => s.dayNumber === 2), [filteredSlots]);

  const approvalPct = summary.totalSlots > 0 ? Math.round((summary.approvedCount / summary.totalSlots) * 100) : 0;

  const filteredPoolTracks = useMemo(() => {
    const q = trackSearch.trim().toLowerCase();
    if (!q) return musicPoolTracks.slice(0, 30);
    return musicPoolTracks
      .filter(
        (t) =>
          t.title.toLowerCase().includes(q) ||
          t.artist_name.toLowerCase().includes(q) ||
          t.genre.toLowerCase().includes(q)
      )
      .slice(0, 30);
  }, [musicPoolTracks, trackSearch]);

  const handleGenerateTwoDay = async (dayNumber?: 1 | 2, adminFeedback?: string) => {
    if (!token) return;
    if (dayNumber) {
      setBusyDayRedo(dayNumber);
    } else {
      setBusyGenerate(true);
    }
    setStatusBanner(null);
    try {
      const res = await fetch('/api/admin/ai-manager/schedule-2day/generate', {
        method: 'POST',
        credentials: 'include',
        headers: authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          focusArea,
          slotsPerDay: 5,
          ...(dayNumber ? { dayNumber } : {}),
          ...(adminFeedback?.trim() ? { adminFeedback: adminFeedback.trim() } : {}),
        }),
      });
      const out = (await res.json().catch(() => ({}))) as { error?: string; summary?: { totalSlots?: number } };
      if (!res.ok) throw new Error(out.error || 'Could not build 2-day show schedule');
      setStatusBanner({
        type: 'ok',
        text: dayNumber
          ? `AI researched live Zambian data and rebuilt Day ${dayNumber} shows for your approval.`
          : `AI researched online Zambian trends and built ${out.summary?.totalSlots || 10} shows across Day 1 & Day 2 with Music Pool songs and 30m channel talks.`,
      });
      setDayRedoTarget(null);
      setDayRedoFeedback('');
      await onRefresh();
      onRefreshGlobal();
    } catch (e) {
      setStatusBanner({
        type: 'err',
        text: e instanceof Error ? e.message : 'Failed building 2-day schedule',
      });
    } finally {
      setBusyGenerate(false);
      setBusyDayRedo(null);
    }
  };

  const handleRedoSingleSlot = async (slot: TwoDayScheduleSlot) => {
    if (!token) return;
    setBusySlotId(slot.id);
    setStatusBanner(null);
    try {
      const res = await fetch(`/api/admin/ai-manager/schedule-2day/${slot.id}/redo`, {
        method: 'POST',
        credentials: 'include',
        headers: authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          adminFeedback: redoFeedback.trim() || undefined,
        }),
      });
      const out = (await res.json().catch(() => ({}))) as {
        error?: string;
        slot?: TwoDayScheduleSlot;
      };
      if (!res.ok) throw new Error(out.error || 'AI could not regenerate this show');
      setStatusBanner({
        type: 'ok',
        text: `AI researched fresh online data and rebuilt "${out.slot?.showTitle || slot.showTitle}" for your approval.`,
      });
      setRedoSlotId(null);
      setRedoFeedback('');
      await onRefresh();
      onRefreshGlobal();
    } catch (e) {
      setStatusBanner({
        type: 'err',
        text: e instanceof Error ? e.message : 'Failed regenerating show',
      });
    } finally {
      setBusySlotId(null);
    }
  };

  const handleApproveAll = async (dayNumber?: 1 | 2) => {
    if (!token) return;
    setBusyGenerate(true);
    setStatusBanner(null);
    try {
      const res = await fetch('/api/admin/ai-manager/schedule-2day/approve-all', {
        method: 'POST',
        credentials: 'include',
        headers: authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify(dayNumber ? { dayNumber } : {}),
      });
      const out = (await res.json().catch(() => ({}))) as { approvedCount?: number; error?: string };
      if (!res.ok) throw new Error(out.error || 'Could not approve schedule');
      setStatusBanner({
        type: 'ok',
        text: `Approved ${out.approvedCount || 0} show(s)${dayNumber ? ` for Day ${dayNumber}` : ' across both days'}.`,
      });
      await onRefresh();
      onRefreshGlobal();
    } catch (e) {
      setStatusBanner({ type: 'err', text: e instanceof Error ? e.message : 'Approval error' });
    } finally {
      setBusyGenerate(false);
    }
  };

  const patchSlot = async (
    slotId: number,
    payload: {
      adminStatus?: 'pending_review' | 'approved' | 'needs_edit';
      adminNote?: string | null;
      presenterName?: string;
      cohostName?: string | null;
      musicTrackIds?: number[];
    },
    successMsg: string
  ) => {
    if (!token) return;
    setBusySlotId(slotId);
    setStatusBanner(null);
    try {
      const res = await fetch(`/api/admin/ai-manager/schedule-2day/${slotId}`, {
        method: 'PATCH',
        credentials: 'include',
        headers: authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify(payload),
      });
      const out = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(out.error || 'Update failed');
      setStatusBanner({ type: 'ok', text: successMsg });
      setEditingSlotId(null);
      await onRefresh();
      onRefreshGlobal();
    } catch (e) {
      setStatusBanner({ type: 'err', text: e instanceof Error ? e.message : 'Failed to update show' });
    } finally {
      setBusySlotId(null);
    }
  };

  const openEditor = (slot: TwoDayScheduleSlot) => {
    setRedoSlotId(null);
    if (editingSlotId === slot.id) {
      setEditingSlotId(null);
      return;
    }
    setEditingSlotId(slot.id);
    setDraftPresenter(slot.presenterName);
    setDraftCohost(slot.cohostName || '');
    setDraftTrackIds([...slot.musicTrackIds]);
    setDraftAdminNote(slot.adminNote || '');
    setTrackSearch('');
  };

  const openRedoPanel = (slot: TwoDayScheduleSlot) => {
    setEditingSlotId(null);
    if (redoSlotId === slot.id) {
      setRedoSlotId(null);
      return;
    }
    setRedoSlotId(slot.id);
    setRedoFeedback('');
  };

  const toggleDraftTrack = (trackId: number) => {
    setDraftTrackIds((prev) => {
      if (prev.includes(trackId)) return prev.filter((id) => id !== trackId);
      if (prev.length >= 6) return [...prev.slice(1), trackId];
      return [...prev, trackId];
    });
  };

  const renderSlotCard = (slot: TwoDayScheduleSlot) => {
    const isEditing = editingSlotId === slot.id;
    const isRedoing = redoSlotId === slot.id;
    const isBusy = busySlotId === slot.id;
    const isSegmentsOpen = expandedSegmentsSlotId === slot.id;
    const isMusicShow = isMusicShowSlot(slot);
    const avatarClass = PRESENTER_GRADIENTS[slot.presenterName] || 'from-amber-400 to-orange-500 text-slate-950';

    return (
      <article
        key={slot.id}
        className={`rounded-2xl bg-[#12121A] border transition-colors overflow-hidden ${
          slot.adminStatus === 'approved' ? 'border-emerald-400/35' : 'border-white/10 hover:border-white/20'
        }`}
      >
        <div className="p-4 sm:p-5 flex items-start gap-3.5 border-b border-white/10">
          <div className="relative h-14 w-14 rounded-xl overflow-hidden border border-white/15 shrink-0 bg-[#0B0B10] flex items-center justify-center">
            {slot.channelCoverUrl ? (
              <img
                src={slot.channelCoverUrl}
                alt={slot.channelName}
                referrerPolicy="no-referrer"
                className="h-full w-full object-cover"
              />
            ) : (
              <Sparkles className="h-5 w-5 text-amber-300" />
            )}
          </div>

          <div className="min-w-0 flex-1 space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex flex-wrap items-center gap-1.5 text-[#B9AECB]">
                <span className="font-semibold uppercase tracking-wider text-[11px] text-amber-300">
                  {isMusicShow ? 'Music Show · Pool Rotation' : '30m Talk Show · Researched Online'}
                </span>
                <span aria-hidden="true">·</span>
                <span className="font-mono-num text-white/85">{slot.timeWindow}</span>
                <span aria-hidden="true">·</span>
                <span className="text-white/80 font-medium">{slot.channelName}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono-num text-white/60">{slot.durationMinutes}m</span>
              </div>

              <div className="flex items-center gap-1.5 font-semibold text-xs shrink-0">
                {slot.adminStatus === 'approved' ? (
                  <>
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                    <span className="text-emerald-300">Approved</span>
                  </>
                ) : slot.adminStatus === 'needs_edit' ? (
                  <>
                    <RotateCcw className="h-3.5 w-3.5 text-rose-300" />
                    <span className="text-rose-300">Redo Requested</span>
                  </>
                ) : (
                  <>
                    <Clock className="h-3.5 w-3.5 text-amber-300" />
                    <span className="text-amber-200">Pending Approval</span>
                  </>
                )}
              </div>
            </div>

            <h4 className="font-display text-base font-bold text-white leading-snug">{slot.showTitle}</h4>
            <p className="text-xs text-[#B9AECB] leading-relaxed line-clamp-2">{slot.topicSummary}</p>
          </div>
        </div>

        <div className="p-4 sm:p-5 space-y-4">
          {/* Presenters Row */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div
                className={`h-9 w-9 rounded-lg bg-gradient-to-br ${avatarClass} flex items-center justify-center font-display text-xs font-black shrink-0`}
              >
                {getInitials(slot.presenterName)}
              </div>
              <div className="min-w-0">
                <div className="text-[11px] text-white/55 flex items-center gap-1.5">
                  <Mic className="h-3 w-3 text-emerald-400" />
                  <span>{slot.interactionMode === 'ai_live_interview' ? 'Live Interview Host' : 'Dual Hosts'}</span>
                </div>
                <div className="text-xs font-semibold text-white truncate">
                  {slot.presenterName}
                  {slot.cohostName ? ` & ${slot.cohostName}` : ''}
                </div>
              </div>
            </div>

            {slot.musicGenreFocus && (
              <div className="text-xs text-white/65">
                Sound focus: <span className="text-amber-200 font-semibold">{slot.musicGenreFocus}</span>
              </div>
            )}
          </div>

          {/* Music Pool Rotation */}
          <div className="space-y-2 border-t border-white/10 pt-3.5">
            <div className="flex items-center justify-between gap-2 text-xs">
              <div className="font-semibold text-white/85 flex items-center gap-1.5">
                <Music className="h-3.5 w-3.5 text-amber-300" />
                <span>Music Pool Selection ({slot.musicTracks.length} Songs)</span>
              </div>
              {slot.musicRationale && (
                <span className="text-[11px] text-emerald-300/90 hidden sm:inline truncate max-w-xs">
                  {slot.musicRationale}
                </span>
              )}
            </div>

            {slot.musicTracks.length === 0 ? (
              <div className="rounded-xl bg-[#0B0B10] border border-dashed border-white/15 p-3 text-xs text-white/55">
                No tracks attached yet — click <strong>Tell AI to Redo</strong> or <strong>Adjust Host &amp; Music</strong> to pull tracks from the Music Pool.
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {slot.musicTracks.map((tr) => (
                  <div
                    key={tr.id}
                    className="rounded-xl bg-[#0B0B10] border border-white/10 p-2.5 flex items-center gap-2.5 min-w-0"
                  >
                    <div className="h-10 w-10 rounded-lg overflow-hidden bg-white/5 border border-white/10 shrink-0 flex items-center justify-center">
                      {tr.coverImageUrl ? (
                        <img
                          src={tr.coverImageUrl}
                          alt={tr.title}
                          referrerPolicy="no-referrer"
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <Disc3 className="h-4 w-4 text-amber-300" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-semibold text-white truncate">{tr.title}</div>
                      <div className="text-[11px] text-[#B9AECB] truncate">
                        {tr.artistName} · {tr.genre} · <span className="font-mono-num">{tr.bpm} BPM</span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Adverts & 30m Rundown Toggle */}
          {(slot.adverts.length > 0 || slot.topicSegments.length > 0) && (
            <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-white/10 text-xs">
              {slot.adverts.length > 0 ? (
                <div className="flex flex-wrap items-center gap-2.5 text-white/75">
                  <span className="text-[11px] font-semibold text-orange-300 flex items-center gap-1">
                    <Megaphone className="h-3.5 w-3.5" /> Adverts:
                  </span>
                  {slot.adverts.map((ad) => (
                    <div key={ad.id} className="flex items-center gap-1.5">
                      <img
                        src={ad.imageUrl}
                        alt={ad.title}
                        referrerPolicy="no-referrer"
                        className="h-5 w-5 rounded object-cover border border-white/15"
                      />
                      <span className="text-[11px] text-white/85">{ad.brandName}</span>
                    </div>
                  ))}
                </div>
              ) : (
                <span />
              )}

              {slot.topicSegments.length > 0 && (
                <button
                  type="button"
                  onClick={() => setExpandedSegmentsSlotId(isSegmentsOpen ? null : slot.id)}
                  className="text-xs font-semibold text-amber-300 hover:text-amber-200 flex items-center gap-1"
                >
                  <span>{isSegmentsOpen ? 'Hide 30m Rundown' : `Inspect 30m Rundown (${slot.topicSegments.length} blocks)`}</span>
                  {isSegmentsOpen ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                </button>
              )}
            </div>
          )}

          {/* Expandable 30m Segment Timeline */}
          {isSegmentsOpen && slot.topicSegments.length > 0 && (
            <div className="rounded-xl bg-[#0B0B10] border border-white/10 p-3.5 space-y-2.5">
              <div className="text-[11px] font-semibold text-white/65 uppercase tracking-wider">
                30-Minute Discussion &amp; Broadcast Rundown
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {slot.topicSegments.map((seg, idx) => (
                  <div key={idx} className="rounded-lg bg-white/[0.03] border border-white/10 p-2.5 text-xs space-y-1">
                    <div className="flex items-center justify-between gap-2 font-mono-num text-[11px]">
                      <span className="font-semibold text-amber-300">{seg.window}</span>
                      <span className="text-white/55">{seg.durationMinutes}m</span>
                    </div>
                    <div className="font-semibold text-white">{seg.title}</div>
                    {seg.talkingPoints?.[0] && (
                      <div className="text-[11px] text-[#B9AECB] line-clamp-2">{seg.talkingPoints[0]}</div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Inline Tell AI to Redo Drawer */}
          {isRedoing && (
            <div className="rounded-xl bg-[#0B0B10] border border-amber-400/35 p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="text-xs font-bold text-amber-200 flex items-center gap-1.5">
                  <Wand2 className="h-4 w-4 text-amber-400" />
                  <span>Tell AI How to Redo This Show</span>
                </div>
                <button
                  type="button"
                  onClick={() => setRedoSlotId(null)}
                  className="text-[11px] text-white/55 hover:text-white"
                >
                  Close
                </button>
              </div>

              <textarea
                rows={2}
                value={redoFeedback}
                onChange={(e) => setRedoFeedback(e.target.value)}
                placeholder="Tell the AI what to change, or leave blank for a fresh online take and new Music Pool mix..."
                className="w-full rounded-xl bg-white/5 border border-white/15 px-3 py-2 text-xs text-white placeholder:text-white/40 focus:outline-none focus:border-amber-400"
              />

              <div className="flex flex-wrap gap-1.5">
                {REDO_SUGGESTIONS.map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => setRedoFeedback(s)}
                    className="px-2.5 py-1 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-[11px] text-white/80"
                  >
                    {s}
                  </button>
                ))}
              </div>

              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setRedoSlotId(null)}
                  className="min-h-[36px] px-3 rounded-xl bg-white/5 text-xs font-semibold text-white/80"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => void handleRedoSingleSlot(slot)}
                  className="min-h-[36px] px-4 rounded-xl bg-amber-400 hover:bg-amber-300 disabled:opacity-50 text-slate-950 font-bold text-xs flex items-center gap-1.5"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${isBusy ? 'animate-spin' : ''}`} />
                  <span>{isBusy ? 'Researching & Rebuilding...' : 'Regenerate Show with AI'}</span>
                </button>
              </div>
            </div>
          )}

          {/* Optional Fine-Tuning Editor (Presenters & Songs) */}
          {isEditing && (
            <div className="rounded-xl bg-[#0B0B10] border border-white/15 p-4 space-y-3">
              <div className="text-xs font-bold text-white flex items-center gap-1.5">
                <Users className="h-4 w-4 text-amber-300" />
                <span>Optional Host &amp; Music Pool Override</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] text-white/60 mb-1">Lead Presenter</label>
                  <select
                    value={draftPresenter}
                    onChange={(e) => setDraftPresenter(e.target.value)}
                    className="w-full min-h-[38px] rounded-xl bg-[#161622] border border-white/15 px-2.5 text-xs text-white"
                  >
                    {presenters.map((p) => (
                      <option key={p.name} value={p.name}>
                        {p.name} ({p.tagline})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] text-white/60 mb-1">Co-Host (Optional)</label>
                  <select
                    value={draftCohost}
                    onChange={(e) => setDraftCohost(e.target.value)}
                    className="w-full min-h-[38px] rounded-xl bg-[#161622] border border-white/15 px-2.5 text-xs text-white"
                  >
                    <option value="">Solo Host (No Co-Host)</option>
                    {presenters
                      .filter((p) => p.name !== draftPresenter)
                      .map((p) => (
                        <option key={p.name} value={p.name}>
                          {p.name} ({p.voice})
                        </option>
                      ))}
                  </select>
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <label className="text-[11px] font-semibold text-white/75">
                    Pick Songs From Music Pool ({draftTrackIds.length}/6 selected)
                  </label>
                  <div className="relative">
                    <Search className="h-3.5 w-3.5 text-white/45 absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={trackSearch}
                      onChange={(e) => setTrackSearch(e.target.value)}
                      placeholder="Filter title, artist, or genre..."
                      className="min-h-[32px] pl-8 pr-3 rounded-lg bg-white/5 border border-white/15 text-xs text-white placeholder:text-white/40"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-48 overflow-y-auto pr-1">
                  {filteredPoolTracks.map((tr) => {
                    const selected = draftTrackIds.includes(tr.id);
                    return (
                      <button
                        key={tr.id}
                        type="button"
                        onClick={() => toggleDraftTrack(tr.id)}
                        className={`rounded-xl p-2 flex items-center gap-2 text-left border transition-colors ${
                          selected
                            ? 'bg-emerald-500/20 border-emerald-400/50 text-white'
                            : 'bg-white/[0.03] border-white/10 text-white/75 hover:bg-white/10'
                        }`}
                      >
                        <div className="h-8 w-8 rounded-lg overflow-hidden bg-black/50 shrink-0 flex items-center justify-center">
                          {tr.cover_image_url ? (
                            <img
                              src={tr.cover_image_url}
                              alt={tr.title}
                              referrerPolicy="no-referrer"
                              className="h-full w-full object-cover"
                            />
                          ) : (
                            <Disc3 className="h-4 w-4 text-amber-300" />
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="text-[11px] font-semibold truncate">{tr.title}</div>
                          <div className="text-[10px] text-white/60 truncate">
                            {tr.artist_name} · {tr.genre}
                          </div>
                        </div>
                        {selected && <Check className="h-4 w-4 text-emerald-400 shrink-0" />}
                      </button>
                    );
                  })}
                </div>
              </div>

              <input
                type="text"
                value={draftAdminNote}
                onChange={(e) => setDraftAdminNote(e.target.value)}
                placeholder="Optional broadcast note..."
                className="w-full min-h-[36px] rounded-xl bg-white/5 border border-white/15 px-3 text-xs text-white placeholder:text-white/40"
              />

              <div className="flex flex-wrap justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditingSlotId(null)}
                  className="min-h-[36px] px-3 rounded-xl bg-white/5 text-xs font-semibold text-white/80"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() =>
                    void patchSlot(
                      slot.id,
                      {
                        presenterName: draftPresenter,
                        cohostName: draftCohost || null,
                        musicTrackIds: draftTrackIds,
                        adminNote: draftAdminNote || null,
                      },
                      `Saved manual adjustments for "${slot.showTitle}".`
                    )
                  }
                  className="min-h-[36px] px-4 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-xs"
                >
                  Save Adjustments
                </button>
              </div>
            </div>
          )}

          {/* Focused Footer: Approve or Tell AI to Redo */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-white/10">
            <div className="text-[11px] text-white/50 truncate max-w-sm">
              {slot.adminNote
                ? `Note: ${slot.adminNote}`
                : slot.trendSourceNote
                ? `Source: ${slot.trendSourceNote}`
                : `${slot.scheduleDate} · Slot #${slot.slotIndex}`}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={isBusy}
                onClick={() => openEditor(slot)}
                className="min-h-[36px] px-3 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-semibold text-white/80 flex items-center gap-1.5"
              >
                <Edit3 className="h-3.5 w-3.5 text-white/60" />
                <span>{isEditing ? 'Close' : 'Adjust'}</span>
              </button>

              <button
                type="button"
                disabled={isBusy}
                onClick={() => openRedoPanel(slot)}
                className={`min-h-[36px] px-3.5 rounded-xl border text-xs font-semibold flex items-center gap-1.5 transition-colors ${
                  isRedoing
                    ? 'bg-amber-400/20 border-amber-400 text-amber-200'
                    : 'bg-white/5 hover:bg-white/10 border-white/15 text-amber-200'
                }`}
              >
                <RotateCcw className={`h-3.5 w-3.5 ${isBusy && !isEditing ? 'animate-spin' : ''}`} />
                <span>Tell AI to Redo</span>
              </button>

              {slot.adminStatus !== 'approved' ? (
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() =>
                    void patchSlot(
                      slot.id,
                      { adminStatus: 'approved' },
                      `Approved "${slot.showTitle}" for broadcast.`
                    )
                  }
                  className="min-h-[36px] px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-slate-950 text-xs font-bold flex items-center gap-1.5"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  <span>Approve Show</span>
                </button>
              ) : (
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() =>
                    void patchSlot(
                      slot.id,
                      { adminStatus: 'pending_review' },
                      `Moved "${slot.showTitle}" back to Pending Review.`
                    )
                  }
                  className="min-h-[36px] px-3 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/30 text-emerald-300 text-xs font-semibold flex items-center gap-1.5"
                >
                  <Check className="h-3.5 w-3.5" />
                  <span>Approved</span>
                </button>
              )}
            </div>
          </div>
        </div>
      </article>
    );
  };

  return (
    <div className="space-y-6">
      {/* Unified Command Bar */}
      <div className="rounded-2xl bg-[#12121A] border border-white/10 p-5 space-y-5">
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
          <div className="space-y-1">
            <h2 className="font-display text-lg font-bold text-white flex items-center gap-2">
              <Calendar className="h-5 w-5 text-amber-400" />
              <span>Autonomous 2-Day Show Approval Queue</span>
            </h2>
            <p className="text-xs text-[#B9AECB] max-w-2xl">
              AI researches live Zambian online data, creates music shows from your Music Pool and 30-minute discussion shows across channels for {schedule?.day1Date || 'Today'} &amp; {schedule?.day2Date || 'Tomorrow'} CAT. Approve what looks great, or tell the AI to redo any show.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <select
              value={focusArea}
              onChange={(e) => setFocusArea(e.target.value)}
              className="min-h-[40px] rounded-xl bg-[#0B0B10] border border-white/15 px-3 text-xs text-white"
            >
              <option value="all">All Trending Zambia</option>
              <option value="TikTok & Facebook Zambia Viral">TikTok &amp; Facebook Viral</option>
              <option value="Zed Music, Youth & Campus Culture">Zed Music &amp; Youth</option>
              <option value="Kwacha, Business & Agribusiness Zambia">Kwacha &amp; Business</option>
              <option value="FAZ Super League & Zambian Sports">FAZ &amp; Sports</option>
            </select>

            <button
              type="button"
              disabled={busyGenerate || busyDayRedo !== null}
              onClick={() => void handleGenerateTwoDay()}
              className="min-h-[40px] px-4 rounded-xl bg-amber-400 hover:bg-amber-300 disabled:opacity-50 text-slate-950 font-bold text-xs flex items-center gap-1.5"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${busyGenerate ? 'animate-spin' : ''}`} />
              <span>{busyGenerate ? 'Building 2-Day Lineup...' : 'Auto-Build 2-Day Schedule'}</span>
            </button>

            {summary.pendingCount > 0 && (
              <button
                type="button"
                disabled={busyGenerate}
                onClick={() => void handleApproveAll()}
                className="min-h-[40px] px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-slate-950 font-bold text-xs flex items-center gap-1.5"
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                <span>Approve All ({summary.pendingCount})</span>
              </button>
            )}
          </div>
        </div>

        {/* Readiness Bar + Filters */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-center pt-3 border-t border-white/10">
          <div className="lg:col-span-5 space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="text-[#B9AECB]">
                48-Hour Approval Readiness ·{' '}
                <span className="font-mono-num text-white font-semibold">
                  {summary.approvedCount}/{summary.totalSlots} Shows Approved
                </span>
              </span>
              <span className="font-mono-num font-bold text-emerald-300">{approvalPct}%</span>
            </div>
            <div className="h-2 rounded-full bg-white/10 overflow-hidden">
              <div
                className="h-full bg-emerald-400 transition-all duration-300"
                style={{ width: `${approvalPct}%` }}
              />
            </div>
          </div>

          <div className="lg:col-span-7 flex flex-wrap items-center justify-start lg:justify-end gap-2">
            <div className="inline-flex rounded-xl bg-[#0B0B10] border border-white/10 p-1">
              {[
                ['all', 'All'],
                ['pending', `Needs Review (${summary.pendingCount})`],
                ['approved', `Approved (${summary.approvedCount})`],
              ].map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setStatusFilter(id as typeof statusFilter)}
                  className={`min-h-[32px] px-3 rounded-lg text-xs font-semibold whitespace-nowrap ${
                    statusFilter === id ? 'bg-white/15 text-white' : 'text-white/60 hover:text-white'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="inline-flex rounded-xl bg-[#0B0B10] border border-white/10 p-1">
              {[
                ['both', `Both Days (${summary.totalSlots})`],
                ['day1', `Day 1 (${summary.day1Count})`],
                ['day2', `Day 2 (${summary.day2Count})`],
              ].map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setViewMode(id as typeof viewMode)}
                  className={`min-h-[32px] px-3 rounded-lg text-xs font-semibold whitespace-nowrap ${
                    viewMode === id ? 'bg-amber-400/20 text-amber-200' : 'text-white/60 hover:text-white'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Inline Day-Level AI Redo Prompt */}
        {dayRedoTarget && (
          <div className="rounded-xl bg-[#0B0B10] border border-amber-400/35 p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-amber-200">
                Tell AI how to regenerate Day {dayRedoTarget} ({dayRedoTarget === 1 ? schedule?.day1Date : schedule?.day2Date})
              </span>
              <button
                type="button"
                onClick={() => setDayRedoTarget(null)}
                className="text-xs text-white/55 hover:text-white"
              >
                Close
              </button>
            </div>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={dayRedoFeedback}
                onChange={(e) => setDayRedoFeedback(e.target.value)}
                placeholder={`Optional guidance for Day ${dayRedoTarget} (e.g. More Zed Hip-Hop in morning show & Lusaka SME news)...`}
                className="flex-1 min-h-[38px] rounded-xl bg-white/5 border border-white/15 px-3 text-xs text-white placeholder:text-white/40"
              />
              <button
                type="button"
                disabled={busyDayRedo !== null}
                onClick={() => void handleGenerateTwoDay(dayRedoTarget, dayRedoFeedback)}
                className="min-h-[38px] px-4 rounded-xl bg-amber-400 hover:bg-amber-300 disabled:opacity-50 text-slate-950 font-bold text-xs shrink-0"
              >
                {busyDayRedo === dayRedoTarget ? `Rebuilding Day ${dayRedoTarget}...` : `Regenerate Day ${dayRedoTarget}`}
              </button>
            </div>
          </div>
        )}

        {statusBanner && (
          <div
            className={`rounded-xl p-3 text-xs font-semibold ${
              statusBanner.type === 'ok'
                ? 'bg-emerald-500/15 border border-emerald-400/35 text-emerald-200'
                : 'bg-rose-500/15 border border-rose-400/35 text-rose-200'
            }`}
          >
            {statusBanner.text}
          </div>
        )}
      </div>

      {/* Empty State or 2-Day Columns */}
      {slots.length === 0 ? (
        <div className="rounded-2xl bg-[#12121A] border border-dashed border-white/15 p-10 text-center space-y-4">
          <Calendar className="h-10 w-10 text-amber-400 mx-auto" />
          <div className="space-y-1.5 max-w-md mx-auto">
            <h3 className="font-display text-base font-bold text-white">No 2-Day Shows Scheduled Yet</h3>
            <p className="text-xs text-[#B9AECB] leading-relaxed">
              Click <strong>Auto-Build 2-Day Schedule</strong> above so the AI searches live Zambian online data, creates Music Shows from your Music Pool and 30-minute channel discussions, and queues 2 days for your visual approval.
            </p>
          </div>
        </div>
      ) : (
        <div className={`grid grid-cols-1 ${viewMode === 'both' ? '2xl:grid-cols-2' : ''} gap-6 items-start`}>
          {(viewMode === 'both' || viewMode === 'day1') && (
            <section className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 px-1">
                <div>
                  <h3 className="font-display text-base font-bold text-white">
                    Day 1 · Today <span className="font-mono-num text-white/60 text-sm">({schedule?.day1Date})</span>
                  </h3>
                  <p className="text-xs text-[#B9AECB]">Immediate 24-hour live &amp; drive-time shows</p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={busyDayRedo !== null || busyGenerate}
                    onClick={() => {
                      setDayRedoTarget(dayRedoTarget === 1 ? null : 1);
                      setDayRedoFeedback('');
                    }}
                    className="min-h-[34px] px-3 rounded-xl bg-white/5 hover:bg-white/10 border border-white/15 text-amber-200 text-xs font-semibold flex items-center gap-1"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span>Redo Day 1</span>
                  </button>
                  {day1Slots.some((s) => s.adminStatus !== 'approved') && (
                    <button
                      type="button"
                      disabled={busyGenerate}
                      onClick={() => void handleApproveAll(1)}
                      className="min-h-[34px] px-3 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/35 text-emerald-200 text-xs font-semibold"
                    >
                      Approve Day 1
                    </button>
                  )}
                </div>
              </div>
              {day1Slots.length === 0 ? (
                <div className="rounded-2xl bg-[#12121A] border border-white/10 p-6 text-center text-xs text-white/55">
                  No Day 1 shows match this filter.
                </div>
              ) : (
                <div className="space-y-4">{day1Slots.map(renderSlotCard)}</div>
              )}
            </section>
          )}

          {(viewMode === 'both' || viewMode === 'day2') && (
            <section className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 px-1">
                <div>
                  <h3 className="font-display text-base font-bold text-white">
                    Day 2 · Tomorrow <span className="font-mono-num text-white/60 text-sm">({schedule?.day2Date})</span>
                  </h3>
                  <p className="text-xs text-[#B9AECB]">Advance lineup queued early for your approval</p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={busyDayRedo !== null || busyGenerate}
                    onClick={() => {
                      setDayRedoTarget(dayRedoTarget === 2 ? null : 2);
                      setDayRedoFeedback('');
                    }}
                    className="min-h-[34px] px-3 rounded-xl bg-white/5 hover:bg-white/10 border border-white/15 text-amber-200 text-xs font-semibold flex items-center gap-1"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span>Redo Day 2</span>
                  </button>
                  {day2Slots.some((s) => s.adminStatus !== 'approved') && (
                    <button
                      type="button"
                      disabled={busyGenerate}
                      onClick={() => void handleApproveAll(2)}
                      className="min-h-[34px] px-3 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/35 text-emerald-200 text-xs font-semibold"
                    >
                      Approve Day 2
                    </button>
                  )}
                </div>
              </div>
              {day2Slots.length === 0 ? (
                <div className="rounded-2xl bg-[#12121A] border border-white/10 p-6 text-center text-xs text-white/55">
                  No Day 2 shows match this filter.
                </div>
              ) : (
                <div className="space-y-4">{day2Slots.map(renderSlotCard)}</div>
              )}
            </section>
          )}
        </div>
      )}
    </div>
  );
};
