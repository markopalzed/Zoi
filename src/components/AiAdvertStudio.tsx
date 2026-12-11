import React, { useState } from 'react';
import { Sparkles, Radio, Megaphone, Check, AlertCircle, Building2, Tag, Play } from 'lucide-react';
import { BootstrapResponse, RadioAdvert } from '../types';

interface AiAdvertStudioProps {
  token: string | null;
  onRefresh: () => void;
  onOpenAuth: (mode: 'login') => void;
}

export const AiAdvertStudio: React.FC<AiAdvertStudioProps> = ({ token, onRefresh, onOpenAuth }) => {
  const [brandName, setBrandName] = useState('');
  const [productName, setProductName] = useState('');
  const [campaignGoal, setCampaignGoal] = useState('');
  const [targetAudience, setTargetAudience] = useState('Zambian urban youth & commuters');
  const [languageFocus, setLanguageFocus] = useState('English & Nyanja / Bemba mix');
  const [generating, setGenerating] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [createdAdvert, setCreatedAdvert] = useState<RadioAdvert | null>(null);

  const handleGenerateAdvert = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) {
      onOpenAuth('login');
      return;
    }
    if (!brandName.trim() || !campaignGoal.trim()) {
      setFeedback({ type: 'err', text: 'Please enter a brand name and campaign goal.' });
      return;
    }

    setGenerating(true);
    setFeedback(null);
    setCreatedAdvert(null);

    try {
      const res = await fetch('/api/admin/adverts/ai-generate-fresh', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: token !== '__cookie__' ? `Bearer ${token}` : '',
        },
        body: JSON.stringify({
          brandName: brandName.trim(),
          productName: productName.trim() || brandName.trim(),
          campaignGoal: campaignGoal.trim(),
          targetAudience,
          languageFocus,
        }),
        credentials: 'include',
      });

      const out = await res.json();
      if (!res.ok) {
        throw new Error(out.error || 'AI Advert generation failed');
      }

      setCreatedAdvert(out.advert);
      setFeedback({ type: 'ok', text: `Successfully generated and published "${out.advert.title}" live to Zoin Radio rotation!` });
      onRefresh();
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Network error generating advert' });
    } finally {
      setGenerating(false);
    }
  };

  return (
    <div className="rounded-3xl bg-slate-900/90 border border-white/10 p-6 sm:p-8 text-white space-y-6 shadow-2xl">
      <div className="flex items-center justify-between border-b border-white/10 pb-4">
        <div>
          <h3 className="text-lg font-extrabold tracking-tight flex items-center gap-2">
            <Megaphone className="h-5 w-5 text-amber-400" />
            <span>Zoin Fresh AI Advert Creator</span>
          </h3>
          <p className="text-xs text-white/60 mt-1">
            Zero demos. Input your brand brief below, and Gemini AI will instantly craft professional ad copy, CTA codes, and visual assets published live to air.
          </p>
        </div>
        <span className="px-3 py-1 rounded-xl bg-amber-400/20 border border-amber-400/40 text-amber-300 text-xs font-bold">
          Gemini AI Powered
        </span>
      </div>

      {feedback && (
        <div
          className={`rounded-2xl p-4 text-xs font-semibold flex items-center gap-2 ${
            feedback.type === 'ok'
              ? 'bg-emerald-500/20 border border-emerald-400/40 text-emerald-200'
              : 'bg-rose-500/20 border border-rose-400/40 text-rose-200'
          }`}
        >
          {feedback.type === 'ok' ? <Check className="h-4 w-4 shrink-0" /> : <AlertCircle className="h-4 w-4 shrink-0" />}
          <span>{feedback.text}</span>
        </div>
      )}

      <form onSubmit={handleGenerateAdvert} className="space-y-5">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-white/70 mb-1.5">Brand / Advertiser Name *</label>
            <input
              type="text"
              value={brandName}
              onChange={(e) => setBrandName(e.target.value)}
              placeholder="e.g. ZamBreweries / Castle Lite"
              required
              className="w-full min-h-[46px] rounded-2xl bg-white/5 border border-white/15 px-4 text-sm text-white placeholder:text-white/40 focus:outline-none focus:border-amber-400"
            />
          </div>

          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-white/70 mb-1.5">Product / Campaign Name</label>
            <input
              type="text"
              value={productName}
              onChange={(e) => setProductName(e.target.value)}
              placeholder="e.g. Extra Cold Refreshment"
              className="w-full min-h-[46px] rounded-2xl bg-white/5 border border-white/15 px-4 text-sm text-white placeholder:text-white/40 focus:outline-none focus:border-amber-400"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-bold uppercase tracking-wider text-white/70 mb-1.5">Campaign Goal / Core Message *</label>
          <textarea
            value={campaignGoal}
            onChange={(e) => setCampaignGoal(e.target.value)}
            placeholder="e.g. Promote weekend music festival ticket sales with USSD dial *384# and instant Juzzup rewards."
            rows={3}
            required
            className="w-full rounded-2xl bg-white/5 border border-white/15 p-4 text-sm text-white placeholder:text-white/40 focus:outline-none focus:border-amber-400"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-white/70 mb-1.5">Target Audience</label>
            <input
              type="text"
              value={targetAudience}
              onChange={(e) => setTargetAudience(e.target.value)}
              className="w-full min-h-[46px] rounded-2xl bg-white/5 border border-white/15 px-4 text-sm text-white focus:outline-none focus:border-amber-400"
            />
          </div>

          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-white/70 mb-1.5">Language Tone</label>
            <input
              type="text"
              value={languageFocus}
              onChange={(e) => setLanguageFocus(e.target.value)}
              className="w-full min-h-[46px] rounded-2xl bg-white/5 border border-white/15 px-4 text-sm text-white focus:outline-none focus:border-amber-400"
            />
          </div>
        </div>

        <div className="pt-2">
          <button
            type="submit"
            disabled={generating}
            className="w-full min-h-[52px] rounded-2xl bg-gradient-to-r from-amber-400 to-orange-500 text-slate-950 font-extrabold text-sm flex items-center justify-center gap-2 shadow-lg shadow-amber-400/25 disabled:opacity-50 transition"
          >
            {generating ? (
              <>
                <div className="h-4 w-4 rounded-full border-2 border-slate-950 border-t-transparent animate-spin" />
                <span>Gemini AI Crafting Advert & Assets...</span>
              </>
            ) : (
              <>
                <Sparkles className="h-4 w-4" />
                <span>Generate & Publish AI Advert Live</span>
              </>
            )}
          </button>
        </div>
      </form>

      {createdAdvert && (
        <div className="mt-6 rounded-2xl bg-white/5 border border-white/15 p-5 space-y-3">
          <div className="flex items-center justify-between text-xs font-bold text-amber-300">
            <span>Successfully Published Advert Preview</span>
            <span className="font-mono-num">{createdAdvert.claimCode}</span>
          </div>
          <h4 className="font-bold text-base text-white">{createdAdvert.title}</h4>
          <p className="text-xs text-white/80 leading-relaxed">{createdAdvert.body}</p>
        </div>
      )}
    </div>
  );
};
