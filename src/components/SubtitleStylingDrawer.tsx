import React from 'react';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Check,
  CopyCheck,
  Play,
  RotateCcw,
  Square,
  Type,
  X,
} from 'lucide-react';
import type {
  SubtitleAlignment,
  SubtitleFontFamily,
  SubtitlePlacement,
  SubtitleStyle,
} from '../types';

export const DEFAULT_SUBTITLE_STYLE: SubtitleStyle = {
  enabled: true,
  karaokeEnabled: true,
  baseColor: '#f8fafc',
  activeWordColor: '#facc15',
  outlineColor: '#020617',
  outlineWidth: 3,
  boxOpacity: 0.78,
  fontSize: 20,
  fontFamily: 'sans',
  placement: 'bottom',
  alignment: 'center',
};

export interface SubtitlePreset {
  id: string;
  label: string;
  tagline: string;
  style: SubtitleStyle;
}

export const SUBTITLE_PRESETS: SubtitlePreset[] = [
  {
    id: 'broadcast_classic',
    label: 'Broadcast Classic',
    tagline: 'Crisp white with warm yellow word highlight',
    style: { ...DEFAULT_SUBTITLE_STYLE },
  },
  {
    id: 'creator_pop',
    label: 'Creator Pop',
    tagline: 'Heavy display type with bold crimson focus',
    style: {
      enabled: true,
      karaokeEnabled: true,
      baseColor: '#ffffff',
      activeWordColor: '#f87171',
      outlineColor: '#09090b',
      outlineWidth: 5,
      boxOpacity: 0.25,
      fontSize: 24,
      fontFamily: 'display',
      placement: 'bottom',
      alignment: 'center',
    },
  },
  {
    id: 'cyber_cyan',
    label: 'Analyst Cyan',
    tagline: 'Mono captions with sky blue active tracking',
    style: {
      enabled: true,
      karaokeEnabled: true,
      baseColor: '#e2e8f0',
      activeWordColor: '#38bdf8',
      outlineColor: '#020617',
      outlineWidth: 3,
      boxOpacity: 0.88,
      fontSize: 19,
      fontFamily: 'mono',
      placement: 'bottom',
      alignment: 'left',
    },
  },
  {
    id: 'cinema_clean',
    label: 'Cinema Clean',
    tagline: 'Floating outline text with zero box fill',
    style: {
      enabled: true,
      karaokeEnabled: true,
      baseColor: '#f1f5f9',
      activeWordColor: '#34d399',
      outlineColor: '#000000',
      outlineWidth: 6,
      boxOpacity: 0,
      fontSize: 24,
      fontFamily: 'display',
      placement: 'middle',
      alignment: 'center',
    },
  },
  {
    id: 'top_headline',
    label: 'Top Hook Bar',
    tagline: 'Pinned above subject for upper-frame hooks',
    style: {
      enabled: true,
      karaokeEnabled: true,
      baseColor: '#ffffff',
      activeWordColor: '#fbbf24',
      outlineColor: '#0f172a',
      outlineWidth: 4,
      boxOpacity: 0.84,
      fontSize: 21,
      fontFamily: 'display',
      placement: 'top',
      alignment: 'center',
    },
  },
];

interface SubtitleStylingDrawerProps {
  sceneNumber: number;
  sceneTitle: string;
  sceneCount: number;
  style: SubtitleStyle;
  isPreviewingKaraoke: boolean;
  onChangeStyle: (patch: Partial<SubtitleStyle>) => void;
  onReplaceStyle: (next: SubtitleStyle) => void;
  onApplyToAllScenes: () => void;
  onTogglePreviewKaraoke: () => void;
  onClose: () => void;
}

export const SubtitleStylingDrawer: React.FC<SubtitleStylingDrawerProps> = ({
  sceneNumber,
  sceneTitle,
  sceneCount,
  style,
  isPreviewingKaraoke,
  onChangeStyle,
  onReplaceStyle,
  onApplyToAllScenes,
  onTogglePreviewKaraoke,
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

  const sampleWords = ['Live', 'karaoke', 'word', 'sync', 'preview'];

  return (
    <section
      aria-label="Scene Subtitle Styling Drawer"
      className="rounded-xl border vs-surface p-5 space-y-5 shadow-xs"
    >
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b vs-border">
        <div className="min-w-0">
          <h3 className="text-base font-bold vs-text flex items-center gap-2">
            <Type className="w-4 h-4 vs-accent-red shrink-0" />
            <span>Scene {sceneNumber} Subtitle &amp; Karaoke Styling</span>
          </h3>
          <p className="text-xs vs-text-muted mt-0.5 truncate">
            Customize karaoke font colors, outline stroke, backdrop, and placement for &ldquo;{sceneTitle}&rdquo;.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onTogglePreviewKaraoke}
            disabled={!style.enabled}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-red-500 ${
              isPreviewingKaraoke
                ? 'border-red-500 bg-red-600 text-white'
                : 'vs-elevated'
            }`}
          >
            {isPreviewingKaraoke ? (
              <>
                <Square className="w-3 h-3" /> Stop Sweep
              </>
            ) : (
              <>
                <Play className="w-3 h-3" /> Preview Karaoke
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
            onClick={() => onReplaceStyle({ ...DEFAULT_SUBTITLE_STYLE })}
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

      {/* Presets Strip + Quick Toggles */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {SUBTITLE_PRESETS.map((preset) => {
            const matches =
              style.baseColor.toLowerCase() === preset.style.baseColor.toLowerCase() &&
              style.activeWordColor.toLowerCase() === preset.style.activeWordColor.toLowerCase() &&
              style.outlineWidth === preset.style.outlineWidth &&
              style.placement === preset.style.placement &&
              style.fontFamily === preset.style.fontFamily;
            return (
              <button
                key={preset.id}
                type="button"
                title={preset.tagline}
                onClick={() => onReplaceStyle({ ...preset.style })}
                className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-red-500 ${
                  matches
                    ? 'border-red-500 vs-surface-selected vs-text'
                    : 'vs-inset vs-border vs-text-secondary hover:vs-border-strong'
                }`}
              >
                <span
                  className="w-3 h-3 rounded-sm border vs-border-strong shrink-0"
                  style={{
                    background: `linear-gradient(135deg, ${preset.style.baseColor} 50%, ${preset.style.activeWordColor} 50%)`,
                  }}
                />
                <span>{preset.label}</span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-4 shrink-0">
          <label className="inline-flex items-center gap-2 text-xs font-medium vs-text-secondary cursor-pointer select-none">
            <input
              type="checkbox"
              checked={style.enabled}
              onChange={(e) => onChangeStyle({ enabled: e.target.checked })}
              className="accent-red-600 w-4 h-4 rounded cursor-pointer"
            />
            <span>Show Subtitles</span>
          </label>

          <label className="inline-flex items-center gap-2 text-xs font-medium vs-text-secondary cursor-pointer select-none">
            <input
              type="checkbox"
              checked={style.karaokeEnabled}
              disabled={!style.enabled}
              onChange={(e) => onChangeStyle({ karaokeEnabled: e.target.checked })}
              className="accent-red-600 w-4 h-4 rounded cursor-pointer disabled:opacity-50"
            />
            <span>Karaoke Word Highlight</span>
          </label>
        </div>
      </div>

      {/* Main Controls Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 pt-2 border-t vs-border">
        {/* Left 6 Cols: Karaoke Colors & Stroke / Size Sliders */}
        <div className="lg:col-span-6 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <label className="flex items-center justify-between gap-2 rounded-lg border vs-inset vs-border px-3 py-2 cursor-pointer">
              <div className="min-w-0">
                <div className="text-[11px] vs-text-muted">Base Font Color</div>
                <div className="text-xs font-mono vs-text uppercase tabular-nums mt-0.5">
                  {style.baseColor}
                </div>
              </div>
              <input
                type="color"
                aria-label="Base subtitle font color"
                value={style.baseColor}
                onChange={(e) => onChangeStyle({ baseColor: e.target.value })}
                className="w-7 h-7 rounded border-0 bg-transparent cursor-pointer shrink-0"
              />
            </label>

            <label className="flex items-center justify-between gap-2 rounded-lg border vs-inset vs-border px-3 py-2 cursor-pointer">
              <div className="min-w-0">
                <div className="text-[11px] vs-text-muted">Karaoke Word Color</div>
                <div className="text-xs font-mono vs-text uppercase tabular-nums mt-0.5">
                  {style.activeWordColor}
                </div>
              </div>
              <input
                type="color"
                aria-label="Karaoke active word color"
                value={style.activeWordColor}
                onChange={(e) => onChangeStyle({ activeWordColor: e.target.value })}
                className="w-7 h-7 rounded border-0 bg-transparent cursor-pointer shrink-0"
              />
            </label>

            <label className="flex items-center justify-between gap-2 rounded-lg border vs-inset vs-border px-3 py-2 cursor-pointer">
              <div className="min-w-0">
                <div className="text-[11px] vs-text-muted">Outline Stroke Color</div>
                <div className="text-xs font-mono vs-text uppercase tabular-nums mt-0.5">
                  {style.outlineColor}
                </div>
              </div>
              <input
                type="color"
                aria-label="Subtitle outline stroke color"
                value={style.outlineColor}
                onChange={(e) => onChangeStyle({ outlineColor: e.target.value })}
                className="w-7 h-7 rounded border-0 bg-transparent cursor-pointer shrink-0"
              />
            </label>
          </div>

          {/* Sliders: Stroke Thickness, Font Size, Caption Backdrop Opacity */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="vs-text-muted">Outline Stroke</span>
                <span className="font-mono vs-text tabular-nums">{style.outlineWidth}px</span>
              </div>
              <input
                type="range"
                aria-label="Subtitle outline stroke width"
                min={0}
                max={8}
                step={0.5}
                value={style.outlineWidth}
                onChange={(e) => onChangeStyle({ outlineWidth: Number(e.target.value) })}
                className="w-full accent-red-600 cursor-pointer"
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="vs-text-muted">Font Size</span>
                <span className="font-mono vs-text tabular-nums">{style.fontSize}px</span>
              </div>
              <input
                type="range"
                aria-label="Subtitle font size"
                min={16}
                max={34}
                step={1}
                value={style.fontSize}
                onChange={(e) => onChangeStyle({ fontSize: Number(e.target.value) })}
                className="w-full accent-red-600 cursor-pointer"
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="vs-text-muted">Backdrop Fill</span>
                <span className="font-mono vs-text tabular-nums">
                  {Math.round(style.boxOpacity * 100)}%
                </span>
              </div>
              <input
                type="range"
                aria-label="Subtitle backdrop opacity"
                min={0}
                max={0.95}
                step={0.05}
                value={style.boxOpacity}
                onChange={(e) => onChangeStyle({ boxOpacity: Number(e.target.value) })}
                className="w-full accent-red-600 cursor-pointer"
              />
            </div>
          </div>
        </div>

        {/* Right 6 Cols: Font Style, Vertical Placement, Horizontal Alignment & Swatch Preview */}
        <div className="lg:col-span-6 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {/* Vertical Placement */}
            <div className="space-y-1.5">
              <span className="block text-xs vs-text-muted">Vertical Placement</span>
              <div className="grid grid-cols-3 gap-1 p-1 rounded-lg border vs-inset vs-border">
                {(
                  [
                    ['top', 'Top'],
                    ['middle', 'Middle'],
                    ['bottom', 'Bottom'],
                  ] as Array<[SubtitlePlacement, string]>
                ).map(([pos, label]) => (
                  <button
                    key={pos}
                    type="button"
                    onClick={() => onChangeStyle({ placement: pos })}
                    className={`py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer focus-visible:outline-2 focus-visible:outline-red-500 ${
                      style.placement === pos
                        ? 'bg-red-600 text-white'
                        : 'vs-text-muted hover:vs-text'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {/* Horizontal Alignment */}
            <div className="space-y-1.5">
              <span className="block text-xs vs-text-muted">Text Alignment</span>
              <div className="grid grid-cols-3 gap-1 p-1 rounded-lg border vs-inset vs-border">
                {(
                  [
                    ['left', 'Left', <AlignLeft key="l" className="w-3.5 h-3.5 mx-auto" />],
                    ['center', 'Center', <AlignCenter key="c" className="w-3.5 h-3.5 mx-auto" />],
                    ['right', 'Right', <AlignRight key="r" className="w-3.5 h-3.5 mx-auto" />],
                  ] as Array<[SubtitleAlignment, string, React.ReactNode]>
                ).map(([align, label, icon]) => (
                  <button
                    key={align}
                    type="button"
                    aria-label={`Align subtitles ${label}`}
                    title={label}
                    onClick={() => onChangeStyle({ alignment: align })}
                    className={`py-1.5 rounded-md transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-red-500 ${
                      style.alignment === align
                        ? 'bg-red-600 text-white'
                        : 'vs-text-muted hover:vs-text'
                    }`}
                  >
                    {icon}
                  </button>
                ))}
              </div>
            </div>

            {/* Typeface */}
            <div className="space-y-1.5">
              <span className="block text-xs vs-text-muted">Caption Font</span>
              <div className="grid grid-cols-3 gap-1 p-1 rounded-lg border vs-inset vs-border">
                {(
                  [
                    ['sans', 'Sans'],
                    ['display', 'Display'],
                    ['mono', 'Mono'],
                  ] as Array<[SubtitleFontFamily, string]>
                ).map(([fam, label]) => (
                  <button
                    key={fam}
                    type="button"
                    onClick={() => onChangeStyle({ fontFamily: fam })}
                    className={`py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer focus-visible:outline-2 focus-visible:outline-red-500 ${
                      style.fontFamily === fam
                        ? 'vs-elevated vs-text'
                        : 'vs-text-muted hover:vs-text'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Live Caption Specimen Strip */}
          <div className="rounded-lg border vs-border bg-[#0b0f17] px-4 py-3 flex items-center min-h-[58px]">
            {!style.enabled ? (
              <span className="text-xs text-slate-400 mx-auto">
                Subtitles disabled for Scene {sceneNumber}
              </span>
            ) : (
              <div
                className={`w-full flex flex-wrap gap-x-1.5 gap-y-0.5 ${
                  style.alignment === 'left'
                    ? 'justify-start'
                    : style.alignment === 'right'
                      ? 'justify-end'
                      : 'justify-center'
                }`}
              >
                <div
                  className="inline-flex flex-wrap items-center gap-x-1.5 px-3 py-1 rounded-md"
                  style={{
                    backgroundColor: `rgba(7, 10, 16, ${style.boxOpacity})`,
                    fontFamily:
                      style.fontFamily === 'display'
                        ? 'var(--font-display)'
                        : style.fontFamily === 'mono'
                          ? 'var(--font-mono)'
                          : 'var(--font-sans)',
                    fontSize: `${Math.min(22, Math.max(15, style.fontSize * 0.85))}px`,
                    fontWeight: 700,
                  }}
                >
                  {sampleWords.map((word, idx) => {
                    const isActive = style.karaokeEnabled && idx <= 2;
                    return (
                      <span
                        key={word}
                        style={{
                          color: isActive ? style.activeWordColor : style.baseColor,
                          WebkitTextStroke:
                            style.outlineWidth > 0
                              ? `${Math.max(0.5, style.outlineWidth * 0.45)}px ${style.outlineColor}`
                              : undefined,
                          paintOrder: 'stroke fill',
                        }}
                      >
                        {word}
                      </span>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
};
