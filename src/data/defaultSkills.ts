import type { ProductionSkill } from '../types';

export const DEFAULT_SKILLS: ProductionSkill[] = [
  {
    id: 'skill-sports-debate',
    name: 'Sports Debate & Player Legacy Breakdown',
    category: 'Sports & Football',
    description:
      'High-energy sports debate format contrasting career trophies, peak efficiency, live 2026 player updates, and cited match statistics alongside real internet stadium footage.',
    hookFormula:
      'Open with the boldest fan debate claim, then put peak numbers and silverware head-to-head in the first 10 seconds.',
    pacing: 'fast',
    citationDensity: 'high',
    defaultLayout: 'split_screen',
    characterArchetype: 'vega',
    voiceName: 'Fenrir',
    voiceStyle: 'Bold, passionate sports broadcast analyst with punchy debate cadence',
    visualAccent: '#ef4444',
  },
  {
    id: 'skill-tech-breakdown',
    name: 'Investigative Tech & News Breakdown',
    category: 'News & Analysis',
    description:
      'High-retention breakdown combining live web updates, crisp source citations, analytical 3D host gestures, and rapid B-roll proof cuts.',
    hookFormula: 'Open with the biggest shift happening right now, then contrast expectation vs. real data.',
    pacing: 'fast',
    citationDensity: 'high',
    defaultLayout: 'split_screen',
    characterArchetype: 'nova',
    voiceName: 'Kore',
    voiceStyle: 'Crisp, authoritative tech journalist with sharp emphasis on key facts',
    visualAccent: '#38bdf8',
  },
  {
    id: 'skill-visual-explainer',
    name: 'Deep-Dive Visual Explainer',
    category: 'Education & Science',
    description:
      'Clear, structured storytelling where the 3D host unpacks complex systems alongside archival internet footage and clean lower-thirds.',
    hookFormula: 'Pose a counter-intuitive question that makes the viewer curious about the hidden mechanism.',
    pacing: 'measured',
    citationDensity: 'balanced',
    defaultLayout: 'pip_host',
    characterArchetype: 'alex',
    voiceName: 'Puck',
    voiceStyle: 'Warm, curious, articulate science communicator with natural conversational cadence',
    visualAccent: '#f59e0b',
  },
  {
    id: 'skill-growth-radar',
    name: 'Channel Growth & Trend Radar',
    category: 'Creator Strategy',
    description:
      'Momentum-driven format tailored for audience retention, highlighting what changed this week and what creators should do next.',
    hookFormula: 'State the trend metric or breakthrough immediately and explain why 90% of viewers miss it.',
    pacing: 'fast',
    citationDensity: 'balanced',
    defaultLayout: 'stage_focus',
    characterArchetype: 'vega',
    voiceName: 'Zephyr',
    voiceStyle: 'Energetic, upbeat YouTube strategist with punchy transitions',
    visualAccent: '#ef4444',
  },
  {
    id: 'skill-docu-essay',
    name: 'Documentary Story Essay',
    category: 'Documentary',
    description:
      'Cinematic wide framing and full-bleed internet video cutaways paired with grounded archival sources and measured narration.',
    hookFormula: 'Paint a vivid real-world moment before zooming out to reveal the larger global pattern.',
    pacing: 'cinematic',
    citationDensity: 'high',
    defaultLayout: 'broll_cutaway',
    characterArchetype: 'orion',
    voiceName: 'Charon',
    voiceStyle: 'Deep, calm documentary narrator with thoughtful dramatic pauses',
    visualAccent: '#a78bfa',
  },
];

export const SAMPLE_CHANNEL_PRESETS = [
  {
    channel: '@DRnpsports1011',
    topic: 'Is Neymar the Best Winger of Our Generation?',
    goal: 'Compare peak dribbling, stats, trophies, injuries, and 2026 updates with cited sources and real stadium footage',
  },
  {
    channel: '@MarquesBrownlee / Tech & Hardware Reviews',
    topic: 'Humanoid Robotics & Home AI Assistants in 2026',
    goal: 'Combine breaking robotics updates with real lab footage and skeptical engineering analysis',
  },
  {
    channel: '@Veritasium / Science & Engineering Essays',
    topic: 'Fusion Energy Ignition Breakthroughs & Grid Reality',
    goal: 'Turn dense physics updates into a high-retention visual story with archival NASA/lab clips',
  },
];
