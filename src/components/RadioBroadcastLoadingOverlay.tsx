import React, { useEffect, useState } from 'react';
import {
  Radio,
  Wifi,
  Sparkles,
  Volume2,
  X,
  ChevronDown,
  Activity,
  Layers,
  Mic,
  Disc3,
  Signal,
  CheckCircle2,
} from 'lucide-react';
import { RadioChannel, Track } from '../types';

export interface RadioBroadcastLoadingOverlayProps {
  isOpen: boolean;
  channel?: RadioChannel | null;
  track?: Track | null;
  activePresenter?: string;
  isPodcast?: boolean;
  lowData?: boolean;
  topicTitle?: string | null;
  onDismiss: () => void;
  onCancel: () => void;
}

export const RadioBroadcastLoadingOverlay: React.FC<RadioBroadcastLoadingOverlayProps> = ({
  isOpen,
  channel,
  track,
  activePresenter,
  isPodcast = false,
  lowData = false,
  topicTitle,
  onDismiss,
  onCancel,
}) => {
  const [stage, setStage] = useState<1 | 2 | 3>(1);
  const [elapsedSec, setElapsedSec] = useState(0);

  // Progressive stage progression while stream/synthesizer is loading
  useEffect(() => {
    if (!isOpen) {
      setStage(1);
      setElapsedSec(0);
      return;
    }

    const timer = setInterval(() => {
      setElapsedSec((prev) => prev + 1);
    }, 1000);

    const stageTimer1 = setTimeout(() => {
      setStage(2);
    }, 1200);

    const stageTimer2 = setTimeout(() => {
      setStage(3);
    }, 3200);

    return () => {
      clearInterval(timer);
      clearTimeout(stageTimer1);
      clearTimeout(stageTimer2);
    };
  }, [isOpen]);

  if (!isOpen) return null;

  const accentColor = channel?.accentColor || '#FFB020';
  const stationName = channel?.name || 'Zoin Radio Zambia';
  const frequency = channel ? `98.${(channel.id % 9) + 1} FM` : '98.5 FM';
  const hosts =
    activePresenter ||
    (channel?.dualHost && channel?.hostTwoName
      ? `${channel.hostOneName} & ${channel.hostTwoName}`
      : channel?.hostOneName || 'Live Studio Presenter');

  const artworkUrl = track?.cover_image_url || channel?.coverImageUrl || '';

  // Generate 24 equalizer bar configs with varying heights & speeds
  const eqBars = [
    { speed: '0.85s', delay: '0.05s', base: '25%' },
    { speed: '1.1s', delay: '0.2s', base: '45%' },
    { speed: '0.7s', delay: '0.12s', base: '60%' },
    { speed: '1.3s', delay: '0.35s', base: '30%' },
    { speed: '0.9s', delay: '0.18s', base: '75%' },
    { speed: '1.2s', delay: '0.08s', base: '90%' },
    { speed: '0.75s', delay: '0.25s', base: '80%' },
    { speed: '1.05s', delay: '0.4s', base: '55%' },
    { speed: '0.8s', delay: '0.15s', base: '70%' },
    { speed: '1.25s', delay: '0.3s', base: '85%' },
    { speed: '0.95s', delay: '0.22s', base: '95%' },
    { speed: '1.15s', delay: '0.05s', base: '65%' },
    { speed: '0.85s', delay: '0.18s', base: '85%' },
    { speed: '1.2s', delay: '0.28s', base: '100%' },
    { speed: '0.7s', delay: '0.1s', base: '70%' },
    { speed: '1.0s', delay: '0.32s', base: '50%' },
    { speed: '0.9s', delay: '0.15s', base: '80%' },
    { speed: '1.3s', delay: '0.08s', base: '90%' },
    { speed: '0.8s', delay: '0.22s', base: '60%' },
    { speed: '1.1s', delay: '0.18s', base: '45%' },
    { speed: '0.75s', delay: '0.35s', base: '30%' },
    { speed: '1.2s', delay: '0.12s', base: '65%' },
    { speed: '0.95s', delay: '0.28s', base: '40%' },
    { speed: '0.85s', delay: '0.05s', base: '20%' },
  ];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="broadcast-loading-title"
      className="fixed inset-0 z-[120] flex flex-col justify-between overflow-hidden bg-[#07070A]/95 backdrop-blur-2xl text-white select-none transition-opacity duration-300"
    >
      {/* Background radial ambient glow tuned to station accent */}
      <div
        className="pointer-events-none absolute -top-32 left-1/2 -translate-x-1/2 w-[720px] h-[720px] rounded-full zoin-glow-ambient opacity-50"
        style={{
          background: `radial-gradient(circle, ${accentColor}33 0%, rgba(48, 209, 88, 0.12) 45%, transparent 70%)`,
        }}
      />

      {/* Subtle broadcast matrix grid overlay */}
      <div
        className="pointer-events-none absolute inset-0 opacity-[0.06]"
        style={{
          backgroundImage:
            'linear-gradient(rgba(255, 255, 255, 0.4) 1px, transparent 1px), linear-gradient(90deg, rgba(255, 255, 255, 0.4) 1px, transparent 1px)',
          backgroundSize: '40px 40px',
        }}
      />

      {/* Top Header Bar */}
      <header className="relative z-10 flex items-center justify-between px-6 pt-6 pb-3 border-b border-white/[0.08]">
        <div className="flex items-center gap-3">
          <div className="flex items-center justify-center h-8 w-8 rounded-lg bg-white/10 border border-white/15 text-emerald-400">
            <Radio className="h-4 w-4 animate-pulse" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="inline-block h-2 w-2 rounded-full bg-emerald-400 animate-ping" />
              <span className="font-mono-num text-xs font-semibold tracking-wider uppercase text-emerald-300">
                ZOIN TRANSMITTER · {frequency}
              </span>
            </div>
            <p className="text-xs text-zinc-400 font-medium">Lusaka Central Studio Feed · CAT</p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onDismiss}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 active:scale-95 border border-white/15 text-xs font-medium text-zinc-200 transition"
            title="Minimize and continue listening in background"
          >
            <ChevronDown className="h-3.5 w-3.5 text-zinc-400" />
            <span>Listen in Background</span>
          </button>
          <button
            type="button"
            onClick={onCancel}
            className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 active:scale-95 text-zinc-400 hover:text-white transition"
            title="Cancel playback"
            aria-label="Cancel broadcast"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </header>

      {/* Main Visual Centerpiece */}
      <main className="relative z-10 flex-1 flex flex-col items-center justify-center px-6 py-4 max-w-2xl mx-auto w-full">
        {/* Transmitter Rings & Rotating Radar Arm */}
        <div className="relative flex items-center justify-center mb-8">
          {/* Animated concentric transmitter broadcast rings */}
          <div
            className="absolute h-56 w-56 rounded-full border border-emerald-400/30 zoin-pulse-ring-1 pointer-events-none"
            style={{ borderColor: `${accentColor}44` }}
          />
          <div
            className="absolute h-56 w-56 rounded-full border border-emerald-400/25 zoin-pulse-ring-2 pointer-events-none"
            style={{ borderColor: `${accentColor}33` }}
          />
          <div
            className="absolute h-56 w-56 rounded-full border border-emerald-400/20 zoin-pulse-ring-3 pointer-events-none"
            style={{ borderColor: `${accentColor}22` }}
          />

          {/* Radar sweep beacon */}
          <div className="absolute h-64 w-64 rounded-full border border-white/[0.08] overflow-hidden pointer-events-none">
            <div className="absolute inset-0 zoin-radar-sweep origin-center">
              <div
                className="w-1/2 h-full"
                style={{
                  background: `conic-gradient(from 180deg at 100% 50%, ${accentColor}28 0deg, transparent 60deg)`,
                }}
              />
            </div>
          </div>

          {/* Central Station Artwork / Avatar */}
          <div
            className="relative h-36 w-36 sm:h-44 sm:w-44 rounded-3xl overflow-hidden border-2 shadow-2xl flex items-center justify-center bg-zinc-900"
            style={{ borderColor: accentColor }}
          >
            {artworkUrl ? (
              <img
                src={artworkUrl}
                alt={stationName}
                referrerPolicy="no-referrer"
                className="h-full w-full object-cover transition-transform duration-700 hover:scale-105"
                onError={(e) => {
                  (e.currentTarget as HTMLImageElement).style.display = 'none';
                }}
              />
            ) : null}

            {/* Icon fallback if image fails or not provided */}
            <div className="absolute inset-0 flex flex-col items-center justify-center bg-gradient-to-br from-zinc-800 to-zinc-950 p-4 text-center">
              {isPodcast ? (
                <Mic className="h-12 w-12 text-amber-400 animate-pulse" />
              ) : (
                <Disc3 className="h-12 w-12 text-emerald-400 animate-spin" style={{ animationDuration: '6s' }} />
              )}
              <span className="mt-2 text-xs font-bold text-zinc-300 line-clamp-1">{stationName}</span>
            </div>

            {/* Glowing inner border gradient */}
            <div className="pointer-events-none absolute inset-0 border border-white/20 rounded-3xl" />
          </div>
        </div>

        {/* Dynamic Broadcast Stage Feedback */}
        <div className="text-center w-full space-y-2 mb-6">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/[0.08] border border-white/10 text-xs font-mono text-zinc-300">
            {stage === 1 && (
              <>
                <Wifi className="h-3 w-3 text-amber-400 animate-pulse" />
                <span>PHASE 1: FREQUENCY LOCK ({elapsedSec}s)</span>
              </>
            )}
            {stage === 2 && (
              <>
                <Layers className="h-3 w-3 text-cyan-400 animate-pulse" />
                <span>PHASE 2: LUSAKA AUDIO BUFFER</span>
              </>
            )}
            {stage === 3 && (
              <>
                <CheckCircle2 className="h-3 w-3 text-emerald-400 animate-pulse" />
                <span>PHASE 3: BROADCAST READY</span>
              </>
            )}
          </div>

          <h2 id="broadcast-loading-title" className="text-xl sm:text-2xl font-bold tracking-tight text-white font-display">
            {stage === 1 && `Tuning to ${stationName}...`}
            {stage === 2 && (isPodcast ? `Synthesizing ${hosts}...` : `Buffering HD Stream...`)}
            {stage === 3 && `Connecting You to Live Audio...`}
          </h2>

          <p className="text-sm text-zinc-400 max-w-md mx-auto line-clamp-2">
            {isPodcast ? (
              topicTitle ? (
                <>Upcoming discussion: &ldquo;{topicTitle}&rdquo;</>
              ) : (
                <>Co-hosted by {hosts} on Zoin Talk Network</>
              )
            ) : track ? (
              <>
                Now preparing <span className="text-zinc-200 font-medium">{track.title}</span> by{' '}
                <span className="text-zinc-200 font-medium">{track.artist_name}</span>
              </>
            ) : (
              `Synchronizing with Zambia's 24-hour live schedule`
            )}
          </p>
        </div>

        {/* Frequency Spectrum Visualizer */}
        <div className="w-full max-w-md bg-white/[0.03] border border-white/[0.07] rounded-2xl p-4 mb-4 backdrop-blur-sm">
          <div className="flex items-center justify-between text-xs text-zinc-400 mb-3 px-1">
            <span className="flex items-center gap-1.5 font-mono">
              <Activity className="h-3.5 w-3.5 text-emerald-400" />
              LIVE FREQUENCY SPECTRUM
            </span>
            <span className="font-mono text-zinc-400">{lowData ? '20k Data Saver' : '48 kHz Stereo'}</span>
          </div>

          {/* Equalizer Bars */}
          <div className="flex items-end justify-between h-14 gap-1 px-1">
            {eqBars.map((bar, i) => (
              <div
                key={i}
                className="w-full rounded-t-sm zoin-spectrum-bar transition-all"
                style={
                  {
                    '--speed': bar.speed,
                    '--delay': bar.delay,
                    height: bar.base,
                    background:
                      i % 3 === 0
                        ? accentColor
                        : i % 2 === 0
                        ? '#30D158'
                        : '#38BDF8',
                  } as React.CSSProperties
                }
              />
            ))}
          </div>
        </div>

        {/* Live Audio Telemetry Stats */}
        <div className="grid grid-cols-3 gap-2 w-full max-w-md text-center">
          <div className="p-2.5 rounded-xl bg-white/[0.04] border border-white/[0.06]">
            <p className="text-[10px] text-zinc-400 uppercase tracking-wider font-semibold">SIGNAL</p>
            <div className="flex items-center justify-center gap-1 mt-1 text-emerald-400">
              <Signal className="h-3.5 w-3.5" />
              <span className="text-xs font-mono font-medium">99.4%</span>
            </div>
          </div>

          <div className="p-2.5 rounded-xl bg-white/[0.04] border border-white/[0.06]">
            <p className="text-[10px] text-zinc-400 uppercase tracking-wider font-semibold">AUDIO CODEC</p>
            <div className="flex items-center justify-center gap-1 mt-1 text-zinc-200">
              <Volume2 className="h-3.5 w-3.5 text-cyan-400" />
              <span className="text-xs font-mono font-medium">{lowData ? 'HE-AAC' : 'AAC-LC'}</span>
            </div>
          </div>

          <div className="p-2.5 rounded-xl bg-white/[0.04] border border-white/[0.06]">
            <p className="text-[10px] text-zinc-400 uppercase tracking-wider font-semibold">TRANSMISSION</p>
            <div className="flex items-center justify-center gap-1 mt-1 text-amber-300">
              <Sparkles className="h-3.5 w-3.5" />
              <span className="text-xs font-mono font-medium">ON AIR</span>
            </div>
          </div>
        </div>
      </main>

      {/* Footer Bottom Controls */}
      <footer className="relative z-10 p-6 border-t border-white/[0.08] flex items-center justify-between max-w-2xl mx-auto w-full">
        <button
          type="button"
          onClick={onCancel}
          className="px-4 py-2.5 rounded-xl border border-white/15 bg-white/5 hover:bg-white/10 active:scale-95 text-xs font-semibold text-zinc-300 transition"
        >
          Cancel Broadcast
        </button>

        <button
          type="button"
          onClick={onDismiss}
          className="flex items-center gap-2 px-6 py-2.5 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-teal-400 active:scale-95 text-xs font-bold text-zinc-950 shadow-lg shadow-emerald-500/20 transition"
        >
          <span>Continue in Background</span>
          <ChevronDown className="h-4 w-4" />
        </button>
      </footer>
    </div>
  );
};
