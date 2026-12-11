import React, { useState } from 'react';
import { Upload, Music, Disc3, Sparkles, Check, AlertCircle, ShieldCheck } from 'lucide-react';
import { CANONICAL_MUSIC_GENRES } from '../../shared/musicGenres';
import { BootstrapResponse } from '../types';

interface MusicUploaderProps {
  token: string | null;
  data: BootstrapResponse;
  onRefresh: () => void;
  onOpenAuth: (mode: 'login' | 'verify_phone') => void;
}

export const MusicUploader: React.FC<MusicUploaderProps> = ({ token, data, onRefresh, onOpenAuth }) => {
  const [title, setTitle] = useState('');
  const [artist, setArtist] = useState(data.userData?.user?.display_name || '');
  const [city, setCity] = useState('Lusaka');
  const [genre, setGenre] = useState<string>(CANONICAL_MUSIC_GENRES[0]);
  const [releaseYear, setReleaseYear] = useState(new Date().getFullYear().toString());
  const [rightsOwner, setRightsOwner] = useState('');
  const [isExplicit, setIsExplicit] = useState(false);
  const [audioFile, setAudioFile] = useState<File | null>(null);
  const [coverFile, setCoverFile] = useState<File | null>(null);
  const [coverPreviewUrl, setCoverPreviewUrl] = useState<string>('');
  const [generateAiCover, setGenerateAiCover] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const user = data.userData?.user || null;

  const handleAudioSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      if (file.size > 35 * 1024 * 1024) {
        setFeedback({ type: 'err', text: 'Audio file must be under 35MB.' });
        return;
      }
      setAudioFile(file);
      if (!title) {
        const cleanName = file.name.replace(/\.[^/.]+$/, '').replace(/[-_]/g, ' ');
        setTitle(cleanName.charAt(0).toUpperCase() + cleanName.slice(1));
      }
      setFeedback(null);
    }
  };

  const handleCoverSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      setCoverFile(file);
      const reader = new FileReader();
      reader.onload = (ev) => {
        setCoverPreviewUrl(ev.target?.result as string);
      };
      reader.readAsDataURL(file);
    }
  };

  const handleUploadSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) {
      onOpenAuth('login');
      return;
    }
    if (!user || user.phone_verified !== 1) {
      onOpenAuth('verify_phone');
      return;
    }
    if (!audioFile) {
      setFeedback({ type: 'err', text: 'Please select an audio file (MP3, WAV, M4A, OGG).' });
      return;
    }
    if (!title.trim()) {
      setFeedback({ type: 'err', text: 'Please provide a track title.' });
      return;
    }

    setUploading(true);
    setFeedback(null);

    try {
      const formData = new FormData();
      formData.append('audio', audioFile);
      if (coverFile) {
        formData.append('cover', coverFile);
      }
      formData.append('title', title.trim());
      formData.append('artist', artist.trim() || user.display_name);
      formData.append('city', city.trim() || 'Lusaka');
      formData.append('genre', genre);
      formData.append('releaseYear', releaseYear);
      formData.append('rightsOwner', rightsOwner.trim());
      formData.append('isExplicit', isExplicit ? '1' : '0');
      formData.append('generateAiCover', generateAiCover ? '1' : '0');

      const res = await fetch('/api/music/upload-fresh', {
        method: 'POST',
        headers: {
          Authorization: token !== '__cookie__' ? `Bearer ${token}` : '',
        },
        body: formData,
        credentials: 'include',
      });

      const out = await res.json();
      if (!res.ok) {
        throw new Error(out.error || 'Music upload failed');
      }

      setFeedback({
        type: 'ok',
        text: `Successfully published "${title}" to Zoin Radio rotation!`,
      });
      setTitle('');
      setAudioFile(null);
      setCoverFile(null);
      setCoverPreviewUrl('');
      onRefresh();
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Network error during music upload',
      });
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="rounded-3xl bg-slate-900/90 border border-white/10 p-6 sm:p-8 text-white space-y-6 shadow-2xl">
      <div className="flex items-center justify-between border-b border-white/10 pb-4">
        <div>
          <h3 className="text-lg font-extrabold tracking-tight flex items-center gap-2">
            <Music className="h-5 w-5 text-amber-400" />
            <span>Zoin Fresh Music Uploader & Studio</span>
          </h3>
          <p className="text-xs text-white/60 mt-1">
            Upload your tracks in pristine quality. Automatically transcoded for HQ and low-data 20k streaming across Zambia.
          </p>
        </div>
        <span className="px-3 py-1 rounded-xl bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 text-xs font-bold">
          Zero-Bug Engine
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

      <form onSubmit={handleUploadSubmit} className="space-y-5">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-white/70 mb-1.5">Track Title *</label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Ichikalakala Anthem"
              required
              className="w-full min-h-[46px] rounded-2xl bg-white/5 border border-white/15 px-4 text-sm text-white placeholder:text-white/40 focus:outline-none focus:border-amber-400"
            />
          </div>

          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-white/70 mb-1.5">Artist / Act Name</label>
            <input
              type="text"
              value={artist}
              onChange={(e) => setArtist(e.target.value)}
              placeholder="e.g. Chef 187"
              className="w-full min-h-[46px] rounded-2xl bg-white/5 border border-white/15 px-4 text-sm text-white placeholder:text-white/40 focus:outline-none focus:border-amber-400"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-white/70 mb-1.5">Zambian City / Base</label>
            <select
              value={city}
              onChange={(e) => setCity(e.target.value)}
              className="w-full min-h-[46px] rounded-2xl bg-slate-950 border border-white/15 px-4 text-sm text-white focus:outline-none focus:border-amber-400"
            >
              {['Lusaka', 'Kitwe', 'Ndola', 'Livingstone', 'Chipata', 'Kabwe', 'Solwezi', 'Kasama'].map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-white/70 mb-1.5">Primary Genre</label>
            <select
              value={genre}
              onChange={(e) => setGenre(e.target.value)}
              className="w-full min-h-[46px] rounded-2xl bg-slate-950 border border-white/15 px-4 text-sm text-white focus:outline-none focus:border-amber-400"
            >
              {CANONICAL_MUSIC_GENRES.map((g) => (
                <option key={g} value={g}>{g}</option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-white/70 mb-1.5">Release Year</label>
            <input
              type="number"
              value={releaseYear}
              onChange={(e) => setReleaseYear(e.target.value)}
              className="w-full min-h-[46px] rounded-2xl bg-white/5 border border-white/15 px-4 text-sm text-white focus:outline-none focus:border-amber-400 font-mono-num"
            />
          </div>
        </div>

        {/* Drag & Drop Audio Upload Box */}
        <div className="space-y-2">
          <label className="block text-xs font-bold uppercase tracking-wider text-white/70">Audio File (MP3, WAV, M4A, OGG) *</label>
          <label className="flex flex-col items-center justify-center border-2 border-dashed border-white/20 hover:border-amber-400 rounded-3xl p-6 bg-white/[0.02] cursor-pointer transition">
            <div className="flex flex-col items-center space-y-2 text-center">
              <div className="h-12 w-12 rounded-2xl bg-amber-400/20 text-amber-300 flex items-center justify-center">
                <Upload className="h-6 w-6" />
              </div>
              <div className="text-sm font-bold text-white">
                {audioFile ? audioFile.name : 'Click to select or drag & drop audio file'}
              </div>
              <p className="text-xs text-white/50">High fidelity master audio (up to 35MB)</p>
            </div>
            <input type="file" accept="audio/*" onChange={handleAudioSelect} className="hidden" />
          </label>
        </div>

        {/* Cover Art Upload & AI generation toggle */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
          <div className="space-y-2">
            <label className="block text-xs font-bold uppercase tracking-wider text-white/75">Album Artwork (Optional)</label>
            <div className="flex items-center gap-3">
              {coverPreviewUrl ? (
                <img src={coverPreviewUrl} alt="Cover preview" className="h-16 w-16 rounded-2xl object-cover border border-white/20" />
              ) : (
                <div className="h-16 w-16 rounded-2xl bg-white/5 border border-white/15 flex items-center justify-center text-white/40">
                  <Disc3 className="h-8 w-8" />
                </div>
              )}
              <label className="min-h-[42px] px-4 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-bold flex items-center gap-2 cursor-pointer transition">
                <span>Browse Cover</span>
                <input type="file" accept="image/*" onChange={handleCoverSelect} className="hidden" />
              </label>
            </div>
          </div>

          <div className="space-y-2">
            <label className="block text-xs font-bold uppercase tracking-wider text-white/75">AI Cover Generation</label>
            <label className="flex items-center gap-2.5 text-xs text-white/90 cursor-pointer">
              <input
                type="checkbox"
                checked={generateAiCover}
                onChange={(e) => setGenerateAiCover(e.target.checked)}
                className="h-4 w-4 rounded border-white/20 text-amber-400 focus:ring-0 bg-white/10"
              />
              <span>Automatically generate stunning Zambian motif album cover if none uploaded</span>
            </label>
          </div>
        </div>

        <div className="pt-2">
          <button
            type="submit"
            disabled={uploading || !audioFile}
            className="w-full min-h-[52px] rounded-2xl bg-gradient-to-r from-amber-400 to-emerald-400 text-slate-950 font-extrabold text-sm flex items-center justify-center gap-2 shadow-lg shadow-amber-400/25 disabled:opacity-50 transition"
          >
            {uploading ? (
              <>
                <div className="h-4 w-4 rounded-full border-2 border-slate-950 border-t-transparent animate-spin" />
                <span>Processing & Transcoding Audio...</span>
              </>
            ) : (
              <>
                <Sparkles className="h-4 w-4" />
                <span>Publish Track to Zoin Radio Rotation</span>
              </>
            )}
          </button>
        </div>
      </form>
    </div>
  );
};
