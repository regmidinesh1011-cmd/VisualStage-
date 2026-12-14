import React, { useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  Clapperboard,
  Film,
  FolderKanban,
  Loader2,
  Menu,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  User as UserIcon,
  Video,
  Wand2,
  X,
} from 'lucide-react';
import { AuthGateView } from './components/AuthGateView';
import { ChannelAnalysisView } from './components/ChannelAnalysisView';
import { CostumeWardrobePanel } from './components/CostumeWardrobePanel';
import { CreatorAvatar } from './components/CreatorAvatar';
import { ExportedReelsView } from './components/ExportedReelsView';
import { LibraryView } from './components/LibraryView';
import { ProfileView } from './components/ProfileView';
import { SecurityCenterView } from './components/SecurityCenterView';
import { SkillsView } from './components/SkillsView';
import { ThemeSwitcher } from './components/ThemeSwitcher';
import { VideoStudioStage } from './components/VideoStudioStage';
import { BUILTIN_COSTUMES, getBuiltInCostumeForArchetype } from './data/costumeTemplates';
import { DEFAULT_SKILLS } from './data/defaultSkills';
import {
  auth,
  deleteUserAnalysis,
  deleteUserCostume,
  deleteUserCustomSkill,
  getAuthorizedHeaders,
  loadUserAnalyses,
  loadUserCostumes,
  loadUserCustomSkills,
  loadUserProductions,
  markUserProductionExported,
  recordSecurityEvent,
  saveUserAnalysis,
  saveUserCostume,
  saveUserCustomSkill,
  saveUserProductionRecord,
  syncUserProfileOnSignIn,
  updateUserAnalysisStatus,
  updateUserCostume,
  updateUserCustomSkillStatus,
} from './firebase';
import { loadCostumePhotoMap } from './lib/photoStorage';
import { loadSavedTheme, saveThemePreference } from './lib/theme';
import { formatErrorMessage } from './lib/validation';
import type {
  AppTheme,
  BackgroundMusicSettings,
  CameraKeyframeConfig,
  ChannelAnalysisRecord,
  ChannelAnalysisResult,
  CharacterArchetype,
  CharacterCostume,
  ExportedReel,
  InternetVideoClip,
  LibraryItemStatus,
  ProductionSkill,
  StoryboardScene,
  SubtitleStyle,
  UserProfile,
  VideoProduction,
  VideoProductionRecord,
  VoicePersona,
} from './types';

type ActiveTab = 'analysis' | 'skills' | 'studio' | 'library' | 'exports' | 'security' | 'profile';

export default function App() {
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [authBootstrapError, setAuthBootstrapError] = useState('');

  const [activeTab, setActiveTab] = useState<ActiveTab>('analysis');
  const [navMenuOpen, setNavMenuOpen] = useState(false);
  const navMenuRef = useRef<HTMLDivElement | null>(null);
  const [theme, setTheme] = useState<AppTheme>(() => loadSavedTheme());

  const handleChangeTheme = (next: AppTheme) => {
    setTheme(next);
    saveThemePreference(next);
  };

  useEffect(() => {
    if (!navMenuOpen) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (navMenuRef.current && !navMenuRef.current.contains(e.target as Node)) {
        setNavMenuOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setNavMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [navMenuOpen]);

  const [channelInput, setChannelInput] = useState('@DRnpsports1011');
  const [topicInput, setTopicInput] = useState('Is Neymar the Best Winger of Our Generation?');
  const [goalInput, setGoalInput] = useState(
    'Compare peak dribbling, stats, trophies, and live 2026 updates with cited sources and stadium footage'
  );

  const [customSkills, setCustomSkills] = useState<ProductionSkill[]>([]);
  const [savedAnalyses, setSavedAnalyses] = useState<ChannelAnalysisRecord[]>([]);
  const [savedProductions, setSavedProductions] = useState<VideoProductionRecord[]>([]);
  const [customCostumes, setCustomCostumes] = useState<CharacterCostume[]>([]);
  const [costumePhotoMap, setCostumePhotoMap] = useState<Record<string, string>>({});
  const [activeCostumeId, setActiveCostumeId] = useState<string>(BUILTIN_COSTUMES[0].id);
  const [preStudioWardrobeOpen, setPreStudioWardrobeOpen] = useState(false);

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
  const [skillsError, setSkillsError] = useState('');
  const workspaceLoadSeqRef = useRef(0);

  const [selectedCharacter, setSelectedCharacter] = useState<CharacterArchetype>(
    selectedSkill.characterArchetype
  );
  const [selectedVoice, setSelectedVoice] = useState<VoicePersona>(selectedSkill.voiceName);

  const [exportedReels, setExportedReels] = useState<ExportedReel[]>([]);
  const exportedReelsRef = useRef<ExportedReel[]>([]);
  exportedReelsRef.current = exportedReels;

  const revokeAllReelUrls = (reels: ExportedReel[]) => {
    for (const reel of reels) {
      if (reel.blobUrl?.startsWith('blob:')) {
        URL.revokeObjectURL(reel.blobUrl);
      }
    }
  };

  useEffect(() => {
    return () => {
      revokeAllReelUrls(exportedReelsRef.current);
    };
  }, []);

  const loadAuthenticatedWorkspace = async (user: User) => {
    const seq = ++workspaceLoadSeqRef.current;
    setAuthBootstrapError('');
    try {
      const profile = await syncUserProfileOnSignIn(user);
      if (workspaceLoadSeqRef.current !== seq) return;
      setUserProfile(profile);
      setSelectedCharacter(profile.defaultCharacter);
      setSelectedVoice(profile.defaultVoice);

      if (profile.accountStatus !== 'locked') {
        const [skills, analyses, productions, costumes] = await Promise.all([
          loadUserCustomSkills(profile.uid),
          loadUserAnalyses(profile.uid),
          loadUserProductions(profile.uid),
          loadUserCostumes(profile.uid),
        ]);
        if (workspaceLoadSeqRef.current !== seq) return;
        setCustomSkills(skills);
        setSavedAnalyses(analyses);
        setSavedProductions(productions);
        setCustomCostumes(costumes);

        const photoRefs = costumes.map((c) => c.photoRefId).filter(Boolean);
        if (photoRefs.length > 0) {
          const loadedPhotos = await loadCostumePhotoMap(photoRefs);
          if (workspaceLoadSeqRef.current !== seq) return;
          setCostumePhotoMap(loadedPhotos);
        }

        const storedCostumeId = localStorage.getItem(`vs_active_costume_${profile.uid}`);
        if (
          storedCostumeId &&
          (costumes.some((c) => c.id === storedCostumeId) ||
            BUILTIN_COSTUMES.some((b) => b.id === storedCostumeId))
        ) {
          setActiveCostumeId(storedCostumeId);
        } else if (costumes.length > 0) {
          setActiveCostumeId(costumes[0].id);
        } else {
          setActiveCostumeId(getBuiltInCostumeForArchetype(profile.defaultCharacter).id);
        }
      }
    } catch (err) {
      if (workspaceLoadSeqRef.current !== seq) return;
      setAuthBootstrapError(
        formatErrorMessage(err, 'Unable to synchronize creator profile.')
      );
    }
  };

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      if (user && user.emailVerified) {
        await loadAuthenticatedWorkspace(user);
      } else {
        workspaceLoadSeqRef.current += 1;
        setUserProfile(null);
        setCustomSkills([]);
        setSavedAnalyses([]);
        setSavedProductions([]);
        setCustomCostumes([]);
        setCostumePhotoMap({});
        setAnalysis(null);
        setProduction(null);
        setActiveSceneIndex(0);
        setAnalysisError('');
        setStudioError('');
        setSkillsError('');
        setPreStudioWardrobeOpen(false);
        setActiveTab('analysis');
        setNavMenuOpen(false);
        setExportedReels((prev) => {
          revokeAllReelUrls(prev);
          return [];
        });
      }
      setAuthReady(true);
    });
    return unsubscribe;
  }, []);

  const handleRefreshVerification = async () => {
    if (!auth.currentUser) return;
    await auth.currentUser.reload();
    const refreshed = auth.currentUser;
    setFirebaseUser(refreshed);
    if (refreshed.emailVerified) {
      await refreshed.getIdToken(true);
      await loadAuthenticatedWorkspace(refreshed);
    } else {
      throw new Error('Email is not verified yet. Please click the verification link in your inbox.');
    }
  };

  if (!authReady) {
    return (
      <div className="min-h-screen vs-canvas flex items-center justify-center p-6">
        <div className="text-center space-y-3">
          <Loader2 className="w-7 h-7 animate-spin text-red-500 mx-auto" />
          <p className="text-sm vs-text-muted">Verifying VisualStage session...</p>
        </div>
      </div>
    );
  }

  if (!firebaseUser) {
    return (
      <AuthGateView
        pendingVerificationUser={null}
        lockedProfile={null}
        theme={theme}
        onChangeTheme={handleChangeTheme}
        onRefreshVerification={handleRefreshVerification}
      />
    );
  }

  if (!firebaseUser.emailVerified) {
    return (
      <AuthGateView
        pendingVerificationUser={firebaseUser}
        lockedProfile={null}
        theme={theme}
        onChangeTheme={handleChangeTheme}
        onRefreshVerification={handleRefreshVerification}
      />
    );
  }

  if (userProfile?.accountStatus === 'locked') {
    return (
      <AuthGateView
        pendingVerificationUser={null}
        lockedProfile={userProfile}
        theme={theme}
        onChangeTheme={handleChangeTheme}
        onRefreshVerification={handleRefreshVerification}
      />
    );
  }

  if (!userProfile) {
    return (
      <div className="min-h-screen vs-canvas flex items-center justify-center p-6">
        <div className="max-w-md w-full rounded-xl border vs-surface p-6 text-center space-y-3 shadow-xs">
          {authBootstrapError ? (
            <>
              <p className="text-sm vs-accent-red">{authBootstrapError}</p>
              <button
                type="button"
                onClick={() => loadAuthenticatedWorkspace(firebaseUser)}
                className="px-4 py-2 rounded-lg bg-red-600 hover:bg-red-500 text-xs font-semibold text-white cursor-pointer"
              >
                Retry Profile Sync
              </button>
            </>
          ) : (
            <>
              <Loader2 className="w-7 h-7 animate-spin text-red-500 mx-auto" />
              <p className="text-sm vs-text-muted">Initializing verified creator workspace...</p>
            </>
          )}
        </div>
      </div>
    );
  }

  const strictSecurity = userProfile.securityTier === 'strict';

  const handleSelectSkill = (id: string) => {
    setSelectedSkillId(id);
    const found = allSkills.find((s) => s.id === id);
    if (found) {
      setSelectedCharacter(found.characterArchetype);
      setSelectedVoice(found.voiceName);
      if (BUILTIN_COSTUMES.some((b) => b.id === activeCostumeId)) {
        setActiveCostumeId(getBuiltInCostumeForArchetype(found.characterArchetype).id);
      }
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
      const headers = await getAuthorizedHeaders(strictSecurity);
      const res = await fetch('/api/youtube/analyze', {
        method: 'POST',
        headers,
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

      await saveUserAnalysis(userProfile.uid, ch, tp, data);
      const refreshedAnalyses = await loadUserAnalyses(userProfile.uid);
      setSavedAnalyses(refreshedAnalyses);

      if (strictSecurity) {
        await recordSecurityEvent(
          userProfile.uid,
          'api_guarded_action',
          `Verified token check for channel analysis (${ch}).`,
          'verified'
        );
      }
    } catch (err) {
      setAnalysisError(formatErrorMessage(err, 'Unable to analyze channel.'));
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleGenerateProduction = async (
    skillOverrideId?: string,
    overrideContext?: {
      channelName?: string;
      topic?: string;
      sources?: VideoProduction['sources'];
      updates?: VideoProduction['updates'];
    }
  ) => {
    const activeSkill =
      allSkills.find((s) => s.id === (skillOverrideId ?? selectedSkillId)) ?? selectedSkill;
    if (skillOverrideId) {
      handleSelectSkill(skillOverrideId);
    }

    const effectiveChannel =
      overrideContext?.channelName || analysis?.channelName || channelInput.trim() || 'Creator Studio';
    const effectiveTopic =
      overrideContext?.topic || topicInput.trim() || 'Latest AI & Robotics Developments';
    const effectiveSources = overrideContext?.sources ?? analysis?.sources ?? [];
    const effectiveUpdates = overrideContext?.updates ?? analysis?.topicUpdates ?? [];

    setActiveTab('studio');
    setIsGeneratingStoryboard(true);
    setStudioError('');

    try {
      const headers = await getAuthorizedHeaders(strictSecurity);
      const res = await fetch('/api/studio/generate-storyboard', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          channelName: effectiveChannel,
          topic: effectiveTopic,
          skill: activeSkill,
          sources: effectiveSources,
          updates: effectiveUpdates,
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

      const effectiveArchetype = skillOverrideId ? activeSkill.characterArchetype : selectedCharacter;
      const effectiveCostumeId =
        skillOverrideId && activeCostume.isBuiltIn
          ? getBuiltInCostumeForArchetype(activeSkill.characterArchetype).id
          : activeCostume.id;

      const prod: VideoProduction = {
        id: `prod-${Date.now()}`,
        channelName: effectiveChannel,
        topic: effectiveTopic,
        videoTitle: data.videoTitle || effectiveTopic,
        hookAngle: data.hookAngle || activeSkill.hookFormula,
        skillId: activeSkill.id,
        skillName: activeSkill.name,
        characterArchetype: effectiveArchetype,
        costumeId: effectiveCostumeId,
        voiceName: skillOverrideId ? activeSkill.voiceName : selectedVoice,
        voiceStyle: activeSkill.voiceStyle,
        sources: data.sources ?? [],
        updates: data.updates ?? [],
        scenes: data.scenes,
        createdAt: new Date().toISOString(),
      };

      setProduction(prod);
      setActiveSceneIndex(0);

      try {
        await saveUserProductionRecord(userProfile.uid, prod);
        const refreshedProds = await loadUserProductions(userProfile.uid);
        setSavedProductions(refreshedProds);
      } catch (saveErr) {
        setStudioError(
          formatErrorMessage(
            saveErr,
            'Storyboard is ready below, but saving production metadata to your library failed.'
          )
        );
      }
    } catch (err) {
      setStudioError(formatErrorMessage(err, 'Failed to build 3D production.'));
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

  const handleApplySubtitleStyleToAll = (style: SubtitleStyle) => {
    setProduction((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        scenes: prev.scenes.map((sc) => ({
          ...sc,
          subtitleStyle: { ...style },
        })),
      };
    });
  };

  const handleApplyCameraMotionToAll = (motion: CameraKeyframeConfig) => {
    setProduction((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        scenes: prev.scenes.map((sc) => ({
          ...sc,
          cameraPreset: motion.startPreset,
          cameraMotion: { ...motion },
        })),
      };
    });
  };

  const handleUpdateBackgroundMusic = (music: BackgroundMusicSettings) => {
    setProduction((prev) => (prev ? { ...prev, backgroundMusic: music } : prev));
  };

  const handleSearchClipsForScene = async (index: number, query: string) => {
    const headers = await getAuthorizedHeaders(strictSecurity);
    const res = await fetch('/api/media/search-videos', {
      method: 'POST',
      headers,
      body: JSON.stringify({ query, limit: 6 }),
    });
    const data = (await res.json()) as { clips?: InternetVideoClip[]; error?: string };
    if (!res.ok) {
      throw new Error(data.error || 'Clip search failed.');
    }
    const clips = data.clips ?? [];
    handleUpdateScene(index, {
      videoSearchQuery: query,
      clips,
      selectedClipId: clips[0]?.id ?? null,
    });
  };

  const allCostumes = [...customCostumes, ...BUILTIN_COSTUMES];
  const activeCostume =
    allCostumes.find((c) => c.id === activeCostumeId) ??
    getBuiltInCostumeForArchetype(selectedCharacter);

  const handleSelectCostume = (costume: CharacterCostume) => {
    setActiveCostumeId(costume.id);
    setSelectedCharacter(costume.baseArchetype);
    setProduction((prev) =>
      prev
        ? { ...prev, characterArchetype: costume.baseArchetype, costumeId: costume.id }
        : prev
    );
    try {
      localStorage.setItem(`vs_active_costume_${userProfile.uid}`, costume.id);
    } catch {
      // Ignore storage fallback
    }
  };

  const handleSaveNewCostume = async (costume: CharacterCostume) => {
    const saved = await saveUserCostume(userProfile.uid, costume);
    setCustomCostumes((prev) => [saved, ...prev.filter((c) => c.id !== saved.id)]);
    handleSelectCostume(saved);
    return saved;
  };

  const handleUpdateCostume = async (costume: CharacterCostume) => {
    const updated = await updateUserCostume(userProfile.uid, costume);
    setCustomCostumes((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
    handleSelectCostume(updated);
    return updated;
  };

  const handleDeleteCostume = async (costumeId: string) => {
    await deleteUserCostume(userProfile.uid, costumeId);
    setCustomCostumes((prev) => prev.filter((c) => c.id !== costumeId));
    if (activeCostumeId === costumeId) {
      handleSelectCostume(BUILTIN_COSTUMES[0]);
    }
  };

  const handleChangeCharacterInProd = (archetype: CharacterArchetype) => {
    setSelectedCharacter(archetype);
    const matchingBuiltIn = getBuiltInCostumeForArchetype(archetype);
    setActiveCostumeId(matchingBuiltIn.id);
    setProduction((prev) =>
      prev
        ? { ...prev, characterArchetype: archetype, costumeId: matchingBuiltIn.id }
        : prev
    );
    try {
      localStorage.setItem(`vs_active_costume_${userProfile.uid}`, matchingBuiltIn.id);
    } catch {
      // Ignore storage fallback
    }
  };

  const handleExportComplete = async (reel: ExportedReel) => {
    setExportedReels((prev) => [reel, ...prev]);
    if (production) {
      const alreadyExported = savedProductions.some(
        (p) => p.id === production.id && p.status === 'exported'
      );
      if (alreadyExported) return;
      try {
        await markUserProductionExported(userProfile.uid, production.id);
        const refreshedProds = await loadUserProductions(userProfile.uid);
        setSavedProductions(refreshedProds);
      } catch {
        // Keep exported reel available locally even if metadata status update fails
      }
    }
  };

  const handleAddCustomSkill = async (sk: ProductionSkill): Promise<boolean> => {
    setSkillsError('');
    try {
      const saved = await saveUserCustomSkill(userProfile.uid, {
        ...sk,
        channelTag: sk.channelTag || channelInput.trim(),
      });
      setCustomSkills((prev) => [...prev, saved]);
      handleSelectSkill(saved.id);
      return true;
    } catch (err) {
      setSkillsError(formatErrorMessage(err, 'Failed to save custom skill.'));
      return false;
    }
  };

  const handleDeleteCustomSkill = async (id: string) => {
    setSkillsError('');
    try {
      await deleteUserCustomSkill(userProfile.uid, id);
      setCustomSkills((prev) => prev.filter((s) => s.id !== id));
      if (selectedSkillId === id) handleSelectSkill(DEFAULT_SKILLS[0].id);
    } catch (err) {
      const msg = formatErrorMessage(err, 'Failed to delete custom skill.');
      setSkillsError(msg);
      throw new Error(msg);
    }
  };

  const handleUpdateSkillStatus = async (id: string, status: LibraryItemStatus) => {
    await updateUserCustomSkillStatus(userProfile.uid, id, status);
    setCustomSkills((prev) => prev.map((s) => (s.id === id ? { ...s, status } : s)));
  };

  const handleUpdateAnalysisStatus = async (id: string, status: LibraryItemStatus) => {
    await updateUserAnalysisStatus(userProfile.uid, id, status);
    setSavedAnalyses((prev) =>
      prev.map((item) =>
        item.id === id ? { ...item, status, updatedAt: new Date().toISOString() } : item
      )
    );
  };

  const handleDeleteAnalysisRecord = async (id: string) => {
    await deleteUserAnalysis(userProfile.uid, id);
    setSavedAnalyses((prev) => prev.filter((item) => item.id !== id));
  };

  const buildAnalysisSnapshot = (record: ChannelAnalysisRecord): ChannelAnalysisResult => ({
    channelName: record.channelName,
    niche: record.niche,
    audienceProfile: record.audienceProfile,
    contentStrengths: record.contentStrengths,
    retentionOpportunities: record.retentionOpportunities,
    contentGaps: record.contentGaps,
    suggestedTitles: record.suggestedTitles,
    recommendedSkillId: record.recommendedSkillId || DEFAULT_SKILLS[0].id,
    recommendationReason: record.recommendationReason,
    topicUpdates: record.topicUpdates,
    sources: record.sources,
    analyzedAt: record.createdAt,
  });

  const handleReopenAnalysis = (record: ChannelAnalysisRecord) => {
    setChannelInput(record.channelInput || record.channelName);
    setTopicInput(record.topic);
    setAnalysis(buildAnalysisSnapshot(record));
    if (record.recommendedSkillId && allSkills.some((s) => s.id === record.recommendedSkillId)) {
      handleSelectSkill(record.recommendedSkillId);
    }
    setActiveTab('analysis');
  };

  const handleLaunchAnalysisInStudio = (record: ChannelAnalysisRecord) => {
    const snapshot = buildAnalysisSnapshot(record);
    setChannelInput(record.channelInput || record.channelName);
    setTopicInput(record.topic);
    setAnalysis(snapshot);
    const skillId = allSkills.some((s) => s.id === record.recommendedSkillId)
      ? record.recommendedSkillId
      : selectedSkillId;
    void handleGenerateProduction(skillId, {
      channelName: record.channelName,
      topic: record.topic,
      sources: record.sources,
      updates: record.topicUpdates,
    });
  };

  const navItems: Array<{
    id: ActiveTab;
    label: string;
    icon: React.ReactNode;
  }> = [
    {
      id: 'analysis',
      label: 'Channel Analysis',
      icon: <TrendingUp className="w-4 h-4 shrink-0 vs-text-muted" />,
    },
    {
      id: 'skills',
      label: 'Creator Skills',
      icon: <Sparkles className="w-4 h-4 shrink-0 vs-text-muted" />,
    },
    {
      id: 'studio',
      label: '3D Video Studio',
      icon: <Video className="w-4 h-4 shrink-0 vs-text-muted" />,
    },
    {
      id: 'library',
      label: `Library${savedAnalyses.length + customSkills.length ? ` (${savedAnalyses.length + customSkills.length})` : ''}`,
      icon: <FolderKanban className="w-4 h-4 shrink-0 vs-text-muted" />,
    },
    {
      id: 'exports',
      label: `Reels${exportedReels.length ? ` (${exportedReels.length})` : ''}`,
      icon: <Film className="w-4 h-4 shrink-0 vs-text-muted" />,
    },
    {
      id: 'security',
      label: 'Security',
      icon: <ShieldCheck className="w-4 h-4 shrink-0 vs-accent-emerald" />,
    },
  ];

  const activeNavLabel =
    activeTab === 'profile'
      ? `Profile · ${userProfile.displayName}`
      : navItems.find((item) => item.id === activeTab)?.label ?? 'Channel Analysis';

  return (
    <div className="min-h-screen vs-canvas flex flex-col">
      <header className="border-b vs-header backdrop-blur-sm sticky top-0 z-30">
        <div className="max-w-[1360px] mx-auto px-6 py-2.5 flex items-center justify-between gap-6">
          {/* Top-Left Corner: VisualStage + Three-Line Menu Directly Below */}
          <div ref={navMenuRef} className="relative flex flex-col items-start gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                setActiveTab('analysis');
                setNavMenuOpen(false);
              }}
              className="text-xl font-bold tracking-tight vs-text font-display whitespace-nowrap cursor-pointer leading-none focus-visible:outline-2 focus-visible:outline-red-500 rounded-sm"
            >
              VisualStage
            </button>

            <button
              type="button"
              onClick={() => setNavMenuOpen((open) => !open)}
              aria-expanded={navMenuOpen}
              aria-haspopup="menu"
              aria-label={navMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
              className={`inline-flex items-center gap-2 px-2.5 py-1.5 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap cursor-pointer focus-visible:outline-2 focus-visible:outline-red-500 ${
                navMenuOpen
                  ? 'border-red-500 vs-elevated vs-text'
                  : 'vs-inset vs-border-strong vs-text-secondary hover:vs-text hover:vs-elevated'
              }`}
            >
              {navMenuOpen ? (
                <X className="w-4 h-4 shrink-0" />
              ) : (
                <Menu className="w-4 h-4 shrink-0" />
              )}
              <span>{activeNavLabel}</span>
            </button>

            {navMenuOpen && (
              <nav
                role="menu"
                aria-label="VisualStage navigation"
                className="absolute left-0 top-full mt-2 w-72 rounded-xl border vs-surface vs-border-strong shadow-xl p-2 space-y-1 z-50"
              >
                {navItems.map((item) => {
                  const isActive = activeTab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setActiveTab(item.id);
                        setNavMenuOpen(false);
                      }}
                      className={`w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors text-left cursor-pointer focus-visible:outline-2 focus-visible:outline-red-500 ${
                        isActive
                          ? 'vs-surface-selected vs-text border border-red-500/60'
                          : 'vs-text-secondary hover:vs-elevated hover:vs-text border border-transparent'
                      }`}
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        {item.icon}
                        <span className="truncate">{item.label}</span>
                      </span>
                    </button>
                  );
                })}

                <div className="border-t vs-border my-1.5 pt-1.5">
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setActiveTab('profile');
                      setNavMenuOpen(false);
                    }}
                    className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-left transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-red-500 ${
                      activeTab === 'profile'
                        ? 'vs-surface-selected vs-text border border-red-500/60'
                        : 'vs-text-secondary hover:vs-elevated hover:vs-text border border-transparent'
                    }`}
                  >
                    <CreatorAvatar
                      avatarUrl={userProfile.avatarUrl}
                      displayName={userProfile.displayName}
                      size="sm"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-semibold vs-text flex items-center gap-1.5">
                        <UserIcon className="w-3.5 h-3.5 vs-text-muted shrink-0" />
                        <span>Profile</span>
                      </div>
                      <div className="text-xs vs-text-muted truncate">
                        {userProfile.displayName}
                      </div>
                    </div>
                  </button>
                </div>
              </nav>
            )}
          </div>

          {/* Top-Right: Theme Switcher & Primary CTA */}
          <div className="flex items-center gap-2.5 shrink-0">
            <ThemeSwitcher theme={theme} onChangeTheme={handleChangeTheme} compact />

            <button
              type="button"
              disabled={isGeneratingStoryboard}
              onClick={() => handleGenerateProduction()}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-red-600 hover:bg-red-500 disabled:opacity-60 text-xs font-semibold text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-red-500"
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
            errorMessage={skillsError}
            onSelectSkill={handleSelectSkill}
            onUseSkillInStudio={(id) => handleGenerateProduction(id)}
            onAddCustomSkill={handleAddCustomSkill}
            onDeleteCustomSkill={handleDeleteCustomSkill}
          />
        )}

        {activeTab === 'studio' && (
          <div className="space-y-6">
            {/* Studio Production Controls Header */}
            <div className="rounded-xl border vs-surface p-5 flex flex-col lg:flex-row lg:items-end justify-between gap-4 shadow-xs">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 flex-1">
                <div>
                  <label className="block text-xs font-medium vs-text-muted mb-1">
                    Video Topic
                  </label>
                  <input
                    type="text"
                    value={topicInput}
                    onChange={(e) => setTopicInput(e.target.value)}
                    className="w-full rounded-lg border vs-input px-3 py-2 text-sm focus:outline-none focus:border-red-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium vs-text-muted mb-1">
                    Active Skill Blueprint
                  </label>
                  <select
                    value={selectedSkillId}
                    onChange={(e) => handleSelectSkill(e.target.value)}
                    className="w-full rounded-lg border vs-input px-3 py-2 text-sm focus:outline-none focus:border-red-500"
                  >
                    {allSkills.map((sk) => (
                      <option key={sk.id} value={sk.id}>
                        {sk.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium vs-text-muted mb-1">
                    Gemini 3.8 Voice Persona
                  </label>
                  <select
                    value={selectedVoice}
                    onChange={(e) => {
                      const v = e.target.value as VoicePersona;
                      setSelectedVoice(v);
                      setProduction((prev) =>
                        prev
                          ? {
                              ...prev,
                              voiceName: v,
                              scenes:
                                prev.voiceName === v
                                  ? prev.scenes
                                  : prev.scenes.map((sc) => ({
                                      ...sc,
                                      audioBase64: undefined,
                                      audioDurationSec: undefined,
                                    })),
                            }
                          : prev
                      );
                    }}
                    className="w-full rounded-lg border vs-input px-3 py-2 text-sm focus:outline-none focus:border-red-500"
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
              <div className="rounded-lg border vs-alert-error px-4 py-3 text-sm">
                {studioError}
              </div>
            )}

            {isGeneratingStoryboard && (
              <div className="rounded-xl border vs-surface p-12 text-center space-y-3 shadow-xs">
                <Loader2 className="w-8 h-8 animate-spin text-red-500 mx-auto" />
                <h3 className="text-base font-semibold vs-text">
                  Directing your 3D video storyboard & searching internet video archives
                </h3>
                <p className="text-xs vs-text-muted max-w-lg mx-auto">
                  Pulling live Google Search topic updates, verified source citations, and matching
                  real video clips from Wikimedia Commons, NASA Media, and Internet Archive.
                </p>
              </div>
            )}

            {!isGeneratingStoryboard && !production && (
              <div className="space-y-4">
                <div className="rounded-xl border vs-surface p-10 text-center space-y-4 shadow-xs">
                  <Clapperboard className="w-10 h-10 vs-text-subtle mx-auto" />
                  <div className="space-y-1.5">
                    <h2 className="text-xl font-bold vs-text">
                      Ready to animate your 3D presenter with live internet video
                    </h2>
                    <p className="text-sm vs-text-muted max-w-xl mx-auto">
                      Click Generate 3D Video above to script a 5-scene production using your active
                      Skill, automatically fetch internet B-roll clips for each scene, synthesize
                      Gemini 3.8 voiceover with real-time lip-sync, and export as .webm.
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center justify-center gap-3">
                    <button
                      type="button"
                      onClick={() => handleGenerateProduction()}
                      className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-red-600 hover:bg-red-500 text-sm font-semibold text-white cursor-pointer"
                    >
                      <Wand2 className="w-4 h-4" /> Generate 3D Video Now
                    </button>
                    <button
                      type="button"
                      onClick={() => setPreStudioWardrobeOpen((v) => !v)}
                      className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border vs-elevated text-sm font-medium cursor-pointer"
                    >
                      {preStudioWardrobeOpen ? 'Hide Costume Wardrobe' : `Customize Costumes (${customCostumes.length} saved)`}
                    </button>
                  </div>
                </div>

                {preStudioWardrobeOpen && (
                  <CostumeWardrobePanel
                    customCostumes={customCostumes}
                    activeCostumeId={activeCostume.id}
                    photoMap={costumePhotoMap}
                    onSelectCostume={handleSelectCostume}
                    onPreviewCostumeChange={() => {
                      // Live 3D canvas preview activates as soon as 3D stage mounts
                    }}
                    onSaveNewCostume={handleSaveNewCostume}
                    onUpdateCostume={handleUpdateCostume}
                    onDeleteCostume={handleDeleteCostume}
                    onPhotoStored={(refId, url) =>
                      setCostumePhotoMap((prev) => ({ ...prev, [refId]: url }))
                    }
                    onClose={() => setPreStudioWardrobeOpen(false)}
                  />
                )}
              </div>
            )}

            {!isGeneratingStoryboard && production && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <div>
                    <h2 className="text-xl font-bold vs-text">{production.videoTitle}</h2>
                    <p className="text-xs vs-text-muted mt-0.5">
                      {production.channelName} · {production.skillName} · {production.scenes.length}{' '}
                      scenes · {production.sources.length} grounded sources · Costume:{' '}
                      <span className="vs-text font-medium">{activeCostume.name}</span>
                    </p>
                  </div>
                </div>

                <VideoStudioStage
                  production={production}
                  activeSceneIndex={activeSceneIndex}
                  accentColor={selectedSkill.visualAccent}
                  appTheme={theme}
                  strictSecurity={strictSecurity}
                  customCostumes={customCostumes}
                  activeCostume={activeCostume}
                  costumePhotoMap={costumePhotoMap}
                  onSelectScene={setActiveSceneIndex}
                  onUpdateScene={handleUpdateScene}
                  onApplySubtitleStyleToAll={handleApplySubtitleStyleToAll}
                  onApplyCameraMotionToAll={handleApplyCameraMotionToAll}
                  onUpdateBackgroundMusic={handleUpdateBackgroundMusic}
                  onChangeCharacter={handleChangeCharacterInProd}
                  onSelectCostume={handleSelectCostume}
                  onSaveNewCostume={handleSaveNewCostume}
                  onUpdateCostume={handleUpdateCostume}
                  onDeleteCostume={handleDeleteCostume}
                  onPhotoStored={(refId, url) =>
                    setCostumePhotoMap((prev) => ({ ...prev, [refId]: url }))
                  }
                  onExportComplete={handleExportComplete}
                  onSearchClipsForScene={handleSearchClipsForScene}
                />
              </div>
            )}
          </div>
        )}

        {activeTab === 'library' && (
          <LibraryView
            analyses={savedAnalyses}
            customSkills={customSkills}
            onReopenAnalysis={handleReopenAnalysis}
            onLaunchAnalysisInStudio={handleLaunchAnalysisInStudio}
            onUpdateAnalysisStatus={handleUpdateAnalysisStatus}
            onDeleteAnalysis={handleDeleteAnalysisRecord}
            onUseSkillInStudio={(id) => handleGenerateProduction(id)}
            onOpenSkillInEditor={(id) => {
              handleSelectSkill(id);
              setActiveTab('skills');
            }}
            onUpdateSkillStatus={handleUpdateSkillStatus}
            onDeleteSkill={handleDeleteCustomSkill}
            onGoToAnalysis={() => setActiveTab('analysis')}
            onGoToSkills={() => setActiveTab('skills')}
          />
        )}

        {activeTab === 'exports' && (
          <ExportedReelsView
            reels={exportedReels}
            onGoToStudio={() => setActiveTab('studio')}
          />
        )}

        {activeTab === 'security' && (
          <SecurityCenterView
            profile={userProfile}
            savedAnalyses={savedAnalyses}
            savedProductions={savedProductions}
            customSkillsCount={customSkills.length}
            onProfileUpdated={setUserProfile}
          />
        )}

        {activeTab === 'profile' && (
          <ProfileView
            profile={userProfile}
            theme={theme}
            onChangeTheme={handleChangeTheme}
            savedAnalysesCount={savedAnalyses.length}
            customSkillsCount={customSkills.length}
            savedProductionsCount={savedProductions.length}
            exportedReelsCount={exportedReels.length}
            onProfileSaved={(next) => {
              setUserProfile(next);
              setSelectedCharacter(next.defaultCharacter);
              setSelectedVoice(next.defaultVoice);
            }}
            onApplyHandleToAnalysis={(handle) => {
              setChannelInput(handle);
              setActiveTab('analysis');
            }}
            onOpenLibrary={() => setActiveTab('library')}
            onOpenSecurity={() => setActiveTab('security')}
          />
        )}
      </main>
    </div>
  );
}
