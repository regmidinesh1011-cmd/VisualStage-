export type CharacterArchetype = 'alex' | 'nova' | 'orion' | 'vega';

export type VoicePersona = 'Kore' | 'Puck' | 'Charon' | 'Fenrir' | 'Zephyr';

export type CharacterMood = 'explain' | 'excited' | 'analytical' | 'breaking';

export type SceneLayoutMode = 'split_screen' | 'pip_host' | 'broll_cutaway' | 'stage_focus';

export type CameraPreset = 'medium' | 'closeup' | 'wide' | 'over_shoulder';

export interface ProductionSkill {
  id: string;
  name: string;
  category: string;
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

export interface StoryboardScene {
  id: string;
  title: string;
  sectionType: 'hook' | 'update' | 'analysis' | 'evidence' | 'outro';
  narration: string;
  characterMood: CharacterMood;
  layoutMode: SceneLayoutMode;
  cameraPreset: CameraPreset;
  videoSearchQuery: string;
  lowerThirdHeadline: string;
  updateTicker: string;
  sourceIndex: number;
  clips: InternetVideoClip[];
  selectedClipId: string | null;
  audioBase64?: string;
  audioDurationSec?: number;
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
  voiceName: VoicePersona;
  voiceStyle: string;
  sources: GroundedSource[];
  updates: TopicUpdate[];
  scenes: StoryboardScene[];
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
