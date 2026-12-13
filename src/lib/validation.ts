import type {
  ChannelAnalysisResult,
  CharacterCostume,
  LibraryItemStatus,
  ProductionSkill,
  SecurityEventType,
} from '../types';

// Synchronized verbatim with firebase-blueprint.json & firestore.rules
export const ID_PATTERN = /^[a-zA-Z0-9_\-]+$/;
export const HEX_COLOR_PATTERN = /^#[0-9a-fA-F]{6}$/;
export const AVATAR_URL_PATTERN = /^(preset:(crimson|cobalt|emerald|amber|slate)|https:\/\/[^\s]+)$/;

export const FIELD_LIMITS = {
  idMax: 128,
  displayNameMax: 80,
  emailMax: 160,
  bioMax: 280,
  youtubeHandleMax: 80,
  avatarUrlMax: 300,
  skillNameMax: 80,
  skillCategoryMax: 50,
  channelTagMax: 120,
  skillDescriptionMax: 500,
  hookFormulaMax: 300,
  voiceStyleMax: 160,
  channelInputMax: 160,
  channelNameMax: 120,
  topicMax: 200,
  nicheMax: 120,
  audienceProfileMax: 600,
  recommendationReasonMax: 400,
  videoTitleMax: 120,
  securitySummaryMax: 240,
  clientInfoMax: 120,
  costumeNameMax: 60,
  badgeTextMax: 24,
} as const;

export function sanitizeId(raw: string, fallbackPrefix = 'item'): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_\-]/g, '-').slice(0, FIELD_LIMITS.idMax);
  if (cleaned && ID_PATTERN.test(cleaned)) return cleaned;
  return `${fallbackPrefix}-${Date.now()}`;
}

export function clampText(raw: string, maxLen: number, fallback = ''): string {
  const trimmed = raw.replace(/\s+/g, ' ').trim();
  if (!trimmed) return fallback;
  return trimmed.slice(0, maxLen);
}

export function sanitizeAvatarUrl(raw: string): string {
  const trimmed = raw.trim().slice(0, FIELD_LIMITS.avatarUrlMax);
  if (trimmed && AVATAR_URL_PATTERN.test(trimmed)) {
    return trimmed;
  }
  return 'preset:crimson';
}

export function sanitizeYoutubeHandle(raw: string): string {
  return clampText(raw, FIELD_LIMITS.youtubeHandleMax, '');
}

export function normalizeLibraryStatus(status?: string): LibraryItemStatus {
  if (status === 'pinned' || status === 'archived' || status === 'active') return status;
  return 'active';
}

export function sanitizeHttpUrl(raw: string, fallback = ''): string {
  const trimmed = (raw || '').trim();
  if (!trimmed) return fallback;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    // invalid URL
  }
  return fallback;
}

export function formatSafeDate(raw: string | undefined, withTime = false): string {
  if (!raw) return '—';
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return '—';
  return withTime ? d.toLocaleString() : d.toLocaleDateString();
}

export function formatErrorMessage(err: unknown, fallback: string): string {
  const raw = err instanceof Error ? err.message : typeof err === 'string' ? err : '';
  const trimmed = raw.trim();
  if (!trimmed) return fallback;

  if (trimmed.startsWith('{')) {
    try {
      const parsed = JSON.parse(trimmed) as { error?: unknown; operationType?: unknown };
      if (parsed && typeof parsed.error === 'string') {
        const inner = parsed.error.trim();
        if (/permission|insufficient/i.test(inner)) {
          return 'Permission denied for this workspace action. Verify your email and refresh your session.';
        }
        if (/offline|network|unavailable/i.test(inner)) {
          return 'Database temporarily unreachable. Check your connection and try again.';
        }
        return inner || fallback;
      }
    } catch {
      // Not valid JSON; fall through to standard formatting
    }
  }

  return trimmed.replace(/^Firebase:\s*/i, '').trim() || fallback;
}

export interface PasswordStrengthResult {
  score: number; // 0 to 5
  label: 'Weak' | 'Fair' | 'Good' | 'Strong';
  checks: {
    minLength: boolean;
    uppercase: boolean;
    lowercase: boolean;
    number: boolean;
    symbol: boolean;
  };
  isAcceptable: boolean;
}

export function evaluatePasswordStrength(password: string): PasswordStrengthResult {
  const checks = {
    minLength: password.length >= 8,
    uppercase: /[A-Z]/.test(password),
    lowercase: /[a-z]/.test(password),
    number: /\d/.test(password),
    symbol: /[^A-Za-z0-9]/.test(password),
  };

  const score = Object.values(checks).filter(Boolean).length;
  let label: PasswordStrengthResult['label'] = 'Weak';
  if (score >= 5) label = 'Strong';
  else if (score >= 4) label = 'Good';
  else if (score >= 3) label = 'Fair';

  return {
    score,
    label,
    checks,
    isAcceptable: checks.minLength && checks.uppercase && checks.lowercase && checks.number,
  };
}

export function sanitizeSkillForBlueprint(skill: ProductionSkill, ownerId: string) {
  const safeAccent = HEX_COLOR_PATTERN.test(skill.visualAccent) ? skill.visualAccent : '#ef4444';
  return {
    id: sanitizeId(skill.id, 'custom-skill'),
    ownerId: sanitizeId(ownerId, 'user'),
    name: clampText(skill.name, FIELD_LIMITS.skillNameMax, 'Untitled Skill'),
    category: clampText(skill.category, FIELD_LIMITS.skillCategoryMax, 'Custom Skill'),
    channelTag: clampText(skill.channelTag || '', FIELD_LIMITS.channelTagMax, ''),
    status: normalizeLibraryStatus(skill.status),
    description: clampText(
      skill.description,
      FIELD_LIMITS.skillDescriptionMax,
      'Custom YouTube 3D video production format.'
    ),
    hookFormula: clampText(
      skill.hookFormula,
      FIELD_LIMITS.hookFormulaMax,
      'Lead with the core takeaway in the opening 8 seconds.'
    ),
    pacing: skill.pacing,
    citationDensity: skill.citationDensity,
    defaultLayout: skill.defaultLayout,
    characterArchetype: skill.characterArchetype,
    voiceName: skill.voiceName,
    voiceStyle: clampText(
      skill.voiceStyle,
      FIELD_LIMITS.voiceStyleMax,
      'Engaging, crisp YouTube host'
    ),
    visualAccent: safeAccent,
    isCustom: true,
  };
}

export function sanitizeAnalysisSnapshotForFirestore(
  analysisId: string,
  ownerId: string,
  channelInput: string,
  topic: string,
  analysis: ChannelAnalysisResult
) {
  return {
    id: sanitizeId(analysisId, 'an'),
    ownerId: sanitizeId(ownerId, 'user'),
    channelInput: clampText(channelInput, FIELD_LIMITS.channelInputMax, '@creator'),
    channelName: clampText(analysis.channelName, FIELD_LIMITS.channelNameMax, 'Creator Channel'),
    topic: clampText(topic, FIELD_LIMITS.topicMax, 'Topic'),
    niche: clampText(analysis.niche, FIELD_LIMITS.nicheMax, 'YouTube Channel'),
    audienceProfile: clampText(analysis.audienceProfile, FIELD_LIMITS.audienceProfileMax, ''),
    contentStrengths: (analysis.contentStrengths ?? [])
      .slice(0, 8)
      .map((s) => clampText(String(s), 280, ''))
      .filter(Boolean),
    retentionOpportunities: (analysis.retentionOpportunities ?? [])
      .slice(0, 8)
      .map((s) => clampText(String(s), 280, ''))
      .filter(Boolean),
    contentGaps: (analysis.contentGaps ?? [])
      .slice(0, 8)
      .map((s) => clampText(String(s), 280, ''))
      .filter(Boolean),
    suggestedTitles: (analysis.suggestedTitles ?? []).slice(0, 6).map((item) => ({
      title: clampText(item.title || '', 140, 'Suggested Title'),
      angle: clampText(item.angle || '', 240, ''),
    })),
    topicUpdates: (analysis.topicUpdates ?? []).slice(0, 8).map((upd) => ({
      headline: clampText(upd.headline || '', 160, 'Topic Update'),
      summary: clampText(upd.summary || '', 320, ''),
      recencyLabel: clampText(upd.recencyLabel || '', 60, 'Recent'),
      impactAngle: clampText(upd.impactAngle || '', 200, ''),
    })),
    sources: (analysis.sources ?? []).slice(0, 10).map((src) => ({
      title: clampText(src.title || '', 160, 'Web Source'),
      url: clampText(sanitizeHttpUrl(src.url || '', 'https://news.google.com'), 320, 'https://news.google.com'),
      domain: clampText(src.domain || '', 100, 'web'),
    })),
    recommendedSkillId: sanitizeId(analysis.recommendedSkillId || 'skill-tech-breakdown', 'skill'),
    recommendationReason: clampText(
      analysis.recommendationReason,
      FIELD_LIMITS.recommendationReasonMax,
      ''
    ),
    sourceCount: Math.max(0, Math.min(100, (analysis.sources ?? []).length)),
    updateCount: Math.max(0, Math.min(100, (analysis.topicUpdates ?? []).length)),
    status: 'active' as LibraryItemStatus,
  };
}

export function formatSecurityEventPayload(
  id: string,
  ownerId: string,
  eventType: SecurityEventType,
  summary: string,
  status: 'verified' | 'warning' | 'blocked'
) {
  const platformSummary =
    typeof navigator !== 'undefined'
      ? `${navigator.platform || 'Web'} · ${navigator.language || 'en'}`
      : 'Web Browser';

  return {
    id: sanitizeId(id, 'evt'),
    ownerId: sanitizeId(ownerId, 'user'),
    eventType,
    summary: clampText(summary, FIELD_LIMITS.securitySummaryMax, 'Security event recorded'),
    status,
    clientInfo: clampText(platformSummary, FIELD_LIMITS.clientInfoMax, 'Web Browser'),
  };
}

export function sanitizeHexColor(raw: string, fallback = '#ef4444'): string {
  const trimmed = (raw || '').trim();
  return HEX_COLOR_PATTERN.test(trimmed) ? trimmed : fallback;
}

export function sanitizeCostumeForBlueprint(costume: CharacterCostume, ownerId: string) {
  const safePhotoRef = (costume.photoRefId || '')
    .replace(/[^a-zA-Z0-9_\-]/g, '')
    .slice(0, FIELD_LIMITS.idMax);

  return {
    id: sanitizeId(costume.id, 'costume'),
    ownerId: sanitizeId(ownerId, 'user'),
    name: clampText(costume.name, FIELD_LIMITS.costumeNameMax, 'Custom Costume'),
    baseArchetype: costume.baseArchetype,
    templateId: costume.templateId,
    outfitStyle: costume.outfitStyle,
    headwear: costume.headwear,
    eyewear: costume.eyewear,
    suitColor: sanitizeHexColor(costume.suitColor, '#1e293b'),
    shirtColor: sanitizeHexColor(costume.shirtColor, '#f1f5f9'),
    accentColor: sanitizeHexColor(costume.accentColor, '#ef4444'),
    skinColor: sanitizeHexColor(costume.skinColor, '#d9a07e'),
    hairColor: sanitizeHexColor(costume.hairColor, '#231f20'),
    badgeText: clampText(costume.badgeText || '', FIELD_LIMITS.badgeTextMax, ''),
    photoMode: costume.photoMode,
    photoRefId: safePhotoRef,
  };
}
