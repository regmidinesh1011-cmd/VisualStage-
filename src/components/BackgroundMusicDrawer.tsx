import React from 'react';
import {
  Check,
  Mic,
  Music,
  Play,
  SlidersHorizontal,
  Square,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  CINEMATIC_MUSIC_TRACKS,
  DEFAULT_BACKGROUND_MUSIC,
} from '../audio/cinematicMusicEngine';
import type { BackgroundMusicSettings, BackgroundMusicTrackId } from '../types';

interface BackgroundMusicDrawerProps {
  settings: BackgroundMusicSettings;
  previewingTrackId: BackgroundMusicTrackId | null;
  simulatingSpeechDuck: boolean;
  liveDuckAttenuation: number;
  isPlaybackActive: boolean;
  onChangeSettings: (patch: Partial<BackgroundMusicSettings>) => void;
  onTogglePreviewTrack: (trackId: Exclude<BackgroundMusicTrackId, 'none'>) => void;
  onToggleSimulateDuck: () => void;
  onClose: () => void;
}

const DUCKING_PRESETS: Array<{ label: string; value: number }> = [
  { label: 'Light 45%', value: 0.45 },
  { label: 'Balanced 75%', value: 0.75 },
  { label: 'Broadcast 90%', value: 0.9 },
];

export const BackgroundMusicDrawer: React.FC<BackgroundMusicDrawerProps> = ({
  settings,
  previewingTrackId,
  simulatingSpeechDuck,
  liveDuckAttenuation,
  isPlaybackActive,
  onChangeSettings,
  onTogglePreviewTrack,
  onToggleSimulateDuck,
  onClose,
}) => {
  const activeTrackMeta = CINEMATIC_MUSIC_TRACKS.find((t) => t.id === settings.trackId);
  const basePct = Math.round(settings.volume * 100);
  const duckPct = Math.round(settings.duckingLevel * 100);
  const effectiveDuringSpeechPct = Math.round(
    settings.volume * (1 - settings.duckingLevel) * 100
  );
  const liveOutputPct =
    settings.trackId === 'none'
      ? 0
      : Math.round(settings.volume * (1 - liveDuckAttenuation) * 100);

  return (
    <div className="rounded-xl border vs-surface p-5 space-y-5 shadow-xs">
      {/* Drawer Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b vs-border">
        <div className="space-y-0.5">
          <div className="flex items-center gap-2">
            <Music className="w-4 h-4 vs-accent-red shrink-0" />
            <h3 className="text-base font-semibold vs-text">
              Background Cinematic Music &amp; Speech Ducking
            </h3>
          </div>
          <p className="text-xs vs-text-muted">
            {activeTrackMeta
              ? `${activeTrackMeta.title} · ${activeTrackMeta.mood} · ${activeTrackMeta.bpm} BPM`
              : 'Voiceover only · Select a cinematic bed below to underscore playback and WebM export'}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => onChangeSettings({ ...DEFAULT_BACKGROUND_MUSIC })}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border vs-inset vs-border text-xs font-medium vs-text-secondary hover:vs-text cursor-pointer whitespace-nowrap focus-visible:outline-2 focus-visible:outline-red-500"
          >
            Reset Mix
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close background music drawer"
            className="p-1.5 rounded-lg border vs-inset vs-border vs-text-muted hover:vs-text cursor-pointer focus-visible:outline-2 focus-visible:outline-red-500"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Main 2-Column Layout: Track Selector & Speech Ducking Mixer */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Track Selection Grid */}
        <div className="lg:col-span-7 space-y-2.5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold vs-text">Cinematic Soundbeds</span>
            <span className="vs-text-muted">Seamless Web Audio beds baked into exports</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {/* Voiceover Only Option */}
            <button
              type="button"
              onClick={() => onChangeSettings({ trackId: 'none' })}
              className={`text-left p-3 rounded-lg border transition-colors cursor-pointer flex items-start justify-between gap-2 focus-visible:outline-2 focus-visible:outline-red-500 ${
                settings.trackId === 'none'
                  ? 'border-red-500 vs-surface-selected'
                  : 'vs-inset vs-border hover:vs-border-strong'
              }`}
            >
              <div className="min-w-0 space-y-1">
                <div className="flex items-center gap-2 text-xs font-semibold vs-text">
                  <VolumeX className="w-3.5 h-3.5 vs-text-muted shrink-0" />
                  <span>No Music (Voice Only)</span>
                </div>
                <p className="text-[11px] vs-text-muted leading-snug">
                  Keep spoken narration dry with zero underscore bed.
                </p>
              </div>
              {settings.trackId === 'none' && (
                <Check className="w-4 h-4 vs-accent-red shrink-0 mt-0.5" />
              )}
            </button>

            {CINEMATIC_MUSIC_TRACKS.map((track) => {
              const isSelected = settings.trackId === track.id;
              const isPreviewing = previewingTrackId === track.id;
              return (
                <div
                  key={track.id}
                  className={`p-3 rounded-lg border transition-colors flex flex-col justify-between gap-2.5 ${
                    isSelected
                      ? 'border-red-500 vs-surface-selected'
                      : 'vs-inset vs-border hover:vs-border-strong'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => onChangeSettings({ trackId: track.id })}
                    className="text-left w-full cursor-pointer space-y-1 focus-visible:outline-2 focus-visible:outline-red-500 rounded"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold vs-text truncate">
                        {track.title}
                      </span>
                      {isSelected && <Check className="w-3.5 h-3.5 vs-accent-red shrink-0" />}
                    </div>
                    <div className="flex items-center gap-1.5 text-[11px] font-mono vs-text-muted tabular-nums">
                      <span>{track.mood}</span>
                      <span aria-hidden="true">·</span>
                      <span>{track.bpm} BPM</span>
                      <span aria-hidden="true">·</span>
                      <span>{track.keyLabel}</span>
                    </div>
                    <p className="text-[11px] vs-text-secondary leading-snug line-clamp-2">
                      {track.description}
                    </p>
                  </button>

                  <div className="flex items-center justify-between pt-1 border-t vs-border">
                    <span className="text-[11px] font-mono vs-text-muted tabular-nums">
                      {isSelected ? 'Selected Bed' : 'Click card to assign'}
                    </span>
                    <button
                      type="button"
                      disabled={isPlaybackActive}
                      onClick={() => onTogglePreviewTrack(track.id)}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-[11px] font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-red-500 ${
                        isPreviewing
                          ? 'bg-red-600 border-red-500 text-white'
                          : 'vs-elevated vs-text-secondary hover:vs-text'
                      }`}
                    >
                      {isPreviewing ? (
                        <>
                          <Square className="w-2.5 h-2.5 fill-current" /> Stop Preview
                        </>
                      ) : (
                        <>
                          <Play className="w-2.5 h-2.5 fill-current" /> Preview
                        </>
                      )}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Ducking & Mix Controls */}
        <div className="lg:col-span-5 rounded-lg border vs-inset vs-border p-4 flex flex-col justify-between gap-4">
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-semibold vs-text">
                <SlidersHorizontal className="w-3.5 h-3.5 vs-accent-amber shrink-0" />
                <span>Speech Clarity &amp; Auto-Ducking</span>
              </div>
              <span className="text-[11px] font-mono vs-text-muted tabular-nums">
                {settings.trackId === 'none'
                  ? 'Bypassed'
                  : `Bed ${basePct}% → ${effectiveDuringSpeechPct}% on voice`}
              </span>
            </div>

            {/* Baseline Music Volume Slider */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <label htmlFor="vs-music-volume" className="font-medium vs-text-secondary flex items-center gap-1.5">
                  <Volume2 className="w-3.5 h-3.5 vs-text-muted" />
                  Music Bed Level (During Pauses)
                </label>
                <span className="font-mono font-semibold vs-text tabular-nums">
                  {basePct}%
                </span>
              </div>
              <input
                id="vs-music-volume"
                type="range"
                min={0}
                max={1}
                step={0.01}
                disabled={settings.trackId === 'none'}
                value={settings.volume}
                onChange={(e) => onChangeSettings({ volume: Number(e.target.value) })}
                className="w-full accent-red-600 cursor-pointer disabled:opacity-40"
              />
            </div>

            {/* Ducking Depth Slider + Presets */}
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <label htmlFor="vs-music-ducking" className="font-medium vs-text-secondary flex items-center gap-1.5">
                  <Mic className="w-3.5 h-3.5 vs-accent-amber" />
                  Speech Ducking Depth
                </label>
                <span className="font-mono font-semibold vs-text tabular-nums">
                  -{duckPct}%
                </span>
              </div>
              <input
                id="vs-music-ducking"
                type="range"
                min={0}
                max={0.95}
                step={0.05}
                disabled={settings.trackId === 'none'}
                value={settings.duckingLevel}
                onChange={(e) => onChangeSettings({ duckingLevel: Number(e.target.value) })}
                className="w-full accent-amber-500 cursor-pointer disabled:opacity-40"
              />

              <div className="flex flex-wrap items-center gap-1.5 pt-1">
                {DUCKING_PRESETS.map((preset) => {
                  const active = Math.abs(settings.duckingLevel - preset.value) < 0.03;
                  return (
                    <button
                      key={preset.label}
                      type="button"
                      disabled={settings.trackId === 'none'}
                      onClick={() => onChangeSettings({ duckingLevel: preset.value })}
                      className={`px-2.5 py-1 rounded-md border text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-red-500 ${
                        active
                          ? 'bg-amber-500/20 border-amber-500/80 vs-accent-amber font-semibold'
                          : 'vs-surface vs-border vs-text-muted hover:vs-text'
                      }`}
                    >
                      {preset.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Live Ducking Gain Meter */}
            <div className="space-y-1.5 pt-2 border-t vs-border">
              <div className="flex items-center justify-between text-[11px] font-mono vs-text-muted tabular-nums">
                <span>Live Music Output Gain</span>
                <span>{liveOutputPct}%</span>
              </div>
              <div className="h-2 rounded-full vs-surface border vs-border overflow-hidden">
                <div
                  className="h-full transition-all duration-100"
                  style={{
                    width: `${Math.min(100, Math.max(0, liveOutputPct))}%`,
                    backgroundColor: liveDuckAttenuation > 0.15 ? '#f59e0b' : '#ef4444',
                  }}
                />
              </div>
              <p className="text-[11px] vs-text-muted">
                Music automatically dips while Gemini voiceover speaks and swells smoothly during scene pauses.
              </p>
            </div>
          </div>

          {/* Interactive Test Speech Dip Audition Button */}
          <div className="pt-2 border-t vs-border flex items-center justify-between gap-2">
            <span className="text-[11px] vs-text-muted">
              {previewingTrackId
                ? 'Auditioning music bed live'
                : 'Preview a track to test ducking'}
            </span>
            <button
              type="button"
              disabled={settings.trackId === 'none' || isPlaybackActive}
              onClick={onToggleSimulateDuck}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-amber-400 ${
                simulatingSpeechDuck
                  ? 'bg-amber-500/20 border-amber-500 vs-accent-amber'
                  : 'vs-elevated vs-text-secondary hover:vs-text'
              }`}
            >
              <Mic className="w-3.5 h-3.5" />
              {simulatingSpeechDuck ? 'Release Voice Dip' : 'Test Speech Dip'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
