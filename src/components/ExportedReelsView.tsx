import React from 'react';
import { Download, Film } from 'lucide-react';
import type { ExportedReel } from '../types';

interface ExportedReelsViewProps {
  reels: ExportedReel[];
  onGoToStudio: () => void;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const ExportedReelsView: React.FC<ExportedReelsViewProps> = ({ reels, onGoToStudio }) => {
  if (reels.length === 0) {
    return (
      <div className="rounded-xl border border-slate-800 bg-[#121722] p-12 text-center space-y-4">
        <Film className="w-9 h-9 text-slate-500 mx-auto" />
        <div className="space-y-1">
          <h2 className="text-lg font-semibold text-white">No exported videos yet</h2>
          <p className="text-sm text-slate-400 max-w-md mx-auto">
            Generate a storyboard in the 3D Video Studio and click Render & Export Video to capture
            your 3D character, internet video clips, voiceover, and source overlays as a .webm file.
          </p>
        </div>
        <button
          type="button"
          onClick={onGoToStudio}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-red-600 hover:bg-red-500 text-sm font-semibold text-white cursor-pointer"
        >
          Open 3D Video Studio
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-white tracking-tight">Exported Videos</h1>
        <p className="text-sm text-slate-400 mt-1">
          Rendered 16:9 composite videos with 3D presenter lip-sync, Gemini voiceover, grounded
          sources, and internet B-roll footage.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {reels.map((reel) => (
          <div
            key={reel.id}
            className="rounded-xl border border-slate-800 bg-[#121722] overflow-hidden"
          >
            <video src={reel.blobUrl} controls className="w-full aspect-video bg-black" />
            <div className="p-5 flex items-center justify-between gap-4">
              <div className="min-w-0">
                <h3 className="text-base font-semibold text-white truncate">{reel.title}</h3>
                <div className="text-xs text-slate-400 mt-1 tabular-nums">
                  {reel.channelName} · {reel.skillName} · {reel.durationSec}s ·{' '}
                  {formatBytes(reel.fileSizeBytes)}
                </div>
              </div>
              <a
                href={reel.blobUrl}
                download={`${reel.title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.webm`}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-red-600 hover:bg-red-500 text-xs font-semibold text-white transition-colors shrink-0 whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" /> Download .webm
              </a>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
