import React, { useState } from 'react';
import {
  Upload,
  Music,
  Disc3,
  Sparkles,
  Check,
  AlertCircle,
  ListMusic,
  ShieldAlert,
  X,
} from 'lucide-react';
import { CANONICAL_MUSIC_GENRES } from '../../shared/musicGenres';
import { BootstrapResponse, UserProfile } from '../types';

interface MusicUploaderProps {
  token: string | null;
  data?: BootstrapResponse;
  user?: UserProfile | null;
  onRefresh: () => void;
  onOpenAuth: (mode: 'login' | 'verify_phone' | 'admin') => void;
}

export const MusicUploader: React.FC<MusicUploaderProps> = ({
  token,
  data,
  user: propUser,
  onRefresh,
  onOpenAuth,
}) => {
  const user = propUser !== undefined ? propUser : data?.userData?.user || null;
  const isAdmin = user?.role === 'admin';

  const [title, setTitle] = useState('');
  const [artist, setArtist] = useState(isAdmin ? '' : user?.display_name || '');
  const [city, setCity] = useState('Lusaka');
  const [genre, setGenre] = useState<string>(isAdmin ? 'auto' : CANONICAL_MUSIC_GENRES[0]);
  const [releaseYear, setReleaseYear] = useState(String(new Date().getFullYear()));
  const [rightsOwner, setRightsOwner] = useState('');
  const [createPlaylistTitle, setCreatePlaylistTitle] = useState('');
  const [isExplicit, setIsExplicit] = useState(false);
  const [audioFiles, setAudioFiles] = useState<File[]>([]);
  const [coverFile, setCoverFile] = useState<File | null>(null);
  const [coverPreviewUrl, setCoverPreviewUrl] = useState<string>('');
  const [generateAiCover, setGenerateAiCover] = useState(true);
  const [skipDuplicatesInBatch, setSkipDuplicatesInBatch] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<{
    current: number;
    total: number;
    fileName: string;
  } | null>(null);
  const [duplicateWarning, setDuplicateWarning] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const handleAudioSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (files.length === 0) return;

    const valid = files.filter((f) => f.size <= 80 * 1024 * 1024);
    const oversizedCount = files.length - valid.length;

    setAudioFiles((prev) => {
      const seen = new Set(prev.map((f) => `${f.name}::${f.size}`));
      const next = [...prev];
      for (const f of valid) {
        const key = `${f.name}::${f.size}`;
        if (!seen.has(key)) {
          seen.add(key);
          next.push(f);
        }
      }
      if (next.length === 1 && !title.trim()) {
        const cleanName = next[0].name.replace(/\.[^/.]+$/, '').replace(/[_]+/g, ' ').trim();
        setTitle(cleanName ? cleanName.charAt(0).toUpperCase() + cleanName.slice(1) : '');
      } else if (next.length > 1) {
        setTitle('');
      }
      return next;
    });

    setDuplicateWarning(null);
    if (oversizedCount > 0) {
      setFeedback({
        type: 'err',
        text: `${oversizedCount} audio file(s) exceeded the 80MB per-file limit and were skipped.`,
      });
    } else {
      setFeedback(null);
    }
  };

  const removeQueuedFile = (index: number) => {
    setAudioFiles((prev) => {
      const next = prev.filter((_, i) => i !== index);
      if (next.length === 0) {
        setTitle('');
      }
      return next;
    });
  };

  const handleCoverSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setCoverFile(file);
    const reader = new FileReader();
    reader.onload = (ev) => {
      setCoverPreviewUrl(String(ev.target?.result || ''));
    };
    reader.readAsDataURL(file);
  };

  const submitUpload = async (allowDuplicate = false) => {
    if (!token || !user) {
      onOpenAuth('login');
      return;
    }
    if (user.role !== 'admin' && user.phone_verified !== 1) {
      onOpenAuth('verify_phone');
      return;
    }
    if (audioFiles.length === 0) {
      setFeedback({ type: 'err', text: 'Please select at least one audio file (MP3, WAV, M4A, or OGG).' });
      return;
    }

    setUploading(true);
    setFeedback(null);
    setDuplicateWarning(null);

    const isBulk = audioFiles.length > 1;
    let successCount = 0;
    const skippedDuplicateNames: string[] = [];
    const failedFiles: Array<{ name: string; reason: string }> = [];
    const remainingFiles: File[] = [];

    try {
      for (let i = 0; i < audioFiles.length; i++) {
        const audioFile = audioFiles[i];
        setUploadProgress({
          current: i + 1,
          total: audioFiles.length,
          fileName: audioFile.name,
        });

        const derivedSingleTitle =
          !isBulk && title.trim() ? title.trim() : '';

        const formData = new FormData();
        formData.append('audio', audioFile);
        if (coverFile) {
          formData.append('cover', coverFile);
        }
        if (derivedSingleTitle) {
          formData.append('title', derivedSingleTitle);
        }
        if (artist.trim()) {
          formData.append('artist', artist.trim());
        }
        if (isBulk) {
          formData.append('bulkAutoDetect', '1');
        }
        formData.append('city', city.trim() || 'Lusaka');
        if (genre === 'auto') {
          formData.append('genreAuto', '1');
        } else {
          formData.append('genre', genre);
        }
        formData.append('releaseYear', releaseYear);
        formData.append('rightsOwner', rightsOwner.trim());
        formData.append('isExplicit', isExplicit ? '1' : '0');
        formData.append('generateAiCover', generateAiCover ? '1' : '0');
        if (createPlaylistTitle.trim() && i === 0) {
          formData.append('createPlaylistTitle', createPlaylistTitle.trim());
        }
        if (allowDuplicate) {
          formData.append('allowDuplicate', '1');
        }

        const headers: Record<string, string> = {};
        if (token && token !== '__cookie__') {
          headers.Authorization = `Bearer ${token}`;
        }

        let res: Response;
        try {
          res = await fetch('/api/music/upload-fresh', {
            method: 'POST',
            headers,
            body: formData,
            credentials: 'include',
          });
        } catch (fetchErr) {
          failedFiles.push({
            name: audioFile.name,
            reason: fetchErr instanceof Error ? fetchErr.message : 'Network failure (Failed fetch)',
          });
          remainingFiles.push(audioFile);
          continue;
        }

        const text = await res.text();
        let out: {
          ok?: boolean;
          title?: string;
          artistName?: string;
          status?: 'approved' | 'pending_review';
          duplicate?: boolean;
          error?: string;
        } = {};
        try {
          out = text ? JSON.parse(text) : {};
        } catch {
          out = { error: res.statusText || `Upload failed (${res.status})` };
        }

        if (res.status === 409 && out.duplicate && !allowDuplicate) {
          if (isBulk && skipDuplicatesInBatch) {
            skippedDuplicateNames.push(audioFile.name);
            continue;
          }
          setDuplicateWarning(out.error || `Duplicate track detected for "${audioFile.name}".`);
          remainingFiles.push(...audioFiles.slice(i));
          break;
        }

        if (!res.ok) {
          failedFiles.push({
            name: audioFile.name,
            reason: out.error || `Upload failed (${res.status})`,
          });
          remainingFiles.push(audioFile);
          continue;
        }

        successCount += 1;
      }

      if (successCount > 0) {
        onRefresh();
      }

      if (remainingFiles.length === 0) {
        setTitle('');
        setRightsOwner('');
        setCreatePlaylistTitle('');
        setIsExplicit(false);
        setAudioFiles([]);
        setCoverFile(null);
        setCoverPreviewUrl('');
      } else {
        setAudioFiles(remainingFiles);
      }

      if (successCount > 0) {
        const extras: string[] = [];
        if (skippedDuplicateNames.length > 0) {
          extras.push(`${skippedDuplicateNames.length} duplicate(s) skipped`);
        }
        if (failedFiles.length > 0) {
          extras.push(`${failedFiles.length} failed (${failedFiles[0].name}: ${failedFiles[0].reason})`);
        }
        setFeedback({
          type: failedFiles.length > 0 && successCount === 0 ? 'err' : 'ok',
          text:
            `Uploaded and saved ${successCount} track(s) permanently to the Zoin Music Pool` +
            (extras.length > 0 ? ` (${extras.join(', ')})` : '.'),
        });
      } else if (skippedDuplicateNames.length > 0 && failedFiles.length === 0) {
        setFeedback({
          type: 'err',
          text: `All ${skippedDuplicateNames.length} selected file(s) already exist in the Music Pool.`,
        });
      } else if (failedFiles.length > 0) {
        setFeedback({
          type: 'err',
          text: `${failedFiles[0].name}: ${failedFiles[0].reason}`,
        });
      }
    } catch (err) {
      if (successCount > 0) {
        onRefresh();
      }
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Network error during bulk music upload',
      });
    } finally {
      setUploading(false);
      setUploadProgress(null);
    }
  };

  const handleUploadSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await submitUpload(false);
  };

  return (
    <div className="rounded-2xl bg-[#12121A] border border-white/10 p-5 sm:p-7 text-white space-y-5 shadow-2xl">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-white/10 pb-4">
        <div>
          <h3 className="font-display text-lg font-extrabold tracking-tight flex items-center gap-2">
            <Music className="h-5 w-5 text-amber-400" />
            <span>Zoin Music Bulk Upload &amp; Pool Catalog</span>
          </h3>
          <p className="text-xs text-[#B9AECB] mt-1">
            Select multiple audio masters at once. Reads ID3 tags &amp; &quot;Artist - Title&quot; filenames, checks SHA-256 duplicates, transcodes 64k/20k streams, and persists across logins &amp; restarts.
          </p>
        </div>
        {!user && (
          <button
            type="button"
            onClick={() => onOpenAuth('login')}
            className="min-h-[38px] px-4 rounded-xl bg-amber-400 text-slate-950 font-bold text-xs shrink-0"
          >
            Sign in to upload
          </button>
        )}
      </div>

      {feedback && (
        <div
          className={`rounded-xl p-3.5 text-xs font-semibold flex items-center gap-2 ${
            feedback.type === 'ok'
              ? 'bg-emerald-500/20 border border-emerald-400/40 text-emerald-200'
              : 'bg-rose-500/20 border border-rose-400/40 text-rose-200'
          }`}
        >
          {feedback.type === 'ok' ? <Check className="h-4 w-4 shrink-0" /> : <AlertCircle className="h-4 w-4 shrink-0" />}
          <span>{feedback.text}</span>
        </div>
      )}

      {duplicateWarning && (
        <div className="rounded-xl p-3.5 text-xs bg-amber-500/15 border border-amber-400/40 text-amber-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2">
            <ShieldAlert className="h-4 w-4 text-amber-300 shrink-0 mt-0.5" />
            <span>{duplicateWarning}</span>
          </div>
          <button
            type="button"
            disabled={uploading}
            onClick={() => void submitUpload(true)}
            className="min-h-[36px] px-3.5 rounded-xl bg-amber-400 text-slate-950 font-bold text-xs shrink-0"
          >
            Upload Anyway
          </button>
        </div>
      )}

      <form onSubmit={handleUploadSubmit} className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-white/70 mb-1.5">
              Track Title (Optional for Bulk)
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Blank = ID3 / filename title"
              className="w-full min-h-[42px] rounded-xl bg-[#0B0B10] border border-white/15 px-3.5 text-xs text-white placeholder:text-white/40 focus:outline-none focus:border-amber-400"
            />
          </div>

          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-white/70 mb-1.5">
              Artist Name {audioFiles.length <= 1 && !isAdmin ? '*' : '(Optional for Bulk)'}
            </label>
            <input
              type="text"
              value={artist}
              onChange={(e) => setArtist(e.target.value)}
              placeholder="Blank = auto ID3 / Artist - Title"
              className="w-full min-h-[42px] rounded-xl bg-[#0B0B10] border border-white/15 px-3.5 text-xs text-white placeholder:text-white/40 focus:outline-none focus:border-amber-400"
            />
          </div>

          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-white/70 mb-1.5">City</label>
            <select
              value={city}
              onChange={(e) => setCity(e.target.value)}
              className="w-full min-h-[42px] rounded-xl bg-[#0B0B10] border border-white/15 px-3 text-xs text-white focus:outline-none focus:border-amber-400"
            >
              {['Lusaka', 'Kitwe', 'Ndola', 'Livingstone', 'Chipata', 'Kabwe', 'Solwezi', 'Kasama'].map((c) => (
                <option key={c} value={c} className="bg-[#0B0B10] text-white">
                  {c}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-white/70 mb-1.5">Primary Genre</label>
            <select
              value={genre}
              onChange={(e) => setGenre(e.target.value)}
              className="w-full min-h-[42px] rounded-xl bg-[#0B0B10] border border-white/15 px-3 text-xs text-white focus:outline-none focus:border-amber-400"
            >
              <option value="auto" className="bg-[#0B0B10] text-white">
                Auto-detect (ID3 / Artist)
              </option>
              {CANONICAL_MUSIC_GENRES.map((g) => (
                <option key={g} value={g} className="bg-[#0B0B10] text-white">
                  {g}
                </option>
              ))}
            </select>
          </div>
        </div>

        <label className="flex flex-col items-center justify-center border-2 border-dashed border-white/20 hover:border-amber-400 rounded-2xl p-6 bg-white/[0.02] cursor-pointer transition">
          <div className="flex flex-col items-center space-y-2 text-center">
            <div className="h-10 w-10 rounded-xl bg-amber-400/20 text-amber-300 flex items-center justify-center">
              <Upload className="h-5 w-5" />
            </div>
            <div className="text-xs sm:text-sm font-bold text-white">
              {audioFiles.length > 0
                ? `${audioFiles.length} audio file(s) queued — click to add more`
                : 'Select Multiple Audio Masters (MP3, WAV, M4A, OGG, FLAC)'}
            </div>
            <p className="text-[11px] text-white/50">Up to 38MB per file · Supports picking from multiple folders into one queue</p>
          </div>
          <input type="file" accept="audio/*" multiple onChange={handleAudioSelect} className="hidden" />
        </label>

        {audioFiles.length > 0 && (
          <div className="rounded-xl bg-[#0B0B10] border border-white/10 p-3 space-y-2">
            <div className="flex items-center justify-between gap-2 text-[11px] text-white/75">
              <span className="font-bold uppercase tracking-wider">
                Upload Queue ({audioFiles.length} file{audioFiles.length === 1 ? '' : 's'})
              </span>
              {!uploading && (
                <button
                  type="button"
                  onClick={() => {
                    setAudioFiles([]);
                    setTitle('');
                  }}
                  className="text-rose-300 hover:text-rose-200 font-semibold"
                >
                  Clear queue
                </button>
              )}
            </div>

            <div className="max-h-36 overflow-y-auto space-y-1.5 pr-1">
              {audioFiles.map((f, idx) => (
                <div
                  key={`${f.name}-${f.size}-${idx}`}
                  className="flex items-center justify-between gap-2 rounded-lg bg-white/5 px-2.5 py-1.5 text-xs"
                >
                  <span className="truncate text-white/90">{f.name}</span>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="font-mono-num text-[11px] text-white/50">
                      {(f.size / (1024 * 1024)).toFixed(1)} MB
                    </span>
                    {!uploading && (
                      <button
                        type="button"
                        onClick={() => removeQueuedFile(idx)}
                        className="text-white/45 hover:text-rose-300"
                        aria-label={`Remove ${f.name}`}
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {uploadProgress && (
          <div className="rounded-xl bg-amber-400/10 border border-amber-400/30 p-3 space-y-1.5">
            <div className="flex items-center justify-between gap-2 text-xs text-amber-200 font-semibold">
              <span className="truncate">
                Uploading &amp; transcoding {uploadProgress.current} of {uploadProgress.total}: {uploadProgress.fileName}
              </span>
              <span className="font-mono-num shrink-0">
                {Math.round((uploadProgress.current / uploadProgress.total) * 100)}%
              </span>
            </div>
            <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
              <div
                className="h-full bg-amber-400 transition-all duration-300"
                style={{ width: `${Math.round((uploadProgress.current / uploadProgress.total) * 100)}%` }}
              />
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <input
            type="number"
            min={1950}
            max={2100}
            value={releaseYear}
            onChange={(e) => setReleaseYear(e.target.value)}
            placeholder="Release year (e.g. 2026)"
            className="min-h-[40px] rounded-xl bg-[#0B0B10] border border-white/15 px-3 text-xs text-white font-mono-num"
          />
          <input
            type="text"
            value={rightsOwner}
            onChange={(e) => setRightsOwner(e.target.value)}
            placeholder="Rights owner / label (optional)"
            className="min-h-[40px] rounded-xl bg-[#0B0B10] border border-white/15 px-3 text-xs text-white"
          />
          <div className="relative">
            <ListMusic className="h-3.5 w-3.5 text-white/40 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={createPlaylistTitle}
              onChange={(e) => setCreatePlaylistTitle(e.target.value)}
              placeholder="Optional: create playlist title"
              className="w-full min-h-[40px] rounded-xl bg-[#0B0B10] border border-white/15 pl-9 pr-3 text-xs text-white"
            />
          </div>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-1">
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2.5">
              {coverPreviewUrl ? (
                <img src={coverPreviewUrl} alt="Cover preview" className="h-10 w-10 rounded-xl object-cover border border-white/20" />
              ) : (
                <div className="h-10 w-10 rounded-xl bg-white/5 border border-white/15 flex items-center justify-center text-white/40">
                  <Disc3 className="h-5 w-5" />
                </div>
              )}
              <label className="min-h-[36px] px-3 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-semibold flex items-center gap-1.5 cursor-pointer">
                <span>{coverFile ? 'Change Cover' : 'Attach Cover'}</span>
                <input type="file" accept="image/png,image/jpeg,image/webp" onChange={handleCoverSelect} className="hidden" />
              </label>
            </div>

            <label className="flex items-center gap-2 text-xs text-white/80 cursor-pointer">
              <input
                type="checkbox"
                checked={generateAiCover}
                onChange={(e) => setGenerateAiCover(e.target.checked)}
              />
              <span>Auto-generate cover if missing</span>
            </label>

            {audioFiles.length > 1 && (
              <label className="flex items-center gap-2 text-xs text-white/80 cursor-pointer">
                <input
                  type="checkbox"
                  checked={skipDuplicatesInBatch}
                  onChange={(e) => setSkipDuplicatesInBatch(e.target.checked)}
                />
                <span>Skip duplicate tracks automatically</span>
              </label>
            )}
          </div>

          <button
            type="submit"
            disabled={uploading || audioFiles.length === 0}
            className="min-h-[44px] px-6 rounded-2xl bg-gradient-to-r from-amber-400 to-emerald-400 text-slate-950 font-extrabold text-xs flex items-center justify-center gap-2 shadow-lg shadow-amber-400/20 disabled:opacity-50 shrink-0"
          >
            {uploading ? (
              <>
                <div className="h-4 w-4 rounded-full border-2 border-slate-950 border-t-transparent animate-spin" />
                <span>
                  {uploadProgress
                    ? `Uploading ${uploadProgress.current}/${uploadProgress.total}...`
                    : 'Bulk Uploading & Transcoding...'}
                </span>
              </>
            ) : (
              <>
                <Sparkles className="h-4 w-4" />
                <span>{audioFiles.length > 1 ? `Upload ${audioFiles.length} Tracks` : 'Submit Track'}</span>
              </>
            )}
          </button>
        </div>
      </form>
    </div>
  );
};
