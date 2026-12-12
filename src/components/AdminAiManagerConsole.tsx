import React, { useState } from 'react';
import {
  Bot,
  Sparkles,
  TrendingUp,
  Radio,
  ImagePlus,
  Clock,
  ExternalLink,
  Trash2,
  RotateCcw,
  Megaphone,
  CheckCircle2,
  AlertCircle,
  Send,
  Play,
  Layers,
  Plus,
  Calendar,
  Mic,
  Music,
} from 'lucide-react';
import type { AdminChannelItem, AdminAdvertItem } from './RadioAdminWorkspace';
import type {
  MusicPoolCatalogItem,
  PresenterRosterItem,
  TwoDaySchedulePayload,
} from './VisualTwoDayScheduleBoard';

export interface AdvertPoolAssetItem {
  id: number;
  imageUrl: string;
  label: string;
  brandHint: string | null;
  notes: string | null;
  status: 'available' | 'used' | 'archived';
  assignedAdvertId: number | null;
  assignedAdvertTitle: string | null;
  assignedAdvertBrand: string | null;
  placementChannelSlugs: string[];
  placementRationale: string | null;
  createdAt: string;
  usedAt: string | null;
}

export interface AdminFeedbackSummary {
  trendsDiscovered: Array<{ topicTitle: string; platformOrSource: string; recommendedChannelSlug?: string }>;
  channelsManaged: Array<{ slug: string; name: string; action: string; summary: string }>;
  topicsCreated: Array<{ topicId: number; channelSlug: string; title: string; durationMinutes: number }>;
  twoDaySchedule?: Array<{
    slotId: number;
    dayNumber: 1 | 2;
    scheduleDate: string;
    timeWindow: string;
    channelSlug: string;
    showTitle: string;
    presenterName: string;
    cohostName?: string | null;
    trackCount: number;
    musicGenreFocus?: string | null;
  }>;
  advertsCreated: Array<{
    advertId: number;
    poolId?: number;
    brandName: string;
    title: string;
    targetChannelSlugs: string[];
    matchedGenres: string[];
    placementRationale: string;
    imageUrl: string;
  }>;
  healthFindings: string[];
}

export interface AssistantChatEntry {
  role: 'admin' | 'ai';
  text: string;
  actions?: Array<{ name: string; result: unknown }>;
  sources?: Array<{ title: string; uri: string }>;
  feedbackSummary?: AdminFeedbackSummary;
}

interface AdminAiManagerConsoleProps {
  token: string | null;
  channels: AdminChannelItem[];
  adverts: AdminAdvertItem[];
  poolItems: AdvertPoolAssetItem[];
  twoDaySchedule?: TwoDaySchedulePayload;
  musicPoolTracks?: MusicPoolCatalogItem[];
  presenters?: PresenterRosterItem[];
  onOpenTwoDayBoard?: () => void;
  onRefresh: () => Promise<void> | void;
  onRefreshGlobal: () => void;
}

export const AdminAiManagerConsole: React.FC<AdminAiManagerConsoleProps> = ({
  token,
  channels,
  adverts,
  poolItems,
  twoDaySchedule,
  musicPoolTracks = [],
  presenters = [],
  onOpenTwoDayBoard,
  onRefresh,
  onRefreshGlobal,
}) => {
  const [aiMessage, setAiMessage] = useState('');
  const [aiHistory, setAiHistory] = useState<AssistantChatEntry[]>([]);
  const [busy, setBusy] = useState(false);

  // Autonomous Cycle controls
  const [focusArea, setFocusArea] = useState('all');
  const [allowCreateNewChannel, setAllowCreateNewChannel] = useState(true);
  const [synthesizeAdvertAudio, setSynthesizeAdvertAudio] = useState(true);

  // Adverts Pool upload controls
  const [poolBrandHint, setPoolBrandHint] = useState('');
  const [poolNotes, setPoolNotes] = useState('');
  const [poolUrlInput, setPoolUrlInput] = useState('');
  const [uploadingPool, setUploadingPool] = useState(false);
  const [poolProgress, setPoolProgress] = useState<{
    current: number;
    total: number;
    fileName: string;
  } | null>(null);
  const [poolFeedback, setPoolFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const authHeaders = (): Record<string, string> => {
    const h: Record<string, string> = {};
    if (token && token !== '__cookie__') {
      h.Authorization = `Bearer ${token}`;
    }
    return h;
  };

  const [poolFilterTab, setPoolFilterTab] = useState<'all' | 'available' | 'used'>('all');

  const availablePool = poolItems.filter((p) => p.status === 'available');
  const usedPool = poolItems.filter((p) => p.status === 'used');
  const filteredPoolItems = poolItems.filter((p) => {
    if (poolFilterTab === 'available') return p.status === 'available';
    if (poolFilterTab === 'used') return p.status === 'used';
    return true;
  });
  const total30MinTopics = channels.reduce((sum, ch) => sum + (ch.topics?.length || 0), 0);

  const runAssistantPrompt = async (promptText: string) => {
    const prompt = promptText.trim();
    if (!prompt || !token) return;

    const recentHistory = aiHistory.slice(-10).map((m) => ({
      role: m.role,
      text: m.text,
    }));

    setAiHistory((prev) => [...prev, { role: 'admin', text: prompt }]);
    setBusy(true);
    try {
      const res = await fetch('/api/admin/assistant', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...authHeaders(),
        },
        body: JSON.stringify({ message: prompt, history: recentHistory }),
      });
      const out = (await res.json()) as {
        reply?: string;
        actionsExecuted?: Array<{ name: string; result: unknown }>;
        sources?: Array<{ title: string; uri: string }>;
        feedbackSummary?: AdminFeedbackSummary;
        error?: string;
      };
      if (!res.ok) throw new Error(out.error || 'AI Manager request failed');
      setAiHistory((prev) => [
        ...prev,
        {
          role: 'ai',
          text: out.reply || 'Completed requested action.',
          actions: out.actionsExecuted || [],
          sources: out.sources || [],
          feedbackSummary: out.feedbackSummary,
        },
      ]);
      await onRefresh();
      onRefreshGlobal();
    } catch (e) {
      setAiHistory((prev) => [
        ...prev,
        { role: 'ai', text: e instanceof Error ? e.message : 'Network error executing AI Manager command' },
      ]);
    } finally {
      setBusy(false);
    }
  };

  const handleAssistantSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!aiMessage.trim()) return;
    const text = aiMessage;
    setAiMessage('');
    await runAssistantPrompt(text);
  };

  const handleRunAutonomousCycle = async () => {
    if (!token) return;
    const label = `Run Autonomous AI Manager Cycle (Focus: ${focusArea === 'all' ? 'All Zambia Trends' : focusArea})`;
    setAiHistory((prev) => [...prev, { role: 'admin', text: label }]);
    setBusy(true);
    try {
      const res = await fetch('/api/admin/ai-manager/auto-cycle', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...authHeaders(),
        },
        body: JSON.stringify({
          focusArea,
          maxPoolAdverts: 4,
          slotsPerDay: 5,
          allowCreateNewChannel,
          synthesizeAdvertAudio,
        }),
      });
      const out = (await res.json()) as {
        reply?: string;
        actionsExecuted?: Array<{ name: string; result: unknown }>;
        sources?: Array<{ title: string; uri: string }>;
        feedbackSummary?: AdminFeedbackSummary;
        error?: string;
      };
      if (!res.ok) throw new Error(out.error || 'Autonomous cycle failed');
      setAiHistory((prev) => [
        ...prev,
        {
          role: 'ai',
          text: out.reply || 'Autonomous AI Manager cycle completed.',
          actions: out.actionsExecuted || [],
          sources: out.sources || [],
          feedbackSummary: out.feedbackSummary,
        },
      ]);
      await onRefresh();
      onRefreshGlobal();
    } catch (e) {
      setAiHistory((prev) => [
        ...prev,
        { role: 'ai', text: e instanceof Error ? e.message : 'Autonomous cycle error' },
      ]);
    } finally {
      setBusy(false);
    }
  };

  const handleUploadPoolFiles = async (files: FileList | null) => {
    if (!files || files.length === 0 || !token) return;
    setUploadingPool(true);
    setPoolFeedback(null);
    setPoolProgress(null);

    const allSelected = Array.from(files);
    const MAX_BATCH = 40;
    const cappedFiles = allSelected.slice(0, MAX_BATCH);
    const overBatchLimit = Math.max(0, allSelected.length - MAX_BATCH);
    const skippedReasons: string[] = [];

    try {
      const uploadedItems: Array<{ imageUrl: string; label: string; brandHint?: string; notes?: string }> = [];

      for (let i = 0; i < cappedFiles.length; i++) {
        const file = cappedFiles[i];
        setPoolProgress({ current: i + 1, total: cappedFiles.length, fileName: file.name });

        if (file.size > 8 * 1024 * 1024) {
          skippedReasons.push(`${file.name} exceeds 8MB`);
          continue;
        }

        const uploadRes = await fetch('/api/media/upload', {
          method: 'POST',
          credentials: 'include',
          headers: {
            ...authHeaders(),
            'Content-Type': 'application/octet-stream',
            'x-upload-folder': 'adverts',
            'x-file-name': encodeURIComponent(file.name),
            'x-mime-type': file.type || 'image/jpeg',
          },
          body: file,
        });
        const uploadData = (await uploadRes.json().catch(() => ({}))) as { url?: string; error?: string };
        if (!uploadRes.ok || !uploadData.url) {
          skippedReasons.push(`${file.name}: ${uploadData.error || 'upload failed'}`);
          continue;
        }
        uploadedItems.push({
          imageUrl: uploadData.url,
          label: file.name.replace(/\.[^.]+$/, '').slice(0, 80),
          brandHint: poolBrandHint.trim() || undefined,
          notes: poolNotes.trim() || undefined,
        });
      }

      if (uploadedItems.length === 0) {
        throw new Error(skippedReasons[0] || 'No valid images could be uploaded to Adverts Pool');
      }

      const poolRes = await fetch('/api/admin/adverts/pool', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...authHeaders(),
        },
        body: JSON.stringify({ images: uploadedItems }),
      });
      const poolData = (await poolRes.json().catch(() => ({}))) as { createdCount?: number; error?: string };
      if (!poolRes.ok) throw new Error(poolData.error || 'Could not save images to Adverts Pool');

      const warnings: string[] = [];
      if (overBatchLimit > 0) warnings.push(`${overBatchLimit} extra file(s) beyond 40/batch limit omitted`);
      if (skippedReasons.length > 0) warnings.push(`${skippedReasons.length} skipped (${skippedReasons[0]})`);

      setPoolFeedback({
        type: 'ok',
        text:
          `Added ${poolData.createdCount || uploadedItems.length} image(s) permanently to the Adverts Pool.` +
          (warnings.length > 0 ? ` (${warnings.join('; ')})` : ''),
      });
      setPoolBrandHint('');
      setPoolNotes('');
      await onRefresh();
      onRefreshGlobal();
    } catch (e) {
      setPoolFeedback({
        type: 'err',
        text: e instanceof Error ? e.message : 'Failed uploading pool images',
      });
    } finally {
      setUploadingPool(false);
      setPoolProgress(null);
    }
  };

  const handleAddPoolUrl = async () => {
    const cleaned = poolUrlInput.trim();
    if (!cleaned.startsWith('https://')) {
      setPoolFeedback({ type: 'err', text: 'Image URL must start with https://' });
      return;
    }
    setUploadingPool(true);
    setPoolFeedback(null);
    try {
      const res = await fetch('/api/admin/adverts/pool', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...authHeaders(),
        },
        body: JSON.stringify({
          imageUrl: cleaned,
          label: poolBrandHint.trim() || 'Online Pool Image',
          brandHint: poolBrandHint.trim() || undefined,
          notes: poolNotes.trim() || undefined,
        }),
      });
      const out = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(out.error || 'Could not add URL to pool');
      setPoolUrlInput('');
      setPoolBrandHint('');
      setPoolNotes('');
      setPoolFeedback({ type: 'ok', text: 'Added online image URL to Adverts Pool.' });
      await onRefresh();
    } catch (e) {
      setPoolFeedback({ type: 'err', text: e instanceof Error ? e.message : 'Failed to add URL' });
    } finally {
      setUploadingPool(false);
    }
  };

  const handleClearAllAdverts = async () => {
    if (!window.confirm('Are you sure you want to delete ALL adverts and adverts pool assets?')) return;
    setUploadingPool(true);
    setPoolFeedback(null);
    try {
      const res = await fetch('/api/admin/adverts/clear-all', {
        method: 'POST',
        credentials: 'include',
        headers: { ...authHeaders() },
      });
      const out = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(out.error || 'Failed to clear adverts');
      setPoolFeedback({ type: 'ok', text: 'All adverts and adverts pool items deleted successfully.' });
      await onRefresh();
      onRefreshGlobal();
    } catch (e) {
      setPoolFeedback({ type: 'err', text: e instanceof Error ? e.message : 'Failed clearing adverts' });
    } finally {
      setUploadingPool(false);
    }
  };

  const handlePoolStatusReset = async (poolId: number) => {
    try {
      await fetch(`/api/admin/adverts/pool/${poolId}`, {
        method: 'PATCH',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', ...authHeaders() },
        body: JSON.stringify({ status: 'available' }),
      });
      await onRefresh();
    } catch {
      // ignore
    }
  };

  const handlePoolDelete = async (poolId: number) => {
    try {
      await fetch(`/api/admin/adverts/pool/${poolId}`, {
        method: 'DELETE',
        credentials: 'include',
        headers: authHeaders(),
      });
      await onRefresh();
    } catch {
      // ignore
    }
  };

  return (
    <div className="space-y-5">
      {/* Top Executive Metrics Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="glass-card rounded-2xl p-4 flex items-center justify-between gap-2">
          <div>
            <div className="text-[11px] uppercase tracking-wider text-[#B9AECB]">Active Channels</div>
            <div className="font-mono-num text-2xl font-extrabold text-white mt-0.5">
              {channels.filter((c) => c.is_active === 1).length}
            </div>
          </div>
          <Radio className="h-6 w-6 text-amber-400 shrink-0" />
        </div>
        <div className="glass-card rounded-2xl p-4 flex items-center justify-between gap-2">
          <div>
            <div className="text-[11px] uppercase tracking-wider text-[#B9AECB]">30-Min Topics Live</div>
            <div className="font-mono-num text-2xl font-extrabold text-emerald-400 mt-0.5">{total30MinTopics}</div>
          </div>
          <Clock className="h-6 w-6 text-emerald-400 shrink-0" />
        </div>
        <div className="glass-card rounded-2xl p-4 flex items-center justify-between gap-2">
          <div>
            <div className="text-[11px] uppercase tracking-wider text-[#B9AECB]">Pool Ready Images</div>
            <div className="font-mono-num text-2xl font-extrabold text-amber-300 mt-0.5">{availablePool.length}</div>
          </div>
          <ImagePlus className="h-6 w-6 text-amber-300 shrink-0" />
        </div>
        <div className="glass-card rounded-2xl p-4 flex items-center justify-between gap-2">
          <div>
            <div className="text-[11px] uppercase tracking-wider text-[#B9AECB]">2-Day AI Lineup</div>
            <div className="font-mono-num text-2xl font-extrabold text-amber-300 mt-0.5">
              {twoDaySchedule?.summary.totalSlots || 0} Shows
            </div>
            <div className="text-[10px] text-white/60">
              {musicPoolTracks.length} songs · {presenters.length} hosts
            </div>
          </div>
          <Calendar className="h-6 w-6 text-amber-300 shrink-0" />
        </div>
      </div>

      {/* 2-Day Schedule & Visual Board Shortcut Banner */}
      {twoDaySchedule && (
        <div className="glass-card rounded-2xl p-4 border border-amber-400/25 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-xl bg-amber-400/20 border border-amber-400/35 flex items-center justify-center shrink-0">
              <Calendar className="h-5 w-5 text-amber-300" />
            </div>
            <div>
              <div className="text-xs font-bold text-white">
                48-Hour Broadcast Advance Plan ({twoDaySchedule.day1Date} &amp; {twoDaySchedule.day2Date})
              </div>
              <div className="text-[11px] text-[#B9AECB]">
                {twoDaySchedule.summary.approvedCount}/{twoDaySchedule.summary.totalSlots} shows approved · {twoDaySchedule.summary.pendingCount} awaiting admin review
              </div>
            </div>
          </div>
          {onOpenTwoDayBoard && (
            <button
              type="button"
              onClick={onOpenTwoDayBoard}
              className="min-h-[38px] px-4 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-extrabold text-xs shrink-0"
            >
              Open Visual 2-Day Schedule Board
            </button>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* LEFT COLUMN: Autonomous Manager Trigger + Adverts Image Pool */}
        <div className="xl:col-span-5 space-y-5">
          {/* Autonomous Auto-Pilot Card */}
          <div className="glass-card rounded-3xl p-5 space-y-4 border border-emerald-400/25">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="font-display text-base font-bold text-white flex items-center gap-2">
                  <Sparkles className="h-5 w-5 text-emerald-400" />
                  <span>Autonomous AI Manager Cycle</span>
                </h2>
                <p className="text-xs text-[#B9AECB] mt-1 leading-relaxed">
                  Searches trending Zambian social media &amp; news online, manages channels, schedules 30-min topics, and turns available Adverts Pool images into placed radio adverts.
                </p>
              </div>
            </div>

            <div className="space-y-2.5 text-xs">
              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-white/70 mb-1">
                  Zambia Trend Focus Area
                </label>
                <select
                  value={focusArea}
                  onChange={(e) => setFocusArea(e.target.value)}
                  className="w-full min-h-[40px] rounded-xl bg-[#161622] border border-white/15 px-3 text-xs text-white"
                >
                  <option value="all">All Trending Zambia Social &amp; News (TikTok, Facebook, X)</option>
                  <option value="TikTok & Facebook Zambia Viral">TikTok &amp; Facebook Zambia Viral</option>
                  <option value="Zed Music, Youth & Campus Culture">Zed Music, Youth &amp; Campus Culture</option>
                  <option value="Kwacha, Business & Agribusiness Zambia">Kwacha, Business &amp; Agribusiness</option>
                  <option value="FAZ Super League & Zambian Sports">FAZ Super League &amp; Sports</option>
                </select>
              </div>

              <label className="flex items-center gap-2 cursor-pointer select-none text-white/85">
                <input
                  type="checkbox"
                  checked={allowCreateNewChannel}
                  onChange={(e) => setAllowCreateNewChannel(e.target.checked)}
                  className="rounded border-white/25 bg-black/40 text-emerald-400"
                />
                <span>Allow creating a new channel if major trend gap found</span>
              </label>

              <label className="flex items-center gap-2 cursor-pointer select-none text-white/85">
                <input
                  type="checkbox"
                  checked={synthesizeAdvertAudio}
                  onChange={(e) => setSynthesizeAdvertAudio(e.target.checked)}
                  className="rounded border-white/25 bg-black/40 text-emerald-400"
                />
                <span>Synthesize 30s spoken AI voiceover for pool adverts</span>
              </label>
            </div>

            <button
              type="button"
              disabled={busy}
              onClick={() => void handleRunAutonomousCycle()}
              className="w-full min-h-[46px] px-4 rounded-2xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-slate-950 font-extrabold text-xs sm:text-sm flex items-center justify-center gap-2 shadow-lg transition-colors"
            >
              <Play className="h-4 w-4 fill-current" />
              <span>{busy ? 'AI Manager Running Autonomous Cycle...' : 'Run Full AI Manager Cycle Now'}</span>
            </button>
          </div>

          {/* Adverts Image Pool Panel */}
          <div className="glass-card rounded-3xl p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="font-display text-base font-bold text-white flex items-center gap-2">
                  <ImagePlus className="h-5 w-5 text-amber-400" />
                  <span>Adverts Image Pool</span>
                </h3>
                <p className="text-[11px] text-[#B9AECB]">
                  Upload brand/product photos here. AI pulls from this pool, picks the best radio channels &amp; genres, and publishes adverts.
                </p>
              </div>
              <span className="px-2.5 py-1 rounded-xl bg-amber-400/15 border border-amber-400/30 text-[11px] font-bold text-amber-200 shrink-0">
                {availablePool.length} ready · {usedPool.length} used
              </span>
            </div>

            {poolFeedback && (
              <div
                className={`rounded-xl p-2.5 text-xs flex items-center gap-2 ${
                  poolFeedback.type === 'ok'
                    ? 'bg-emerald-500/20 border border-emerald-400/35 text-emerald-200'
                    : 'bg-rose-500/20 border border-rose-400/35 text-rose-200'
                }`}
              >
                {poolFeedback.type === 'ok' ? (
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                ) : (
                  <AlertCircle className="h-4 w-4 shrink-0" />
                )}
                <span>{poolFeedback.text}</span>
              </div>
            )}

            <div className="space-y-2.5 bg-white/5 rounded-2xl p-3.5 border border-white/10">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input
                  type="text"
                  value={poolBrandHint}
                  onChange={(e) => setPoolBrandHint(e.target.value)}
                  placeholder="Optional Brand Hint (e.g. Trade Kings)"
                  className="min-h-[38px] rounded-xl bg-black/30 border border-white/15 px-3 text-xs text-white placeholder:text-white/40"
                />
                <input
                  type="text"
                  value={poolNotes}
                  onChange={(e) => setPoolNotes(e.target.value)}
                  placeholder="Optional Offer / Notes"
                  className="min-h-[38px] rounded-xl bg-black/30 border border-white/15 px-3 text-xs text-white placeholder:text-white/40"
                />
              </div>

              <label className="w-full min-h-[48px] px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-xs flex flex-col items-center justify-center gap-0.5 cursor-pointer transition-colors text-center">
                <div className="flex items-center gap-2">
                  <ImagePlus className="h-4 w-4" />
                  <span>
                    {uploadingPool && poolProgress
                      ? `Uploading ${poolProgress.current} of ${poolProgress.total}: ${poolProgress.fileName}`
                      : uploadingPool
                      ? 'Saving to Adverts Pool...'
                      : 'Bulk Upload Images to Adverts Pool'}
                  </span>
                </div>
                {!uploadingPool && (
                  <span className="text-[10px] font-semibold text-slate-900/75">
                    Select up to 40 brand/product photos at once (PNG/JPG/WebP, max 8MB each)
                  </span>
                )}
                <input
                  type="file"
                  accept="image/*"
                  multiple
                  disabled={uploadingPool}
                  onChange={(e) => {
                    void handleUploadPoolFiles(e.target.files);
                    e.target.value = '';
                  }}
                  className="hidden"
                />
              </label>

              <div className="flex gap-2">
                <input
                  type="url"
                  value={poolUrlInput}
                  onChange={(e) => setPoolUrlInput(e.target.value)}
                  placeholder="Or paste https:// image URL into pool..."
                  className="flex-1 min-h-[38px] rounded-xl bg-black/30 border border-white/15 px-3 text-xs text-white placeholder:text-white/40"
                />
                <button
                  type="button"
                  disabled={uploadingPool || !poolUrlInput.trim()}
                  onClick={() => void handleAddPoolUrl()}
                  className="min-h-[38px] px-3 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-xs font-semibold text-white flex items-center gap-1 disabled:opacity-40"
                >
                  <Plus className="h-3.5 w-3.5" /> Add
                </button>
              </div>
            </div>

            {availablePool.length > 0 && (
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  void runAssistantPrompt(
                    `Inspect all ${availablePool.length} available image(s) in the Adverts Image Pool, decide which radio channels and music genres each will perform best on, automatically create and publish live adverts (maxCount=5), and explain your placement decisions.`
                  )
                }
                className="w-full min-h-[40px] px-3 rounded-xl bg-amber-400/20 hover:bg-amber-400/30 border border-amber-400/40 text-amber-200 font-bold text-xs flex items-center justify-center gap-1.5"
              >
                <Megaphone className="h-3.5 w-3.5" />
                <span>Let AI Auto-Place All {availablePool.length} Available Pool Image(s)</span>
              </button>
            )}

            {(poolItems.length > 0 || adverts.length > 0) && (
              <button
                type="button"
                disabled={uploadingPool}
                onClick={() => void handleClearAllAdverts()}
                className="w-full min-h-[38px] px-3 rounded-xl bg-rose-500/20 hover:bg-rose-500/30 border border-rose-400/35 text-rose-200 font-bold text-xs flex items-center justify-center gap-1.5 transition-colors"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Delete All Adverts &amp; Adverts Pool Assets</span>
              </button>
            )}

            {/* Pool Asset Filter Tabs */}
            <div className="flex items-center gap-1.5 pt-1">
              {(
                [
                  { key: 'all' as const, label: `All (${poolItems.length})` },
                  { key: 'available' as const, label: `Available (${availablePool.length})` },
                  { key: 'used' as const, label: `Used (${usedPool.length})` },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setPoolFilterTab(tab.key)}
                  className={`px-3 py-1 rounded-xl text-xs font-bold border transition-colors ${
                    poolFilterTab === tab.key
                      ? 'bg-amber-400/25 border-amber-400 text-amber-200'
                      : 'bg-white/5 border-white/10 text-white/65 hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="space-y-2.5 max-h-[420px] overflow-y-auto pr-1">
              {filteredPoolItems.length === 0 && (
                <div className="text-xs text-white/55 text-center py-6 bg-white/5 rounded-2xl border border-dashed border-white/15">
                  {poolItems.length === 0
                    ? 'No images in Adverts Pool yet. Upload product or brand photos above for AI to place automatically.'
                    : 'No images match this filter.'}
                </div>
              )}

              {filteredPoolItems.map((item) => (
                <div
                  key={item.id}
                  className="rounded-2xl bg-black/35 border border-white/10 p-3 flex gap-3 items-start text-xs"
                >
                  <img
                    src={item.imageUrl}
                    alt={item.label}
                    referrerPolicy="no-referrer"
                    className="h-16 w-16 rounded-xl object-cover border border-white/15 shrink-0"
                  />
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-white truncate">
                        <span className="font-mono-num text-white/55">#{item.id}</span> ·{' '}
                        {item.brandHint || item.label || 'Pool Asset'}
                      </span>
                      <span
                        className={`text-[11px] font-semibold uppercase shrink-0 ${
                          item.status === 'available' ? 'text-emerald-300' : 'text-amber-300'
                        }`}
                      >
                        {item.status === 'available'
                          ? 'Available'
                          : item.assignedAdvertId
                          ? `Advert #${item.assignedAdvertId}`
                          : item.status}
                      </span>
                    </div>

                    {item.notes && <div className="text-[11px] text-white/65 truncate">{item.notes}</div>}

                    {item.placementChannelSlugs.length > 0 && (
                      <div className="text-[11px] text-amber-200 font-medium truncate pt-0.5">
                        {item.placementChannelSlugs.map((slug) => `@${slug}`).join(' · ')}
                      </div>
                    )}

                    {item.placementRationale && (
                      <p className="text-[11px] text-emerald-200/90 leading-snug line-clamp-2">
                        {item.placementRationale}
                      </p>
                    )}

                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {item.status === 'available' ? (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            void runAssistantPrompt(
                              `Pull Adverts Pool image #${item.id} ("${item.brandHint || item.label}"), decide which radio channels and music genres it fits best, auto-create the advert, and give me placement feedback.`
                            )
                          }
                          className="px-2.5 py-1 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-200 font-semibold text-[11px]"
                        >
                          AI Place Now
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => void handlePoolStatusReset(item.id)}
                          className="px-2 py-1 rounded-lg bg-white/10 hover:bg-white/15 text-white/80 text-[11px] flex items-center gap-1"
                        >
                          <RotateCcw className="h-3 w-3" /> Reuse
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => void handlePoolDelete(item.id)}
                        className="px-2 py-1 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 text-rose-200 text-[11px] flex items-center gap-1"
                      >
                        <Trash2 className="h-3 w-3" /> Delete
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* RIGHT COLUMN: AI Manager Console & Admin Feedback */}
        <div className="xl:col-span-7 glass-card rounded-3xl p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-white/10 pb-3">
            <div>
              <h2 className="font-display text-lg font-bold text-white flex items-center gap-2">
                <Bot className="h-5 w-5 text-emerald-400" />
                <span>Zoin Full AI Radio &amp; Adverts Manager</span>
              </h2>
              <p className="text-xs text-[#B9AECB]">
                Researches live Zambian social media trends, creates &amp; manages channels, crafts 30-min topics, pulls Adverts Pool images with optimal placement decisions, and gives executive feedback.
              </p>
            </div>
            {aiHistory.length > 0 && (
              <button
                type="button"
                onClick={() => setAiHistory([])}
                className="min-h-[34px] px-3 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-[11px] font-semibold text-white/80 shrink-0 self-start sm:self-auto"
              >
                Clear Chat
              </button>
            )}
          </div>

          {/* Quick Manager Directives */}
          <div className="space-y-2">
            <div className="text-[11px] font-bold uppercase tracking-wider text-white/65">
              Quick Autonomous Directives
            </div>
            <div className="flex flex-wrap gap-2">
              {[
                {
                  label: 'Schedule 2 Days of Shows (Music + Presenters)',
                  prompt:
                    'Search online for trending topics in Zambia right now, then build a full 2-DAY show schedule (Day 1 Today CAT + Day 2 Tomorrow CAT) assigning each show a real Presenter & Co-host from the roster and exact songs drawn from the Music Pool, ready for admin visual review.',
                },
                {
                  label: 'Scan Zambia Social Trends & Make 30m Topics',
                  prompt:
                    'Search online for what is trending on Zambian social media right now (Facebook, TikTok, X) and Zambian search, pick the best channels, create 2 rich 30-minute radio topics grounded in those trends with assigned presenters and music tracks, and give me admin feedback.',
                },
                {
                  label: 'Place Adverts Pool Images',
                  prompt:
                    'Check the Adverts Image Pool, pull available uploaded images, inspect each one, decide which radio channels and music genres they will do best on, publish the adverts automatically, and explain why.',
                },
                {
                  label: 'Audit All Radio Channels',
                  prompt:
                    'Run a full channel health audit across all Zoin radio channels, check topics, 2-day schedule coverage, and advert coverage, update any stale channel or fill gaps with 30-min trending topics, and report detailed feedback.',
                },
              ].map((q) => (
                <button
                  key={q.label}
                  type="button"
                  disabled={busy}
                  onClick={() => void runAssistantPrompt(q.prompt)}
                  className="px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-[11px] font-semibold text-amber-200 transition-colors"
                >
                  {q.label}
                </button>
              ))}
            </div>
          </div>

          {/* Chat Feed */}
          <div className="space-y-3 max-h-[34rem] overflow-y-auto pr-1">
            {aiHistory.length === 0 && (
              <div className="rounded-2xl bg-white/5 border border-white/10 p-4 text-xs text-white/75 space-y-2">
                <div className="font-semibold text-white flex items-center gap-1.5">
                  <TrendingUp className="h-4 w-4 text-emerald-400" />
                  <span>AI Manager Ready for Autonomous Operations</span>
                </div>
                <p className="leading-relaxed">
                  Click <strong>Run Full AI Manager Cycle Now</strong> on the left or pick a directive above. Upload brand images to the <strong>Adverts Image Pool</strong> anytime and instruct the manager to inspect, match, and deploy them across your radio stations.
                </p>
              </div>
            )}

            {aiHistory.map((m, idx) => (
              <div
                key={idx}
                className={`rounded-2xl p-4 text-xs space-y-3 ${
                  m.role === 'admin'
                    ? 'bg-orange-500/15 border border-orange-400/25 text-white ml-4 sm:ml-8'
                    : 'bg-white/5 border border-white/10 text-white/95 mr-0 sm:mr-4'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-white">
                    {m.role === 'admin' ? 'Admin Directive' : 'Zoin AI Manager Feedback'}
                  </span>
                  {m.actions && m.actions.length > 0 && (
                    <span className="font-mono-num text-[10px] text-emerald-300">
                      {m.actions.length} tool(s) executed
                    </span>
                  )}
                </div>

                <div className="whitespace-pre-wrap leading-relaxed">{m.text}</div>

                {/* Structured Admin Feedback Cards */}
                {m.feedbackSummary && (
                  <div className="space-y-3 pt-2 border-t border-white/10">
                    {m.feedbackSummary.trendsDiscovered.length > 0 && (
                      <div className="space-y-1.5">
                        <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-300 flex items-center gap-1">
                          <TrendingUp className="h-3.5 w-3.5" /> Zambia Trends Discovered
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          {m.feedbackSummary.trendsDiscovered.map((tr, tIdx) => (
                            <div key={tIdx} className="rounded-xl bg-black/30 border border-white/10 p-2.5">
                              <div className="font-semibold text-white">{tr.topicTitle}</div>
                              <div className="text-[10px] text-amber-200 mt-0.5">
                                {tr.platformOrSource}
                                {tr.recommendedChannelSlug ? ` -> @${tr.recommendedChannelSlug}` : ''}
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {m.feedbackSummary.twoDaySchedule && m.feedbackSummary.twoDaySchedule.length > 0 && (
                      <div className="space-y-1.5">
                        <div className="text-[11px] font-bold uppercase tracking-wider text-amber-300 flex items-center gap-1">
                          <Calendar className="h-3.5 w-3.5" /> 2-Day Show Lineup (Presenters &amp; Music Pool)
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          {m.feedbackSummary.twoDaySchedule.map((sl) => (
                            <div
                              key={sl.slotId}
                              className="rounded-xl bg-black/35 border border-amber-400/20 p-2.5 space-y-1"
                            >
                              <div className="flex items-center justify-between gap-1 text-[10px]">
                                <span className="px-1.5 py-0.5 rounded bg-amber-400/20 text-amber-200 font-bold">
                                  Day {sl.dayNumber} · {sl.timeWindow}
                                </span>
                                <span className="text-white/60">@{sl.channelSlug}</span>
                              </div>
                              <div className="font-semibold text-white line-clamp-1">{sl.showTitle}</div>
                              <div className="flex flex-wrap items-center gap-2 text-[10px] text-emerald-300">
                                <span className="inline-flex items-center gap-1">
                                  <Mic className="h-3 w-3" /> {sl.presenterName}
                                  {sl.cohostName ? ` & ${sl.cohostName}` : ''}
                                </span>
                                <span className="inline-flex items-center gap-1 text-amber-200">
                                  <Music className="h-3 w-3" /> {sl.trackCount} Pool Songs
                                </span>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {(m.feedbackSummary.channelsManaged.length > 0 || m.feedbackSummary.topicsCreated.length > 0) && (
                      <div className="space-y-1.5">
                        <div className="text-[11px] font-bold uppercase tracking-wider text-amber-300 flex items-center gap-1">
                          <Layers className="h-3.5 w-3.5" /> Channels &amp; 30-Minute Topics Created
                        </div>
                        <div className="space-y-1.5">
                          {m.feedbackSummary.channelsManaged.map((ch, cIdx) => (
                            <div
                              key={`ch-${cIdx}`}
                              className="rounded-xl bg-black/30 border border-white/10 px-3 py-2 flex items-center justify-between gap-2"
                            >
                              <span className="font-semibold text-white">{ch.name || ch.slug}</span>
                              <span className="px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 text-[10px] font-bold uppercase">
                                {ch.action}
                              </span>
                            </div>
                          ))}
                          {m.feedbackSummary.topicsCreated.map((tp, tIdx) => (
                            <div
                              key={`tp-${tIdx}`}
                              className="rounded-xl bg-black/30 border border-emerald-400/20 px-3 py-2 flex items-center justify-between gap-2"
                            >
                              <div className="min-w-0">
                                <div className="font-semibold text-white truncate">{tp.title}</div>
                                <div className="text-[10px] text-[#B9AECB]">
                                  Channel: @{tp.channelSlug} · Topic #{tp.topicId}
                                </div>
                              </div>
                              <span className="px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 text-[10px] font-bold shrink-0">
                                {tp.durationMinutes}m Topic
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {m.feedbackSummary.advertsCreated.length > 0 && (
                      <div className="space-y-1.5">
                        <div className="text-[11px] font-bold uppercase tracking-wider text-orange-300 flex items-center gap-1">
                          <Megaphone className="h-3.5 w-3.5" /> Pool Adverts Created &amp; Placement Rationale
                        </div>
                        <div className="space-y-2">
                          {m.feedbackSummary.advertsCreated.map((ad, aIdx) => (
                            <div
                              key={`ad-${aIdx}`}
                              className="rounded-xl bg-black/35 border border-amber-400/25 p-3 flex gap-3 items-start"
                            >
                              <img
                                src={ad.imageUrl}
                                alt={ad.title}
                                referrerPolicy="no-referrer"
                                className="h-14 w-14 rounded-lg object-cover border border-white/15 shrink-0"
                              />
                              <div className="min-w-0 flex-1 space-y-1">
                                <div className="font-semibold text-white">
                                  {ad.brandName} — {ad.title} <span className="font-mono-num text-white/55">(Advert #{ad.advertId})</span>
                                </div>
                                <div className="text-[11px] text-amber-200">
                                  {ad.targetChannelSlugs.map((slug) => `@${slug}`).join(' · ')}
                                  {ad.matchedGenres.length > 0 ? (
                                    <span className="text-white/65"> · {ad.matchedGenres.join(', ')}</span>
                                  ) : null}
                                </div>
                                <p className="text-[11px] text-emerald-200 leading-snug">{ad.placementRationale}</p>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {m.feedbackSummary.healthFindings.length > 0 && (
                      <div className="rounded-xl bg-black/25 border border-white/10 p-2.5 space-y-1">
                        <div className="text-[10px] font-bold uppercase tracking-wider text-white/70">
                          Channel Health Check Notes
                        </div>
                        {m.feedbackSummary.healthFindings.map((f, fIdx) => (
                          <div key={fIdx} className="text-[11px] text-white/80">
                            • {f}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {m.sources && m.sources.length > 0 && (
                  <div className="pt-2 border-t border-white/10 space-y-1">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-white/60">
                      Verified Online Sources
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {m.sources.map((src, sIdx) => (
                        <a
                          key={sIdx}
                          href={src.uri}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-white/10 hover:bg-white/15 text-[10px] text-emerald-300 max-w-[240px]"
                          title={src.uri}
                        >
                          <span className="truncate">{src.title || src.uri}</span>
                          <ExternalLink className="h-2.5 w-2.5 shrink-0" />
                        </a>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>

          {/* Command Composer */}
          <form onSubmit={handleAssistantSubmit} className="flex flex-col sm:flex-row gap-2 items-stretch sm:items-end pt-1">
            <textarea
              rows={3}
              value={aiMessage}
              onChange={(e) => setAiMessage(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  void handleAssistantSubmit(e as unknown as React.FormEvent);
                }
              }}
              placeholder="Instruct your AI Radio & Adverts Manager (e.g. search TikTok Zambia trends and create a 30-min topic on campus-youth, or place pool images on the highest-fit channels)..."
              className="flex-1 rounded-xl bg-white/5 border border-white/15 px-3.5 py-2.5 text-sm text-white resize-y min-h-[76px]"
            />
            <button
              type="submit"
              disabled={busy || !aiMessage.trim()}
              className="min-h-[46px] px-5 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-slate-950 font-bold text-sm shrink-0 flex items-center justify-center gap-1.5"
            >
              <Send className="h-4 w-4" />
              <span>{busy ? 'Running...' : 'Send'}</span>
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};
