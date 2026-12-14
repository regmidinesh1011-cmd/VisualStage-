import React from 'react';
import {
  ArrowRight,
  Camera,
  Check,
  CopyCheck,
  Play,
  RotateCcw,
  Square,
  X,
} from 'lucide-react';
import {
  CAMERA_EASING_OPTIONS,
  CAMERA_MOTION_PRESETS,
  CAMERA_PRESET_OPTIONS,
  DEFAULT_CAMERA_MOTION,
  getMotionShortLabel,
  getPresetShortLabel,
} from '../lib/cameraMotion';
import type { CameraKeyframeConfig, CameraPreset } from '../types';

interface CameraMotionDrawerProps {
  sceneNumber: number;
  sceneTitle: string;
  sceneCount: number;
  motion: CameraKeyframeConfig;
  isPreviewingSweep: boolean;
  previewSweepProgress: number;
  isPlaybackActive: boolean;
  onChangeMotion: (patch: Partial<CameraKeyframeConfig>) => void;
  onReplaceMotion: (next: CameraKeyframeConfig) => void;
  onApplyToAllScenes: () => void;
  onTogglePreviewSweep: () => void;
  onClose: () => void;
}

export const CameraMotionDrawer: React.FC<CameraMotionDrawerProps> = ({
  sceneNumber,
  sceneTitle,
  sceneCount,
  motion,
  isPreviewingSweep,
  previewSweepProgress,
  isPlaybackActive,
  onChangeMotion,
  onReplaceMotion,
  onApplyToAllScenes,
  onTogglePreviewSweep,
  onClose,
}) => {
  const [appliedAllNotice, setAppliedAllNotice] = React.useState(false);
  const appliedTimerRef = React.useRef<number | null>(null);

  React.useEffect(() => {
    return () => {
      if (appliedTimerRef.current !== null) {
        window.clearTimeout(appliedTimerRef.current);
        appliedTimerRef.current = null;
      }
    };
  }, []);

  const handleApplyAll = () => {
    onApplyToAllScenes();
    setAppliedAllNotice(true);
    if (appliedTimerRef.current !== null) {
      window.clearTimeout(appliedTimerRef.current);
    }
    appliedTimerRef.current = window.setTimeout(() => {
      appliedTimerRef.current = null;
      setAppliedAllNotice(false);
    }, 2200);
  };

  const panPct = Math.round(motion.panAmount * 100);
  const tiltPct = Math.round(motion.tiltAmount * 100);
  const zoomLabel =
    motion.zoomDelta > 0
      ? `+${motion.zoomDelta.toFixed(1)}° Wide`
      : motion.zoomDelta < 0
        ? `${motion.zoomDelta.toFixed(1)}° Zoom`
        : '0.0° Neutral';

  return (
    <section
      aria-label="Scene Camera Pan and Zoom Keyframes Drawer"
      className="rounded-xl border vs-surface p-5 space-y-5 shadow-xs"
    >
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b vs-border">
        <div className="min-w-0">
          <h3 className="text-base font-bold vs-text flex items-center gap-2">
            <Camera className="w-4 h-4 vs-accent-red shrink-0" />
            <span>Scene {sceneNumber} Camera Pan &amp; Zoom Keyframes</span>
          </h3>
          <p className="text-xs vs-text-muted mt-0.5 truncate">
            Choreograph start-to-end 3D camera motion for &ldquo;{sceneTitle}&rdquo;. Cuts automatically glide continuously into the next scene.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={isPlaybackActive}
            onClick={onTogglePreviewSweep}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-red-500 ${
              isPreviewingSweep
                ? 'border-red-500 bg-red-600 text-white'
                : 'vs-elevated'
            }`}
          >
            {isPreviewingSweep ? (
              <>
                <Square className="w-3 h-3" /> Stop Sweep
              </>
            ) : (
              <>
                <Play className="w-3 h-3" /> Preview Sweep
              </>
            )}
          </button>

          {sceneCount > 1 && (
            <button
              type="button"
              onClick={handleApplyAll}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border vs-elevated text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-red-500"
            >
              {appliedAllNotice ? (
                <>
                  <Check className="w-3.5 h-3.5 vs-accent-emerald" /> Applied to {sceneCount} Scenes
                </>
              ) : (
                <>
                  <CopyCheck className="w-3.5 h-3.5" /> Apply to All Scenes
                </>
              )}
            </button>
          )}

          <button
            type="button"
            onClick={() => onReplaceMotion({ ...DEFAULT_CAMERA_MOTION })}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border vs-inset vs-border-strong vs-text-secondary hover:vs-text text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-red-500"
          >
            <RotateCcw className="w-3.5 h-3.5" /> Reset
          </button>

          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border vs-inset vs-border-strong vs-text-secondary hover:vs-text text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-red-500"
          >
            <X className="w-3.5 h-3.5" /> Done
          </button>
        </div>
      </div>

      {/* Motion Presets Strip */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between text-xs">
          <span className="font-semibold vs-text">Cinematic Motion Presets</span>
          <span className="font-mono vs-text-muted tabular-nums">
            {getPresetShortLabel(motion.startPreset)} → {getPresetShortLabel(motion.endPreset)} · {getMotionShortLabel(motion.motionStyle)}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {CAMERA_MOTION_PRESETS.map((preset) => {
            const active = motion.motionStyle === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                title={preset.description}
                onClick={() => onReplaceMotion(preset.buildConfig(motion.startPreset))}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-red-500 ${
                  active
                    ? 'border-red-500 vs-surface-selected vs-text'
                    : 'vs-inset vs-border vs-text-secondary hover:vs-border-strong'
                }`}
              >
                <span>{preset.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Main Controls Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 pt-2 border-t vs-border">
        {/* Left 6 Cols: Start Pose, End Pose, Easing Curve */}
        <div className="lg:col-span-6 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <span className="block text-xs font-medium vs-text-muted">Start Pose (0%)</span>
              <div className="grid grid-cols-2 gap-1 p-1 rounded-lg border vs-inset vs-border">
                {CAMERA_PRESET_OPTIONS.map((opt) => (
                  <button
                    key={`start-${opt.id}`}
                    type="button"
                    onClick={() => onChangeMotion({ startPreset: opt.id })}
                    className={`py-1.5 px-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer focus-visible:outline-2 focus-visible:outline-red-500 ${
                      motion.startPreset === opt.id
                        ? 'bg-red-600 text-white'
                        : 'vs-text-muted hover:vs-text'
                    }`}
                  >
                    {opt.shortLabel}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <span className="block text-xs font-medium vs-text-muted">End Pose (100%)</span>
              <div className="grid grid-cols-2 gap-1 p-1 rounded-lg border vs-inset vs-border">
                {CAMERA_PRESET_OPTIONS.map((opt) => (
                  <button
                    key={`end-${opt.id}`}
                    type="button"
                    onClick={() => onChangeMotion({ endPreset: opt.id })}
                    className={`py-1.5 px-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer focus-visible:outline-2 focus-visible:outline-red-500 ${
                      motion.endPreset === opt.id
                        ? 'bg-red-600 text-white'
                        : 'vs-text-muted hover:vs-text'
                    }`}
                  >
                    {opt.shortLabel}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="space-y-1.5">
            <span className="block text-xs font-medium vs-text-muted">Keyframe Easing Curve</span>
            <div className="grid grid-cols-4 gap-1 p-1 rounded-lg border vs-inset vs-border">
              {CAMERA_EASING_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onChangeMotion({ easing: opt.id })}
                  className={`py-1.5 px-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer focus-visible:outline-2 focus-visible:outline-red-500 ${
                    motion.easing === opt.id
                      ? 'vs-elevated vs-text'
                      : 'vs-text-muted hover:vs-text'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Right 6 Cols: Zoom, Pan, Tilt Sliders & Continuous Glide Trajectory Strip */}
        <div className="lg:col-span-6 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs gap-1">
                <label htmlFor="vs-cam-zoom" className="vs-text-muted">
                  Zoom FOV
                </label>
                <span className="font-mono vs-text tabular-nums">{zoomLabel}</span>
              </div>
              <input
                id="vs-cam-zoom"
                type="range"
                min={-12}
                max={12}
                step={0.5}
                value={motion.zoomDelta}
                onChange={(e) => onChangeMotion({ zoomDelta: Number(e.target.value) })}
                className="w-full accent-red-600 cursor-pointer"
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs gap-1">
                <label htmlFor="vs-cam-pan" className="vs-text-muted">
                  Pan (Left/Right)
                </label>
                <span className="font-mono vs-text tabular-nums">
                  {panPct > 0 ? `+${panPct}%` : `${panPct}%`}
                </span>
              </div>
              <input
                id="vs-cam-pan"
                type="range"
                min={-1}
                max={1}
                step={0.05}
                value={motion.panAmount}
                onChange={(e) => onChangeMotion({ panAmount: Number(e.target.value) })}
                className="w-full accent-red-600 cursor-pointer"
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs gap-1">
                <label htmlFor="vs-cam-tilt" className="vs-text-muted">
                  Tilt (Up/Down)
                </label>
                <span className="font-mono vs-text tabular-nums">
                  {tiltPct > 0 ? `+${tiltPct}%` : `${tiltPct}%`}
                </span>
              </div>
              <input
                id="vs-cam-tilt"
                type="range"
                min={-1}
                max={1}
                step={0.05}
                value={motion.tiltAmount}
                onChange={(e) => onChangeMotion({ tiltAmount: Number(e.target.value) })}
                className="w-full accent-red-600 cursor-pointer"
              />
            </div>
          </div>

          {/* Trajectory & Continuous Glide Strip */}
          <div className="rounded-lg border vs-inset vs-border px-4 py-3 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2 font-mono vs-text tabular-nums">
                <span className="font-semibold">
                  {CAMERA_PRESET_OPTIONS.find((o) => o.id === motion.startPreset)?.label ??
                    (motion.startPreset as CameraPreset)}
                </span>
                <ArrowRight className="w-3.5 h-3.5 vs-accent-red shrink-0" />
                <span className="font-semibold">
                  {CAMERA_PRESET_OPTIONS.find((o) => o.id === motion.endPreset)?.label ??
                    (motion.endPreset as CameraPreset)}
                </span>
              </div>
              <span className="text-[11px] font-mono vs-text-muted tabular-nums">
                {isPreviewingSweep
                  ? `Live Sweep ${Math.round(previewSweepProgress * 100)}%`
                  : 'Continuous Cross-Scene Glide Active'}
              </span>
            </div>

            <div className="h-1.5 rounded-full vs-surface border vs-border overflow-hidden">
              <div
                className="h-full bg-red-500 transition-[width] duration-75"
                style={{
                  width: `${Math.round((isPreviewingSweep ? previewSweepProgress : 0.35) * 100)}%`,
                }}
              />
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
