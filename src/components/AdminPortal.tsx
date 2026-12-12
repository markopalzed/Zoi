import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertOctagon,
  Bot,
  Calendar,
  Check,
  Disc3,
  DollarSign,
  FileSearch,
  ImagePlus,
  Layers,
  Music,
  PackagePlus,
  Radio,
  Search,
  Settings,
  Shield,
  Sliders,
  Sparkles,
  Trash2,
  Tv,
  X,
} from 'lucide-react';
import {
  AdBookingRecord,
  BrandAccountSummary,
  BrandLiveStream,
  CatClockSnapshot,
  HourlyBroadcastScriptBlock,
  LiveGuestBooking,
  LiveMusicScheduleState,
  LiveStreamSettings,
  MainNewsStatusClient,
  RadioRateCard,
  SixtyMinClockSegment,
  StudioEpisodeItem,
  UserProfile,
  VerifiedFactBullet,
} from '../types';
import { BroadcastControlPanel } from './BroadcastControlPanel';
import { AdminLiveStreamsPanel } from './AdminLiveStreamsPanel';
import { StudioSuitePanel } from './StudioSuitePanel';
import { AdminAiManagerConsole, type AdvertPoolAssetItem } from './AdminAiManagerConsole';
import { MusicUploader } from './MusicUploader';
import { VisualAutopilotOverview, type AutopilotStateClient } from './VisualAutopilotOverview';
import {
  VisualTwoDayScheduleBoard,
  type MusicPoolCatalogItem,
  type TwoDaySchedulePayload,
} from './VisualTwoDayScheduleBoard';
import {
  AdminAdvertItem,
  AdminChannelItem,
  AdminTrackItem,
  RadioAdminWorkspace,
} from './RadioAdminWorkspace';

interface AdminPortalProps {
  token: string | null;
  user: UserProfile | null;
  onOpenAuth: (mode: 'admin' | 'login' | 'verify_phone') => void;
  onRefreshGlobal: () => void;
}

interface AdminOverview {
  liability: {
    totalBackedPoolKwacha: number;
    paidCashoutsKwacha: number;
    pendingCashoutsKwacha: number;
    availableLiabilityKwacha: number;
  };
  campaigns: Array<Record<string, unknown>>;
  receiptQueue: Array<{
    id: number;
    shopper_name: string;
    shopper_phone: string;
    merchant_name: string | null;
    receipt_date: string | null;
    receipt_time?: string | null;
    cashier_name?: string | null;
    receipt_number: string | null;
    total_kwacha: number | null;
    extracted_json: string;
    matched_campaign_id: number | null;
    matched_units: number;
    status?: string;
    review_reason: string | null;
    is_torn_or_damaged?: number;
    is_receipt_number_incomplete?: number;
    security_flag_reason?: string | null;
    matched_similar_receipt_id?: number | null;
    created_at: string;
  }>;
  cashoutQueue: Array<{
    id: number;
    shopper_name: string;
    provider: string;
    phone: string;
    gbuzz_amount: number;
    kwacha_amount: number;
    status: string;
    payout_ref: string | null;
    created_at: string;
  }>;
  settings: Array<{ key: string; value: string; description: string }>;
  auditLogs: Array<{
    id: number;
    actor_role: string;
    action: string;
    target_type: string;
    target_id: string;
    details_json: string;
    created_at: string;
  }>;
  fraudFlags: Array<{
    id: number;
    display_name: string;
    phone: string | null;
    reason: string;
    severity: string;
    created_at: string;
  }>;
  marketplaceItems: Array<{
    id: number;
    title: string;
    quantity: number;
    round_number: number;
    status: string;
    round_ends_at: string;
  }>;
  adverts?: AdminAdvertItem[];
  tracks?: AdminTrackItem[];
  unlinkedAudioCount?: number;
  radioPresenters?: Array<{ name: string; voice: string; tagline: string }>;
  catClock?: CatClockSnapshot;
  broadcast24h?: {
    packDate: string;
    currentCatHour: number;
    shortHourStr: string;
    catHourOverride: number | null;
    verbatimMode: boolean;
    currentHourBlock: HourlyBroadcastScriptBlock;
    sixtyMinClock: SixtyMinClockSegment[];
    verifiedFacts: VerifiedFactBullet[];
    dynamicTokens?: Record<string, string>;
    hours: HourlyBroadcastScriptBlock[];
  };
  rateCard?: RadioRateCard;
  guestBookings?: LiveGuestBooking[];
  adBookings?: AdBookingRecord[];
  studioEpisodes?: StudioEpisodeItem[];
  channels?: AdminChannelItem[];
  advertImagePool?: AdvertPoolAssetItem[];
  twoDaySchedule?: TwoDaySchedulePayload;
  musicPoolTracks?: MusicPoolCatalogItem[];
  musicSchedule?: LiveMusicScheduleState;
  aiAutopilot?: AutopilotStateClient;
  mainNewsStatus?: MainNewsStatusClient | null;
  liveStreams?: BrandLiveStream[];
  brandAccounts?: BrandAccountSummary[];
  liveStreamSettings?: LiveStreamSettings;
  radioModeration: {
    shoutouts: Array<{ id: number; display_name: string; message: string; status: string }>;
    playlists: Array<{
      id: number;
      display_name: string;
      title: string;
      radio_status: string;
      cover_image_url?: string | null;
    }>;
    comments: Array<{ id: number; display_name: string; body: string; is_hidden: number }>;
  };
}

type PrimaryRoleTab = 'overview_approve' | 'schedule_2day' | 'music_pool' | 'ai' | 'more_ops';

type OpsSubTab =
  | 'campaigns'
  | 'receipts'
  | 'cashouts'
  | 'live_streams'
  | 'radio'
  | 'broadcast'
  | 'studio'
  | 'landing'
  | 'settings';

const OPS_SUB_TABS: OpsSubTab[] = [
  'campaigns',
  'receipts',
  'cashouts',
  'live_streams',
  'radio',
  'broadcast',
  'studio',
  'landing',
  'settings',
];

function formatDurationClock(sec: number): string {
  const clean = Math.max(0, Math.round(sec || 0));
  const m = Math.floor(clean / 60);
  const s = clean % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export const AdminPortal: React.FC<AdminPortalProps> = ({
  token,
  user,
  onOpenAuth,
  onRefreshGlobal,
}) => {
  const [roleTab, setRoleTabState] = useState<PrimaryRoleTab>(() => {
    try {
      const saved = window.sessionStorage.getItem('zoin_admin_tab');
      if (
        saved === 'overview_approve' ||
        saved === 'schedule_2day' ||
        saved === 'music_pool' ||
        saved === 'ai' ||
        saved === 'more_ops'
      ) {
        return saved;
      }
      if (saved && OPS_SUB_TABS.includes(saved as OpsSubTab)) {
        return 'more_ops';
      }
    } catch {}
    return 'overview_approve';
  });

  const [opsTab, setOpsTabState] = useState<OpsSubTab>(() => {
    try {
      const saved = window.sessionStorage.getItem('zoin_admin_ops_tab');
      if (saved && OPS_SUB_TABS.includes(saved as OpsSubTab)) {
        return saved as OpsSubTab;
      }
      const legacy = window.sessionStorage.getItem('zoin_admin_tab');
      if (legacy && OPS_SUB_TABS.includes(legacy as OpsSubTab)) {
        return legacy as OpsSubTab;
      }
    } catch {}
    return 'campaigns';
  });

  const setRoleTab = (next: PrimaryRoleTab) => {
    setRoleTabState(next);
    try {
      window.sessionStorage.setItem('zoin_admin_tab', next);
    } catch {}
  };

  const setOpsTab = (next: OpsSubTab) => {
    setOpsTabState(next);
    try {
      window.sessionStorage.setItem('zoin_admin_ops_tab', next);
    } catch {}
  };

  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [receiptImages, setReceiptImages] = useState<Record<number, string>>({});
  const [invCampId, setInvCampId] = useState('');
  const [invTitle, setInvTitle] = useState('');
  const [invQty, setInvQty] = useState('2');
  const [invReserve, setInvReserve] = useState('45');
  const [invCost, setInvCost] = useState('1500');

  const [poolSearch, setPoolSearch] = useState('');
  const [poolGenreFilter, setPoolGenreFilter] = useState('all');
  const [confirmClearMusic, setConfirmClearMusic] = useState(false);

  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const authHeaders = (extra?: Record<string, string>): Record<string, string> => {
    const h: Record<string, string> = { ...(extra || {}) };
    if (token && token !== '__cookie__') {
      h.Authorization = `Bearer ${token}`;
    }
    return h;
  };

  const loadOverview = async () => {
    if (!token || user?.role !== 'admin') return;
    try {
      setErr(null);
      const res = await fetch('/api/admin/overview', {
        credentials: 'include',
        headers: authHeaders(),
        cache: 'no-store',
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        throw new Error(d.error || 'Could not load admin console data');
      }
      const d = (await res.json()) as AdminOverview;
      setOverview(d);
      if (!invCampId && d.campaigns.length) {
        const active = d.campaigns.find((c) => c.status === 'active') || d.campaigns[0];
        if (active) setInvCampId(String(active.id));
      }
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Network error loading admin data');
    }
  };

  useEffect(() => {
    if (!token || user?.role !== 'admin') {
      setOverview(null);
      setErr(null);
      return;
    }
    void loadOverview();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, user?.role]);

  const musicPoolTracks = overview?.musicPoolTracks || [];

  const poolGenres = useMemo(() => {
    const set = new Set<string>();
    for (const tr of musicPoolTracks) {
      if (tr.genre) set.add(tr.genre);
    }
    return Array.from(set).sort();
  }, [musicPoolTracks]);

  const visiblePoolTracks = useMemo(() => {
    const q = poolSearch.trim().toLowerCase();
    return musicPoolTracks.filter((tr) => {
      if (poolGenreFilter !== 'all' && tr.genre !== poolGenreFilter) return false;
      if (!q) return true;
      return (
        tr.title.toLowerCase().includes(q) ||
        tr.artist_name.toLowerCase().includes(q) ||
        tr.genre.toLowerCase().includes(q)
      );
    });
  }, [musicPoolTracks, poolSearch, poolGenreFilter]);

  if (!user || user.role !== 'admin') {
    return (
      <div className="rounded-2xl bg-[#12121A] border border-white/10 p-8 text-center space-y-4 max-w-md mx-auto">
        <Shield className="h-10 w-10 text-amber-400 mx-auto" />
        <h1 className="font-display text-2xl font-bold text-white">Zoin AI Broadcast Director</h1>
        <p className="text-sm text-[#B9AECB]">
          Sign in with Admin access to review AI-generated 2-day schedules, upload Music Pool songs, and guide the AI director.
        </p>
        <button
          type="button"
          onClick={() => onOpenAuth('admin')}
          className="min-h-[44px] px-6 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-sm"
        >
          Open Admin Sign-In
        </button>
      </div>
    );
  }

  const callAdmin = async (url: string, method = 'POST', body?: unknown, successText?: string) => {
    setErr(null);
    setMsg(null);
    setBusy(true);
    try {
      const res = await fetch(url, {
        method,
        credentials: 'include',
        headers: authHeaders(body !== undefined ? { 'Content-Type': 'application/json' } : undefined),
        body: body !== undefined ? JSON.stringify(body) : undefined,
      });
      const out = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(out.error || 'Action failed');
      if (successText) setMsg(successText);
      await loadOverview();
      onRefreshGlobal();
      return out;
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Action failed');
    } finally {
      setBusy(false);
    }
  };

  const loadReceiptImage = async (receiptId: number) => {
    if (!token) return;
    const res = await fetch(`/api/receipts/${receiptId}/image`, {
      credentials: 'include',
      headers: authHeaders(),
    });
    if (res.ok) {
      const d = await res.json();
      setReceiptImages((prev) => ({ ...prev, [receiptId]: d.imageDataUrl }));
    }
  };

  const handleBuyInventory = async (e: React.FormEvent) => {
    e.preventDefault();
    await callAdmin(
      '/api/admin/inventory',
      'POST',
      {
        campaignId: Number(invCampId),
        title: invTitle,
        description: `Reward item funded by campaign #${invCampId}`,
        category: 'Goods',
        imageMotif: 'smartphone',
        quantity: Number(invQty),
        reserveGbuzz: Number(invReserve),
        costGbuzzFromPool: Number(invCost),
        collectionInstructions: 'Collect at zoin Lusaka Hub with SMS-verified ID',
      },
      'Inventory purchased against campaign reward pool and listed in Marketplace.'
    );
    setInvTitle('');
  };

  if (!overview) {
    return (
      <div className="rounded-2xl bg-[#12121A] border border-white/10 p-8 text-center space-y-3 text-sm text-[#B9AECB]">
        {err ? (
          <>
            <div className="text-rose-300 font-semibold">{err}</div>
            <button
              type="button"
              onClick={() => void loadOverview()}
              className="min-h-[40px] px-4 rounded-xl bg-amber-400 text-slate-950 font-bold text-xs"
            >
              Retry
            </button>
          </>
        ) : (
          <div>Loading AI Broadcast Director...</div>
        )}
      </div>
    );
  }

  const twoDaySummary = overview.twoDaySchedule?.summary || {
    totalSlots: 0,
    approvedCount: 0,
    pendingCount: 0,
    day1Count: 0,
    day2Count: 0,
  };
  const readyPoolImages = (overview.advertImagePool || []).filter((p) => p.status === 'available').length;
  const activeAdvertsCount = (overview.adverts || []).filter((a) => a.is_active === 1).length;
  const activeChannelsCount = (overview.channels || []).filter((c) => c.is_active === 1).length;
  const pendingChannelsCount = (overview.channels || []).filter((c) => (c.approval_status || 'approved') !== 'approved').length;
  const pendingAdvertsCount = (overview.adverts || []).filter((a) => (a.approval_status || 'approved') !== 'approved').length;
  const pendingEverythingCount = twoDaySummary.pendingCount + pendingChannelsCount + pendingAdvertsCount;
  const pendingReceiptsCount = overview.receiptQueue.length;
  const pendingCashoutsCount = overview.cashoutQueue.filter((c) => c.status === 'pending').length;

  return (
    <div className="space-y-6">
      {/* Focused AI Broadcast Director Top Header */}
      <header className="rounded-2xl bg-[#12121A] border border-white/10 p-5 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-amber-300">
              <Sparkles className="h-3.5 w-3.5" />
              <span>Autonomous Station Control</span>
            </div>
            <h1 className="font-display text-xl sm:text-2xl font-bold text-white tracking-tight">
              Zoin AI Broadcast Director
            </h1>
            <p className="text-xs text-[#B9AECB] max-w-2xl">
              See what is running live, upload songs or advert images, and approve AI-created music channels, 30+ min shows, and adverts in one click.
            </p>
          </div>

          {/* Primary Role Navigation */}
          <nav className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1 shrink-0">
            {(
              [
                ['overview_approve', `Overview & Approve (${pendingEverythingCount})`, Sparkles],
                ['schedule_2day', `2-Day Lineup (${twoDaySummary.approvedCount}/${twoDaySummary.totalSlots})`, Calendar],
                ['music_pool', `Music Pool (${musicPoolTracks.length})`, Music],
                ['ai', 'Adverts & AI', Bot],
                ['more_ops', 'Platform Ops', Layers],
              ] as const
            ).map(([id, label, Icon]) => (
              <button
                key={id}
                type="button"
                onClick={() => setRoleTab(id)}
                className={`min-h-[40px] px-4 rounded-xl border text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
                  roleTab === id
                    ? 'border-amber-400 bg-amber-400/15 text-white'
                    : 'border-white/10 bg-[#0B0B10] text-white/70 hover:text-white'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{label}</span>
              </button>
            ))}
          </nav>
        </div>

        {/* 4-Metric Executive Summary Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-4 border-t border-white/10">
          <button
            type="button"
            onClick={() => setRoleTab('schedule_2day')}
            className="text-left rounded-xl bg-[#0B0B10] border border-white/10 hover:border-amber-400/40 p-4 transition-colors space-y-1"
          >
            <div className="flex items-center justify-between text-xs text-[#B9AECB]">
              <span>2-Day Show Approval</span>
              <Calendar className="h-4 w-4 text-amber-300" />
            </div>
            <div className="font-mono-num text-xl font-bold text-white">
              {twoDaySummary.approvedCount}/{twoDaySummary.totalSlots} Approved
            </div>
            <div className="text-xs text-white/55">
              {twoDaySummary.pendingCount === 0
                ? 'All queued shows approved'
                : `${twoDaySummary.pendingCount} awaiting approval`}
            </div>
          </button>

          <button
            type="button"
            onClick={() => setRoleTab('music_pool')}
            className="text-left rounded-xl bg-[#0B0B10] border border-white/10 hover:border-emerald-400/40 p-4 transition-colors space-y-1"
          >
            <div className="flex items-center justify-between text-xs text-[#B9AECB]">
              <span>Music Pool</span>
              <Music className="h-4 w-4 text-emerald-400" />
            </div>
            <div className="font-mono-num text-xl font-bold text-white">{musicPoolTracks.length} Songs</div>
            <div className="text-xs text-white/55">Upload songs for AI music shows</div>
          </button>

          <button
            type="button"
            onClick={() => setRoleTab('ai')}
            className="text-left rounded-xl bg-[#0B0B10] border border-white/10 hover:border-amber-400/40 p-4 transition-colors space-y-1"
          >
            <div className="flex items-center justify-between text-xs text-[#B9AECB]">
              <span>Adverts Pool &amp; AI</span>
              <ImagePlus className="h-4 w-4 text-amber-300" />
            </div>
            <div className="font-mono-num text-xl font-bold text-white">{readyPoolImages} Images Ready</div>
            <div className="text-xs text-white/55">{activeAdvertsCount} live adverts active</div>
          </button>

          <button
            type="button"
            onClick={() => setRoleTab('schedule_2day')}
            className="text-left rounded-xl bg-[#0B0B10] border border-white/10 hover:border-white/25 p-4 transition-colors space-y-1"
          >
            <div className="flex items-center justify-between text-xs text-[#B9AECB]">
              <span>30m Radio Channels</span>
              <Radio className="h-4 w-4 text-emerald-400" />
            </div>
            <div className="font-mono-num text-xl font-bold text-white">{activeChannelsCount} Stations</div>
            <div className="text-xs text-white/55">
              {(overview.radioPresenters || []).length} hosts · Online-researched shows
            </div>
          </button>
        </div>
      </header>

      {err && (
        <div className="rounded-xl border border-rose-400/35 bg-rose-500/15 p-3 text-xs text-rose-200">{err}</div>
      )}
      {msg && (
        <div className="rounded-xl border border-emerald-400/35 bg-emerald-500/15 p-3 text-xs text-emerald-200">{msg}</div>
      )}

      {/* ROLE 0: STREAMLINED 20%-WORKLOAD OVERVIEW & APPROVAL COMMAND CENTER */}
      {roleTab === 'overview_approve' && (
        <VisualAutopilotOverview
          token={token}
          autopilot={overview.aiAutopilot}
          mainNewsStatus={overview.mainNewsStatus}
          channels={overview.channels || []}
          adverts={overview.adverts || []}
          twoDaySchedule={overview.twoDaySchedule}
          musicPoolTracks={musicPoolTracks}
          musicSchedule={overview.musicSchedule}
          poolAvailableCount={readyPoolImages}
          onRefresh={loadOverview}
          onRefreshGlobal={onRefreshGlobal}
          onOpenScheduleTab={() => setRoleTab('schedule_2day')}
          onOpenPoolsTab={() => setRoleTab('music_pool')}
        />
      )}

      {/* ROLE 1: 2-DAY SHOW APPROVAL & AI REDO */}
      {roleTab === 'schedule_2day' && (
        <VisualTwoDayScheduleBoard
          token={token}
          schedule={overview.twoDaySchedule}
          presenters={overview.radioPresenters || []}
          musicPoolTracks={musicPoolTracks}
          onRefresh={loadOverview}
          onRefreshGlobal={onRefreshGlobal}
        />
      )}

      {/* ROLE 2: MUSIC POOL UPLOAD & LIBRARY */}
      {roleTab === 'music_pool' && (
        <div className="space-y-6">
          <MusicUploader
            token={token}
            user={user}
            onRefresh={() => {
              void loadOverview();
              onRefreshGlobal();
            }}
            onOpenAuth={onOpenAuth}
          />

          <section className="rounded-2xl bg-[#12121A] border border-white/10 p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-white/10 pb-4">
              <div>
                <h2 className="font-display text-lg font-bold text-white flex items-center gap-2">
                  <Disc3 className="h-5 w-5 text-emerald-400" />
                  <span>Active Music Pool ({visiblePoolTracks.length} Songs Available to AI)</span>
                </h2>
                <p className="text-xs text-[#B9AECB] mt-0.5">
                  Every uploaded track here is automatically indexed for the AI when building Music Shows and 30-minute station rotations.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search className="h-3.5 w-3.5 text-white/45 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={poolSearch}
                    onChange={(e) => setPoolSearch(e.target.value)}
                    placeholder="Search title or artist..."
                    className="min-h-[38px] pl-8 pr-3 rounded-xl bg-[#0B0B10] border border-white/15 text-xs text-white placeholder:text-white/40"
                  />
                </div>

                <select
                  value={poolGenreFilter}
                  onChange={(e) => setPoolGenreFilter(e.target.value)}
                  className="min-h-[38px] rounded-xl bg-[#0B0B10] border border-white/15 px-3 text-xs text-white"
                >
                  <option value="all">All Genres ({musicPoolTracks.length})</option>
                  {poolGenres.map((g) => (
                    <option key={g} value={g}>
                      {g}
                    </option>
                  ))}
                </select>

                {musicPoolTracks.length > 0 && (
                  confirmClearMusic ? (
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => {
                          setConfirmClearMusic(false);
                          void callAdmin(
                            '/api/admin/tracks/clear-all',
                            'POST',
                            undefined,
                            'All music pool tracks deleted successfully.'
                          );
                        }}
                        className="min-h-[38px] px-3 rounded-xl bg-rose-500 hover:bg-rose-400 text-white text-xs font-bold whitespace-nowrap"
                      >
                        Confirm Clear All
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmClearMusic(false)}
                        className="min-h-[38px] px-2.5 rounded-xl bg-white/10 text-xs text-white/80 whitespace-nowrap"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => setConfirmClearMusic(true)}
                      className="min-h-[38px] px-3.5 rounded-xl bg-rose-500/20 hover:bg-rose-500/30 border border-rose-400/35 text-rose-200 text-xs font-semibold flex items-center gap-1.5 shrink-0"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>Delete All Music</span>
                    </button>
                  )
                )}
              </div>
            </div>

            {visiblePoolTracks.length === 0 ? (
              <div className="rounded-xl bg-[#0B0B10] border border-dashed border-white/15 p-8 text-center text-xs text-white/55">
                No tracks match your filter. Upload new music above to populate the pool.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
                {visiblePoolTracks.map((tr) => (
                  <div
                    key={tr.id}
                    className="rounded-xl bg-[#0B0B10] border border-white/10 p-3 flex items-center gap-3 min-w-0"
                  >
                    <div className="h-12 w-12 rounded-lg overflow-hidden bg-white/5 border border-white/10 shrink-0 flex items-center justify-center">
                      {tr.cover_image_url ? (
                        <img
                          src={tr.cover_image_url}
                          alt={tr.title}
                          referrerPolicy="no-referrer"
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <Disc3 className="h-5 w-5 text-amber-300" />
                      )}
                    </div>

                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="text-xs font-bold text-white truncate">{tr.title}</div>
                      <div className="text-[11px] text-[#B9AECB] truncate">
                        {tr.artist_name} · {tr.genre}
                      </div>
                      <div className="text-[11px] font-mono-num text-white/55">
                        {tr.bpm} BPM · {formatDurationClock(tr.duration_sec)}
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        void callAdmin(
                          `/api/admin/tracks/${tr.id}`,
                          'DELETE',
                          undefined,
                          `Removed "${tr.title}" from the Music Pool.`
                        )
                      }
                      title="Remove from Music Pool"
                      className="min-h-[34px] px-2.5 rounded-lg bg-white/5 hover:bg-rose-500/20 border border-white/10 hover:border-rose-400/35 text-white/65 hover:text-rose-200 text-xs flex items-center gap-1 shrink-0"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* ROLE 3: ADVERTS POOL & AI DIRECTOR */}
      {roleTab === 'ai' && (
        <AdminAiManagerConsole
          token={token}
          channels={overview.channels || []}
          adverts={overview.adverts || []}
          poolItems={overview.advertImagePool || []}
          twoDaySchedule={overview.twoDaySchedule}
          musicPoolTracks={musicPoolTracks}
          presenters={overview.radioPresenters || []}
          onOpenTwoDayBoard={() => setRoleTab('schedule_2day')}
          onRefresh={loadOverview}
          onRefreshGlobal={onRefreshGlobal}
        />
      )}

      {/* SECONDARY OPERATIONS DRAWER */}
      {roleTab === 'more_ops' && (
        <div className="space-y-5">
          <div className="rounded-2xl bg-[#12121A] border border-white/10 p-3 flex items-center gap-1.5 overflow-x-auto no-scrollbar">
            {(
              [
                ['campaigns', 'Campaigns & Rounds', PackagePlus],
                ['receipts', `Receipts (${pendingReceiptsCount})`, FileSearch],
                ['cashouts', `Cash-outs (${pendingCashoutsCount})`, DollarSign],
                [
                  'live_streams',
                  `Live Video (${overview.liveStreams?.filter((s) => s.status === 'live').length || 0})`,
                  Tv,
                ],
                ['radio', 'Radio & Mod', Radio],
                ['broadcast', 'Broadcast Center', Layers],
                ['studio', 'Studio Suite', Sliders],
                ['landing', 'Landing Page', Shield],
                ['settings', 'Settings & Audit', Settings],
              ] as const
            ).map(([id, label, Icon]) => (
              <button
                key={id}
                type="button"
                onClick={() => setOpsTab(id)}
                className={`min-h-[36px] px-3 rounded-xl border text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                  opsTab === id
                    ? 'border-amber-400 bg-amber-400/15 text-white'
                    : 'border-white/10 bg-[#0B0B10] text-white/70 hover:text-white'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{label}</span>
              </button>
            ))}
          </div>

          {opsTab === 'campaigns' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              <div className="lg:col-span-7 space-y-4">
                <div className="rounded-2xl bg-[#12121A] border border-white/10 p-5 space-y-3">
                  <h2 className="font-display text-base font-bold text-white">Campaigns</h2>
                  {overview.campaigns.map((c) => (
                    <div
                      key={String(c.id)}
                      className="border-b border-white/10 pb-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                    >
                      <div>
                        <div className="font-semibold text-white text-sm">{String(c.title)}</div>
                        <div className="text-[#B9AECB]">
                          {String(c.brand_name)} · {String(c.status).toUpperCase()} · Pool{' '}
                          <span className="font-mono-num">
                            {Number(c.pool_gbuzz_issued) + Number(c.pool_gbuzz_inventory_spent)}/
                            {Number(c.pool_gbuzz_total)}
                          </span>{' '}
                          GBuzz
                        </div>
                      </div>
                      <div className="flex gap-2 shrink-0">
                        {c.status === 'paid_pending_approval' && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              callAdmin(
                                `/api/admin/campaigns/${c.id}/approve`,
                                'POST',
                                {},
                                'Campaign approved and now live!'
                              )
                            }
                            className="min-h-[36px] px-3 rounded-xl bg-emerald-500 text-slate-950 font-bold"
                          >
                            Approve live
                          </button>
                        )}
                        {c.status === 'active' && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              callAdmin(
                                `/api/admin/campaigns/${c.id}/settle`,
                                'POST',
                                {},
                                'Campaign settled; remaining GBuzz moved to Main wallets.'
                              )
                            }
                            className="min-h-[36px] px-3 rounded-xl bg-white/10 text-white font-semibold hover:bg-white/20"
                          >
                            Settle campaign
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>

                <div className="rounded-2xl bg-[#12121A] border border-white/10 p-5 space-y-3">
                  <h2 className="font-display text-base font-bold text-white">Marketplace Rounds</h2>
                  {overview.marketplaceItems.map((m) => (
                    <div
                      key={m.id}
                      className="border-b border-white/10 pb-2.5 flex items-center justify-between gap-2 text-xs"
                    >
                      <div>
                        <div className="font-semibold text-white">{m.title}</div>
                        <div className="text-[#B9AECB] font-mono-num">
                          Round {m.round_number} · Qty {m.quantity} · {m.status}
                        </div>
                      </div>
                      {m.status === 'open' && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            callAdmin(
                              `/api/admin/marketplace/${m.id}/close-round`,
                              'POST',
                              {},
                              'Round settled & winners/refunds processed.'
                            )
                          }
                          className="min-h-[36px] px-3 rounded-xl bg-orange-500 text-slate-950 font-bold shrink-0"
                        >
                          Settle round now
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              <form
                onSubmit={handleBuyInventory}
                className="lg:col-span-5 rounded-2xl bg-[#12121A] border border-white/10 p-5 space-y-3 h-fit"
              >
                <h2 className="font-display text-base font-bold text-white">Buy Inventory Against Pool</h2>
                <p className="text-xs text-[#B9AECB]">
                  Blocked automatically if cost exceeds campaign remaining reward pool.
                </p>
                <select
                  value={invCampId}
                  onChange={(e) => setInvCampId(e.target.value)}
                  className="w-full min-h-[42px] rounded-xl bg-[#0B0B10] border border-white/15 px-3 text-xs text-white"
                >
                  {overview.campaigns
                    .filter((c) => c.status === 'active')
                    .map((c) => (
                      <option key={String(c.id)} value={String(c.id)}>
                        #{String(c.id)} {String(c.title)}
                      </option>
                    ))}
                </select>
                <input
                  type="text"
                  required
                  value={invTitle}
                  onChange={(e) => setInvTitle(e.target.value)}
                  placeholder="Item title (e.g. Tecno Spark Smartphone)"
                  className="w-full min-h-[42px] rounded-xl bg-[#0B0B10] border border-white/15 px-3 text-xs text-white"
                />
                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="text-[11px] text-white/60">Qty</label>
                    <input
                      type="number"
                      min={1}
                      value={invQty}
                      onChange={(e) => setInvQty(e.target.value)}
                      className="w-full min-h-[40px] rounded-xl bg-[#0B0B10] border border-white/15 px-2.5 text-xs font-mono-num text-white"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] text-white/60">Reserve GBuzz</label>
                    <input
                      type="number"
                      min={5}
                      value={invReserve}
                      onChange={(e) => setInvReserve(e.target.value)}
                      className="w-full min-h-[40px] rounded-xl bg-[#0B0B10] border border-white/15 px-2.5 text-xs font-mono-num text-white"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] text-white/60">Pool Cost</label>
                    <input
                      type="number"
                      min={10}
                      value={invCost}
                      onChange={(e) => setInvCost(e.target.value)}
                      className="w-full min-h-[40px] rounded-xl bg-[#0B0B10] border border-white/15 px-2.5 text-xs font-mono-num text-white"
                    />
                  </div>
                </div>
                <button
                  type="submit"
                  disabled={busy}
                  className="w-full min-h-[42px] rounded-xl bg-emerald-500 text-slate-950 font-bold text-xs"
                >
                  Purchase &amp; List Item
                </button>
              </form>
            </div>
          )}

          {opsTab === 'receipts' && (
            <div className="space-y-3">
              {overview.receiptQueue.length === 0 ? (
                <div className="rounded-2xl bg-[#12121A] border border-white/10 p-8 text-center text-sm text-[#B9AECB]">
                  Receipt review queue is clear.
                </div>
              ) : (
                overview.receiptQueue.map((r) => {
                  const isSecurityLocked =
                    r.status === 'rejected' ||
                    Boolean(r.matched_similar_receipt_id) ||
                    r.is_receipt_number_incomplete === 1;
                  return (
                    <div
                      key={r.id}
                      className={`rounded-2xl bg-[#12121A] border p-5 space-y-3 ${
                        r.security_flag_reason ? 'border-rose-400/35' : 'border-white/10'
                      }`}
                    >
                      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2 text-xs text-[#B9AECB]">
                            <span>
                              {r.shopper_name} · {r.shopper_phone}
                            </span>
                            <span
                              className={`font-semibold uppercase text-[11px] ${
                                r.status === 'rejected' ? 'text-rose-300' : 'text-amber-300'
                              }`}
                            >
                              {r.status === 'rejected' ? 'Flagged & Rejected' : 'Under Review'}
                            </span>
                          </div>
                          <div className="font-display text-base font-bold text-white">
                            {r.merchant_name || 'Unknown store'} · #{r.receipt_number || 'Missing'} · K
                            {r.total_kwacha?.toFixed(2) || '0.00'}
                          </div>
                          <div className="text-[11px] font-mono-num text-white/65">
                            Date: {r.receipt_date || 'N/A'}
                            {r.receipt_time ? ` · Print time: ${r.receipt_time}` : ''}
                            {r.cashier_name ? ` · Cashier: ${r.cashier_name}` : ''}
                          </div>
                          {(r.security_flag_reason || r.review_reason) && (
                            <div
                              className={`text-xs mt-1 ${
                                r.security_flag_reason ? 'text-rose-300 font-medium' : 'text-amber-300'
                              }`}
                            >
                              {r.security_flag_reason || r.review_reason}
                            </div>
                          )}
                        </div>
                        <div className="flex flex-wrap gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => loadReceiptImage(r.id)}
                            className="min-h-[36px] px-3 rounded-xl bg-white/10 text-xs font-semibold text-white"
                          >
                            View photo
                          </button>
                          {!isSecurityLocked && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() =>
                                callAdmin(
                                  `/api/admin/receipts/${r.id}/review`,
                                  'POST',
                                  {
                                    decision: 'approved',
                                    campaignId:
                                      r.matched_campaign_id ||
                                      Number(overview.campaigns.find((c) => c.status === 'active')?.id || 1),
                                    units: Math.max(1, r.matched_units),
                                  },
                                  `Receipt #${r.id} approved.`
                                )
                              }
                              className="min-h-[36px] px-3 rounded-xl bg-emerald-500 text-slate-950 text-xs font-bold flex items-center gap-1"
                            >
                              <Check className="h-3.5 w-3.5" /> Approve
                            </button>
                          )}
                          {r.status !== 'rejected' && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() =>
                                callAdmin(
                                  `/api/admin/receipts/${r.id}/review`,
                                  'POST',
                                  {
                                    decision: 'rejected',
                                    reason: r.security_flag_reason || 'Unverified or tampered receipt',
                                  },
                                  `Receipt #${r.id} rejected.`
                                )
                              }
                              className="min-h-[36px] px-3 rounded-xl bg-rose-500/20 border border-rose-400/40 text-rose-200 text-xs font-bold flex items-center gap-1"
                            >
                              <X className="h-3.5 w-3.5" /> Reject
                            </button>
                          )}
                        </div>
                      </div>
                      {receiptImages[r.id] && (
                        <img
                          src={receiptImages[r.id]}
                          alt={`Receipt ${r.id}`}
                          referrerPolicy="no-referrer"
                          className="max-h-60 rounded-xl border border-white/10"
                        />
                      )}
                    </div>
                  );
                })
              )}
            </div>
          )}

          {opsTab === 'cashouts' && (
            <div className="rounded-2xl bg-[#12121A] border border-white/10 p-5 space-y-3">
              <h2 className="font-display text-base font-bold text-white">Mobile Money Cash-out Queue</h2>
              {overview.cashoutQueue.length === 0 ? (
                <p className="text-xs text-[#B9AECB]">No cash-out requests yet.</p>
              ) : (
                overview.cashoutQueue.map((c) => (
                  <div
                    key={c.id}
                    className="border-b border-white/10 pb-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                  >
                    <div>
                      <div className="font-semibold text-white">
                        {c.shopper_name} · {c.provider} <span className="font-mono-num">{c.phone}</span>
                      </div>
                      <div className="font-mono-num text-emerald-400 font-bold">
                        {c.gbuzz_amount} GBuzz → K{c.kwacha_amount.toFixed(2)} ·{' '}
                        <span className="uppercase text-white">{c.status}</span>
                      </div>
                    </div>
                    <div className="flex gap-2">
                      {c.status === 'pending' && (
                        <>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              callAdmin(`/api/admin/cashouts/${c.id}/process`, 'POST', { action: 'approve' }, 'Cash-out approved.')
                            }
                            className="min-h-[36px] px-3 rounded-xl bg-emerald-500 text-slate-950 font-bold"
                          >
                            Approve
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              callAdmin(
                                `/api/admin/cashouts/${c.id}/process`,
                                'POST',
                                { action: 'reject' },
                                'Rejected & refunded.'
                              )
                            }
                            className="min-h-[36px] px-3 rounded-xl bg-rose-500/20 text-rose-200 font-bold"
                          >
                            Reject &amp; refund
                          </button>
                        </>
                      )}
                      {(c.status === 'pending' || c.status === 'approved') && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            callAdmin(`/api/admin/cashouts/${c.id}/process`, 'POST', { action: 'mark_paid' }, 'Marked paid.')
                          }
                          className="min-h-[36px] px-3 rounded-xl bg-amber-400 text-slate-950 font-bold"
                        >
                          Mark paid
                        </button>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {opsTab === 'radio' && token && (
            <RadioAdminWorkspace
              token={token}
              user={user}
              overview={overview}
              busy={busy}
              callAdmin={callAdmin}
              onReloadOverview={loadOverview}
              onRefreshGlobal={onRefreshGlobal}
              onReportMessage={setMsg}
              onReportError={setErr}
              onOpenAuth={onOpenAuth}
            />
          )}

          {opsTab === 'broadcast' && token && (
            <BroadcastControlPanel
              token={token}
              catClock={overview.catClock}
              broadcast24h={overview.broadcast24h}
              rateCard={overview.rateCard}
              channels={overview.channels || []}
              guestBookings={overview.guestBookings || []}
              adBookings={overview.adBookings || []}
              campaigns={overview.campaigns}
              onRefresh={loadOverview}
              onRefreshGlobal={onRefreshGlobal}
            />
          )}

          {opsTab === 'live_streams' && token && (
            <AdminLiveStreamsPanel
              token={token}
              streams={overview.liveStreams || []}
              brandAccounts={overview.brandAccounts || []}
              liveStreamSettings={
                overview.liveStreamSettings || {
                  gbuzzPerMin: 2,
                  joinBonusGbuzz: 2,
                  dailyMinutesCap: 60,
                  requirePhoneVerified: false,
                  youtubeDefaultChannelUrl: '',
                  rtmpIngestBase: 'rtmp://a.rtmp.youtube.com/live2',
                }
              }
              campaigns={overview.campaigns}
              onRefresh={loadOverview}
              onRefreshGlobal={onRefreshGlobal}
            />
          )}

          {opsTab === 'studio' && token && (
            <StudioSuitePanel
              token={token}
              studioEpisodes={overview.studioEpisodes || []}
              rateCard={overview.rateCard}
              campaigns={overview.campaigns}
              onRefresh={loadOverview}
              onRefreshGlobal={onRefreshGlobal}
            />
          )}

          {opsTab === 'landing' && (
            <div className="rounded-2xl bg-[#12121A] border border-white/10 p-6 space-y-5 text-white max-w-4xl">
              <div>
                <h2 className="font-display text-lg font-bold">Landing Page Visuals</h2>
                <p className="text-xs text-[#B9AECB] mt-1">
                  Customize the hero image URLs and headlines on the public landing page.
                </p>
              </div>
              <div className="space-y-4">
                {[
                  {
                    keyPrefix: 'landing_scan',
                    title: 'Scene 01: Scan Receipts',
                    defaultHeadline: 'Turn everyday till slips into radio credit.',
                  },
                  {
                    keyPrefix: 'landing_radio',
                    title: 'Scene 02: Zoin Radio',
                    defaultHeadline: 'Stream Zambian radio and earn every minute.',
                  },
                  {
                    keyPrefix: 'landing_rewards',
                    title: 'Scene 03: Win & Cash Out',
                    defaultHeadline: 'Bid on real hardware or cash out to mobile money.',
                  },
                  {
                    keyPrefix: 'landing_live',
                    title: 'Scene 04: Brand Live TV',
                    defaultHeadline: 'Watch live brand streams and earn instant GBuzz.',
                  },
                ].map((scene) => {
                  const headlineSetting = overview.settings.find((s) => s.key === `${scene.keyPrefix}_headline`);
                  const urlSetting = overview.settings.find((s) => s.key === `${scene.keyPrefix}_hero_url`);
                  return (
                    <div key={scene.keyPrefix} className="rounded-xl border border-white/10 bg-[#0B0B10] p-4 space-y-3">
                      <h3 className="font-display text-sm font-bold text-amber-300">{scene.title}</h3>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        <input
                          type="text"
                          defaultValue={headlineSetting?.value || scene.defaultHeadline}
                          onBlur={(e) => {
                            void callAdmin(
                              '/api/admin/settings',
                              'PUT',
                              { key: `${scene.keyPrefix}_headline`, value: e.target.value },
                              `Updated ${scene.keyPrefix} headline`
                            );
                          }}
                          className="w-full min-h-[40px] rounded-xl bg-white/5 border border-white/15 px-3 text-xs text-white"
                        />
                        <input
                          type="url"
                          placeholder="https://... (Leave blank for default)"
                          defaultValue={urlSetting?.value || ''}
                          onBlur={(e) => {
                            void callAdmin(
                              '/api/admin/settings',
                              'PUT',
                              { key: `${scene.keyPrefix}_hero_url`, value: e.target.value },
                              `Updated ${scene.keyPrefix} hero URL`
                            );
                          }}
                          className="w-full min-h-[40px] rounded-xl bg-white/5 border border-white/15 px-3 text-xs text-emerald-300 font-mono-num"
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {opsTab === 'settings' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              <div className="lg:col-span-6 rounded-2xl bg-[#12121A] border border-white/10 p-5 space-y-3">
                <h2 className="font-display text-base font-bold text-white">Platform Settings</h2>
                <div className="space-y-2.5 max-h-[440px] overflow-y-auto pr-1">
                  {overview.settings.map((s) => (
                    <div
                      key={s.key}
                      className="border-b border-white/10 pb-2.5 flex items-center justify-between gap-3 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="font-mono-num font-semibold text-white">{s.key}</div>
                        <div className="text-[#B9AECB] text-[11px]">{s.description}</div>
                      </div>
                      <input
                        type="text"
                        defaultValue={s.value}
                        onBlur={(e) => {
                          if (e.target.value !== s.value) {
                            void callAdmin(
                              '/api/admin/settings',
                              'PUT',
                              { key: s.key, value: e.target.value },
                              `Updated ${s.key}`
                            );
                          }
                        }}
                        className="w-28 min-h-[36px] rounded-xl bg-[#0B0B10] border border-white/15 px-2.5 text-xs font-mono-num text-emerald-300 text-right shrink-0"
                      />
                    </div>
                  ))}
                </div>
              </div>

              <div className="lg:col-span-6 space-y-4">
                {overview.fraudFlags.length > 0 && (
                  <div className="rounded-2xl bg-[#12121A] border border-white/10 p-5 space-y-2">
                    <h3 className="font-display text-base font-bold text-rose-300 flex items-center gap-1.5">
                      <AlertOctagon className="h-4 w-4" /> Fraud Flags
                    </h3>
                    {overview.fraudFlags.map((f) => (
                      <div
                        key={f.id}
                        className="text-xs border-b border-white/10 pb-2 flex items-start justify-between gap-2"
                      >
                        <div>
                          <span className="font-semibold text-white">{f.display_name}</span>: {f.reason}
                        </div>
                        <span
                          className={`font-semibold uppercase text-[11px] shrink-0 ${
                            f.severity === 'high' ? 'text-rose-300' : 'text-amber-300'
                          }`}
                        >
                          {f.severity}
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                <div className="rounded-2xl bg-[#12121A] border border-white/10 p-5 space-y-2">
                  <h3 className="font-display text-base font-bold text-white">Audit Log</h3>
                  <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
                    {overview.auditLogs.map((a) => (
                      <div key={a.id} className="text-xs border-b border-white/10 pb-2">
                        <div className="flex justify-between text-white">
                          <span className="font-mono-num font-semibold">{a.action}</span>
                          <span className="text-white/50 font-mono-num">{a.created_at.slice(0, 16)}</span>
                        </div>
                        <div className="text-[11px] text-[#B9AECB]">
                          {a.actor_role} · {a.target_type} #{a.target_id}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
