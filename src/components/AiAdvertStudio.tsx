import React, { useState } from 'react';
import {
  Sparkles,
  Megaphone,
  Check,
  AlertCircle,
  Upload,
  ImagePlus,
  X,
  Music,
  Volume2,
  Plus,
} from 'lucide-react';
import { CANONICAL_MUSIC_GENRES } from '../../shared/musicGenres';
import { RadioAdvert } from '../types';

interface AiAdvertStudioProps {
  token: string | null;
  campaigns?: Array<Record<string, unknown>>;
  onRefresh: () => void;
  onOpenAuth: (mode: 'login' | 'admin') => void;
}

export const AiAdvertStudio: React.FC<AiAdvertStudioProps> = ({
  token,
  campaigns = [],
  onRefresh,
  onOpenAuth,
}) => {
  const [brandName, setBrandName] = useState('');
  const [productName, setProductName] = useState('');
  const [campaignGoal, setCampaignGoal] = useState('');
  const [targetAudience, setTargetAudience] = useState('Zambian shoppers & commuters');
  const [languageFocus, setLanguageFocus] = useState('English with Nyanja / Bemba radio energy');
  const [claimCode, setClaimCode] = useState('');
  const [juzzupReward, setJuzzupReward] = useState('2');
  const [campaignId, setCampaignId] = useState('');
  const [ctaType, setCtaType] = useState<'CODE' | 'USSD' | 'WHATSAPP' | 'MOMO_PAY'>('CODE');
  const [ctaValue, setCtaValue] = useState('');
  const [targetGenres, setTargetGenres] = useState<string[]>([]);
  const [imageUrls, setImageUrls] = useState<string[]>([]);
  const [manualImageUrl, setManualImageUrl] = useState('');
  const [uploadingImages, setUploadingImages] = useState(false);
  const [synthesizeAudio, setSynthesizeAudio] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [createdAdvert, setCreatedAdvert] = useState<RadioAdvert | null>(null);

  const authHeaders = (): Record<string, string> => {
    const h: Record<string, string> = {};
    if (token && token !== '__cookie__') {
      h.Authorization = `Bearer ${token}`;
    }
    return h;
  };

  const handleUploadBrandImages = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    if (!token) {
      onOpenAuth('admin');
      return;
    }
    setUploadingImages(true);
    setFeedback(null);
    try {
      const uploaded: string[] = [];
      const remainingSlots = Math.max(0, 8 - imageUrls.length);
      for (const file of Array.from(files).slice(0, remainingSlots)) {
        const res = await fetch('/api/media/upload', {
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
        const out = (await res.json().catch(() => ({}))) as { url?: string; error?: string };
        if (!res.ok || !out.url) {
          throw new Error(out.error || `Failed uploading ${file.name}`);
        }
        uploaded.push(out.url);
      }
      setImageUrls((prev) => Array.from(new Set([...prev, ...uploaded])).slice(0, 8));
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Image upload failed' });
    } finally {
      setUploadingImages(false);
    }
  };

  const handleAddImageUrl = () => {
    const cleaned = manualImageUrl.trim();
    if (!cleaned.startsWith('https://')) {
      setFeedback({ type: 'err', text: 'External image URL must start with https://' });
      return;
    }
    setImageUrls((prev) => Array.from(new Set([...prev, cleaned])).slice(0, 8));
    setManualImageUrl('');
  };

  const toggleGenre = (genre: string) => {
    setTargetGenres((prev) => (prev.includes(genre) ? prev.filter((g) => g !== genre) : [...prev, genre]));
  };

  const handleGenerateAdvert = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) {
      onOpenAuth('admin');
      return;
    }
    if (!brandName.trim() || !campaignGoal.trim()) {
      setFeedback({ type: 'err', text: 'Brand name and campaign goal are required.' });
      return;
    }

    setGenerating(true);
    setFeedback(null);
    setCreatedAdvert(null);

    try {
      const res = await fetch('/api/admin/adverts/ai-generate-fresh', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...authHeaders(),
        },
        body: JSON.stringify({
          brandName: brandName.trim(),
          productName: productName.trim() || undefined,
          campaignGoal: campaignGoal.trim(),
          targetAudience: targetAudience.trim() || undefined,
          languageFocus: languageFocus.trim() || undefined,
          imageUrls,
          targetGenres,
          claimCode: claimCode.trim() || undefined,
          juzzupReward: Number(juzzupReward || 2),
          campaignId: campaignId ? Number(campaignId) : null,
          synthesizeAudio,
          ctaType,
          ctaValue: ctaValue.trim() || undefined,
        }),
      });

      const out = (await res.json().catch(() => ({}))) as { advert?: RadioAdvert; error?: string };
      if (!res.ok || !out.advert) {
        throw new Error(out.error || 'AI advert generation failed');
      }

      setCreatedAdvert(out.advert);
      setFeedback({
        type: 'ok',
        text: `Generated and published "${out.advert.title}" live to Zoin Radio rotation!`,
      });
      setBrandName('');
      setProductName('');
      setCampaignGoal('');
      setClaimCode('');
      setCtaValue('');
      setImageUrls([]);
      onRefresh();
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Network error generating advert',
      });
    } finally {
      setGenerating(false);
    }
  };

  return (
    <div className="rounded-3xl bg-[#12121A] border border-white/10 p-5 sm:p-7 text-white space-y-5 shadow-2xl">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-white/10 pb-4">
        <div>
          <h3 className="font-display text-lg font-extrabold tracking-tight flex items-center gap-2">
            <Megaphone className="h-5 w-5 text-amber-400" />
            <span>AI Radio Advert Studio</span>
          </h3>
          <p className="text-xs text-[#9E97B0] mt-1">
            Craft grounded Zambian radio copy, music-correlated targeting, custom visual artwork, and 30s voiceover spots live to air.
          </p>
        </div>
        <span className="px-3 py-1 rounded-xl bg-amber-400/15 border border-amber-400/35 text-amber-300 text-xs font-bold self-start sm:self-auto">
          Live Broadcast Engine
        </span>
      </div>

      {feedback && (
        <div
          className={`rounded-2xl p-3.5 text-xs font-semibold flex items-center gap-2 ${
            feedback.type === 'ok'
              ? 'bg-emerald-500/20 border border-emerald-400/40 text-emerald-200'
              : 'bg-rose-500/20 border border-rose-400/40 text-rose-200'
          }`}
        >
          {feedback.type === 'ok' ? <Check className="h-4 w-4 shrink-0" /> : <AlertCircle className="h-4 w-4 shrink-0" />}
          <span>{feedback.text}</span>
        </div>
      )}

      <form onSubmit={handleGenerateAdvert} className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-white/70 mb-1.5">Brand / Advertiser *</label>
            <input
              type="text"
              value={brandName}
              onChange={(e) => setBrandName(e.target.value)}
              placeholder="e.g. Zambezi Fresh Foods"
              required
              className="w-full min-h-[44px] rounded-xl bg-[#181824] border border-white/15 px-3.5 text-xs text-white placeholder:text-white/40 focus:outline-none focus:border-amber-400"
            />
          </div>

          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-white/70 mb-1.5">Product / Offer</label>
            <input
              type="text"
              value={productName}
              onChange={(e) => setProductName(e.target.value)}
              placeholder="e.g. Weekend Family Pack"
              className="w-full min-h-[44px] rounded-xl bg-[#181824] border border-white/15 px-3.5 text-xs text-white placeholder:text-white/40 focus:outline-none focus:border-amber-400"
            />
          </div>
        </div>

        <div>
          <label className="block text-[11px] font-bold uppercase tracking-wider text-white/70 mb-1.5">Campaign Goal &amp; Key Details *</label>
          <textarea
            value={campaignGoal}
            onChange={(e) => setCampaignGoal(e.target.value)}
            placeholder="Describe the promotion, pricing highlight, participating stores, or call to action..."
            rows={3}
            required
            className="w-full rounded-xl bg-[#181824] border border-white/15 p-3.5 text-xs text-white placeholder:text-white/40 focus:outline-none focus:border-amber-400"
          />
        </div>

        {/* Optional Brand Photos */}
        <div className="rounded-2xl bg-[#171722] border border-white/10 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs font-bold text-white flex items-center gap-1.5">
              <ImagePlus className="h-4 w-4 text-amber-300" />
              <span>Brand Artwork ({imageUrls.length}/8 optional — AI generates poster if omitted)</span>
            </div>
            <label className="min-h-[36px] px-3 rounded-xl bg-orange-500/20 border border-orange-400/40 text-xs font-bold text-orange-200 flex items-center gap-1.5 cursor-pointer hover:bg-orange-500/30">
              <Upload className="h-3.5 w-3.5" />
              <span>{uploadingImages ? 'Uploading...' : 'Upload Images'}</span>
              <input
                type="file"
                multiple
                disabled={uploadingImages || imageUrls.length >= 8}
                accept="image/png,image/jpeg,image/webp"
                className="hidden"
                onChange={(e) => {
                  void handleUploadBrandImages(e.target.files);
                  e.currentTarget.value = '';
                }}
              />
            </label>
          </div>

          {imageUrls.length > 0 && (
            <div className="grid grid-cols-4 sm:grid-cols-6 gap-2">
              {imageUrls.map((url, idx) => (
                <div key={`${url}-${idx}`} className="relative rounded-xl overflow-hidden border border-white/15 aspect-[3/4] bg-black/40">
                  <img src={url} alt={`Brand ${idx + 1}`} referrerPolicy="no-referrer" className="h-full w-full object-cover" />
                  <button
                    type="button"
                    onClick={() => setImageUrls((prev) => prev.filter((u) => u !== url))}
                    aria-label="Remove image"
                    className="absolute top-1 right-1 h-5 w-5 rounded-md bg-rose-500/90 text-white flex items-center justify-center"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
              ))}
            </div>
          )}

          <div className="flex gap-2">
            <input
              type="text"
              value={manualImageUrl}
              onChange={(e) => setManualImageUrl(e.target.value)}
              placeholder="Or paste https:// brand image URL..."
              className="flex-1 min-h-[36px] rounded-xl bg-[#12121A] border border-white/15 px-3 text-[11px] text-white"
            />
            <button
              type="button"
              disabled={!manualImageUrl.trim() || imageUrls.length >= 8}
              onClick={handleAddImageUrl}
              className="min-h-[36px] px-3 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-semibold text-white disabled:opacity-40 flex items-center gap-1"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Add</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-white/70 mb-1.5">Target Audience</label>
            <input
              type="text"
              value={targetAudience}
              onChange={(e) => setTargetAudience(e.target.value)}
              className="w-full min-h-[42px] rounded-xl bg-[#181824] border border-white/15 px-3.5 text-xs text-white focus:outline-none focus:border-amber-400"
            />
          </div>

          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-white/70 mb-1.5">Language Tone</label>
            <input
              type="text"
              value={languageFocus}
              onChange={(e) => setLanguageFocus(e.target.value)}
              className="w-full min-h-[42px] rounded-xl bg-[#181824] border border-white/15 px-3.5 text-xs text-white focus:outline-none focus:border-amber-400"
            />
          </div>
        </div>

        {/* Genre Correlation */}
        <div className="rounded-2xl bg-[#171722] border border-white/10 p-3.5 space-y-2">
          <div className="flex items-center justify-between text-xs font-semibold text-white">
            <span className="flex items-center gap-1.5">
              <Music className="h-3.5 w-3.5 text-emerald-400" />
              <span>Correlate With Music Genres (optional)</span>
            </span>
            <span className="text-[11px] text-white/50">
              {targetGenres.length === 0 ? 'AI auto-matches genres' : `${targetGenres.length} selected`}
            </span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {CANONICAL_MUSIC_GENRES.map((g) => {
              const active = targetGenres.includes(g);
              return (
                <button
                  key={g}
                  type="button"
                  onClick={() => toggleGenre(g)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-colors ${
                    active
                      ? 'bg-emerald-500/20 border-emerald-400 text-emerald-200'
                      : 'bg-white/5 border-white/10 text-white/65 hover:text-white'
                  }`}
                >
                  {g}
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-white/70 mb-1">Claim Code</label>
            <input
              type="text"
              value={claimCode}
              onChange={(e) => setClaimCode(e.target.value.toUpperCase())}
              placeholder="Auto-generated"
              className="w-full min-h-[40px] rounded-xl bg-[#181824] border border-white/15 px-3 text-xs font-mono-num text-orange-300"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-white/70 mb-1">Juzzup Reward</label>
            <input
              type="number"
              min={1}
              max={50}
              value={juzzupReward}
              onChange={(e) => setJuzzupReward(e.target.value)}
              className="w-full min-h-[40px] rounded-xl bg-[#181824] border border-white/15 px-3 text-xs font-mono-num text-emerald-300"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-white/70 mb-1">CTA Channel</label>
            <select
              value={ctaType}
              onChange={(e) => setCtaType(e.target.value as typeof ctaType)}
              className="w-full min-h-[40px] rounded-xl bg-[#0F0F16] border border-white/15 px-2.5 text-xs text-white"
            >
              <option value="CODE">Promo Code</option>
              <option value="USSD">USSD Shortcode</option>
              <option value="WHATSAPP">WhatsApp</option>
              <option value="MOMO_PAY">MoMo Pay</option>
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-white/70 mb-1">CTA Value / Campaign</label>
            {campaigns.length > 0 ? (
              <select
                value={campaignId}
                onChange={(e) => setCampaignId(e.target.value)}
                className="w-full min-h-[40px] rounded-xl bg-[#0F0F16] border border-white/15 px-2.5 text-xs text-white"
              >
                <option value="">Auto active campaign</option>
                {campaigns
                  .filter((c) => c.status === 'active')
                  .map((c) => (
                    <option key={String(c.id)} value={String(c.id)}>
                      #{String(c.id)} {String(c.title)}
                    </option>
                  ))}
              </select>
            ) : (
              <input
                type="text"
                value={ctaValue}
                onChange={(e) => setCtaValue(e.target.value)}
                placeholder="*115# or WhatsApp"
                className="w-full min-h-[40px] rounded-xl bg-[#181824] border border-white/15 px-3 text-xs text-white"
              />
            )}
          </div>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
          <label className="flex items-center gap-2 text-xs text-white/85 cursor-pointer">
            <input
              type="checkbox"
              checked={synthesizeAudio}
              onChange={(e) => setSynthesizeAudio(e.target.checked)}
            />
            <Volume2 className="h-3.5 w-3.5 text-amber-300" />
            <span>Synthesize 30s AI voiceover spot mixed with radio bed</span>
          </label>

          <button
            type="submit"
            disabled={generating}
            className="min-h-[48px] px-6 rounded-2xl bg-gradient-to-r from-amber-400 to-orange-500 text-slate-950 font-extrabold text-xs flex items-center justify-center gap-2 shadow-lg shadow-amber-400/20 disabled:opacity-50"
          >
            {generating ? (
              <>
                <div className="h-4 w-4 rounded-full border-2 border-slate-950 border-t-transparent animate-spin" />
                <span>Generating Advert &amp; Assets...</span>
              </>
            ) : (
              <>
                <Sparkles className="h-4 w-4" />
                <span>Generate &amp; Publish Advert Live</span>
              </>
            )}
          </button>
        </div>
      </form>

      {createdAdvert && (
        <div className="rounded-2xl bg-[#171722] border border-emerald-400/35 p-4 flex flex-col sm:flex-row gap-4 items-start">
          <img
            src={createdAdvert.imageUrl}
            alt={createdAdvert.title}
            referrerPolicy="no-referrer"
            className="h-28 w-20 rounded-xl object-cover border border-white/15 shrink-0"
          />
          <div className="min-w-0 flex-1 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-bold text-amber-300">
              <span>{createdAdvert.brandName}</span>
              {createdAdvert.claimCode && (
                <span className="font-mono-num px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-200">
                  {createdAdvert.claimCode} (+{createdAdvert.juzzupReward} Juzzup)
                </span>
              )}
            </div>
            <h4 className="font-display font-bold text-sm text-white">{createdAdvert.title}</h4>
            <p className="text-xs text-white/80 leading-relaxed">{createdAdvert.body}</p>
            {createdAdvert.audioUrl && (
              <audio controls src={createdAdvert.audioUrl} className="w-full h-9 pt-1" />
            )}
          </div>
        </div>
      )}
    </div>
  );
};
