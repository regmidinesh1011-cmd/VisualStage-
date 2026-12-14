export type CharacterArchetype = 'alex' | 'nova' | 'orion' | 'vega';

export type VoicePersona = 'Kore' | 'Puck' | 'Charon' | 'Fenrir' | 'Zephyr';

export type CharacterMood = 'explain' | 'excited' | 'analytical' | 'breaking';

export type SceneLayoutMode = 'split_screen' | 'pip_host' | 'broll_cutaway' | 'stage_focus';

export type CameraPreset = 'medium' | 'closeup' | 'wide' | 'over_shoulder';

export type CameraMotionStyle =
  | 'hold'
  | 'dolly_in'
  | 'dolly_out'
  | 'pan_left'
  | 'pan_right'
  | 'orbit_arc'
  | 'crane_up'
  | 'dramatic_push';

export type CameraEasingStyle = 'linear' | 'ease_in_out' | 'ease_out' | 'cinematic';

export interface CameraKeyframeConfig {
  startPreset: CameraPreset;
  endPreset: CameraPreset;
  motionStyle: CameraMotionStyle;
  panAmount: number;
  tiltAmount: number;
  zoomDelta: number;
  easing: CameraEasingStyle;
}

export type LibraryItemStatus = 'active' | 'pinned' | 'archived';

export type AppTheme = 'dark' | 'default' | 'light';

export type CostumeTemplateId =
  | 'broadcast_suit'
  | 'sports_jersey'
  | 'tech_hoodie'
  | 'cyber_armor'
  | 'field_jacket'
  | 'stage_tux'
  | 'custom_photo';

export type CostumeOutfitStyle = 'suit' | 'jersey' | 'hoodie' | 'armor' | 'jacket';
export type CostumeHeadwear = 'none' | 'headset' | 'cap' | 'crown_band' | 'cyber_visor';
export type CostumeEyewear = 'none' | 'glasses' | 'shades' | 'visor';
export type CostumePhotoMode = 'none' | 'face' | 'badge' | 'both';

export interface CharacterCostume {
  id: string;
  ownerId?: string;
  name: string;
  baseArchetype: CharacterArchetype;
  templateId: CostumeTemplateId;
  outfitStyle: CostumeOutfitStyle;
  headwear: CostumeHeadwear;
  eyewear: CostumeEyewear;
  suitColor: string;
  shirtColor: string;
  accentColor: string;
  skinColor: string;
  hairColor: string;
  badgeText: string;
  photoMode: CostumePhotoMode;
  photoRefId: string;
  isBuiltIn?: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface ProductionSkill {
  id: string;
  name: string;
  category: string;
  channelTag?: string;
  status?: LibraryItemStatus;
  description: string;
  hookFormula: string;
  pacing: 'fast' | 'measured' | 'cinematic';
  citationDensity: 'high' | 'balanced' | 'minimal';
  defaultLayout: SceneLayoutMode;
  characterArchetype: CharacterArchetype;
  voiceName: VoicePersona;
  voiceStyle: string;
  visualAccent: string;
  isCustom?: boolean;
}

export interface GroundedSource {
  title: string;
  url: string;
  domain: string;
}

export interface TopicUpdate {
  headline: string;
  summary: string;
  recencyLabel: string;
  impactAngle: string;
}

export interface ChannelAnalysisResult {
  channelName: string;
  niche: string;
  audienceProfile: string;
  contentStrengths: string[];
  retentionOpportunities: string[];
  contentGaps: string[];
  suggestedTitles: Array<{
    title: string;
    angle: string;
  }>;
  recommendedSkillId: string;
  recommendationReason: string;
  topicUpdates: TopicUpdate[];
  sources: GroundedSource[];
  analyzedAt: string;
}

export interface InternetVideoClip {
  id: string;
  title: string;
  provider: 'Wikimedia Commons' | 'NASA Media' | 'Internet Archive';
  rawUrl: string;
  proxyUrl: string;
  thumbnailUrl: string;
  mimeType: string;
  attribution: string;
}

export type SubtitlePlacement = 'top' | 'middle' | 'bottom';
export type SubtitleAlignment = 'left' | 'center' | 'right';
export type SubtitleFontFamily = 'sans' | 'display' | 'mono';

export interface SubtitleStyle {
  enabled: boolean;
  karaokeEnabled: boolean;
  baseColor: string;
  activeWordColor: string;
  outlineColor: string;
  outlineWidth: number;
  boxOpacity: number;
  fontSize: number;
  fontFamily: SubtitleFontFamily;
  placement: SubtitlePlacement;
  alignment: SubtitleAlignment;
}

export type SceneTransitionStyle =
  | 'cut'
  | 'fade'
  | 'crossfade'
  | 'slide_left'
  | 'slide_right'
  | 'wipe_up'
  | 'zoom_in';

export interface StoryboardScene {
  id: string;
  title: string;
  sectionType: 'hook' | 'update' | 'analysis' | 'evidence' | 'outro';
  narration: string;
  characterMood: CharacterMood;
  layoutMode: SceneLayoutMode;
  cameraPreset: CameraPreset;
  cameraMotion?: CameraKeyframeConfig;
  videoSearchQuery: string;
  lowerThirdHeadline: string;
  updateTicker: string;
  sourceIndex: number;
  clips: InternetVideoClip[];
  selectedClipId: string | null;
  audioBase64?: string;
  audioDurationSec?: number;
  transitionDelaySec?: number;
  transitionStyle?: SceneTransitionStyle;
  transitionDurationSec?: number;
  subtitleStyle?: SubtitleStyle;
}

export type BackgroundMusicTrackId =
  | 'none'
  | 'ambient_horizon'
  | 'tech_pulse'
  | 'breaking_tension'
  | 'warm_acoustic'
  | 'epic_rise';

export interface BackgroundMusicSettings {
  trackId: BackgroundMusicTrackId;
  volume: number;
  duckingLevel: number;
}

export interface VideoProduction {
  id: string;
  channelName: string;
  topic: string;
  videoTitle: string;
  hookAngle: string;
  skillId: string;
  skillName: string;
  characterArchetype: CharacterArchetype;
  costumeId?: string;
  voiceName: VoicePersona;
  voiceStyle: string;
  sources: GroundedSource[];
  updates: TopicUpdate[];
  scenes: StoryboardScene[];
  backgroundMusic?: BackgroundMusicSettings;
  createdAt: string;
}

export interface ExportedReel {
  id: string;
  title: string;
  channelName: string;
  skillName: string;
  durationSec: number;
  fileSizeBytes: number;
  mimeType: string;
  blobUrl: string;
  createdAt: string;
}

export type UserRole = 'creator' | 'admin';
export type AccountStatus = 'active' | 'locked';
export type SecurityTier = 'standard' | 'strict';
export type AuthProviderKind = 'google' | 'password';

export interface UserProfile {
  uid: string;
  displayName: string;
  email: string;
  bio: string;
  youtubeHandle: string;
  avatarUrl: string;
  defaultCharacter: CharacterArchetype;
  defaultVoice: VoicePersona;
  role: UserRole;
  authProvider: AuthProviderKind;
  accountStatus: AccountStatus;
  securityTier: SecurityTier;
  createdAt: string;
  updatedAt: string;
  lastLoginAt: string;
}

export type SecurityEventType =
  | 'sign_in'
  | 'sign_up'
  | 'sign_out'
  | 'session_verified'
  | 'password_reset'
  | 'skill_saved'
  | 'security_setting_updated'
  | 'api_guarded_action';

export interface SecurityEvent {
  id: string;
  ownerId: string;
  eventType: SecurityEventType;
  summary: string;
  status: 'verified' | 'warning' | 'blocked';
  clientInfo: string;
  createdAt: string;
}

export interface ChannelAnalysisRecord {
  id: string;
  ownerId: string;
  channelInput: string;
  channelName: string;
  topic: string;
  niche: string;
  audienceProfile: string;
  contentStrengths: string[];
  retentionOpportunities: string[];
  contentGaps: string[];
  suggestedTitles: Array<{ title: string; angle: string }>;
  topicUpdates: TopicUpdate[];
  sources: GroundedSource[];
  recommendedSkillId: string;
  recommendationReason: string;
  sourceCount: number;
  updateCount: number;
  status: LibraryItemStatus;
  createdAt: string;
  updatedAt: string;
}

export interface VideoProductionRecord {
  id: string;
  ownerId: string;
  channelName: string;
  topic: string;
  videoTitle: string;
  skillId: string;
  skillName: string;
  characterArchetype: CharacterArchetype;
  voiceName: VoicePersona;
  sceneCount: number;
  sourceCount: number;
  status: 'draft' | 'exported';
  createdAt: string;
  updatedAt: string;
}

