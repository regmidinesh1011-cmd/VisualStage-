import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  Camera,
  CopyCheck,
  Loader2,
  Pause,
  Play,
  SlidersHorizontal,
  Sparkles,
  Volume2,
} from 'lucide-react';
import {
  getMotionShortLabel,
  getPresetShortLabel,
  resolveSceneCameraMotion,
} from '../lib/cameraMotion';
import type { AppTheme, SceneTransitionStyle, StoryboardScene } from '../types';

interface DecodedWaveformData {
  peaks: number[];
  durationSec: number;
  pauses: Array<{ startPct: number; endPct: number }>;
}

const WAVEFORM_CACHE = new Map<string, DecodedWaveformData>();
const WAVEFORM_BARS = 112;

function base64ToArrayBuffer(base64: string): ArrayBuffer {
  const binary = atob(base64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

function estimateSpeechDurationSec(narration: string): number {
  const words = narration.trim().split(/\s+/).filter(Boolean).length;
  return Math.max(2.5, Number((words / 2.45).toFixed(2)));
}

function formatTimecode(sec: number): string {
  const safe = Math.max(0, sec);
  const mins = Math.floor(safe / 60);
  const rem = safe - mins * 60;
  return `${String(mins).padStart(2, '0')}:${rem.toFixed(1).padStart(4, '0')}`;
}

async function decodeSceneWaveform(base64: string): Promise<DecodedWaveformData> {
  const cacheKey = `${base64.length}:${base64.slice(0, 32)}:${base64.slice(-24)}`;
  const cached = WAVEFORM_CACHE.get(cacheKey);
  if (cached) return cached;

  const AudioContextCtor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const ctx = new AudioContextCtor();
  try {
    const rawBuffer = base64ToArrayBuffer(base64);
    const audioBuf = await ctx.decodeAudioData(rawBuffer.slice(0));
    const channelData = audioBuf.getChannelData(0);
    const totalSamples = channelData.length;
    const blockSize = Math.max(1, Math.floor(totalSamples / WAVEFORM_BARS));

    const rawPeaks: number[] = [];
    let maxPeak = 0.01;
    for (let b = 0; b < WAVEFORM_BARS; b++) {
      const start = b * blockSize;
      const end = Math.min(totalSamples, start + blockSize);
      let sumSq = 0;
      const step = Math.max(1, Math.floor((end - start) / 48));
      let count = 0;
      for (let i = start; i < end; i += step) {
        const v = channelData[i] ?? 0;
        sumSq += v * v;
        count += 1;
      }
      const rms = count > 0 ? Math.sqrt(sumSq / count) : 0;
      rawPeaks.push(rms);
      if (rms > maxPeak) maxPeak = rms;
    }

    const peaks = rawPeaks.map((p) => Math.min(1, Math.max(0.05, p / maxPeak)));

    // Identify natural breath / pause stretches (>= 3 adjacent low-energy buckets)
    const pauses: Array<{ startPct: number; endPct: number }> = [];
    let pauseStart = -1;
    for (let i = 0; i < peaks.length; i++) {
      if (peaks[i] < 0.14) {
        if (pauseStart === -1) pauseStart = i;
      } else {
        if (pauseStart !== -1 && i - pauseStart >= 3) {
          pauses.push({
            startPct: pauseStart / WAVEFORM_BARS,
            endPct: i / WAVEFORM_BARS,
          });
        }
        pauseStart = -1;
      }
    }
    if (pauseStart !== -1 && peaks.length - pauseStart >= 3) {
      pauses.push({
        startPct: pauseStart / WAVEFORM_BARS,
        endPct: 1,
      });
    }

    const result: DecodedWaveformData = {
      peaks,
      durationSec: Math.max(0.5, audioBuf.duration),
      pauses,
    };

    if (WAVEFORM_CACHE.size >= 30) {
      const oldest = WAVEFORM_CACHE.keys().next().value;
      if (oldest) WAVEFORM_CACHE.delete(oldest);
    }
    WAVEFORM_CACHE.set(cacheKey, result);
    return result;
  } finally {
    if (ctx.state !== 'closed') {
      await ctx.close().catch(() => {});
    }
  }
}

export const TRANSITION_EFFECTS: Array<{
  id: SceneTransitionStyle;
  label: string;
  shortLabel: string;
  description: string;
}> = [
  { id: 'cut', label: 'Hard Cut', shortLabel: 'Cut', description: 'Instant broadcast switch' },
  { id: 'fade', label: 'Cinematic Fade', shortLabel: 'Fade', description: 'Dip through dark matte' },
  { id: 'crossfade', label: 'Crossfade', shortLabel: 'Dissolve', description: 'Smooth alpha blend' },
  { id: 'slide_left', label: 'Slide Left', shortLabel: 'Slide L', description: 'Push incoming from right' },
  { id: 'slide_right', label: 'Slide Right', shortLabel: 'Slide R', description: 'Push incoming from left' },
  { id: 'wipe_up', label: 'Wipe Up', shortLabel: 'Wipe', description: 'Vertical accent curtain' },
  { id: 'zoom_in', label: 'Zoom Push', shortLabel: 'Zoom', description: 'Dynamic lens punch' },
];

interface TransitionPreviewGlyphProps {
  styleId: SceneTransitionStyle;
  accentColor: string;
  animate?: boolean;
  size?: 'sm' | 'md' | 'lg';
  fromLabel?: string;
  toLabel?: string;
}

const TransitionPreviewGlyph: React.FC<TransitionPreviewGlyphProps> = ({
  styleId,
  accentColor,
  animate = false,
  size = 'md',
  fromLabel,
  toLabel,
}) => {
  const dims =
    size === 'sm'
      ? 'w-4 h-2.5 rounded-[2px]'
      : size === 'lg'
        ? 'w-14 h-8 rounded-md'
        : 'w-7 h-4 rounded-[3px]';

  return (
    <span
      aria-hidden="true"
      className={`relative inline-flex items-center justify-center overflow-hidden border vs-border-strong bg-slate-900 shrink-0 ${dims}`}
    >
      {/* Outgoing Frame Base */}
      <span
        className={`absolute inset-0 bg-slate-700/90 flex items-center justify-start pl-1 text-[8px] font-mono text-slate-200 ${
          animate && styleId === 'fade' ? 'vs-anim-fade' : ''
        }`}
      >
        {size === 'lg' && fromLabel ? fromLabel : null}
      </span>

      {/* Effect-Specific Incoming Overlay */}
      {styleId === 'cut' && (
        <>
          <span
            className="absolute inset-y-0 right-0 w-1/2 flex items-center justify-end pr-1 text-[8px] font-mono text-white"
            style={{ backgroundColor: accentColor }}
          >
            {size === 'lg' && toLabel ? toLabel : null}
          </span>
          <span className="absolute inset-y-0 left-1/2 w-[1.5px] -translate-x-1/2 bg-white/95" />
        </>
      )}

      {styleId === 'fade' && (
        <span
          className={`absolute inset-0 ${animate ? 'vs-anim-crossfade' : ''}`}
          style={{
            background: animate
              ? accentColor
              : `linear-gradient(90deg, rgba(51,65,85,0.95) 0%, #05070c 50%, ${accentColor} 100%)`,
          }}
        />
      )}

      {styleId === 'crossfade' && (
        <span
          className={`absolute inset-0 ${animate ? 'vs-anim-crossfade' : ''}`}
          style={{
            background: animate
              ? `linear-gradient(135deg, ${accentColor}cc, ${accentColor})`
              : `linear-gradient(125deg, transparent 22%, ${accentColor}cc 78%)`,
          }}
        />
      )}

      {styleId === 'slide_left' && (
        <span
          className={`absolute inset-0 border-l border-white/80 ${
            animate ? 'vs-anim-slide-left' : 'translate-x-[45%]'
          }`}
          style={{ backgroundColor: accentColor }}
        />
      )}

      {styleId === 'slide_right' && (
        <span
          className={`absolute inset-0 border-r border-white/80 ${
            animate ? 'vs-anim-slide-right' : '-translate-x-[45%]'
          }`}
          style={{ backgroundColor: accentColor }}
        />
      )}

      {styleId === 'wipe_up' && (
        <span
          className={`absolute inset-0 border-t-2 border-white/90 ${
            animate ? 'vs-anim-wipe-up' : 'translate-y-[45%]'
          }`}
          style={{ backgroundColor: accentColor }}
        />
      )}

      {styleId === 'zoom_in' && (
        <span
          className={`absolute inset-[2px] rounded-[2px] border border-white/80 ${
            animate ? 'vs-anim-zoom-in' : 'scale-75'
          }`}
          style={{ backgroundColor: accentColor }}
        />
      )}

      {size === 'lg' && toLabel && (
        <span className="relative z-10 text-[9px] font-mono font-bold text-white drop-shadow-xs">
          {fromLabel}→{toLabel}
        </span>
      )}
    </span>
  );
};

interface AudioWaveformTimelineProps {
  scenes: StoryboardScene[];
  activeSceneIndex: number;
  activeTransitionFromIndex?: number | null;
  accentColor: string;
  appTheme: AppTheme;
  isPlaying: boolean;
  isGeneratingVoice: boolean;
  liveElapsedRef: React.MutableRefObject<number>;
  onSelectScene: (index: number) => void;
  onUpdateScene: (index: number, patch: Partial<StoryboardScene>) => void;
  onApplyTransitionToAll?: (
    style: SceneTransitionStyle,
    durationSec: number,
    delaySec: number
  ) => void;
  onPreviewTransition?: (fromSceneIndex: number) => void;
  onGenerateVoice: (index: number) => Promise<void>;
  onPlayFromOffset: (index: number, offsetSec: number) => void;
  onStopPlayback: () => void;
  onScrubPosition: (sec: number, durationSec: number) => void;
}

export const AudioWaveformTimeline: React.FC<AudioWaveformTimelineProps> = ({
  scenes,
  activeSceneIndex,
  activeTransitionFromIndex = null,
  accentColor,
  appTheme,
  isPlaying,
  isGeneratingVoice,
  liveElapsedRef,
  onSelectScene,
  onUpdateScene,
  onApplyTransitionToAll,
  onPreviewTransition,
  onGenerateVoice,
  onPlayFromOffset,
  onStopPlayback,
  onScrubPosition,
}) => {
  const activeScene = scenes[activeSceneIndex];
  const scenesRef = useRef(scenes);
  scenesRef.current = scenes;
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const dragModeRef = useRef<'none' | 'scrub' | 'transition'>('none');

  const [waveform, setWaveform] = useState<DecodedWaveformData | null>(null);
  const [isDecoding, setIsDecoding] = useState(false);
  const [scrubSec, setScrubSec] = useState(0);
  const [liveClockTick, setLiveClockTick] = useState(0);
  const [appliedAllNotice, setAppliedAllNotice] = useState(false);
  const [hoveredTransitionIdx, setHoveredTransitionIdx] = useState<number | null>(null);
  const appliedAllTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (appliedAllTimerRef.current !== null) {
        window.clearTimeout(appliedAllTimerRef.current);
        appliedAllTimerRef.current = null;
      }
    };
  }, []);

  const transitionDelaySec = activeScene?.transitionDelaySec ?? 0.35;
  const transitionStyle: SceneTransitionStyle = activeScene?.transitionStyle ?? 'crossfade';
  const transitionDurationSec = activeScene?.transitionDurationSec ?? 0.55;

  const wordCount = useMemo(
    () => (activeScene?.narration ?? '').trim().split(/\s+/).filter(Boolean).length,
    [activeScene?.narration]
  );

  const effectiveDurationSec =
    waveform?.durationSec ??
    activeScene?.audioDurationSec ??
    estimateSpeechDurationSec(activeScene?.narration ?? '');

  const speakingWpm =
    effectiveDurationSec > 0 ? Math.round((wordCount / effectiveDurationSec) * 60) : 0;

  const totalProductionSec = useMemo(() => {
    return scenes.reduce((sum, sc) => {
      const dur = sc.audioDurationSec ?? estimateSpeechDurationSec(sc.narration);
      const gap = sc.transitionDelaySec ?? 0.35;
      return sum + dur + gap;
    }, 0);
  }, [scenes]);

  // Decode audio peaks whenever the active scene's audio changes
  useEffect(() => {
    let cancelled = false;
    setScrubSec(0);

    const targetIndex = activeSceneIndex;
    const targetSceneId = activeScene?.id;
    const targetAudioBase64 = activeScene?.audioBase64;
    const targetDuration = activeScene?.audioDurationSec;

    if (!targetAudioBase64 || !targetSceneId) {
      setWaveform(null);
      setIsDecoding(false);
      return;
    }

    setIsDecoding(true);
    void decodeSceneWaveform(targetAudioBase64)
      .then((data) => {
        if (cancelled) return;
        const currentAtTarget = scenesRef.current[targetIndex];
        if (!currentAtTarget || currentAtTarget.id !== targetSceneId) return;
        setWaveform(data);
        if (!targetDuration || Math.abs(targetDuration - data.durationSec) > 0.08) {
          onUpdateScene(targetIndex, { audioDurationSec: data.durationSec });
        }
      })
      .catch(() => {
        if (!cancelled) setWaveform(null);
      })
      .finally(() => {
        if (!cancelled) setIsDecoding(false);
      });

    return () => {
      cancelled = true;
    };
  }, [activeScene?.id, activeScene?.audioBase64]);

  // Smooth playhead animation loop during playback
  useEffect(() => {
    if (!isPlaying) return;
    let raf = 0;
    let lastDraw = 0;
    const tick = (now: number) => {
      if (now - lastDraw > 45) {
        lastDraw = now;
        setLiveClockTick((t) => (t + 1) % 10000);
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [isPlaying]);

  const currentCursorSec = isPlaying
    ? Math.min(effectiveDurationSec, Math.max(0, liveElapsedRef.current))
    : Math.min(effectiveDurationSec, Math.max(0, scrubSec));

  // Render high-DPI waveform + pause markers + transition tail
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const width = Math.max(320, Math.round(rect.width || 720));
    const height = 88;
    if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.save();
    ctx.scale(dpr, dpr);

    const isLight = appTheme === 'light';
    const bg = isLight ? '#f8fafc' : '#090d16';
    const baselineColor = isLight ? 'rgba(15, 23, 42, 0.14)' : 'rgba(148, 163, 184, 0.18)';
    const unplayedBarColor = isLight ? 'rgba(51, 65, 85, 0.34)' : 'rgba(148, 163, 184, 0.38)';
    const draftBarColor = isLight ? 'rgba(100, 116, 139, 0.22)' : 'rgba(100, 116, 139, 0.26)';
    const pauseShade = isLight ? 'rgba(217, 119, 6, 0.10)' : 'rgba(251, 191, 36, 0.12)';
    const gapBg = isLight ? 'rgba(226, 232, 240, 0.7)' : 'rgba(30, 41, 59, 0.45)';
    const gapStripe = isLight ? 'rgba(100, 116, 139, 0.2)' : 'rgba(148, 163, 184, 0.15)';
    const textMuted = isLight ? '#475569' : '#94a3b8';

    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, width, height);

    const totalSec = Math.max(0.5, effectiveDurationSec + transitionDelaySec);
    const voiceRatio = effectiveDurationSec / totalSec;
    const voiceEndX = Math.max(48, Math.round(width * voiceRatio));
    const centerY = height / 2;

    // 1. Speech pause markers
    if (waveform?.pauses.length) {
      ctx.fillStyle = pauseShade;
      for (const p of waveform.pauses) {
        const px = p.startPct * voiceEndX;
        const pw = Math.max(3, (p.endPct - p.startPct) * voiceEndX);
        ctx.fillRect(px, 6, pw, height - 12);
      }
    }

    // 2. Center zero-crossing hairline
    ctx.strokeStyle = baselineColor;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, centerY);
    ctx.lineTo(voiceEndX, centerY);
    ctx.stroke();

    // 3. Waveform bars (real decoded PCM or subtle cadence estimate while draft)
    const bars = waveform?.peaks ?? Array.from({ length: WAVEFORM_BARS }, (_, i) => {
      const wave = 0.22 + 0.14 * Math.sin(i * 0.45) + 0.1 * Math.cos(i * 1.1);
      return Math.max(0.08, Math.min(0.55, wave));
    });

    const playRatio =
      effectiveDurationSec > 0 ? Math.min(1, Math.max(0, currentCursorSec / effectiveDurationSec)) : 0;
    const cursorX = Math.round(playRatio * voiceEndX);
    const barSlot = voiceEndX / bars.length;
    const barW = Math.max(1.5, barSlot * 0.62);

    for (let i = 0; i < bars.length; i++) {
      const bx = i * barSlot + (barSlot - barW) / 2;
      const amp = bars[i] ?? 0.1;
      const barH = Math.max(3, amp * (height - 20));
      const by = centerY - barH / 2;

      if (!waveform) {
        ctx.fillStyle = draftBarColor;
      } else if (bx <= cursorX) {
        ctx.fillStyle = accentColor || '#ef4444';
      } else {
        ctx.fillStyle = unplayedBarColor;
      }

      ctx.fillRect(bx, by, barW, barH);
    }

    // 4. Transition Hold / Gap Tail Region
    const gapW = width - voiceEndX;
    if (gapW > 2) {
      ctx.fillStyle = gapBg;
      ctx.fillRect(voiceEndX, 0, gapW, height);

      ctx.strokeStyle = gapStripe;
      ctx.lineWidth = 1;
      for (let sx = voiceEndX - height; sx < width; sx += 10) {
        ctx.beginPath();
        ctx.moveTo(Math.max(voiceEndX, sx), Math.max(0, voiceEndX - sx));
        ctx.lineTo(Math.min(width, sx + height), Math.min(height, width - sx));
        ctx.stroke();
      }

      if (gapW >= 34) {
        ctx.fillStyle = textMuted;
        ctx.font = '600 10px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        ctx.fillText(`+${transitionDelaySec.toFixed(2)}s`, voiceEndX + gapW / 2, centerY + 3);
        ctx.textAlign = 'left';
      }
    }

    // 5. Draggable Transition Boundary Divider Handle
    ctx.fillStyle = '#f59e0b';
    ctx.fillRect(voiceEndX - 1.5, 0, 3, height);
    ctx.fillStyle = '#f59e0b';
    ctx.beginPath();
    ctx.arc(voiceEndX, 11, 4.5, 0, Math.PI * 2);
    ctx.fill();

    // 6. Active Playhead Needle
    if (waveform) {
      ctx.fillStyle = isLight ? '#0f172a' : '#ffffff';
      ctx.fillRect(cursorX - 1, 0, 2, height);
      ctx.beginPath();
      ctx.moveTo(cursorX - 5, 0);
      ctx.lineTo(cursorX + 5, 0);
      ctx.lineTo(cursorX, 7);
      ctx.closePath();
      ctx.fill();
    }

    ctx.restore();
  }, [
    waveform,
    effectiveDurationSec,
    transitionDelaySec,
    currentCursorSec,
    liveClockTick,
    accentColor,
    appTheme,
  ]);

  const applyPointerAction = (clientX: number, mode: 'scrub' | 'transition') => {
    const canvas = canvasRef.current;
    if (!canvas || !activeScene) return;
    const rect = canvas.getBoundingClientRect();
    const x = Math.min(rect.width, Math.max(0, clientX - rect.left));
    const totalSec = Math.max(0.5, effectiveDurationSec + transitionDelaySec);
    const voiceRatio = effectiveDurationSec / totalSec;
    const voiceEndX = Math.max(48, rect.width * voiceRatio);

    if (mode === 'transition') {
      const targetVoiceRatio = Math.min(0.98, Math.max(0.5, x / Math.max(1, rect.width)));
      const nextGap = Math.min(
        3,
        Math.max(0, Number((effectiveDurationSec / targetVoiceRatio - effectiveDurationSec).toFixed(2)))
      );
      onUpdateScene(activeSceneIndex, {
        transitionDelaySec: Math.round(nextGap * 20) / 20,
      });
      return;
    }

    const clampedVoiceX = Math.min(voiceEndX, Math.max(0, x));
    const nextSec = Number(((clampedVoiceX / voiceEndX) * effectiveDurationSec).toFixed(2));
    setScrubSec(nextSec);
    onScrubPosition(nextSec, effectiveDurationSec);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const canvas = canvasRef.current;
    if (!canvas || !activeScene) return;
    const rect = canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const totalSec = Math.max(0.5, effectiveDurationSec + transitionDelaySec);
    const voiceEndX = Math.max(48, rect.width * (effectiveDurationSec / totalSec));

    const nearTransitionHandle = Math.abs(x - voiceEndX) <= 10 || x > voiceEndX;
    const mode = nearTransitionHandle ? 'transition' : 'scrub';
    dragModeRef.current = mode;
    e.currentTarget.setPointerCapture(e.pointerId);
    applyPointerAction(e.clientX, mode);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (dragModeRef.current === 'none') return;
    applyPointerAction(e.clientX, dragModeRef.current);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (dragModeRef.current !== 'none') {
      dragModeRef.current = 'none';
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    }
  };

  if (!activeScene) return null;

  return (
    <div className="pt-3 border-t vs-border space-y-3">
      {/* Proportional Multi-Scene Timeline Bar */}
      <div className="space-y-1.5">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 font-medium vs-text">
            <Activity className="w-3.5 h-3.5 vs-accent-red shrink-0" />
            <span>Speech Pacing &amp; Transition Timeline</span>
          </div>
          <div className="text-[11px] font-mono vs-text-muted tabular-nums">
            {scenes.length} scenes · Total runtime {totalProductionSec.toFixed(1)}s
          </div>
        </div>

        <div
          className="flex items-stretch gap-1.5 min-h-[58px] rounded-lg px-2 py-1.5 border vs-inset vs-border overflow-x-auto"
          role="tablist"
          aria-label="Proportional scene timeline with visual transition indicators"
        >
          {scenes.map((sc, idx) => {
            const dur = sc.audioDurationSec ?? estimateSpeechDurationSec(sc.narration);
            const gap = sc.transitionDelaySec ?? 0.35;
            const span = dur + gap;
            const isSelected = idx === activeSceneIndex;
            const effectId = sc.transitionStyle ?? 'crossfade';
            const effectDur = effectId === 'cut' ? 0 : sc.transitionDurationSec ?? 0.55;
            const effectMeta =
              TRANSITION_EFFECTS.find((e) => e.id === effectId) ?? TRANSITION_EFFECTS[2];
            const isConnectorHovered = hoveredTransitionIdx === idx;
            const isTransitionLive = activeTransitionFromIndex === idx;
            const camMotion = resolveSceneCameraMotion(sc);
            const camBadgeText =
              camMotion.startPreset === camMotion.endPreset
                ? `${getPresetShortLabel(camMotion.startPreset)} · ${getMotionShortLabel(camMotion.motionStyle)}`
                : `${getPresetShortLabel(camMotion.startPreset)}→${getPresetShortLabel(camMotion.endPreset)} · ${getMotionShortLabel(camMotion.motionStyle)}`;
            const paddedSceneNum = String(idx + 1).padStart(2, '0');
            return (
              <React.Fragment key={sc.id}>
                <button
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  onClick={() => onSelectScene(idx)}
                  style={{ flexGrow: Math.max(2, Math.round(span * 10)), flexBasis: '92px' }}
                  title={`Scene ${idx + 1}: ${sc.title} (${dur.toFixed(1)}s + ${gap.toFixed(2)}s hold · Camera: ${camBadgeText})`}
                  className={`relative rounded-sm px-2.5 py-1 flex flex-col justify-between gap-0.5 text-left transition-colors duration-150 cursor-pointer overflow-hidden focus-visible:outline-2 focus-visible:outline-red-500 ${
                    isSelected
                      ? 'bg-red-600 text-white'
                      : sc.audioBase64
                        ? 'vs-elevated vs-text-secondary'
                        : 'vs-surface vs-text-muted hover:vs-text'
                  }`}
                >
                  <div className="flex items-center justify-between w-full text-[11px] font-mono tabular-nums">
                    <span className="font-semibold">{paddedSceneNum}</span>
                    <span className="opacity-85">{dur.toFixed(1)}s</span>
                  </div>
                  <div className="text-[10px] truncate opacity-90 w-full">{sc.title}</div>
                  <div
                    className={`flex items-center gap-1 text-[9px] font-mono truncate w-full ${
                      isSelected ? 'text-white/85' : 'vs-text-muted opacity-85'
                    }`}
                  >
                    <Camera className="w-2.5 h-2.5 shrink-0" />
                    <span className="truncate">{camBadgeText}</span>
                  </div>
                </button>

                {idx < scenes.length - 1 && (
                  <button
                    type="button"
                    onMouseEnter={() => setHoveredTransitionIdx(idx)}
                    onMouseLeave={() => setHoveredTransitionIdx((cur) => (cur === idx ? null : cur))}
                    onFocus={() => setHoveredTransitionIdx(idx)}
                    onBlur={() => setHoveredTransitionIdx((cur) => (cur === idx ? null : cur))}
                    onClick={() => {
                      onSelectScene(idx);
                      onPreviewTransition?.(idx);
                    }}
                    title={`Click to preview ${effectMeta.label} (${effectDur.toFixed(2)}s) from Scene ${idx + 1} to Scene ${idx + 2}`}
                    className={`group vs-transition-badge relative shrink-0 px-2.5 py-1 rounded-md border flex items-center gap-2 cursor-pointer whitespace-nowrap focus-visible:outline-2 focus-visible:outline-amber-400 ${
                      isTransitionLive
                        ? 'vs-transition-badge-live border-red-500 bg-red-600/20 vs-text'
                        : isSelected || isConnectorHovered
                          ? 'vs-transition-badge-selected border-amber-500/85 bg-amber-500/15 vs-accent-amber'
                          : 'vs-border vs-surface vs-text-muted hover:vs-text hover:border-amber-500/60'
                    }`}
                  >
                    <span className="inline-flex transition-transform duration-200 ease-out group-hover:scale-110 group-focus-visible:scale-110">
                      <TransitionPreviewGlyph
                        styleId={effectId}
                        accentColor={accentColor}
                        animate={isTransitionLive || isConnectorHovered || isSelected}
                        size="md"
                      />
                    </span>
                    <span className="flex flex-col items-start leading-tight text-[10px] font-mono tabular-nums">
                      <span className="font-semibold">{effectMeta.shortLabel}</span>
                      <span className="opacity-80">
                        {effectId === 'cut' ? '0.00s' : `${effectDur.toFixed(2)}s`}
                      </span>
                    </span>
                    {isTransitionLive && (
                      <span
                        aria-hidden="true"
                        className="absolute inset-x-1 bottom-0.5 h-0.5 rounded-full bg-red-400 shadow-[0_0_8px_rgba(248,113,113,0.9)]"
                      />
                    )}
                  </button>
                )}
              </React.Fragment>
            );
          })}
        </div>
      </div>

      {/* Interactive Audio Waveform Canvas + Speech Metrics + Transition Fine-Tuner */}
      <div className="rounded-lg border vs-inset vs-border p-3 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
            <span className="font-semibold vs-text">
              Scene {String(activeSceneIndex + 1).padStart(2, '0')} Waveform
            </span>
            <span className="font-mono vs-text-muted tabular-nums">
              {formatTimecode(currentCursorSec)} / {formatTimecode(effectiveDurationSec)}
            </span>
            <span className="vs-text-subtle" aria-hidden="true">·</span>
            <span className="font-mono vs-text-secondary tabular-nums">
              {speakingWpm} WPM ({wordCount} words)
            </span>
            {waveform && (
              <>
                <span className="vs-text-subtle" aria-hidden="true">·</span>
                <span className="font-mono vs-text-muted tabular-nums">
                  {waveform.pauses.length} {waveform.pauses.length === 1 ? 'pause' : 'pauses'}
                </span>
              </>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {activeScene.audioBase64 ? (
              <button
                type="button"
                onClick={() => {
                  if (isPlaying) {
                    onStopPlayback();
                  } else {
                    const startAt =
                      currentCursorSec >= effectiveDurationSec - 0.15 ? 0 : currentCursorSec;
                    onPlayFromOffset(activeSceneIndex, startAt);
                  }
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-md border vs-elevated text-xs font-medium cursor-pointer whitespace-nowrap focus-visible:outline-2 focus-visible:outline-red-500"
              >
                {isPlaying ? (
                  <>
                    <Pause className="w-3 h-3" /> Pause
                  </>
                ) : (
                  <>
                    <Play className="w-3 h-3" />{' '}
                    {currentCursorSec > 0.1 && currentCursorSec < effectiveDurationSec - 0.2
                      ? `Play from ${currentCursorSec.toFixed(1)}s`
                      : 'Audition Scene'}
                  </>
                )}
              </button>
            ) : (
              <button
                type="button"
                disabled={isGeneratingVoice}
                onClick={() => void onGenerateVoice(activeSceneIndex)}
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-md bg-red-600 hover:bg-red-500 disabled:opacity-60 text-xs font-semibold text-white cursor-pointer whitespace-nowrap focus-visible:outline-2 focus-visible:outline-red-500"
              >
                {isGeneratingVoice ? (
                  <Loader2 className="w-3 h-3 animate-spin" />
                ) : (
                  <Volume2 className="w-3 h-3" />
                )}
                Generate Voice for Waveform
              </button>
            )}
          </div>
        </div>

        {/* High-DPI Interactive Waveform Track */}
        <div className="relative rounded-md overflow-hidden border vs-border">
          <canvas
            ref={canvasRef}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            aria-label={`Scene ${activeSceneIndex + 1} audio waveform and transition timing scrubber`}
            className="w-full h-[88px] block cursor-crosshair touch-none"
          />

          {isDecoding && (
            <div className="absolute inset-0 bg-slate-950/60 flex items-center justify-center gap-2 text-xs text-slate-200 pointer-events-none">
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              <span>Analyzing speech waveform...</span>
            </div>
          )}

          {!activeScene.audioBase64 && !isDecoding && (
            <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
              <span className="text-[11px] font-mono vs-text-muted px-2.5 py-1 rounded bg-slate-950/65 text-slate-200">
                Estimated pacing ~{effectiveDurationSec.toFixed(1)}s · Generate voice to inspect real PCM peaks
              </span>
            </div>
          )}
        </div>

        {/* Fine-Tune Transition Timing & Animated Transition Effect Controls */}
        <div className="space-y-3 pt-2 border-t vs-border">
          {/* Transition Effect Selector & Live Visual Motion Preview */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              {(() => {
                const inspectedIdx =
                  hoveredTransitionIdx !== null && hoveredTransitionIdx < scenes.length - 1
                    ? hoveredTransitionIdx
                    : activeSceneIndex < scenes.length - 1
                      ? activeSceneIndex
                      : Math.max(0, scenes.length - 2);
                const inspectedScene = scenes[inspectedIdx];
                const inspectedStyle: SceneTransitionStyle =
                  inspectedScene?.transitionStyle ?? 'crossfade';
                return scenes.length > 1 ? (
                  <div className="flex items-center gap-2.5 pr-1">
                    <span
                      className={`inline-flex rounded-md transition-transform duration-200 ease-out hover:scale-105 ${
                        activeTransitionFromIndex !== null
                          ? 'shadow-[0_0_16px_rgba(239,68,68,0.48)] ring-1 ring-red-500/80'
                          : 'shadow-[0_0_12px_rgba(245,158,11,0.22)] ring-1 ring-amber-500/40'
                      }`}
                    >
                      <TransitionPreviewGlyph
                        styleId={inspectedStyle}
                        accentColor={accentColor}
                        animate
                        size="lg"
                        fromLabel={String(inspectedIdx + 1).padStart(2, '0')}
                        toLabel={String(inspectedIdx + 2).padStart(2, '0')}
                      />
                    </span>
                    <div className="leading-tight">
                      <div className="text-xs font-medium vs-text-secondary whitespace-nowrap">
                        {hoveredTransitionIdx !== null && hoveredTransitionIdx !== activeSceneIndex
                          ? `Inspecting ${String(inspectedIdx + 1).padStart(2, '0')} → ${String(inspectedIdx + 2).padStart(2, '0')}`
                          : activeSceneIndex < scenes.length - 1
                            ? `Transition (${String(activeSceneIndex + 1).padStart(2, '0')} → ${String(activeSceneIndex + 2).padStart(2, '0')}) · Glide`
                            : 'Outro Exit Transition'}
                      </div>
                      <div className="text-[11px] font-mono vs-text-muted tabular-nums">
                        {(
                          TRANSITION_EFFECTS.find((e) => e.id === inspectedStyle)?.label ??
                          'Crossfade'
                        )}{' '}
                        ·{' '}
                        {inspectedStyle === 'cut'
                          ? '0.00s'
                          : `${(inspectedScene?.transitionDurationSec ?? 0.55).toFixed(2)}s`}
                      </div>
                    </div>
                  </div>
                ) : (
                  <span className="text-xs font-medium vs-text-secondary mr-1 whitespace-nowrap">
                    Outro Exit Transition:
                  </span>
                );
              })()}

              <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg border vs-surface vs-border">
                {TRANSITION_EFFECTS.map((effect) => (
                  <button
                    key={effect.id}
                    type="button"
                    title={effect.description}
                    onClick={() =>
                      onUpdateScene(activeSceneIndex, { transitionStyle: effect.id })
                    }
                    className={`group inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md border transition-all duration-150 whitespace-nowrap shrink-0 cursor-pointer hover:scale-[1.03] focus-visible:outline-2 focus-visible:outline-red-500 ${
                      transitionStyle === effect.id
                        ? 'bg-red-600 border-red-400/80 text-white shadow-[0_0_12px_rgba(220,38,38,0.45)]'
                        : 'border-transparent vs-text-muted hover:vs-text hover:vs-border'
                    }`}
                  >
                    <span className="inline-flex transition-transform duration-150 group-hover:scale-110">
                      <TransitionPreviewGlyph
                        styleId={effect.id}
                        accentColor={transitionStyle === effect.id ? '#ffffff' : accentColor}
                        animate={transitionStyle === effect.id}
                        size="sm"
                      />
                    </span>
                    <span>{effect.label}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {activeSceneIndex < scenes.length - 1 && onPreviewTransition && (
                <button
                  type="button"
                  disabled={isPlaying}
                  onClick={() => onPreviewTransition(activeSceneIndex)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border vs-elevated disabled:opacity-50 text-xs font-semibold cursor-pointer whitespace-nowrap focus-visible:outline-2 focus-visible:outline-red-500"
                >
                  <Sparkles className="w-3.5 h-3.5 vs-accent-amber" />
                  Preview Transition
                </button>
              )}

              {scenes.length > 1 && onApplyTransitionToAll && (
                <button
                  type="button"
                  onClick={() => {
                    onApplyTransitionToAll(
                      transitionStyle,
                      transitionDurationSec,
                      transitionDelaySec
                    );
                    setAppliedAllNotice(true);
                    if (appliedAllTimerRef.current !== null) {
                      window.clearTimeout(appliedAllTimerRef.current);
                    }
                    appliedAllTimerRef.current = window.setTimeout(() => {
                      appliedAllTimerRef.current = null;
                      setAppliedAllNotice(false);
                    }, 2000);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border vs-surface vs-border-strong hover:vs-elevated text-xs font-medium vs-text-secondary cursor-pointer whitespace-nowrap focus-visible:outline-2 focus-visible:outline-red-500"
                >
                  <CopyCheck className="w-3.5 h-3.5" />
                  {appliedAllNotice ? 'Applied to All' : 'Apply to All'}
                </button>
              )}
            </div>
          </div>

          {/* Timing Sliders: Transition Hold + Animation Duration */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="inline-flex items-center gap-1.5 text-xs font-medium vs-text-secondary whitespace-nowrap shrink-0">
                <SlidersHorizontal className="w-3.5 h-3.5 vs-accent-amber" />
                Hold Gap:
              </span>

              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() =>
                    onUpdateScene(activeSceneIndex, {
                      transitionDelaySec: Math.max(0, Number((transitionDelaySec - 0.1).toFixed(2))),
                    })
                  }
                  className="px-2 py-1 rounded border vs-surface vs-border vs-text-secondary hover:vs-text text-xs font-mono cursor-pointer"
                  aria-label="Decrease scene transition hold by 0.1 seconds"
                >
                  -0.1s
                </button>
                <span className="w-12 text-center text-xs font-mono font-semibold vs-text tabular-nums">
                  {transitionDelaySec.toFixed(2)}s
                </span>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateScene(activeSceneIndex, {
                      transitionDelaySec: Math.min(3, Number((transitionDelaySec + 0.1).toFixed(2))),
                    })
                  }
                  className="px-2 py-1 rounded border vs-surface vs-border vs-text-secondary hover:vs-text text-xs font-mono cursor-pointer"
                  aria-label="Increase scene transition hold by 0.1 seconds"
                >
                  +0.1s
                </button>
              </div>

              <input
                type="range"
                aria-label="Fine-tune scene transition pause duration"
                min={0}
                max={3}
                step={0.05}
                value={transitionDelaySec}
                onChange={(e) =>
                  onUpdateScene(activeSceneIndex, {
                    transitionDelaySec: Number(e.target.value),
                  })
                }
                className="flex-1 min-w-[100px] accent-amber-500 cursor-pointer"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <span className="text-xs font-medium vs-text-secondary whitespace-nowrap shrink-0">
                Effect Duration:
              </span>
              <span className="w-11 text-xs font-mono font-semibold vs-text tabular-nums shrink-0">
                {transitionStyle === 'cut' ? '0.00s' : `${transitionDurationSec.toFixed(2)}s`}
              </span>
              <input
                type="range"
                aria-label="Fine-tune animated transition effect duration"
                min={0.25}
                max={1.2}
                step={0.05}
                disabled={transitionStyle === 'cut'}
                value={transitionDurationSec}
                onChange={(e) =>
                  onUpdateScene(activeSceneIndex, {
                    transitionDurationSec: Number(e.target.value),
                  })
                }
                className="flex-1 min-w-[120px] accent-red-600 cursor-pointer disabled:opacity-40"
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
