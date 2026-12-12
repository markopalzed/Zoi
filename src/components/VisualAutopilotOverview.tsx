import React, { useMemo, useState } from 'react';
import {
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  Disc3,
  Megaphone,
  Mic,
  Music,
  Newspaper,
  Pause,
  Play,
  Power,
  RefreshCw,
  RotateCcw,
  Radio,
  Sparkles,
  Zap,
} from 'lucide-react';
import type { LiveMusicScheduleState, MainNewsStatusClient } from '../types';
import type { AdminAdvertItem, AdminChannelItem } from './RadioAdminWorkspace';
import type { MusicPoolCatalogItem, TwoDaySchedulePayload, TwoDayScheduleSlot } from './VisualTwoDayScheduleBoard';

export interface AutopilotRunSummaryClient {
  ranAt: string;
  trigger: 'manual' | 'auto_scheduler' | 'api';
  daypartsUpdated: number;
  musicChannelsCreated: Array<{ id: number; slug: string; name: string; genreFocus: string }>;
  advertsCreated: Array<{ id: number; brandName: string; title: string; source: 'pool' | 'ai_trend' }>;
  twoDaySlotsCount: number;
  onlineTrendsCount: number;
  usedFallbackPlanner: boolean;
  notes: string[];
}

export interface AutopilotStateClient {
  enabled: boolean;
  isRunning: boolean;
  lastRunAt: string | null;
  lastSummary: AutopilotRunSummaryClient | null;
}

interface VisualAutopilotOverviewProps {
  token: string | null;
  autopilot?: AutopilotStateClient;
  mainNewsStatus?: MainNewsStatusClient | null;
  channels: AdminChannelItem[];
  adverts: AdminAdvertItem[];
  twoDaySchedule?: TwoDaySchedulePayload;
  musicPoolTracks: MusicPoolCatalogItem[];
  musicSchedule?: LiveMusicScheduleState;
  poolAvailableCount: number;
  onRefresh: () => Promise<void> | void;
  onRefreshGlobal: () => void;
  onOpenScheduleTab: () => void;
  onOpenPoolsTab: () => void;
}

function getInitials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('');
}

function formatShortTimeAgo(iso: string | null | undefined): string {
  if (!iso) return 'Not run yet';
  const ms = Date.now() - Date.parse(iso);
  if (!Number.isFinite(ms) || ms < 0) return 'Just now';
  const mins = Math.floor(ms / 60_000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.floor(hrs / 24)}d ago`;
}

export const VisualAutopilotOverview: React.FC<VisualAutopilotOverviewProps> = ({
  token,
  autopilot,
  mainNewsStatus,
  channels,
  adverts,
  twoDaySchedule,
  musicPoolTracks,
  musicSchedule,
  poolAvailableCount,
  onRefresh,
  onRefreshGlobal,
  onOpenScheduleTab,
  onOpenPoolsTab,
}) => {
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [redoSlotId, setRedoSlotId] = useState<number | null>(null);
  const [redoFeedback, setRedoFeedback] = useState('');
  const [banner, setBanner] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const authHeaders = (json = true): Record<string, string> => {
    const h: Record<string, string> = {};
    if (json) h['Content-Type'] = 'application/json';
    if (token && token !== '__cookie__') {
      h.Authorization = `Bearer ${token}`;
    }
    return h;
  };

  const trackMap = useMemo(() => {
    const map = new Map<number, MusicPoolCatalogItem>();
    for (const tr of musicPoolTracks) map.set(tr.id, tr);
    return map;
  }, [musicPoolTracks]);

  const currentLiveTrack = musicSchedule?.currentTrackId ? trackMap.get(musicSchedule.currentTrackId) || null : null;

  const runningChannels = useMemo(() => channels.filter((c) => Number(c.is_active) === 1), [channels]);
  const pausedChannels = useMemo(() => channels.filter((c) => Number(c.is_active) !== 1), [channels]);

  const pendingChannels = useMemo(
    () => channels.filter((c) => (c.approval_status || 'approved') !== 'approved'),
    [channels]
  );
  const pendingAdverts = useMemo(
    () => adverts.filter((a) => (a.approval_status || 'approved') !== 'approved'),
    [adverts]
  );
  const allSlots = twoDaySchedule?.slots || [];
  const pendingShows = useMemo(
    () => allSlots.filter((s) => s.adminStatus !== 'approved'),
    [allSlots]
  );

  const pendingTotal = pendingChannels.length + pendingAdverts.length + pendingShows.length;
  const activeAdvertsCount = adverts.filter((a) => Number(a.is_active) === 1).length;
  const pausedAdvertsCount = adverts.filter((a) => Number(a.is_active) !== 1).length;
  const musicChannelsCount = runningChannels.filter((c) => c.format === 'music_mix').length;
  const talkChannelsCount = runningChannels.filter((c) => c.format !== 'music_mix').length;

  const runApi = async (
    key: string,
    url: string,
    method: 'POST' | 'PATCH',
    body: unknown,
    okMsg: string
  ) => {
    if (!token) return;
    setBusyAction(key);
    setBanner(null);
    try {
      const res = await fetch(url, {
        method,
        credentials: 'include',
        headers: authHeaders(true),
        body: JSON.stringify(body),
      });
      const out = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(out.error || 'Action failed');
      setBanner({ type: 'ok', text: okMsg });
      await onRefresh();
      onRefreshGlobal();
    } catch (e) {
      setBanner({ type: 'err', text: e instanceof Error ? e.message : 'Action failed' });
    } finally {
      setBusyAction(null);
    }
  };

  const handleRedoSubmit = async (slot: TwoDayScheduleSlot) => {
    const prompt = redoFeedback.trim();
    setRedoSlotId(null);
    setRedoFeedback('');
    await runApi(
      `redo-${slot.id}`,
      `/api/admin/ai-manager/schedule-2day/${slot.id}/redo`,
      'POST',
      { adminFeedback: prompt || undefined },
      `AI regenerated "${slot.showTitle}" with fresh online data and music selection.`
    );
  };

  return (
    <div className="space-y-6">
      {/* 1. AI AUTOPILOT COMMAND BAR */}
      <section className="rounded-2xl bg-[#12121A] border border-white/10 p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2.5 text-xs">
              <span className="inline-flex items-center gap-1.5 font-semibold text-amber-300">
                <Sparkles className="h-3.5 w-3.5" />
                <span>AI Station Autopilot</span>
              </span>
              <span className="text-white/25">·</span>
              <span className={`font-semibold ${autopilot?.enabled !== false ? 'text-emerald-400' : 'text-white/60'}`}>
                {autopilot?.enabled !== false ? 'Running Autonomously' : 'Paused (Manual Only)'}
              </span>
              <span className="text-white/25">·</span>
              <span className="font-mono-num text-white/55">
                Last cycle: {formatShortTimeAgo(autopilot?.lastRunAt)}
              </span>
            </div>

            <h2 className="font-display text-lg sm:text-xl font-bold text-white tracking-tight">
              {pendingTotal > 0
                ? `${pendingTotal} AI-Prepared Item${pendingTotal === 1 ? '' : 's'} Ready for Quick Approval`
                : 'Station Running Smoothly on Autopilot'}
            </h2>
            <p className="text-xs text-[#B9AECB] max-w-2xl">
              AI pulls from your Music Pool to create Music Channels, discovers online Zambian trends to produce 30+ minute talk shows mixed with adverts, and schedules presenters across 2 days.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() =>
                void runApi(
                  'toggle-autopilot',
                  '/api/admin/ai-manager/autopilot',
                  'POST',
                  { action: 'toggle', enabled: !(autopilot?.enabled !== false) },
                  autopilot?.enabled !== false ? 'AI Autopilot paused.' : 'AI Autopilot enabled.'
                )
              }
              className={`min-h-[40px] px-3.5 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
                autopilot?.enabled !== false
                  ? 'border-emerald-400/35 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20'
                  : 'border-white/15 bg-[#0B0B10] text-white/75 hover:text-white'
              }`}
            >
              <Power className="h-3.5 w-3.5" />
              <span>{autopilot?.enabled !== false ? 'Autopilot: ON' : 'Autopilot: OFF'}</span>
            </button>

            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() =>
                void runApi(
                  'run-autopilot',
                  '/api/admin/ai-manager/autopilot',
                  'POST',
                  { action: 'run', forceSchedule: true, slotsPerDay: 5 },
                  'AI Autopilot completed fresh channels, >=30m topics, music picks, and advert mix.'
                )
              }
              className="min-h-[40px] px-3.5 rounded-xl bg-[#0B0B10] hover:bg-white/5 border border-white/15 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`h-3.5 w-3.5 text-amber-300 ${busyAction === 'run-autopilot' ? 'animate-spin' : ''}`} />
              <span>{busyAction === 'run-autopilot' ? 'AI Preparing...' : 'Run AI Autopilot Now'}</span>
            </button>

            {pendingTotal > 0 && (
              <button
                type="button"
                disabled={busyAction !== null}
                onClick={() =>
                  void runApi(
                    'approve-everything',
                    '/api/admin/ai-manager/approve-everything',
                    'POST',
                    {},
                    `Approved all ${pendingTotal} pending shows, channels, and adverts.`
                  )
                }
                className="min-h-[40px] px-4 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <CheckCircle2 className="h-4 w-4" />
                <span>Approve All ({pendingTotal})</span>
              </button>
            )}
          </div>
        </div>

        {/* Last Autopilot Notes if available */}
        {autopilot?.lastSummary && autopilot.lastSummary.notes?.length > 0 && (
          <div className="pt-3 border-t border-white/10 grid grid-cols-1 md:grid-cols-2 gap-2 text-xs text-white/75">
            {autopilot.lastSummary.notes.slice(0, 4).map((note, idx) => (
              <div key={idx} className="flex items-start gap-2">
                <Zap className="h-3.5 w-3.5 text-amber-300 shrink-0 mt-0.5" />
                <span>{note}</span>
              </div>
            ))}
          </div>
        )}
      </section>

      {banner && (
        <div
          className={`rounded-xl border p-3 text-xs ${
            banner.type === 'ok'
              ? 'border-emerald-400/35 bg-emerald-500/15 text-emerald-200'
              : 'border-rose-400/35 bg-rose-500/15 text-rose-200'
          }`}
        >
          {banner.text}
        </div>
      )}

      {/* 2. AT-A-GLANCE RUNNING VS PAUSED SUMMARY ROW */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-xl bg-[#12121A] border border-white/10 p-4 space-y-1">
          <div className="flex items-center justify-between text-xs text-[#B9AECB]">
            <span>Stations Running</span>
            <Radio className="h-4 w-4 text-emerald-400" />
          </div>
          <div className="font-mono-num text-xl font-bold text-white">
            {runningChannels.length} Live
          </div>
          <div className="text-xs text-white/55">
            {musicChannelsCount} Music · {talkChannelsCount} Talk · {pausedChannels.length} Paused
          </div>
        </div>

        <div className="rounded-xl bg-[#12121A] border border-white/10 p-4 space-y-1">
          <div className="flex items-center justify-between text-xs text-[#B9AECB]">
            <span>Music Pool &amp; Daypart</span>
            <Music className="h-4 w-4 text-amber-300" />
          </div>
          <div className="font-mono-num text-xl font-bold text-white">
            {musicPoolTracks.length} Songs
          </div>
          <div className="text-xs text-white/55 truncate">
            {musicSchedule?.activeDaypart
              ? `${musicSchedule.activeDaypart.name}`
              : 'Auto-synced CAT rotation'}
          </div>
        </div>

        <div className="rounded-xl bg-[#12121A] border border-white/10 p-4 space-y-1">
          <div className="flex items-center justify-between text-xs text-[#B9AECB]">
            <span>2-Day Lineup (&gt;=30m)</span>
            <Calendar className="h-4 w-4 text-amber-300" />
          </div>
          <div className="font-mono-num text-xl font-bold text-white">
            {allSlots.length - pendingShows.length}/{allSlots.length} Approved
          </div>
          <div className="text-xs text-white/55">
            {pendingShows.length === 0 ? 'Full 2-day slate ready' : `${pendingShows.length} waiting for your OK`}
          </div>
        </div>

        <div className="rounded-xl bg-[#12121A] border border-white/10 p-4 space-y-1">
          <div className="flex items-center justify-between text-xs text-[#B9AECB]">
            <span>Adverts Mix</span>
            <Megaphone className="h-4 w-4 text-emerald-400" />
          </div>
          <div className="font-mono-num text-xl font-bold text-white">
            {activeAdvertsCount} Running
          </div>
          <div className="text-xs text-white/55">
            {pausedAdvertsCount} Paused · {poolAvailableCount} pool images queued
          </div>
        </div>
      </div>

      {/* 2B. ZOIN MAIN NEWS CHANNEL — EVERY HOUR ON THE DOT (:00–:15 CAT · 15m AUDIBLE WEB READER) */}
      <section className="rounded-2xl bg-[#12121A] border border-red-400/25 p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b border-white/10 pb-3.5">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="inline-flex items-center gap-1.5 font-bold text-red-300">
                <Newspaper className="h-3.5 w-3.5" />
                <span>Zoin Main News Channel · :00–:15 CAT (15m Strictly)</span>
              </span>
              <span className="text-white/25">·</span>
              <span className="text-amber-300 font-semibold">Audible Web Reader (States Source Outlet Aloud)</span>
            </div>
            <h3 className="font-display text-base sm:text-lg font-bold text-white">
              {mainNewsStatus?.title || 'Top-of-the-Hour 15-Minute News: Zambia → Ad 1 → Africa → Ad 2 → World'}
            </h3>
            <p className="text-xs text-[#B9AECB]">
              {mainNewsStatus
                ? `${mainNewsStatus.hourWindow} · ${mainNewsStatus.rawArticleCount} articles scraped across ${mainNewsStatus.scrapedOutlets.length || 1} major channels · Hosts: ${mainNewsStatus.presenterOneName} & ${mainNewsStatus.presenterTwoName}`
                : 'Scrapes major Zambia, Africa & World channels every hour on the dot, attributes every story aloud to where it was picked, and inserts 2 advert slots.'}
            </p>
          </div>

          <button
            type="button"
            disabled={busyAction !== null}
            onClick={() =>
              void runApi(
                'scrape-main-news',
                '/api/admin/ai-manager/main-news/scrape',
                'POST',
                {},
                'Scraped major Zambia, Africa & World news channels and rebuilt the 15-minute hourly bulletin with source citations.'
              )
            }
            className="min-h-[38px] px-3.5 rounded-xl bg-red-500/20 hover:bg-red-500/30 border border-red-400/40 text-red-100 text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${busyAction === 'scrape-main-news' ? 'animate-spin' : ''}`} />
            <span>{busyAction === 'scrape-main-news' ? 'Scraping Web News...' : 'Scrape & Refresh News Now'}</span>
          </button>
        </div>

        {mainNewsStatus && (
          <div className="space-y-3">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {[
                { label: '1. Zambia Desk (00–05m)', items: mainNewsStatus.zambiaStories },
                { label: '3. Africa Desk (06–10m)', items: mainNewsStatus.africaStories },
                { label: '5. World Desk (11–15m)', items: mainNewsStatus.worldStories },
              ].map((desk) => (
                <div key={desk.label} className="rounded-xl bg-[#0B0B10] border border-white/10 p-3 space-y-2">
                  <div className="text-[11px] font-bold text-amber-300 uppercase tracking-wider">{desk.label}</div>
                  {desk.items.slice(0, 2).map((st, idx) => (
                    <div key={idx} className="space-y-0.5 text-xs border-t border-white/5 pt-1.5 first:border-t-0 first:pt-0">
                      <div className="font-semibold text-white line-clamp-2">{st.headline}</div>
                      <div className="text-[10px] text-emerald-300 font-medium truncate">
                        Picked from: {st.primaryOutlet}
                        {st.corroboratingOutlets.length > 1
                          ? ` (+${st.corroboratingOutlets.length - 1} more)`
                          : ''}
                      </div>
                    </div>
                  ))}
                </div>
              ))}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#B9AECB] pt-1">
              <span>
                Ad Slot 1 (05–06m): <strong className="text-white">{mainNewsStatus.advert1.brandName}</strong> · Ad Slot 2 (10–11m):{' '}
                <strong className="text-white">{mainNewsStatus.advert2.brandName}</strong>
              </span>
              {mainNewsStatus.scrapedOutlets.length > 0 && (
                <span className="text-white/60 truncate">
                  Sources: {mainNewsStatus.scrapedOutlets.slice(0, 6).join(', ')}
                </span>
              )}
            </div>
          </div>
        )}
      </section>

      {/* 3. APPROVAL QUEUE — YOUR ONLY REQUIRED 20% WORKLOAD */}
      <section className="rounded-2xl bg-[#12121A] border border-white/10 p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-white/10 pb-3.5">
          <div>
            <h3 className="font-display text-base sm:text-lg font-bold text-white flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 text-amber-300" />
              <span>Pending Your Approval ({pendingTotal})</span>
            </h3>
            <p className="text-xs text-[#B9AECB] mt-0.5">
              Review AI-created channels, adverts, and 2-day 30+ min shows below. Approve to lock them in, or tell the AI to redo.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onOpenPoolsTab}
              className="min-h-[36px] px-3 rounded-lg bg-[#0B0B10] hover:bg-white/5 border border-white/10 text-xs font-semibold text-white/80 whitespace-nowrap"
            >
              Upload Songs / Ads
            </button>
            <button
              type="button"
              onClick={onOpenScheduleTab}
              className="min-h-[36px] px-3 rounded-lg bg-[#0B0B10] hover:bg-white/5 border border-white/10 text-xs font-semibold text-white/80 whitespace-nowrap"
            >
              Open Full 2-Day Board
            </button>
          </div>
        </div>

        {pendingTotal === 0 ? (
          <div className="rounded-xl bg-[#0B0B10] border border-white/10 p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="text-sm font-semibold text-emerald-300">All Channels, Adverts &amp; Scheduled Shows Approved</div>
              <div className="text-xs text-white/60">
                No manual action required right now. Upload more tracks or advert images anytime and the AI will curate the next slate.
              </div>
            </div>
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() =>
                void runApi(
                  'run-autopilot',
                  '/api/admin/ai-manager/autopilot',
                  'POST',
                  { action: 'run', forceSchedule: true, slotsPerDay: 5 },
                  'Generated a fresh 2-day AI schedule for review.'
                )
              }
              className="min-h-[38px] px-4 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-semibold text-white whitespace-nowrap shrink-0"
            >
              Generate Fresh Lineup
            </button>
          </div>
        ) : (
          <div className="space-y-4">
            {/* Pending AI Channels */}
            {pendingChannels.length > 0 && (
              <div className="space-y-2">
                <div className="text-xs font-semibold uppercase tracking-wider text-amber-300">
                  AI-Created Radio Channels ({pendingChannels.length})
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {pendingChannels.map((ch) => (
                    <div
                      key={ch.id}
                      className="rounded-xl bg-[#0B0B10] border border-amber-400/30 p-3.5 flex items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="h-11 w-11 rounded-lg overflow-hidden bg-white/5 border border-white/10 shrink-0">
                          {ch.cover_image_url ? (
                            <img
                              src={ch.cover_image_url}
                              alt={ch.name}
                              referrerPolicy="no-referrer"
                              className="h-full w-full object-cover"
                            />
                          ) : (
                            <div className="h-full w-full flex items-center justify-center text-amber-300">
                              <Radio className="h-5 w-5" />
                            </div>
                          )}
                        </div>
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-white truncate">{ch.name}</div>
                          <div className="text-[11px] text-[#B9AECB] truncate">
                            {ch.format === 'music_mix' ? 'Music Mix Channel' : '30m+ Podcast Talk'} · {ch.host_one_name}
                            {ch.host_two_name ? ` & ${ch.host_two_name}` : ''}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          disabled={busyAction !== null}
                          onClick={() =>
                            void runApi(
                              `approve-ch-${ch.id}`,
                              `/api/admin/radio/channels/${ch.id}`,
                              'PATCH',
                              { approvalStatus: 'approved', isActive: true },
                              `Approved channel "${ch.name}" on air.`
                            )
                          }
                          className="min-h-[34px] px-3 rounded-lg bg-emerald-400 hover:bg-emerald-300 text-slate-950 text-xs font-bold inline-flex items-center gap-1 whitespace-nowrap"
                        >
                          <Check className="h-3.5 w-3.5" />
                          <span>Approve</span>
                        </button>
                        <button
                          type="button"
                          disabled={busyAction !== null}
                          onClick={() =>
                            void runApi(
                              `pause-ch-${ch.id}`,
                              `/api/admin/radio/channels/${ch.id}`,
                              'PATCH',
                              { approvalStatus: 'needs_edit', isActive: false },
                              `Paused channel "${ch.name}".`
                            )
                          }
                          className="min-h-[34px] px-2.5 rounded-lg bg-white/5 hover:bg-rose-500/20 border border-white/10 text-xs text-white/70 hover:text-rose-200 whitespace-nowrap"
                        >
                          Pause
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Pending AI Adverts */}
            {pendingAdverts.length > 0 && (
              <div className="space-y-2">
                <div className="text-xs font-semibold uppercase tracking-wider text-amber-300">
                  AI-Created Adverts ({pendingAdverts.length})
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {pendingAdverts.map((ad) => (
                    <div
                      key={ad.id}
                      className="rounded-xl bg-[#0B0B10] border border-amber-400/30 p-3.5 flex items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="h-11 w-11 rounded-lg overflow-hidden bg-white/5 border border-white/10 shrink-0">
                          <img
                            src={ad.image_url}
                            alt={ad.title}
                            referrerPolicy="no-referrer"
                            className="h-full w-full object-cover"
                          />
                        </div>
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-white truncate">
                            {ad.brand_name}: {ad.title}
                          </div>
                          <div className="text-[11px] text-[#B9AECB] truncate">
                            Code: {ad.claim_code || 'N/A'} ·{' '}
                            {ad.target_channel_slugs?.length
                              ? ad.target_channel_slugs.join(', ')
                              : 'All channels'}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          disabled={busyAction !== null}
                          onClick={() =>
                            void runApi(
                              `approve-ad-${ad.id}`,
                              `/api/admin/adverts/${ad.id}`,
                              'PATCH',
                              { approvalStatus: 'approved', isActive: true },
                              `Approved advert "${ad.title}".`
                            )
                          }
                          className="min-h-[34px] px-3 rounded-lg bg-emerald-400 hover:bg-emerald-300 text-slate-950 text-xs font-bold inline-flex items-center gap-1 whitespace-nowrap"
                        >
                          <Check className="h-3.5 w-3.5" />
                          <span>Approve</span>
                        </button>
                        <button
                          type="button"
                          disabled={busyAction !== null}
                          onClick={() =>
                            void runApi(
                              `pause-ad-${ad.id}`,
                              `/api/admin/adverts/${ad.id}`,
                              'PATCH',
                              { approvalStatus: 'needs_edit', isActive: false },
                              `Paused advert "${ad.title}".`
                            )
                          }
                          className="min-h-[34px] px-2.5 rounded-lg bg-white/5 hover:bg-rose-500/20 border border-white/10 text-xs text-white/70 hover:text-rose-200 whitespace-nowrap"
                        >
                          Pause
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Pending 2-Day Shows */}
            {pendingShows.length > 0 && (
              <div className="space-y-2">
                <div className="text-xs font-semibold uppercase tracking-wider text-amber-300">
                  Scheduled 2-Day Shows Awaiting Approval ({pendingShows.length})
                </div>
                <div className="grid grid-cols-1 xl:grid-cols-2 gap-3">
                  {pendingShows.slice(0, 8).map((slot) => {
                    const isRedoOpen = redoSlotId === slot.id;
                    return (
                      <div
                        key={slot.id}
                        className="rounded-xl bg-[#0B0B10] border border-amber-400/25 p-3.5 space-y-2.5"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0 space-y-1">
                            <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono-num text-[#B9AECB]">
                              <span className="font-semibold text-amber-300">
                                Day {slot.dayNumber} · {slot.timeWindow}
                              </span>
                              <span>·</span>
                              <span className="text-white/80">{slot.channelName}</span>
                              <span>·</span>
                              <span className="text-emerald-300 font-semibold">{slot.durationMinutes}m</span>
                            </div>
                            <div className="text-sm font-bold text-white leading-snug">{slot.showTitle}</div>
                            <div className="text-xs text-white/65 line-clamp-2">{slot.topicSummary}</div>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              disabled={busyAction !== null}
                              onClick={() =>
                                void runApi(
                                  `approve-slot-${slot.id}`,
                                  `/api/admin/ai-manager/schedule-2day/${slot.id}`,
                                  'PATCH',
                                  { adminStatus: 'approved' },
                                  `Approved "${slot.showTitle}".`
                                )
                              }
                              className="min-h-[34px] px-3 rounded-lg bg-emerald-400 hover:bg-emerald-300 text-slate-950 text-xs font-bold inline-flex items-center gap-1 whitespace-nowrap"
                            >
                              <Check className="h-3.5 w-3.5" />
                              <span>Approve</span>
                            </button>
                            <button
                              type="button"
                              disabled={busyAction !== null}
                              onClick={() => {
                                setRedoSlotId(isRedoOpen ? null : slot.id);
                                setRedoFeedback('');
                              }}
                              className="min-h-[34px] px-2.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/15 text-xs font-semibold text-white/80 inline-flex items-center gap-1 whitespace-nowrap"
                            >
                              <RotateCcw className="h-3 w-3 text-amber-300" />
                              <span>Redo</span>
                            </button>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pt-2 border-t border-white/10 text-[11px] text-[#B9AECB]">
                          <span className="inline-flex items-center gap-1.5 text-white/85">
                            <span className="h-5 w-5 rounded-full bg-amber-400/20 text-amber-200 font-bold inline-flex items-center justify-center text-[10px]">
                              {getInitials(slot.presenterName)}
                            </span>
                            <Mic className="h-3 w-3 text-amber-300" />
                            <span>
                              {slot.presenterName}
                              {slot.cohostName ? ` & ${slot.cohostName}` : ''}
                            </span>
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <Disc3 className="h-3 w-3 text-emerald-400" />
                            <span>
                              {slot.musicTracks.length} Music Pool tracks
                              {slot.musicTracks[0] ? ` (${slot.musicTracks[0].title})` : ''}
                            </span>
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <Megaphone className="h-3 w-3 text-amber-300" />
                            <span>
                              {slot.adverts.length > 0
                                ? `${slot.adverts.length} Advert (${slot.adverts[0].brandName})`
                                : 'No advert assigned'}
                            </span>
                          </span>
                        </div>

                        {isRedoOpen && (
                          <div className="pt-2 flex flex-col sm:flex-row gap-2">
                            <input
                              type="text"
                              value={redoFeedback}
                              onChange={(e) => setRedoFeedback(e.target.value)}
                              placeholder="Tell AI what to change (e.g. fresher trend, different host, upbeat songs)..."
                              className="flex-1 min-h-[36px] rounded-lg bg-[#12121A] border border-white/15 px-3 text-xs text-white placeholder:text-white/40"
                            />
                            <button
                              type="button"
                              disabled={busyAction !== null}
                              onClick={() => void handleRedoSubmit(slot)}
                              className="min-h-[36px] px-3.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-bold whitespace-nowrap shrink-0"
                            >
                              Send to AI
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
                {pendingShows.length > 8 && (
                  <button
                    type="button"
                    onClick={onOpenScheduleTab}
                    className="text-xs font-semibold text-amber-300 hover:text-amber-200"
                  >
                    View all {pendingShows.length} pending shows in 2-Day Lineup →
                  </button>
                )}
              </div>
            )}
          </div>
        )}
      </section>

      {/* 4. VISUAL ON-AIR STATUS BOARD — WHAT IS RUNNING VS NOT RUNNING */}
      <section className="rounded-2xl bg-[#12121A] border border-white/10 p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-white/10 pb-3.5">
          <div>
            <h3 className="font-display text-base sm:text-lg font-bold text-white flex items-center gap-2">
              <Radio className="h-4 w-4 text-emerald-400" />
              <span>What Is Running Right Now vs. Paused</span>
            </h3>
            <p className="text-xs text-[#B9AECB] mt-0.5">
              Live visual broadcast overview across all Music Mix channels and 30+ min Podcast Talk channels.
            </p>
          </div>
          {currentLiveTrack && (
            <div className="text-xs text-[#B9AECB] inline-flex items-center gap-1.5">
              <Music className="h-3.5 w-3.5 text-emerald-400" />
              <span>Now Spinning:</span>
              <span className="font-semibold text-white">{currentLiveTrack.title}</span>
              <span className="text-white/50">({currentLiveTrack.artist_name})</span>
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
          {channels.map((ch) => {
            const isRunning = Number(ch.is_active) === 1;
            const isApproved = (ch.approval_status || 'approved') === 'approved';
            const activeTopic = ch.topics?.find((t) => t.isActive) || ch.topics?.[0] || null;
            const isMusic = ch.format === 'music_mix';

            return (
              <div
                key={ch.id}
                className={`rounded-xl bg-[#0B0B10] border p-4 flex flex-col justify-between gap-3 ${
                  isRunning ? 'border-white/10' : 'border-rose-400/25 opacity-80'
                }`}
              >
                <div className="flex items-start gap-3">
                  <div className="h-12 w-12 rounded-lg overflow-hidden bg-white/5 border border-white/10 shrink-0">
                    {ch.cover_image_url ? (
                      <img
                        src={ch.cover_image_url}
                        alt={ch.name}
                        referrerPolicy="no-referrer"
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="h-full w-full flex items-center justify-center text-amber-300">
                        <Radio className="h-5 w-5" />
                      </div>
                    )}
                  </div>

                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-white truncate">{ch.name}</span>
                      <span
                        className={`text-[11px] font-semibold shrink-0 ${
                          isRunning ? 'text-emerald-400' : 'text-rose-300'
                        }`}
                      >
                        {isRunning ? 'Running Live' : 'Paused'}
                      </span>
                    </div>

                    <div className="text-[11px] text-[#B9AECB] truncate">
                      {isMusic
                        ? 'Music Mix Channel'
                        : ch.slug === 'zoin-main-news'
                        ? '15m Hourly News (:00–:15)'
                        : '30m+ Podcast Talk'} · {ch.host_one_name}
                      {ch.host_two_name ? ` & ${ch.host_two_name}` : ''}
                    </div>

                    <div className="text-xs text-white/80 line-clamp-2 pt-0.5">
                      {isMusic
                        ? currentLiveTrack
                          ? `Rotation: ${currentLiveTrack.title} · ${musicPoolTracks.length} pool songs`
                          : `${musicPoolTracks.length} Music Pool tracks queued`
                        : activeTopic
                        ? `${activeTopic.title} (${activeTopic.durationMinutes || 30}m)`
                        : ch.topic_prompt}
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 pt-2.5 border-t border-white/10 text-[11px]">
                  <span className={isApproved ? 'text-white/50' : 'text-amber-300 font-semibold'}>
                    {isApproved ? 'Approved' : 'Needs Approval'}
                    {ch.sponsor_name ? ` · Sponsor: ${ch.sponsor_name}` : ''}
                  </span>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {!isApproved && (
                      <button
                        type="button"
                        disabled={busyAction !== null}
                        onClick={() =>
                          void runApi(
                            `ch-approve-${ch.id}`,
                            `/api/admin/radio/channels/${ch.id}`,
                            'PATCH',
                            { approvalStatus: 'approved', isActive: true },
                            `Approved "${ch.name}".`
                          )
                        }
                        className="min-h-[30px] px-2.5 rounded-lg bg-emerald-400 hover:bg-emerald-300 text-slate-950 font-bold inline-flex items-center gap-1"
                      >
                        <Check className="h-3 w-3" />
                        <span>Approve</span>
                      </button>
                    )}

                    <button
                      type="button"
                      disabled={busyAction !== null}
                      onClick={() =>
                        void runApi(
                          `ch-toggle-${ch.id}`,
                          `/api/admin/radio/channels/${ch.id}`,
                          'PATCH',
                          { isActive: !isRunning },
                          isRunning ? `Paused "${ch.name}".` : `Started "${ch.name}" live.`
                        )
                      }
                      className={`min-h-[30px] px-2.5 rounded-lg border font-semibold inline-flex items-center gap-1 ${
                        isRunning
                          ? 'border-white/15 bg-[#12121A] text-white/75 hover:text-white'
                          : 'border-emerald-400/35 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25'
                      }`}
                    >
                      {isRunning ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3" />}
                      <span>{isRunning ? 'Pause' : 'Start'}</span>
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
};
