import React, { useEffect, useState } from 'react';
import { Clapperboard, Loader2, Sparkles, Wand2 } from 'lucide-react';
import { ChannelAnalysisView } from './components/ChannelAnalysisView';
import { ExportedReelsView } from './components/ExportedReelsView';
import { SkillsView } from './components/SkillsView';
import { VideoStudioStage } from './components/VideoStudioStage';
import { DEFAULT_SKILLS } from './data/defaultSkills';
import type {
  ChannelAnalysisResult,
  CharacterArchetype,
  ExportedReel,
  InternetVideoClip,
  ProductionSkill,
  StoryboardScene,
  VideoProduction,
  VoicePersona,
} from './types';

type ActiveTab = 'analysis' | 'skills' | 'studio' | 'exports';

const CUSTOM_SKILLS_STORAGE_KEY = 'voxstage_custom_skills_v1';

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('analysis');

  const [channelInput, setChannelInput] = useState('@DRnpsports1011');
  const [topicInput, setTopicInput] = useState('Is Neymar the Best Winger of Our Generation?');
  const [goalInput, setGoalInput] = useState(
    'Compare peak dribbling, stats, trophies, and live 2026 updates with cited sources and stadium footage'
  );

  const [customSkills, setCustomSkills] = useState<ProductionSkill[]>(() => {
    try {
      const saved = localStorage.getItem(CUSTOM_SKILLS_STORAGE_KEY);
      return saved ? (JSON.parse(saved) as ProductionSkill[]) : [];
    } catch {
      return [];
    }
  });

  const allSkills = [...DEFAULT_SKILLS, ...customSkills];
  const [selectedSkillId, setSelectedSkillId] = useState<string>(DEFAULT_SKILLS[0].id);
  const selectedSkill = allSkills.find((s) => s.id === selectedSkillId) ?? allSkills[0];

  const [analysis, setAnalysis] = useState<ChannelAnalysisResult | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [analysisError, setAnalysisError] = useState('');

  const [production, setProduction] = useState<VideoProduction | null>(null);
  const [activeSceneIndex, setActiveSceneIndex] = useState(0);
  const [isGeneratingStoryboard, setIsGeneratingStoryboard] = useState(false);
  const [studioError, setStudioError] = useState('');

  const [selectedCharacter, setSelectedCharacter] = useState<CharacterArchetype>(
    selectedSkill.characterArchetype
  );
  const [selectedVoice, setSelectedVoice] = useState<VoicePersona>(selectedSkill.voiceName);

  const [exportedReels, setExportedReels] = useState<ExportedReel[]>([]);

  useEffect(() => {
    try {
      localStorage.setItem(CUSTOM_SKILLS_STORAGE_KEY, JSON.stringify(customSkills));
    } catch {
      // ignore storage quota errors
    }
  }, [customSkills]);

  const handleSelectSkill = (id: string) => {
    setSelectedSkillId(id);
    const found = allSkills.find((s) => s.id === id);
    if (found) {
      setSelectedCharacter(found.characterArchetype);
      setSelectedVoice(found.voiceName);
    }
  };

  const handleRunAnalysis = async (
    overrideChannel?: string,
    overrideTopic?: string,
    overrideGoal?: string
  ) => {
    const ch = (overrideChannel ?? channelInput).trim();
    const tp = (overrideTopic ?? topicInput).trim();
    const gl = (overrideGoal ?? goalInput).trim();
    if (!ch || !tp) return;

    setIsAnalyzing(true);
    setAnalysisError('');
    try {
      const res = await fetch('/api/youtube/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          channelInput: ch,
          topic: tp,
          focusGoal: gl,
        }),
      });
      const data = (await res.json()) as ChannelAnalysisResult & { error?: string };
      if (!res.ok) {
        throw new Error(data.error || 'Channel analysis failed.');
      }
      setAnalysis(data);
      if (data.recommendedSkillId) {
        handleSelectSkill(data.recommendedSkillId);
      }
    } catch (err) {
      setAnalysisError(err instanceof Error ? err.message : 'Unable to analyze channel.');
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleGenerateProduction = async (skillOverrideId?: string) => {
    const activeSkill =
      allSkills.find((s) => s.id === (skillOverrideId ?? selectedSkillId)) ?? selectedSkill;
    if (skillOverrideId) {
      handleSelectSkill(skillOverrideId);
    }

    setActiveTab('studio');
    setIsGeneratingStoryboard(true);
    setStudioError('');

    try {
      const res = await fetch('/api/studio/generate-storyboard', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          channelName: analysis?.channelName || channelInput.trim() || 'Creator Studio',
          topic: topicInput.trim() || 'Latest AI & Robotics Developments',
          skill: activeSkill,
          sources: analysis?.sources ?? [],
          updates: analysis?.topicUpdates ?? [],
        }),
      });

      const data = (await res.json()) as {
        videoTitle?: string;
        hookAngle?: string;
        sources?: VideoProduction['sources'];
        updates?: VideoProduction['updates'];
        scenes?: StoryboardScene[];
        error?: string;
      };

      if (!res.ok || !Array.isArray(data.scenes) || data.scenes.length === 0) {
        throw new Error(data.error || 'Storyboard generation returned no scenes. Please try again.');
      }

      const prod: VideoProduction = {
        id: `prod-${Date.now()}`,
        channelName: analysis?.channelName || channelInput.trim() || 'Creator Studio',
        topic: topicInput.trim(),
        videoTitle: data.videoTitle || topicInput.trim(),
        hookAngle: data.hookAngle || activeSkill.hookFormula,
        skillId: activeSkill.id,
        skillName: activeSkill.name,
        characterArchetype: skillOverrideId ? activeSkill.characterArchetype : selectedCharacter,
        voiceName: skillOverrideId ? activeSkill.voiceName : selectedVoice,
        voiceStyle: activeSkill.voiceStyle,
        sources: data.sources ?? [],
        updates: data.updates ?? [],
        scenes: data.scenes,
        createdAt: new Date().toISOString(),
      };

      setProduction(prod);
      setActiveSceneIndex(0);
    } catch (err) {
      setStudioError(err instanceof Error ? err.message : 'Failed to build 3D production.');
    } finally {
      setIsGeneratingStoryboard(false);
    }
  };

  const handleUpdateScene = (index: number, patch: Partial<StoryboardScene>) => {
    setProduction((prev) => {
      if (!prev) return prev;
      const nextScenes = prev.scenes.map((sc, i) => (i === index ? { ...sc, ...patch } : sc));
      return { ...prev, scenes: nextScenes };
    });
  };

  const handleSearchClipsForScene = async (index: number, query: string) => {
    const res = await fetch('/api/media/search-videos', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query, limit: 6 }),
    });
    const data = (await res.json()) as { clips?: InternetVideoClip[]; error?: string };
    if (res.ok && data.clips) {
      handleUpdateScene(index, {
        videoSearchQuery: query,
        clips: data.clips,
        selectedClipId: data.clips[0]?.id ?? null,
      });
    }
  };

  const handleChangeCharacterInProd = (archetype: CharacterArchetype) => {
    setSelectedCharacter(archetype);
    setProduction((prev) => (prev ? { ...prev, characterArchetype: archetype } : prev));
  };

  const handleExportComplete = (reel: ExportedReel) => {
    setExportedReels((prev) => [reel, ...prev]);
  };

  return (
    <div className="min-h-screen bg-[#0b0e14] text-slate-100 flex flex-col">
      {/* Top Bar Contract: 3 zones separated by gap-8 */}
      <header className="border-b border-slate-800/90 bg-[#0b0e14]/95 sticky top-0 z-30">
        <div className="max-w-[1360px] mx-auto px-6 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Single-line Wordmark */}
          <button
            type="button"
            onClick={() => setActiveTab('analysis')}
            className="text-xl font-bold tracking-tight text-white font-display whitespace-nowrap shrink-0 cursor-pointer"
          >
            VisualStage
          </button>

          {/* Zone 2: Clean Single-Line Nav Links */}
          <nav className="flex items-center gap-6 overflow-x-auto">
            {(
              [
                ['analysis', 'Channel Analysis'],
                ['skills', 'Creator Skills'],
                ['studio', '3D Video Studio'],
                ['exports', `Exported Reels${exportedReels.length ? ` (${exportedReels.length})` : ''}`],
              ] as Array<[ActiveTab, string]>
            ).map(([tabId, label]) => (
              <button
                key={tabId}
                type="button"
                onClick={() => setActiveTab(tabId)}
                className={`py-2 text-sm font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  activeTab === tabId
                    ? 'border-red-500 text-white'
                    : 'border-transparent text-slate-400 hover:text-slate-100'
                }`}
              >
                {label}
              </button>
            ))}
          </nav>

          {/* Zone 3: Primary Action */}
          <div className="shrink-0">
            <button
              type="button"
              disabled={isGeneratingStoryboard}
              onClick={() => handleGenerateProduction()}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-red-600 hover:bg-red-500 disabled:opacity-60 text-xs font-semibold text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {isGeneratingStoryboard ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" /> Building...
                </>
              ) : (
                <>
                  <Wand2 className="w-3.5 h-3.5" /> Produce 3D Video
                </>
              )}
            </button>
          </div>
        </div>
      </header>

      {/* Main Workspace */}
      <main className="flex-1 max-w-[1360px] w-full mx-auto px-6 py-8">
        {activeTab === 'analysis' && (
          <ChannelAnalysisView
            channelInput={channelInput}
            topicInput={topicInput}
            goalInput={goalInput}
            onChangeChannel={setChannelInput}
            onChangeTopic={setTopicInput}
            onChangeGoal={setGoalInput}
            analysis={analysis}
            skills={allSkills}
            isAnalyzing={isAnalyzing}
            analysisError={analysisError}
            onRunAnalysis={handleRunAnalysis}
            onProduceWithSkill={(skillId) => handleGenerateProduction(skillId)}
          />
        )}

        {activeTab === 'skills' && (
          <SkillsView
            skills={allSkills}
            selectedSkillId={selectedSkillId}
            onSelectSkill={handleSelectSkill}
            onUseSkillInStudio={(id) => handleGenerateProduction(id)}
            onAddCustomSkill={(sk) => {
              setCustomSkills((prev) => [...prev, sk]);
              handleSelectSkill(sk.id);
            }}
            onDeleteCustomSkill={(id) => {
              setCustomSkills((prev) => prev.filter((s) => s.id !== id));
              if (selectedSkillId === id) handleSelectSkill(DEFAULT_SKILLS[0].id);
            }}
          />
        )}

        {activeTab === 'studio' && (
          <div className="space-y-6">
            {/* Studio Production Controls Header */}
            <div className="rounded-xl border border-slate-800 bg-[#121722] p-5 flex flex-col lg:flex-row lg:items-end justify-between gap-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 flex-1">
                <div>
                  <label className="block text-xs font-medium text-slate-400 mb-1">
                    Video Topic
                  </label>
                  <input
                    type="text"
                    value={topicInput}
                    onChange={(e) => setTopicInput(e.target.value)}
                    className="w-full rounded-lg border border-slate-700 bg-slate-950/70 px-3 py-2 text-sm text-white focus:outline-none focus:border-red-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-400 mb-1">
                    Active Skill Blueprint
                  </label>
                  <select
                    value={selectedSkillId}
                    onChange={(e) => handleSelectSkill(e.target.value)}
                    className="w-full rounded-lg border border-slate-700 bg-slate-950/70 px-3 py-2 text-sm text-white focus:outline-none focus:border-red-500"
                  >
                    {allSkills.map((sk) => (
                      <option key={sk.id} value={sk.id}>
                        {sk.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-400 mb-1">
                    Gemini 3.8 Voice Persona
                  </label>
                  <select
                    value={selectedVoice}
                    onChange={(e) => {
                      const v = e.target.value as VoicePersona;
                      setSelectedVoice(v);
                      setProduction((prev) => (prev ? { ...prev, voiceName: v } : prev));
                    }}
                    className="w-full rounded-lg border border-slate-700 bg-slate-950/70 px-3 py-2 text-sm text-white focus:outline-none focus:border-red-500"
                  >
                    <option value="Kore">Kore (Clear Journalist)</option>
                    <option value="Puck">Puck (Warm Explainer)</option>
                    <option value="Charon">Charon (Deep Documentary)</option>
                    <option value="Fenrir">Fenrir (Bold Anchor)</option>
                    <option value="Zephyr">Zephyr (Energetic Creator)</option>
                  </select>
                </div>
              </div>

              <button
                type="button"
                disabled={isGeneratingStoryboard}
                onClick={() => handleGenerateProduction()}
                className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-red-600 hover:bg-red-500 disabled:opacity-60 text-sm font-semibold text-white transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                {isGeneratingStoryboard ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" /> Fetching Clips & Script...
                  </>
                ) : (
                  <>
                    <Sparkles className="w-4 h-4" />
                    {production ? 'Regenerate Storyboard & Clips' : 'Generate 3D Video'}
                  </>
                )}
              </button>
            </div>

            {studioError && (
              <div className="rounded-lg border border-red-500/40 bg-red-950/40 px-4 py-3 text-sm text-red-200">
                {studioError}
              </div>
            )}

            {isGeneratingStoryboard && (
              <div className="rounded-xl border border-slate-800 bg-[#121722] p-12 text-center space-y-3">
                <Loader2 className="w-8 h-8 animate-spin text-red-500 mx-auto" />
                <h3 className="text-base font-semibold text-white">
                  Directing your 3D video storyboard & searching internet video archives
                </h3>
                <p className="text-xs text-slate-400 max-w-lg mx-auto">
                  Pulling live Google Search topic updates, verified source citations, and matching
                  real video clips from Wikimedia Commons, NASA Media, and Internet Archive.
                </p>
              </div>
            )}

            {!isGeneratingStoryboard && !production && (
              <div className="rounded-xl border border-slate-800 bg-[#121722] p-12 text-center space-y-4">
                <Clapperboard className="w-10 h-10 text-slate-500 mx-auto" />
                <div className="space-y-1.5">
                  <h2 className="text-xl font-bold text-white">
                    Ready to animate your 3D presenter with live internet video
                  </h2>
                  <p className="text-sm text-slate-400 max-w-xl mx-auto">
                    Click Generate 3D Video above to script a 5-scene production using your active
                    Skill, automatically fetch internet B-roll clips for each scene, synthesize
                    Gemini 3.8 voiceover with real-time lip-sync, and export as .webm.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => handleGenerateProduction()}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-red-600 hover:bg-red-500 text-sm font-semibold text-white cursor-pointer"
                >
                  <Wand2 className="w-4 h-4" /> Generate 3D Video Now
                </button>
              </div>
            )}

            {!isGeneratingStoryboard && production && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <div>
                    <h2 className="text-xl font-bold text-white">{production.videoTitle}</h2>
                    <p className="text-xs text-slate-400 mt-0.5">
                      {production.channelName} · {production.skillName} · {production.scenes.length}{' '}
                      scenes · {production.sources.length} grounded sources
                    </p>
                  </div>
                </div>

                <VideoStudioStage
                  production={production}
                  activeSceneIndex={activeSceneIndex}
                  accentColor={selectedSkill.visualAccent}
                  onSelectScene={setActiveSceneIndex}
                  onUpdateScene={handleUpdateScene}
                  onChangeCharacter={handleChangeCharacterInProd}
                  onExportComplete={(reel) => {
                    handleExportComplete(reel);
                  }}
                  onSearchClipsForScene={handleSearchClipsForScene}
                />
              </div>
            )}
          </div>
        )}

        {activeTab === 'exports' && (
          <ExportedReelsView
            reels={exportedReels}
            onGoToStudio={() => setActiveTab('studio')}
          />
        )}
      </main>
    </div>
  );
}
