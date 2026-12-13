import type { AppTheme } from '../types';

const THEME_STORAGE_KEY = 'vs_app_theme';

export const APP_THEME_OPTIONS: Array<{
  id: AppTheme;
  label: string;
  description: string;
  swatchCanvas: string;
  swatchSurface: string;
}> = [
  {
    id: 'dark',
    label: 'Dark',
    description: 'Deep obsidian midnight surfaces with ultra-high contrast.',
    swatchCanvas: '#020306',
    swatchSurface: '#080b11',
  },
  {
    id: 'default',
    label: 'Default',
    description: 'Balanced studio slate palette crafted for VisualStage.',
    swatchCanvas: '#0b0e14',
    swatchSurface: '#121722',
  },
  {
    id: 'light',
    label: 'Light',
    description: 'Clean daylight studio surfaces with dark editorial ink.',
    swatchCanvas: '#f1f5f9',
    swatchSurface: '#ffffff',
  },
];

export function normalizeAppTheme(raw: unknown): AppTheme {
  if (raw === 'dark' || raw === 'light' || raw === 'default') return raw;
  return 'default';
}

export function loadSavedTheme(): AppTheme {
  try {
    return normalizeAppTheme(localStorage.getItem(THEME_STORAGE_KEY));
  } catch {
    return 'default';
  }
}

export function applyDocumentTheme(theme: AppTheme): void {
  if (typeof document === 'undefined') return;
  document.documentElement.setAttribute('data-theme', theme);
  document.documentElement.style.colorScheme = theme === 'light' ? 'light' : 'dark';
}

export function saveThemePreference(theme: AppTheme): void {
  applyDocumentTheme(theme);
  try {
    localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    // Ignore storage restriction
  }
}
