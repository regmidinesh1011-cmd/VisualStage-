import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  ShieldCheck,
  UserCheck,
  Youtube,
} from 'lucide-react';
import { updateUserProfileDetails } from '../firebase';
import { APP_THEME_OPTIONS } from '../lib/theme';
import { FIELD_LIMITS, formatErrorMessage, formatSafeDate, sanitizeAvatarUrl } from '../lib/validation';
import type {
  AppTheme,
  CharacterArchetype,
  UserProfile,
  VoicePersona,
} from '../types';
import { AVATAR_PRESETS, CreatorAvatar } from './CreatorAvatar';

interface ProfileViewProps {
  profile: UserProfile;
  theme: AppTheme;
  onChangeTheme: (next: AppTheme) => void;
  savedAnalysesCount: number;
  customSkillsCount: number;
  savedProductionsCount: number;
  exportedReelsCount: number;
  onProfileSaved: (next: UserProfile) => void;
  onApplyHandleToAnalysis: (handle: string) => void;
  onOpenLibrary: () => void;
  onOpenSecurity: () => void;
}

export const ProfileView: React.FC<ProfileViewProps> = ({
  profile,
  theme,
  onChangeTheme,
  savedAnalysesCount,
  customSkillsCount,
  savedProductionsCount,
  exportedReelsCount,
  onProfileSaved,
  onApplyHandleToAnalysis,
  onOpenLibrary,
  onOpenSecurity,
}) => {
  const [displayName, setDisplayName] = useState(profile.displayName);
  const [youtubeHandle, setYoutubeHandle] = useState(profile.youtubeHandle);
  const [bio, setBio] = useState(profile.bio);
  const [avatarUrl, setAvatarUrl] = useState(profile.avatarUrl);
  const [customImageUrl, setCustomImageUrl] = useState(
    profile.avatarUrl.startsWith('https://') ? profile.avatarUrl : ''
  );
  const [defaultCharacter, setDefaultCharacter] = useState<CharacterArchetype>(
    profile.defaultCharacter
  );
  const [defaultVoice, setDefaultVoice] = useState<VoicePersona>(profile.defaultVoice);

  const [isSaving, setIsSaving] = useState(false);
  const [statusMessage, setStatusMessage] = useState('');
  const [errorMessage, setErrorMessage] = useState('');

  useEffect(() => {
    setDisplayName(profile.displayName);
    setYoutubeHandle(profile.youtubeHandle);
    setBio(profile.bio);
    setAvatarUrl(profile.avatarUrl);
    setCustomImageUrl(profile.avatarUrl.startsWith('https://') ? profile.avatarUrl : '');
    setDefaultCharacter(profile.defaultCharacter);
    setDefaultVoice(profile.defaultVoice);
  }, [profile]);

  const activeAvatar = customImageUrl.trim().startsWith('https://')
    ? sanitizeAvatarUrl(customImageUrl)
    : sanitizeAvatarUrl(avatarUrl);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    setStatusMessage('');
    setErrorMessage('');

    const trimmedCustom = customImageUrl.trim();
    if (trimmedCustom && !trimmedCustom.startsWith('https://')) {
      setErrorMessage('Custom avatar URL must start with https://');
      setIsSaving(false);
      return;
    }

    const nextAvatar = trimmedCustom ? sanitizeAvatarUrl(trimmedCustom) : sanitizeAvatarUrl(avatarUrl);

    try {
      await updateUserProfileDetails(profile.uid, {
        displayName,
        bio,
        youtubeHandle,
        avatarUrl: nextAvatar,
        defaultCharacter,
        defaultVoice,
      });

      onProfileSaved({
        ...profile,
        displayName: displayName.trim() || profile.displayName,
        bio: bio.trim(),
        youtubeHandle: youtubeHandle.trim(),
        avatarUrl: nextAvatar,
        defaultCharacter,
        defaultVoice,
        updatedAt: new Date().toISOString(),
      });
      setStatusMessage('Creator profile and studio defaults saved.');
    } catch (err) {
      setErrorMessage(formatErrorMessage(err, 'Unable to save creator profile.'));
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold vs-text tracking-tight">Creator Profile</h1>
          <p className="text-sm vs-text-muted mt-1">
            Manage your studio identity, linked YouTube channel, avatar, bio, and color theme
            preferences.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={onOpenLibrary}
            className="px-3.5 py-2 rounded-lg border vs-inset vs-border-strong hover:vs-elevated text-xs font-semibold vs-text cursor-pointer whitespace-nowrap"
          >
            Open Project Library
          </button>
          <button
            type="button"
            onClick={onOpenSecurity}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border vs-inset vs-border-strong hover:vs-elevated text-xs font-semibold vs-text-secondary cursor-pointer whitespace-nowrap"
          >
            <ShieldCheck className="w-3.5 h-3.5 vs-accent-emerald" /> Security Center
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left 5 Cols: Identity Card & Studio Stats */}
        <div className="lg:col-span-5 space-y-6">
          <section className="rounded-xl border vs-surface p-6 space-y-5 shadow-xs">
            <div className="flex items-center gap-4">
              <CreatorAvatar avatarUrl={activeAvatar} displayName={displayName} size="lg" />
              <div className="min-w-0">
                <h2 className="text-xl font-bold vs-text truncate">
                  {displayName || 'VisualStage Creator'}
                </h2>
                <div className="text-xs vs-text-muted mt-0.5 truncate">
                  {youtubeHandle || '@creator'} ·{' '}
                  <span className="uppercase vs-text font-medium">{profile.role}</span>
                </div>
                <div className="text-xs font-mono vs-text-subtle mt-1 truncate">
                  {profile.email}
                </div>
              </div>
            </div>

            <p className="text-sm vs-text-secondary leading-relaxed border-t vs-border pt-4">
              {bio.trim() ||
                'Add a short creator bio describing your channel niche, editorial angle, and 3D video style.'}
            </p>

            {/* Studio Stats */}
            <div className="grid grid-cols-2 gap-3 pt-2">
              <div className="rounded-lg border vs-inset p-3.5">
                <div className="text-xl font-bold font-mono vs-text tabular-nums">
                  {savedAnalysesCount}
                </div>
                <div className="text-xs vs-text-muted mt-0.5">Saved Analyses</div>
              </div>
              <div className="rounded-lg border vs-inset p-3.5">
                <div className="text-xl font-bold font-mono vs-text tabular-nums">
                  {customSkillsCount}
                </div>
                <div className="text-xs vs-text-muted mt-0.5">Custom Skills</div>
              </div>
              <div className="rounded-lg border vs-inset p-3.5">
                <div className="text-xl font-bold font-mono vs-text tabular-nums">
                  {savedProductionsCount}
                </div>
                <div className="text-xs vs-text-muted mt-0.5">3D Productions</div>
              </div>
              <div className="rounded-lg border vs-inset p-3.5">
                <div className="text-xl font-bold font-mono vs-text tabular-nums">
                  {exportedReelsCount}
                </div>
                <div className="text-xs vs-text-muted mt-0.5">Session Exports</div>
              </div>
            </div>

            {youtubeHandle.trim() && (
              <div className="pt-3 border-t vs-border flex items-center justify-between gap-3">
                <div className="text-xs vs-text-muted flex items-center gap-1.5 truncate">
                  <Youtube className="w-4 h-4 text-red-500 shrink-0" />
                  <span className="truncate">{youtubeHandle.trim()}</span>
                </div>
                <button
                  type="button"
                  onClick={() => onApplyHandleToAnalysis(youtubeHandle.trim())}
                  className="inline-flex items-center gap-1 text-xs font-semibold vs-accent-red hover:underline cursor-pointer whitespace-nowrap shrink-0"
                >
                  Analyze Channel <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </section>

          {/* Studio Color Theme Preference */}
          <section className="rounded-xl border vs-surface p-6 space-y-3.5 shadow-xs">
            <div>
              <h2 className="text-base font-semibold vs-text">Studio Color Theme</h2>
              <p className="text-xs vs-text-muted mt-0.5">
                Switch VisualStage across Dark, Default, and Light studio palettes.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {APP_THEME_OPTIONS.map((opt) => {
                const isSelected = theme === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => onChangeTheme(opt.id)}
                    className={`text-left rounded-lg border p-3 transition-colors cursor-pointer ${
                      isSelected
                        ? 'border-red-500 vs-surface-selected'
                        : 'vs-inset vs-border hover:vs-border-strong'
                    }`}
                  >
                    <div className="flex items-center gap-2 mb-1.5">
                      <span
                        className="w-4 h-4 rounded-sm border vs-border-strong inline-block"
                        style={{ backgroundColor: opt.swatchCanvas }}
                      />
                      <span
                        className="w-4 h-4 rounded-sm border vs-border-strong inline-block"
                        style={{ backgroundColor: opt.swatchSurface }}
                      />
                    </div>
                    <div className="text-xs font-semibold vs-text">{opt.label}</div>
                    <div className="text-[11px] vs-text-muted leading-snug mt-0.5">
                      {opt.description}
                    </div>
                  </button>
                );
              })}
            </div>
          </section>
        </div>

        {/* Right 7 Cols: Profile Editor Form */}
        <div className="lg:col-span-7">
          <form
            onSubmit={handleSubmit}
            className="rounded-xl border vs-surface p-6 space-y-5 shadow-xs"
          >
            <h2 className="text-base font-semibold vs-text flex items-center gap-2">
              <UserCheck className="w-4 h-4 vs-accent-sky" />
              Edit Creator Details & Studio Defaults
            </h2>

            {statusMessage && (
              <div className="rounded-lg border vs-alert-success px-3.5 py-2.5 text-xs flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 vs-accent-emerald shrink-0" />
                <span>{statusMessage}</span>
              </div>
            )}

            {errorMessage && (
              <div className="rounded-lg border vs-alert-error px-3.5 py-2.5 text-xs">
                {errorMessage}
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium vs-text-secondary mb-1.5">
                  Creator Display Name
                </label>
                <input
                  type="text"
                  required
                  maxLength={FIELD_LIMITS.displayNameMax}
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  className="w-full rounded-lg border vs-input px-3.5 py-2 text-sm focus:outline-none focus:border-red-500"
                />
              </div>

              <div>
                <label className="block text-xs font-medium vs-text-secondary mb-1.5">
                  Primary YouTube Handle
                </label>
                <input
                  type="text"
                  maxLength={FIELD_LIMITS.youtubeHandleMax}
                  value={youtubeHandle}
                  onChange={(e) => setYoutubeHandle(e.target.value)}
                  placeholder="@DRnpsports1011"
                  className="w-full rounded-lg border vs-input px-3.5 py-2 text-sm focus:outline-none focus:border-red-500"
                />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-xs font-medium vs-text-secondary">Creator Bio</label>
                <span className="text-[11px] font-mono vs-text-subtle tabular-nums">
                  {bio.length}/{FIELD_LIMITS.bioMax}
                </span>
              </div>
              <textarea
                rows={3}
                maxLength={FIELD_LIMITS.bioMax}
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                placeholder="Tell viewers and collaborators about your channel focus..."
                className="w-full rounded-lg border vs-input px-3.5 py-2 text-sm focus:outline-none focus:border-red-500"
              />
            </div>

            {/* Avatar Presets + Optional HTTPS URL */}
            <div className="space-y-3 pt-2 border-t vs-border">
              <label className="block text-xs font-medium vs-text-secondary">
                Studio Avatar Style
              </label>
              <div className="flex flex-wrap items-center gap-2.5">
                {AVATAR_PRESETS.map((preset) => {
                  const selected = !customImageUrl.trim() && avatarUrl === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => {
                        setCustomImageUrl('');
                        setAvatarUrl(preset.id);
                      }}
                      className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border text-xs font-medium cursor-pointer transition-colors ${
                        selected
                          ? 'border-red-500 vs-elevated'
                          : 'vs-inset vs-border vs-text-secondary hover:vs-border-strong'
                      }`}
                    >
                      <span
                        className={`w-3.5 h-3.5 rounded-full bg-gradient-to-br ${preset.bg} inline-block`}
                      />
                      {preset.label}
                    </button>
                  );
                })}
              </div>

              <div>
                <label className="block text-xs vs-text-muted mb-1.5">
                  Or Custom Avatar Image URL (https://)
                </label>
                <input
                  type="url"
                  maxLength={FIELD_LIMITS.avatarUrlMax}
                  value={customImageUrl}
                  onChange={(e) => setCustomImageUrl(e.target.value)}
                  placeholder="https://example.com/your-avatar.jpg"
                  className="w-full rounded-lg border vs-input px-3.5 py-2 text-sm focus:outline-none focus:border-red-500"
                />
              </div>
            </div>

            {/* Studio Defaults */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t vs-border">
              <div>
                <label className="block text-xs font-medium vs-text-secondary mb-1.5">
                  Default 3D Studio Presenter
                </label>
                <select
                  value={defaultCharacter}
                  onChange={(e) => setDefaultCharacter(e.target.value as CharacterArchetype)}
                  className="w-full rounded-lg border vs-input px-3.5 py-2 text-sm focus:outline-none focus:border-red-500"
                >
                  <option value="alex">Alex — Studio Host</option>
                  <option value="nova">Nova — Cyber Analyst</option>
                  <option value="orion">Orion — Documentary Anchor</option>
                  <option value="vega">Vega — Tech Creator</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium vs-text-secondary mb-1.5">
                  Default Gemini Voice Persona
                </label>
                <select
                  value={defaultVoice}
                  onChange={(e) => setDefaultVoice(e.target.value as VoicePersona)}
                  className="w-full rounded-lg border vs-input px-3.5 py-2 text-sm focus:outline-none focus:border-red-500"
                >
                  <option value="Kore">Kore (Clear Journalist)</option>
                  <option value="Puck">Puck (Warm Explainer)</option>
                  <option value="Charon">Charon (Deep Documentary)</option>
                  <option value="Fenrir">Fenrir (Bold Anchor)</option>
                  <option value="Zephyr">Zephyr (Energetic Creator)</option>
                </select>
              </div>
            </div>

            <div className="flex items-center justify-between pt-3 border-t vs-border">
              <span className="text-xs vs-text-muted">
                Member since{' '}
                <span className="font-mono vs-text-secondary">
                  {formatSafeDate(profile.createdAt)}
                </span>
              </span>
              <button
                type="submit"
                disabled={isSaving}
                className="px-5 py-2 rounded-lg bg-red-600 hover:bg-red-500 disabled:opacity-60 text-xs font-semibold text-white cursor-pointer"
              >
                {isSaving ? 'Saving...' : 'Save Creator Profile'}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
};
