import React, { useEffect, useState } from 'react';

export const AVATAR_PRESETS = [
  { id: 'preset:crimson', label: 'Crimson Studio', bg: 'from-red-600 to-rose-900', ring: 'border-red-500/60' },
  { id: 'preset:cobalt', label: 'Cobalt Studio', bg: 'from-sky-600 to-indigo-950', ring: 'border-sky-500/60' },
  { id: 'preset:emerald', label: 'Emerald Studio', bg: 'from-emerald-600 to-teal-950', ring: 'border-emerald-500/60' },
  { id: 'preset:amber', label: 'Amber Studio', bg: 'from-amber-500 to-orange-900', ring: 'border-amber-500/60' },
  { id: 'preset:slate', label: 'Obsidian Studio', bg: 'from-slate-600 to-slate-900', ring: 'border-slate-500/60' },
] as const;

interface CreatorAvatarProps {
  avatarUrl: string;
  displayName: string;
  size?: 'sm' | 'md' | 'lg';
}

export const CreatorAvatar: React.FC<CreatorAvatarProps> = ({
  avatarUrl,
  displayName,
  size = 'md',
}) => {
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [avatarUrl]);

  const sizeClass =
    size === 'sm'
      ? 'w-7 h-7 text-xs'
      : size === 'lg'
        ? 'w-20 h-20 text-2xl'
        : 'w-10 h-10 text-sm';

  const initials = (displayName || 'C')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() || '')
    .join('') || 'C';

  const isHttpsUrl = avatarUrl.startsWith('https://') && !imgFailed;
  const preset = AVATAR_PRESETS.find((p) => p.id === avatarUrl) ?? AVATAR_PRESETS[0];

  if (isHttpsUrl) {
    return (
      <img
        src={avatarUrl}
        alt={`${displayName} avatar`}
        referrerPolicy="no-referrer"
        onError={() => setImgFailed(true)}
        className={`${sizeClass} rounded-full object-cover border border-slate-700 shrink-0 bg-slate-900`}
      />
    );
  }

  return (
    <div
      aria-label={`${displayName} avatar`}
      className={`${sizeClass} rounded-full bg-gradient-to-br ${preset.bg} border ${preset.ring} flex items-center justify-center font-bold text-white font-display select-none shrink-0`}
    >
      {initials}
    </div>
  );
};
