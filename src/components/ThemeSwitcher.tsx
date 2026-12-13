import React from 'react';
import { Monitor, Moon, Sun } from 'lucide-react';
import type { AppTheme } from '../types';

interface ThemeSwitcherProps {
  theme: AppTheme;
  onChangeTheme: (next: AppTheme) => void;
  compact?: boolean;
}

const ITEMS: Array<{
  id: AppTheme;
  label: string;
  title: string;
  Icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'dark', label: 'Dark', title: 'Midnight Obsidian Dark theme', Icon: Moon },
  { id: 'default', label: 'Default', title: 'Studio Slate Default theme', Icon: Monitor },
  { id: 'light', label: 'Light', title: 'Daylight Light theme', Icon: Sun },
];

export const ThemeSwitcher: React.FC<ThemeSwitcherProps> = ({
  theme,
  onChangeTheme,
  compact = false,
}) => {
  return (
    <div
      role="group"
      aria-label="Color theme"
      className="inline-flex items-center gap-0.5 p-1 rounded-lg border vs-inset vs-border shrink-0"
    >
      {ITEMS.map(({ id, label, title, Icon }) => {
        const active = theme === id;
        return (
          <button
            key={id}
            type="button"
            title={title}
            aria-pressed={active}
            onClick={() => onChangeTheme(id)}
            className={`inline-flex items-center gap-1 rounded-md font-medium transition-colors whitespace-nowrap cursor-pointer ${
              compact ? 'px-2 py-1 text-[11px]' : 'px-2.5 py-1.5 text-xs'
            } ${
              active
                ? 'vs-elevated vs-text shadow-xs'
                : 'vs-text-muted hover:vs-text'
            }`}
          >
            <Icon className="w-3 h-3 shrink-0" />
            <span>{label}</span>
          </button>
        );
      })}
    </div>
  );
};
