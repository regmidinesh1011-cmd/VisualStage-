import type { CharacterArchetype, CharacterCostume, CostumeTemplateId } from '../types';

export interface CostumeTemplatePreset {
  templateId: CostumeTemplateId;
  label: string;
  tagline: string;
  costume: Omit<CharacterCostume, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>;
}

export const COSTUME_TEMPLATES: CostumeTemplatePreset[] = [
  {
    templateId: 'broadcast_suit',
    label: 'Broadcast Anchor Suit',
    tagline: 'Tailored studio blazer, crisp shirt, tie, and broadcast headset.',
    costume: {
      name: 'Broadcast Anchor Suit',
      baseArchetype: 'alex',
      templateId: 'broadcast_suit',
      outfitStyle: 'suit',
      headwear: 'headset',
      eyewear: 'glasses',
      suitColor: '#1e293b',
      shirtColor: '#f1f5f9',
      accentColor: '#ef4444',
      skinColor: '#d9a07e',
      hairColor: '#231f20',
      badgeText: 'LIVE',
      photoMode: 'none',
      photoRefId: '',
      isBuiltIn: true,
    },
  },
  {
    templateId: 'sports_jersey',
    label: 'Matchday Sports Jersey',
    tagline: 'Vibrant striped football kit, creator cap, shades, and player number.',
    costume: {
      name: 'Matchday #10 Jersey',
      baseArchetype: 'vega',
      templateId: 'sports_jersey',
      outfitStyle: 'jersey',
      headwear: 'cap',
      eyewear: 'shades',
      suitColor: '#eab308',
      shirtColor: '#1d4ed8',
      accentColor: '#16a34a',
      skinColor: '#9c6644',
      hairColor: '#18181b',
      badgeText: '10',
      photoMode: 'none',
      photoRefId: '',
      isBuiltIn: true,
    },
  },
  {
    templateId: 'tech_hoodie',
    label: 'Creator Tech Hoodie',
    tagline: 'Minimalist studio hoodie, sharp studio glasses, and channel chest crest.',
    costume: {
      name: 'Creator Studio Hoodie',
      baseArchetype: 'nova',
      templateId: 'tech_hoodie',
      outfitStyle: 'hoodie',
      headwear: 'headset',
      eyewear: 'glasses',
      suitColor: '#0f172a',
      shirtColor: '#334155',
      accentColor: '#38bdf8',
      skinColor: '#c68b6b',
      hairColor: '#0f172a',
      badgeText: 'STUDIO',
      photoMode: 'none',
      photoRefId: '',
      isBuiltIn: true,
    },
  },
  {
    templateId: 'cyber_armor',
    label: 'Cyber Analyst Armor',
    tagline: 'Sci-fi shoulder pauldrons, glowing HUD visor, and tactical chest plate.',
    costume: {
      name: 'Cyber Analyst Armor',
      baseArchetype: 'nova',
      templateId: 'cyber_armor',
      outfitStyle: 'armor',
      headwear: 'cyber_visor',
      eyewear: 'visor',
      suitColor: '#111827',
      shirtColor: '#1e293b',
      accentColor: '#06b6d4',
      skinColor: '#d9a07e',
      hairColor: '#0f172a',
      badgeText: 'AI-V3',
      photoMode: 'none',
      photoRefId: '',
      isBuiltIn: true,
    },
  },
  {
    templateId: 'field_jacket',
    label: 'Documentary Field Jacket',
    tagline: 'Rugged investigative jacket, warm amber trim, and studio lapel pin.',
    costume: {
      name: 'Investigative Field Jacket',
      baseArchetype: 'orion',
      templateId: 'field_jacket',
      outfitStyle: 'jacket',
      headwear: 'none',
      eyewear: 'glasses',
      suitColor: '#292524',
      shirtColor: '#1c1917',
      accentColor: '#f59e0b',
      skinColor: '#e2b49a',
      hairColor: '#44403c',
      badgeText: 'PRESS',
      photoMode: 'none',
      photoRefId: '',
      isBuiltIn: true,
    },
  },
  {
    templateId: 'stage_tux',
    label: 'Championship Gold Tux',
    tagline: 'Black-tie awards blazer with gold crown headband and crisp crest.',
    costume: {
      name: 'Championship Gold Tux',
      baseArchetype: 'vega',
      templateId: 'stage_tux',
      outfitStyle: 'suit',
      headwear: 'crown_band',
      eyewear: 'none',
      suitColor: '#09090b',
      shirtColor: '#fafafa',
      accentColor: '#f59e0b',
      skinColor: '#b97a57',
      hairColor: '#18181b',
      badgeText: 'MVP',
      photoMode: 'none',
      photoRefId: '',
      isBuiltIn: true,
    },
  },
];

export const BUILTIN_COSTUMES: CharacterCostume[] = COSTUME_TEMPLATES.map((preset) => ({
  id: `builtin-${preset.templateId}`,
  ...preset.costume,
  isBuiltIn: true,
}));

export function getBuiltInCostumeForArchetype(archetype: CharacterArchetype): CharacterCostume {
  return (
    BUILTIN_COSTUMES.find((c) => c.baseArchetype === archetype) ?? BUILTIN_COSTUMES[0]
  );
}

export function createDraftCostumeFromTemplate(
  templateId: CostumeTemplateId,
  customName?: string
): CharacterCostume {
  const preset =
    COSTUME_TEMPLATES.find((p) => p.templateId === templateId) ?? COSTUME_TEMPLATES[0];
  return {
    id: `costume-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    ...preset.costume,
    name: customName || `${preset.label} Copy`,
    isBuiltIn: false,
  };
}
