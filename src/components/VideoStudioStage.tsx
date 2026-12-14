import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  Download,
  Film,
  Loader2,
  Music,
  Pause,
  Play,
  RefreshCw,
  Search,
  Shirt,
  Sparkles,
  Type,
  Volume2,
} from 'lucide-react';
import {
  CINEMATIC_MUSIC_TRACKS,
  DEFAULT_BACKGROUND_MUSIC,
  synthesizeMusicTrackBuffer,
} from '../audio/cinematicMusicEngine';
import { BUILTIN_COSTUMES } from '../data/costumeTemplates';
import { getAuthorizedHeaders } from '../firebase';
import {
  getMotionShortLabel,
  getPresetShortLabel,
  resolveSceneCameraMotion,
} from '../lib/cameraMotion';
import { formatErrorMessage } from '../lib/validation';
import { ThreeCharacterStage } from '../three/CharacterStage';
import type {
  AppTheme,
  BackgroundMusicSettings,
  BackgroundMusicTrackId,
  CameraKeyframeConfig,
  CameraPreset,
  CharacterArchetype,
  CharacterCostume,
  ExportedReel,
  InternetVideoClip,
  SceneLayoutMode,
  SceneTransitionStyle,
  StoryboardScene,
  SubtitleStyle,
  VideoProduction,
} from '../types';
import {
  AudioWaveformTimeline,
  TRANSITION_EFFECTS,
} from './AudioWaveformTimeline';
import { BackgroundMusicDrawer } from './BackgroundMusicDrawer';
import { CameraMotionDrawer } from './CameraMotionDrawer';
import { CostumeWardrobePanel } from './CostumeWardrobePanel';
import {
  DEFAULT_SUBTITLE_STYLE,
  SubtitleStylingDrawer,
} from './SubtitleStylingDrawer';

interface VideoStudioStageProps {
  production: VideoProduction;
  activeSceneIndex: number;
  accentColor: string;
  appTheme: AppTheme;
  strictSecurity?: boolean;
  customCostumes: CharacterCostume[];
  activeCostume: CharacterCostume | null;
  costumePhotoMap: Record<string, string>;
  onSelectScene: (index: number) => void;
  onUpdateScene: (index: number, patch: Partial<StoryboardScene>) => void;
  onApplySubtitleStyleToAll?: (style: SubtitleStyle) => void;
  onApplyCameraMotionToAll?: (motion: CameraKeyframeConfig) => void;
  onUpdateBackgroundMusic?: (settings: BackgroundMusicSettings) => void;
  onChangeCharacter: (archetype: CharacterArchetype) => void;
  onSelectCostume: (costume: CharacterCostume) => void;
  onSaveNewCostume: (costume: CharacterCostume) => Promise<CharacterCostume>;
  onUpdateCostume: (costume: CharacterCostume) => Promise<CharacterCostume>;
  onDeleteCostume: (costumeId: string) => Promise<void>;
  onPhotoStored: (photoRefId: string, dataUrl: string) => void;
  onExportComplete: (reel: ExportedReel) => void;
  onSearchClipsForScene: (index: number, query: string) => Promise<void>;
}

function base64ToArrayBuffer(base64: string): ArrayBuffer {
  const binary = atob(base64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function drawCoverImage(
  ctx: CanvasRenderingContext2D,
  source: HTMLVideoElement | HTMLCanvasElement,
  srcW: number,
  srcH: number,
  dx: number,
  dy: number,
  dw: number,
  dh: number
) {
  if (srcW <= 0 || srcH <= 0 || dw <= 0 || dh <= 0) return;
  const srcRatio = srcW / srcH;
  const dstRatio = dw / dh;
  let sx = 0;
  let sy = 0;
  let sw = srcW;
  let sh = srcH;
  if (srcRatio > dstRatio) {
    sw = srcH * dstRatio;
    sx = (srcW - sw) / 2;
  } else {
    sh = srcW / dstRatio;
    sy = (srcH - sh) / 2;
  }
  ctx.drawImage(source, sx, sy, sw, sh, dx, dy, dw, dh);
}

function wrapLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = '';
  for (const w of words) {
    const test = line ? `${line} ${w}` : w;
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line);
      line = w;
    } else {
      line = test;
    }
  }
  if (line) lines.push(line);
  return lines;
}

export const VideoStudioStage: React.FC<VideoStudioStageProps> = ({
  production,
  activeSceneIndex,
  accentColor,
  appTheme,
  strictSecurity = false,
  customCostumes,
  activeCostume,
  costumePhotoMap,
  onSelectScene,
  onUpdateScene,
  onApplySubtitleStyleToAll,
  onApplyCameraMotionToAll,
  onUpdateBackgroundMusic,
  onChangeCharacter,
  onSelectCostume,
  onSaveNewCostume,
  onUpdateCostume,
  onDeleteCostume,
  onPhotoStored,
  onExportComplete,
  onSearchClipsForScene,
}) => {
  const threeHostRef = useRef<HTMLDivElement | null>(null);
  const stageRef = useRef<ThreeCharacterStage | null>(null);
  const compositorCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const brollVideoRef = useRef<HTMLVideoElement | null>(null);

  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const audioDestRef = useRef<MediaStreamAudioDestinationNode | null>(null);
  const musicGainRef = useRef<GainNode | null>(null);
  const currentSourceNodeRef = useRef<AudioBufferSourceNode | null>(null);
  const musicSourceNodeRef = useRef<AudioBufferSourceNode | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const playbackAbortRef = useRef<{ aborted: boolean }>({ aborted: false });
  const mountedRef = useRef(true);
  const prevFrameCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const incomingCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const transitionAnimRef = useRef<{
    active: boolean;
    style: SceneTransitionStyle;
    elapsed: number;
    duration: number;
  }>({ active: false, style: 'crossfade', elapsed: 0, duration: 0.55 });
  const previewTimerRef = useRef<number | null>(null);
  const previewClearTimerRef = useRef<number | null>(null);
  const previewTokenRef = useRef(0);
  const speechLastActiveAtRef = useRef(0);
  const lastMeterEmitRef = useRef(0);
  const audioClockRef = useRef<{
    active: boolean;
    startCtxTime: number;
    startOffset: number;
    ctx: AudioContext | null;
  }>({ active: false, startCtxTime: 0, startOffset: 0, ctx: null });
  const previewCameraSweepRef = useRef(false);
  const previewCameraElapsedRef = useRef(0);
  const lastSweepMeterRef = useRef(0);
  const lastSyncedSceneIdRef = useRef<string | null>(null);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      playbackAbortRef.current.aborted = true;
      transitionAnimRef.current.active = false;
      previewTokenRef.current += 1;
      if (previewTimerRef.current !== null) {
        window.clearTimeout(previewTimerRef.current);
        previewTimerRef.current = null;
      }
      if (previewClearTimerRef.current !== null) {
        window.clearTimeout(previewClearTimerRef.current);
        previewClearTimerRef.current = null;
      }
      try {
        currentSourceNodeRef.current?.stop();
      } catch {
        // ignore
      }
      currentSourceNodeRef.current = null;
      try {
        musicSourceNodeRef.current?.stop();
        musicSourceNodeRef.current?.disconnect();
      } catch {
        // ignore
      }
      musicSourceNodeRef.current = null;
      musicGainRef.current = null;
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        try {
          mediaRecorderRef.current.stop();
        } catch {
          // ignore
        }
      }
      mediaRecorderRef.current = null;
      if (brollVideoRef.current) {
        brollVideoRef.current.pause();
        brollVideoRef.current.removeAttribute('src');
        brollVideoRef.current.load();
      }
      if (audioCtxRef.current && audioCtxRef.current.state !== 'closed') {
        void audioCtxRef.current.close().catch(() => {});
      }
      audioCtxRef.current = null;
      analyserRef.current = null;
      audioDestRef.current = null;
    };
  }, []);

  const [isPlaying, setIsPlaying] = useState(false);
  const [playbackMode, setPlaybackMode] = useState<'idle' | 'scene' | 'full' | 'exporting'>('idle');
  const [statusMessage, setStatusMessage] = useState<string>('');
  const [errorMessage, setErrorMessage] = useState<string>('');
  const [clipQueryInput, setClipQueryInput] = useState<string>('');
  const [searchingClips, setSearchingClips] = useState(false);
  const [generatingVoiceFor, setGeneratingVoiceFor] = useState<number | null>(null);
  const [videoReadyState, setVideoReadyState] = useState<'loading' | 'ready' | 'fallback'>('loading');
  const [wardrobeOpen, setWardrobeOpen] = useState(false);
  const [subtitleDrawerOpen, setSubtitleDrawerOpen] = useState(false);
  const [musicDrawerOpen, setMusicDrawerOpen] = useState(false);
  const [cameraDrawerOpen, setCameraDrawerOpen] = useState(false);
  const [activeTransitionFromIndex, setActiveTransitionFromIndex] = useState<number | null>(null);
  const activeTransitionIdxRef = useRef<number | null>(null);
  const [previewingTrackId, setPreviewingTrackId] = useState<BackgroundMusicTrackId | null>(null);
  const [simulatingSpeechDuck, setSimulatingSpeechDuck] = useState(false);
  const [liveDuckAttenuation, setLiveDuckAttenuation] = useState(0);
  const [localMusicSettings, setLocalMusicSettings] = useState<BackgroundMusicSettings>(
    DEFAULT_BACKGROUND_MUSIC
  );
  const [previewKaraokeActive, setPreviewKaraokeActive] = useState(false);
  const [previewCameraSweep, setPreviewCameraSweep] = useState(false);
  const [previewCameraProgress, setPreviewCameraProgress] = useState(0);
  const [previewCostume, setPreviewCostume] = useState<CharacterCostume | null>(null);
  const [previewPhotoUrl, setPreviewPhotoUrl] = useState<string | null>(null);

  const safeSceneIndex =
    production.scenes.length > 0
      ? Math.min(Math.max(0, activeSceneIndex), production.scenes.length - 1)
      : 0;
  const activeScene = production.scenes[safeSceneIndex];
  const activeSubtitleStyle: SubtitleStyle = activeScene?.subtitleStyle ?? DEFAULT_SUBTITLE_STYLE;
  const activeCameraMotion: CameraKeyframeConfig = resolveSceneCameraMotion(activeScene);
  const activeMusic: BackgroundMusicSettings =
    production.backgroundMusic ?? localMusicSettings;
  const activeMusicMeta = CINEMATIC_MUSIC_TRACKS.find((t) => t.id === activeMusic.trackId);
  const selectedClip: InternetVideoClip | undefined =
    activeScene?.clips.find((c) => c.id === activeScene.selectedClipId) ?? activeScene?.clips[0];

  // Keep latest props in refs for the 30fps compositor loop
  const productionRef = useRef(production);
  const activeIdxRef = useRef(safeSceneIndex);
  const accentRef = useRef(accentColor);
  const sceneElapsedRef = useRef(0);
  const sceneDurationRef = useRef(8);
  const previewKaraokeRef = useRef(false);
  const previewKaraokeElapsedRef = useRef(0);
  const musicSettingsRef = useRef(activeMusic);
  const simulatingDuckRef = useRef(simulatingSpeechDuck);
  const musicDrawerOpenRef = useRef(musicDrawerOpen);
  const playbackModeRef = useRef(playbackMode);

  productionRef.current = production;
  activeIdxRef.current = safeSceneIndex;
  accentRef.current = accentColor;
  previewKaraokeRef.current = previewKaraokeActive;
  previewCameraSweepRef.current = previewCameraSweep;
  musicSettingsRef.current = activeMusic;
  simulatingDuckRef.current = simulatingSpeechDuck;
  musicDrawerOpenRef.current = musicDrawerOpen;
  playbackModeRef.current = playbackMode;

  useEffect(() => {
    if (activeScene) {
      setClipQueryInput(activeScene.videoSearchQuery);
      if (playbackModeRef.current === 'idle') {
        sceneElapsedRef.current = 0;
        previewCameraElapsedRef.current = 0;
        setPreviewCameraSweep(false);
        setPreviewCameraProgress(0);
      }
      if (
        stageRef.current &&
        lastSyncedSceneIdRef.current !== null &&
        lastSyncedSceneIdRef.current !== activeScene.id
      ) {
        stageRef.current.triggerCameraGlide(0.65);
        stageRef.current.setCameraTimelineProgress(0);
      }
      lastSyncedSceneIdRef.current = activeScene.id;
    }
  }, [activeScene?.id]);

  // Mount Three.js 3D Character Stage once with WebGL safety & context loss handling
  useEffect(() => {
    const host = threeHostRef.current;
    if (!host) return;

    let stage: ThreeCharacterStage | null = null;
    try {
      stage = new ThreeCharacterStage(host);
      stage.resize(960, 540);
      stageRef.current = stage;
    } catch {
      stageRef.current = null;
      return;
    }

    const domEl = stage.renderer.domElement;
    const onContextLost = (e: Event) => {
      e.preventDefault();
    };
    const onContextRestored = () => {
      stage?.resize(960, 540);
    };
    domEl.addEventListener('webglcontextlost', onContextLost);
    domEl.addEventListener('webglcontextrestored', onContextRestored);

    return () => {
      domEl.removeEventListener('webglcontextlost', onContextLost);
      domEl.removeEventListener('webglcontextrestored', onContextRestored);
      stage?.dispose();
      stageRef.current = null;
    };
  }, []);

  // Sync Three.js stage state with active scene, character, costume & photo texture
  const effectiveCostume = previewCostume ?? activeCostume;
  const effectivePhotoUrl =
    previewCostume !== null
      ? previewPhotoUrl
      : effectiveCostume?.photoRefId
        ? costumePhotoMap[effectiveCostume.photoRefId] ?? null
        : null;

  useEffect(() => {
    if (!stageRef.current || !activeScene) return;
    stageRef.current.updateState({
      archetype: effectiveCostume?.baseArchetype ?? production.characterArchetype,
      mood: activeScene.characterMood,
      cameraPreset: activeScene.cameraPreset,
      cameraMotion: activeCameraMotion,
      accentColor,
      appTheme,
      costume: effectiveCostume,
      photoDataUrl: effectivePhotoUrl,
    });
  }, [
    production.characterArchetype,
    activeScene?.characterMood,
    activeScene?.cameraPreset,
    activeScene?.cameraMotion,
    activeScene?.sectionType,
    accentColor,
    appTheme,
    effectiveCostume,
    effectivePhotoUrl,
  ]);

  // Load selected internet B-roll video into hidden <video> element with auto-fallback to next clip
  const failedClipIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    failedClipIdsRef.current.clear();
    sceneElapsedRef.current = 0;
    audioClockRef.current.active = false;
    lastSyncedSceneIdRef.current = null;
    playbackAbortRef.current.aborted = true;
    transitionAnimRef.current.active = false;
    activeTransitionIdxRef.current = null;
    setActiveTransitionFromIndex(null);
    try {
      currentSourceNodeRef.current?.stop();
    } catch {
      // ignore
    }
    currentSourceNodeRef.current = null;
    stopMusicTrack();
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      try {
        mediaRecorderRef.current.stop();
      } catch {
        // ignore
      }
    }
    setPreviewingTrackId(null);
    setSimulatingSpeechDuck(false);
    setPreviewCameraSweep(false);
    setPreviewCameraProgress(0);
    setIsPlaying(false);
    setPlaybackMode('idle');
    setStatusMessage('');
    setErrorMessage('');
  }, [production.id]);

  useEffect(() => {
    const video = brollVideoRef.current;
    if (!video) return;

    if (!selectedClip?.proxyUrl) {
      setVideoReadyState('fallback');
      video.removeAttribute('src');
      return;
    }

    setVideoReadyState('loading');
    video.crossOrigin = 'anonymous';
    video.muted = true;
    video.loop = true;
    video.playsInline = true;
    video.src = selectedClip.proxyUrl;
    video.load();

    const onCanPlay = () => {
      setVideoReadyState('ready');
      video.play().catch(() => {
        // Ignore autoplay restriction until user clicks play
      });
    };
    const onError = () => {
      failedClipIdsRef.current.add(selectedClip.id);
      const currentIdx = activeIdxRef.current;
      const currentScene = productionRef.current.scenes[currentIdx];
      const nextWorking = currentScene?.clips.find((c) => !failedClipIdsRef.current.has(c.id));
      if (nextWorking && nextWorking.id !== selectedClip.id) {
        onUpdateScene(currentIdx, { selectedClipId: nextWorking.id });
      } else {
        setVideoReadyState('fallback');
      }
    };

    video.addEventListener('canplay', onCanPlay);
    video.addEventListener('error', onError);

    return () => {
      video.removeEventListener('canplay', onCanPlay);
      video.removeEventListener('error', onError);
    };
  }, [selectedClip?.id, selectedClip?.proxyUrl]);

  // 30fps Broadcast Video Compositor Loop (3D Character + Internet Video Clip + Sources + Updates + Captions)
  useEffect(() => {
    const canvas = compositorCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const freqData = new Uint8Array(64);
    let animId = 0;
    let lastTime = performance.now();

    const renderFrame = (now: number) => {
      const dt = Math.min((now - lastTime) / 1000, 0.1);
      lastTime = now;

      // Measure real-time Web Audio TTS level for 3D character lip-sync & background music ducking
      let voiceLevel = 0;
      if (analyserRef.current) {
        analyserRef.current.getByteFrequencyData(freqData);
        let sum = 0;
        for (let i = 1; i < 18; i++) sum += freqData[i];
        voiceLevel = Math.min(1, sum / (17 * 115));
      }
      stageRef.current?.setVoiceLevel(voiceLevel);

      // Apply real-time sidechain speech ducking on background music bed
      const musicGain = musicGainRef.current;
      const audioCtx = audioCtxRef.current;
      if (musicSourceNodeRef.current && musicGain && audioCtx) {
        if (currentSourceNodeRef.current !== null && voiceLevel > 0.045) {
          speechLastActiveAtRef.current = now;
        }
        const speechHoldActive =
          currentSourceNodeRef.current !== null && now - speechLastActiveAtRef.current < 320;
        const duckActive = simulatingDuckRef.current || speechHoldActive;
        const musicCfg = musicSettingsRef.current;
        const attenuation = duckActive ? musicCfg.duckingLevel : 0;
        const targetGain = Math.max(0, Math.min(1, musicCfg.volume * (1 - attenuation)));
        musicGain.gain.setTargetAtTime(
          targetGain,
          audioCtx.currentTime,
          duckActive ? 0.08 : 0.36
        );
        if (musicDrawerOpenRef.current && now - lastMeterEmitRef.current > 90) {
          lastMeterEmitRef.current = now;
          setLiveDuckAttenuation(attenuation);
        }
      } else if (musicDrawerOpenRef.current && now - lastMeterEmitRef.current > 180) {
        lastMeterEmitRef.current = now;
        setLiveDuckAttenuation((prev) => (prev === 0 ? prev : 0));
      }

      if (playbackModeRef.current !== 'idle') {
        const clk = audioClockRef.current;
        if (clk.active && clk.ctx && clk.ctx.state === 'running') {
          const audioElapsed =
            clk.startOffset + Math.max(0, clk.ctx.currentTime - clk.startCtxTime);
          sceneElapsedRef.current = Math.max(sceneElapsedRef.current, audioElapsed);
        } else {
          sceneElapsedRef.current += dt;
        }
        const dur = Math.max(1.0, sceneDurationRef.current);
        stageRef.current?.setCameraTimelineProgress(
          Math.min(1, Math.max(0, sceneElapsedRef.current / dur))
        );
      } else {
        if (previewCameraSweepRef.current) {
          previewCameraElapsedRef.current += dt;
          const sweepProgress = (previewCameraElapsedRef.current % 3.5) / 3.5;
          stageRef.current?.setCameraTimelineProgress(sweepProgress);
          if (now - lastSweepMeterRef.current > 65) {
            lastSweepMeterRef.current = now;
            setPreviewCameraProgress(sweepProgress);
          }
        }
        if (previewKaraokeRef.current) {
          previewKaraokeElapsedRef.current += dt;
        } else {
          previewKaraokeElapsedRef.current = 0;
        }
      }

      const prod = productionRef.current;
      const idx = activeIdxRef.current;
      const scene = prod.scenes[idx] ?? prod.scenes[0];
      const accent = accentRef.current || '#ef4444';
      const W = canvas.width;
      const H = canvas.height;

      const drawSceneToContext = (targetCtx: CanvasRenderingContext2D) => {
        // Clear background
        targetCtx.fillStyle = '#070a10';
        targetCtx.fillRect(0, 0, W, H);

        const threeCanvas = stageRef.current?.renderer.domElement;
        const videoEl = brollVideoRef.current;
        const hasVideo = Boolean(videoEl && videoEl.readyState >= 2 && videoEl.videoWidth > 0);
        const layout = scene?.layoutMode ?? 'split_screen';

        const drawBrollPanel = (x: number, y: number, w: number, h: number) => {
          if (hasVideo && videoEl) {
            drawCoverImage(targetCtx, videoEl, videoEl.videoWidth, videoEl.videoHeight, x, y, w, h);
          } else {
            // Styled editorial motion backdrop while clip buffers
            const grad = targetCtx.createLinearGradient(x, y, x + w, y + h);
            grad.addColorStop(0, '#0f172a');
            grad.addColorStop(1, '#1e293b');
            targetCtx.fillStyle = grad;
            targetCtx.fillRect(x, y, w, h);

            targetCtx.strokeStyle = 'rgba(255,255,255,0.06)';
            targetCtx.lineWidth = 1;
            for (let gx = x + 40; gx < x + w; gx += 60) {
              targetCtx.beginPath();
              targetCtx.moveTo(gx, y);
              targetCtx.lineTo(gx, y + h);
              targetCtx.stroke();
            }
            targetCtx.fillStyle = 'rgba(241, 245, 249, 0.72)';
            targetCtx.font = '600 18px "Outfit", sans-serif';
            targetCtx.fillText(scene?.videoSearchQuery?.toUpperCase() || 'ARCHIVAL FOOTAGE', x + 32, y + h / 2);
          }
        };

        if (layout === 'split_screen') {
          // Left 54%: 3D Character Studio, Right 46%: Internet Video Clip
          const leftW = Math.round(W * 0.54);
          const rightW = W - leftW;
          if (threeCanvas) {
            drawCoverImage(targetCtx, threeCanvas, threeCanvas.width, threeCanvas.height, 0, 0, leftW, H);
          }
          drawBrollPanel(leftW, 0, rightW, H);
          targetCtx.fillStyle = 'rgba(255,255,255,0.14)';
          targetCtx.fillRect(leftW - 1, 0, 2, H);
        } else if (layout === 'pip_host') {
          // Fullscreen Internet Video Clip + Framed 3D Character PiP bottom-right
          drawBrollPanel(0, 0, W, H);
          const pipW = 340;
          const pipH = 215;
          const pipX = W - pipW - 28;
          const pipY = H - pipH - 76;
          targetCtx.save();
          drawRoundedRect(targetCtx, pipX, pipY, pipW, pipH, 12);
          targetCtx.clip();
          if (threeCanvas) {
            drawCoverImage(targetCtx, threeCanvas, threeCanvas.width, threeCanvas.height, pipX, pipY, pipW, pipH);
          }
          targetCtx.restore();
          targetCtx.strokeStyle = accent;
          targetCtx.lineWidth = 2.5;
          drawRoundedRect(targetCtx, pipX, pipY, pipW, pipH, 12);
          targetCtx.stroke();
        } else if (layout === 'broll_cutaway') {
          // Fullscreen Internet Video Clip with small corner host cameo
          drawBrollPanel(0, 0, W, H);
          const pipW = 210;
          const pipH = 140;
          const pipX = W - pipW - 24;
          const pipY = 72;
          targetCtx.save();
          drawRoundedRect(targetCtx, pipX, pipY, pipW, pipH, 10);
          targetCtx.clip();
          if (threeCanvas) {
            drawCoverImage(targetCtx, threeCanvas, threeCanvas.width, threeCanvas.height, pipX, pipY, pipW, pipH);
          }
          targetCtx.restore();
          targetCtx.strokeStyle = 'rgba(255,255,255,0.35)';
          targetCtx.lineWidth = 1.5;
          drawRoundedRect(targetCtx, pipX, pipY, pipW, pipH, 10);
          targetCtx.stroke();
        } else {
          // 'stage_focus': Fullscreen 3D Character Stage + Framed B-Roll Monitor top-right
          if (threeCanvas) {
            drawCoverImage(targetCtx, threeCanvas, threeCanvas.width, threeCanvas.height, 0, 0, W, H);
          }
          const monW = 370;
          const monH = 210;
          const monX = W - monW - 28;
          const monY = 74;
          targetCtx.save();
          drawRoundedRect(targetCtx, monX, monY, monW, monH, 10);
          targetCtx.clip();
          drawBrollPanel(monX, monY, monW, monH);
          targetCtx.restore();
          targetCtx.strokeStyle = 'rgba(255,255,255,0.28)';
          targetCtx.lineWidth = 2;
          drawRoundedRect(targetCtx, monX, monY, monW, monH, 10);
          targetCtx.stroke();
        }

        // Contrast Scrim at Bottom for Legible Broadcast Overlays
        const bottomScrim = targetCtx.createLinearGradient(0, H - 220, 0, H);
        bottomScrim.addColorStop(0, 'rgba(7, 10, 16, 0)');
        bottomScrim.addColorStop(0.55, 'rgba(7, 10, 16, 0.72)');
        bottomScrim.addColorStop(1, 'rgba(7, 10, 16, 0.94)');
        targetCtx.fillStyle = bottomScrim;
        targetCtx.fillRect(0, H - 220, W, 220);

        // Top-Left Channel & Scene Tag
        targetCtx.fillStyle = 'rgba(11, 14, 20, 0.82)';
        drawRoundedRect(targetCtx, 24, 20, 320, 34, 6);
        targetCtx.fill();
        targetCtx.fillStyle = accent;
        targetCtx.fillRect(24, 20, 5, 34);
        targetCtx.fillStyle = '#f8fafc';
        targetCtx.font = '600 13px "Plus Jakarta Sans", sans-serif';
        targetCtx.fillText(
          `${prod.channelName}  ·  Scene ${idx + 1}/${prod.scenes.length}`,
          38,
          42
        );

        // Top-Right Grounded Source Citation Overlay
        const srcItem = prod.sources[scene?.sourceIndex ?? 0] ?? prod.sources[0];
        if (srcItem) {
          const srcText = `Source: ${srcItem.domain} — ${srcItem.title}`.slice(0, 56);
          targetCtx.font = '500 12px "JetBrains Mono", monospace';
          const measured = Math.min(540, targetCtx.measureText(srcText).width + 28);
          targetCtx.fillStyle = 'rgba(11, 14, 20, 0.84)';
          drawRoundedRect(targetCtx, W - measured - 24, 20, measured, 32, 6);
          targetCtx.fill();
          targetCtx.strokeStyle = 'rgba(255,255,255,0.14)';
          targetCtx.lineWidth = 1;
          targetCtx.stroke();
          targetCtx.fillStyle = '#cbd5e1';
          targetCtx.fillText(srcText, W - measured - 10, 40);
        }

        // Lower-Third Headline Card (Bottom-Left)
        if (scene?.lowerThirdHeadline) {
          targetCtx.fillStyle = accent;
          targetCtx.fillRect(28, H - 152, 6, 52);
          targetCtx.fillStyle = 'rgba(15, 23, 42, 0.88)';
          drawRoundedRect(targetCtx, 34, H - 152, 540, 52, 4);
          targetCtx.fill();
          targetCtx.fillStyle = '#ffffff';
          targetCtx.font = '700 22px "Outfit", sans-serif';
          targetCtx.fillText(scene.lowerThirdHeadline.slice(0, 44), 50, H - 122);
          targetCtx.fillStyle = '#94a3b8';
          targetCtx.font = '500 12px "Plus Jakarta Sans", sans-serif';
          targetCtx.fillText(
            `${prod.skillName}  ·  ${scene.sectionType.toUpperCase()}`,
            50,
            H - 105
          );
        }

        // Live Spoken Karaoke Captions (Customizable color, stroke, and placement per scene)
        const subStyle = scene?.subtitleStyle ?? DEFAULT_SUBTITLE_STYLE;
        if (subStyle.enabled && scene?.narration?.trim()) {
          const fontFamilyCss =
            subStyle.fontFamily === 'display'
              ? '"Outfit", sans-serif'
              : subStyle.fontFamily === 'mono'
                ? '"JetBrains Mono", monospace'
                : '"Plus Jakarta Sans", sans-serif';
          const fontWeight = subStyle.fontFamily === 'display' ? 800 : 700;
          const fontSize = Math.min(34, Math.max(16, subStyle.fontSize || 20));
          const lineHeight = Math.round(fontSize * 1.32);
          targetCtx.font = `${fontWeight} ${fontSize}px ${fontFamilyCss}`;

          const maxCaptionWidth =
            layout === 'pip_host' && subStyle.placement === 'bottom' ? 760 : 940;
          const lines = wrapLines(targetCtx, scene.narration, maxCaptionWidth).slice(0, 3);
          if (lines.length > 0) {
            const lineWords = lines.map((l) => l.split(' ').filter(Boolean));
            const allWordsCount = lineWords.reduce((sum, lw) => sum + lw.length, 0);

            let activeWordLimit = -1;
            if (subStyle.karaokeEnabled && allWordsCount > 0) {
              if (playbackModeRef.current !== 'idle') {
                const dur = Math.max(1.2, sceneDurationRef.current);
                const progress = Math.min(1, Math.max(0, sceneElapsedRef.current / dur));
                activeWordLimit = Math.min(
                  allWordsCount - 1,
                  Math.floor(progress * allWordsCount)
                );
              } else if (previewKaraokeRef.current) {
                const cycle = (previewKaraokeElapsedRef.current % 4.2) / 4.2;
                activeWordLimit = Math.min(
                  allWordsCount - 1,
                  Math.floor(cycle * allWordsCount)
                );
              } else {
                activeWordLimit = Math.min(
                  allWordsCount - 1,
                  Math.max(0, Math.floor(allWordsCount * 0.28))
                );
              }
            }

            const lineWidths = lines.map((l) => targetCtx.measureText(l).width);
            const maxLineW = Math.max(...lineWidths, 0);
            const padX = 20;
            const padY = 10;
            const boxW = Math.min(maxCaptionWidth + padX * 2, maxLineW + padX * 2);
            const boxH = lines.length * lineHeight + padY * 2;

            let boxX = (W - boxW) / 2;
            if (subStyle.alignment === 'left') {
              boxX = 28;
            } else if (subStyle.alignment === 'right') {
              boxX = W - boxW - 28;
            }

            let boxY = H - boxH - 42;
            if (subStyle.placement === 'top') {
              boxY = 66;
            } else if (subStyle.placement === 'middle') {
              boxY = Math.round((H - boxH) / 2);
            } else {
              boxY = Math.min(H - 34 - boxH - 8, H - 92);
              boxY = Math.max(64, boxY);
            }

            if (subStyle.boxOpacity > 0.01) {
              targetCtx.fillStyle = `rgba(7, 10, 16, ${Math.min(0.95, Math.max(0, subStyle.boxOpacity))})`;
              drawRoundedRect(targetCtx, boxX, boxY, boxW, boxH, 8);
              targetCtx.fill();
            }

            const spaceWidth = targetCtx.measureText(' ').width;
            targetCtx.lineJoin = 'round';
            targetCtx.miterLimit = 2;

            let globalWordIdx = 0;
            lineWords.forEach((wordsInLine, li) => {
              const currentLineW = lineWidths[li] ?? 0;
              let cursorX = boxX + padX;
              if (subStyle.alignment === 'center') {
                cursorX = boxX + (boxW - currentLineW) / 2;
              } else if (subStyle.alignment === 'right') {
                cursorX = boxX + boxW - padX - currentLineW;
              }
              const textY = boxY + padY + fontSize * 0.88 + li * lineHeight;

              wordsInLine.forEach((word, wi) => {
                const wordW = targetCtx.measureText(word).width;
                if (subStyle.outlineWidth > 0) {
                  targetCtx.strokeStyle = subStyle.outlineColor;
                  targetCtx.lineWidth = subStyle.outlineWidth * 2;
                  targetCtx.strokeText(word, cursorX, textY);
                }
                const isHighlighted = subStyle.karaokeEnabled && globalWordIdx <= activeWordLimit;
                targetCtx.fillStyle = isHighlighted ? subStyle.activeWordColor : subStyle.baseColor;
                targetCtx.fillText(word, cursorX, textY);

                cursorX += wordW + (wi < wordsInLine.length - 1 ? spaceWidth : 0);
                globalWordIdx += 1;
              });
            });
          }
        }

        // Live Topic Update Ticker Bar (Bottom 34px)
        targetCtx.fillStyle = '#0f172a';
        targetCtx.fillRect(0, H - 34, W, 34);
        targetCtx.fillStyle = accent;
        targetCtx.fillRect(0, H - 34, 128, 34);
        targetCtx.fillStyle = '#ffffff';
        targetCtx.font = '700 11px "JetBrains Mono", monospace';
        targetCtx.fillText('LIVE UPDATE', 22, H - 13);

        const tickerText =
          scene?.updateTicker ||
          prod.updates[idx % Math.max(1, prod.updates.length)]?.headline ||
          prod.topic;
        targetCtx.fillStyle = '#e2e8f0';
        targetCtx.font = '500 13px "Plus Jakarta Sans", sans-serif';
        targetCtx.fillText(tickerText.slice(0, 115), 146, H - 12);
      };

      const anim = transitionAnimRef.current;
      const prevCanvas = prevFrameCanvasRef.current;

      if (anim.active && prevCanvas && anim.style !== 'cut') {
        if (!incomingCanvasRef.current) {
          const offscreen = document.createElement('canvas');
          offscreen.width = W;
          offscreen.height = H;
          incomingCanvasRef.current = offscreen;
        }
        const incomingCanvas = incomingCanvasRef.current;
        if (incomingCanvas.width !== W || incomingCanvas.height !== H) {
          incomingCanvas.width = W;
          incomingCanvas.height = H;
        }
        const incomingCtx = incomingCanvas.getContext('2d');
        if (incomingCtx) {
          drawSceneToContext(incomingCtx);

          const rawT = Math.min(1, Math.max(0, anim.elapsed / Math.max(0.1, anim.duration)));
          const e =
            rawT < 0.5
              ? 4 * rawT * rawT * rawT
              : 1 - Math.pow(-2 * rawT + 2, 3) / 2;

          ctx.fillStyle = '#070a10';
          ctx.fillRect(0, 0, W, H);

          if (anim.style === 'fade') {
            if (rawT < 0.5) {
              ctx.save();
              ctx.globalAlpha = Math.max(0, 1 - rawT * 2);
              ctx.drawImage(prevCanvas, 0, 0, W, H);
              ctx.restore();
            } else {
              ctx.save();
              ctx.globalAlpha = Math.min(1, (rawT - 0.5) * 2);
              ctx.drawImage(incomingCanvas, 0, 0, W, H);
              ctx.restore();
            }
          } else if (anim.style === 'crossfade') {
            ctx.drawImage(incomingCanvas, 0, 0, W, H);
            ctx.save();
            ctx.globalAlpha = Math.max(0, 1 - e);
            ctx.drawImage(prevCanvas, 0, 0, W, H);
            ctx.restore();
          } else if (anim.style === 'slide_left') {
            const splitX = (1 - e) * W;
            ctx.drawImage(prevCanvas, -e * W, 0, W, H);
            ctx.drawImage(incomingCanvas, splitX, 0, W, H);
            const seamGrad = ctx.createLinearGradient(splitX - 24, 0, splitX, 0);
            seamGrad.addColorStop(0, 'rgba(7, 10, 16, 0)');
            seamGrad.addColorStop(1, 'rgba(7, 10, 16, 0.45)');
            ctx.fillStyle = seamGrad;
            ctx.fillRect(splitX - 24, 0, 24, H);
          } else if (anim.style === 'slide_right') {
            const splitX = e * W;
            ctx.drawImage(prevCanvas, splitX, 0, W, H);
            ctx.drawImage(incomingCanvas, -(1 - e) * W, 0, W, H);
            const seamGrad = ctx.createLinearGradient(splitX, 0, splitX + 24, 0);
            seamGrad.addColorStop(0, 'rgba(7, 10, 16, 0.45)');
            seamGrad.addColorStop(1, 'rgba(7, 10, 16, 0)');
            ctx.fillStyle = seamGrad;
            ctx.fillRect(splitX, 0, 24, H);
          } else if (anim.style === 'wipe_up') {
            const wipeY = (1 - e) * H;
            ctx.drawImage(prevCanvas, 0, 0, W, H);
            ctx.save();
            ctx.beginPath();
            ctx.rect(0, wipeY, W, H - wipeY);
            ctx.clip();
            ctx.drawImage(incomingCanvas, 0, 0, W, H);
            ctx.restore();
            ctx.fillStyle = accent;
            ctx.fillRect(0, wipeY - 1.5, W, 3);
          } else if (anim.style === 'zoom_in') {
            const inScale = 1.08 - 0.08 * e;
            const inW = W * inScale;
            const inH = H * inScale;
            ctx.drawImage(incomingCanvas, (W - inW) / 2, (H - inH) / 2, inW, inH);

            const outScale = 1 + 0.14 * e;
            const outW = W * outScale;
            const outH = H * outScale;
            ctx.save();
            ctx.globalAlpha = Math.max(0, 1 - e);
            ctx.drawImage(prevCanvas, (W - outW) / 2, (H - outH) / 2, outW, outH);
            ctx.restore();
          }

          anim.elapsed += dt;
          if (anim.elapsed >= anim.duration) {
            anim.active = false;
            if (activeTransitionIdxRef.current !== null) {
              activeTransitionIdxRef.current = null;
              setActiveTransitionFromIndex(null);
            }
          }
        } else {
          anim.active = false;
          if (activeTransitionIdxRef.current !== null) {
            activeTransitionIdxRef.current = null;
            setActiveTransitionFromIndex(null);
          }
          drawSceneToContext(ctx);
        }
      } else {
        drawSceneToContext(ctx);
      }

      animId = requestAnimationFrame(renderFrame);
    };

    animId = requestAnimationFrame(renderFrame);
    return () => cancelAnimationFrame(animId);
  }, []);

  function ensureAudioGraph() {
    if (!audioCtxRef.current) {
      const AudioContextCtor = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AudioContextCtor();
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 128;
      const dest = ctx.createMediaStreamDestination();
      analyser.connect(ctx.destination);
      analyser.connect(dest);

      const musicGain = ctx.createGain();
      musicGain.gain.value = 0;
      musicGain.connect(ctx.destination);
      musicGain.connect(dest);

      audioCtxRef.current = ctx;
      analyserRef.current = analyser;
      audioDestRef.current = dest;
      musicGainRef.current = musicGain;
    }
    if (audioCtxRef.current.state === 'suspended') {
      audioCtxRef.current.resume();
    }
    return {
      ctx: audioCtxRef.current,
      analyser: analyserRef.current!,
      dest: audioDestRef.current!,
      musicGain: musicGainRef.current!,
    };
  }

  function stopMusicTrack() {
    if (musicSourceNodeRef.current) {
      try {
        musicSourceNodeRef.current.stop();
        musicSourceNodeRef.current.disconnect();
      } catch {
        // ignore
      }
      musicSourceNodeRef.current = null;
    }
    if (musicGainRef.current && audioCtxRef.current && audioCtxRef.current.state !== 'closed') {
      try {
        musicGainRef.current.gain.setTargetAtTime(0, audioCtxRef.current.currentTime, 0.04);
      } catch {
        musicGainRef.current.gain.value = 0;
      }
    }
  }

  function startMusicTrack(trackId: BackgroundMusicTrackId) {
    stopMusicTrack();
    if (trackId === 'none') return;
    const { ctx, musicGain } = ensureAudioGraph();
    const buffer = synthesizeMusicTrackBuffer(ctx, trackId);
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    src.connect(musicGain);
    const initialGain = Math.max(0, Math.min(1, musicSettingsRef.current.volume));
    musicGain.gain.setValueAtTime(0.001, ctx.currentTime);
    musicGain.gain.setTargetAtTime(initialGain, ctx.currentTime, 0.14);
    src.start(0);
    musicSourceNodeRef.current = src;
  }

  const handleUpdateMusicSettings = (patch: Partial<BackgroundMusicSettings>) => {
    const next: BackgroundMusicSettings = { ...activeMusic, ...patch };
    setLocalMusicSettings(next);
    onUpdateBackgroundMusic?.(next);
    if (patch.trackId === 'none') {
      stopMusicTrack();
      setPreviewingTrackId(null);
      setSimulatingSpeechDuck(false);
    } else if (patch.trackId && previewingTrackId && patch.trackId !== previewingTrackId) {
      startMusicTrack(patch.trackId);
      setPreviewingTrackId(patch.trackId);
    }
  };

  const handleTogglePreviewMusicTrack = (trackId: Exclude<BackgroundMusicTrackId, 'none'>) => {
    if (isPlaying) return;
    if (previewingTrackId === trackId) {
      stopMusicTrack();
      setPreviewingTrackId(null);
      setSimulatingSpeechDuck(false);
      return;
    }
    const next: BackgroundMusicSettings = { ...activeMusic, trackId };
    setLocalMusicSettings(next);
    onUpdateBackgroundMusic?.(next);
    musicSettingsRef.current = next;
    startMusicTrack(trackId);
    setPreviewingTrackId(trackId);
  };

  const handleToggleSimulateDuck = () => {
    if (activeMusic.trackId === 'none' || isPlaying) return;
    if (!previewingTrackId) {
      startMusicTrack(activeMusic.trackId);
      setPreviewingTrackId(activeMusic.trackId);
      setSimulatingSpeechDuck(true);
    } else {
      setSimulatingSpeechDuck((v) => !v);
    }
  };

  async function ensureSceneVoice(index: number, forceRegenerate = false): Promise<string> {
    const scenes = productionRef.current.scenes;
    const clampedIndex = scenes.length > 0 ? Math.min(Math.max(0, index), scenes.length - 1) : 0;
    const scene = scenes[clampedIndex];
    if (!scene) {
      throw new Error('No storyboard scene is available yet. Generate a storyboard first.');
    }
    if (!scene.narration?.trim()) {
      throw new Error('Add narration text for this scene before generating voice.');
    }
    if (!forceRegenerate && scene.audioBase64) return scene.audioBase64;

    setGeneratingVoiceFor(clampedIndex);
    try {
      const headers = await getAuthorizedHeaders(strictSecurity);
      const res = await fetch('/api/tts/speak', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          text: scene.narration,
          voiceName: productionRef.current.voiceName,
          style: productionRef.current.voiceStyle,
        }),
      });
      const data = (await res.json()) as { audioBase64?: string; error?: string };
      if (!res.ok || !data.audioBase64) {
        throw new Error(data.error || 'Voiceover generation failed.');
      }
      onUpdateScene(clampedIndex, {
        audioBase64: data.audioBase64,
        audioDurationSec: undefined,
      });
      return data.audioBase64;
    } finally {
      setGeneratingVoiceFor(null);
    }
  }

  const handleGenerateVoiceClick = async (targetIdx?: number) => {
    setErrorMessage('');
    const scenes = productionRef.current.scenes;
    const idx = typeof targetIdx === 'number' ? targetIdx : safeSceneIndex;
    const clampedIndex = scenes.length > 0 ? Math.min(Math.max(0, idx), scenes.length - 1) : 0;
    const hasExistingVoice = Boolean(scenes[clampedIndex]?.audioBase64);
    try {
      await ensureSceneVoice(clampedIndex, hasExistingVoice);
    } catch (err) {
      setErrorMessage(formatErrorMessage(err, 'Voice generation failed.'));
    }
  };

  async function sleepWithAbort(ms: number, signal: { aborted: boolean }) {
    const clamped = Math.max(0, Math.round(ms));
    if (clamped === 0 || signal.aborted) return;
    const start = performance.now();
    while (!signal.aborted && performance.now() - start < clamped) {
      await new Promise((r) => setTimeout(r, Math.min(60, clamped - (performance.now() - start))));
    }
  }

  async function playSceneAudioAndWait(
    index: number,
    signal: { aborted: boolean },
    startOffsetSec = 0
  ) {
    const base64 = await ensureSceneVoice(index);
    if (signal.aborted) return;

    const { ctx, analyser } = ensureAudioGraph();
    if (ctx.state === 'suspended') {
      await ctx.resume().catch(() => {});
    }
    const arrayBuf = base64ToArrayBuffer(base64);
    const decoded = await ctx.decodeAudioData(arrayBuf.slice(0));
    onUpdateScene(index, { audioDurationSec: decoded.duration });

    const safeOffset = Math.min(Math.max(0, startOffsetSec), Math.max(0, decoded.duration - 0.1));
    sceneElapsedRef.current = safeOffset;
    sceneDurationRef.current = decoded.duration;
    stageRef.current?.setCameraTimelineProgress(
      decoded.duration > 0 ? safeOffset / decoded.duration : 0,
      startOffsetSec > 0
    );

    // Ensure B-roll video plays smoothly
    if (brollVideoRef.current && brollVideoRef.current.paused) {
      brollVideoRef.current.play().catch(() => {});
    }

    await new Promise<void>((resolve) => {
      if (signal.aborted) {
        resolve();
        return;
      }
      const src = ctx.createBufferSource();
      src.buffer = decoded;
      src.connect(analyser);
      currentSourceNodeRef.current = src;

      const checkStop = window.setInterval(() => {
        if (signal.aborted) {
          clearInterval(checkStop);
          audioClockRef.current.active = false;
          try {
            src.stop();
          } catch {
            // ignore
          }
          resolve();
        }
      }, 60);

      src.onended = () => {
        clearInterval(checkStop);
        audioClockRef.current.active = false;
        if (currentSourceNodeRef.current === src) {
          currentSourceNodeRef.current = null;
        }
        resolve();
      };
      audioClockRef.current = {
        active: true,
        startCtxTime: ctx.currentTime,
        startOffset: safeOffset,
        ctx,
      };
      src.start(0, safeOffset);
    });
  }

  const syncSceneStageImmediate = (
    targetIdx: number,
    triggerGlide: boolean,
    glideDurationSec = 0.75
  ) => {
    const nextScene = productionRef.current.scenes[targetIdx];
    activeIdxRef.current = targetIdx;
    sceneElapsedRef.current = 0;
    audioClockRef.current.active = false;

    if (nextScene) {
      lastSyncedSceneIdRef.current = nextScene.id;
      const estimatedDur =
        nextScene.audioDurationSec ??
        Math.max(2.5, (nextScene.narration.trim().split(/\s+/).filter(Boolean).length || 8) / 2.45);
      sceneDurationRef.current = estimatedDur;

      if (stageRef.current) {
        stageRef.current.updateState({
          mood: nextScene.characterMood,
          cameraPreset: nextScene.cameraPreset,
          cameraMotion: resolveSceneCameraMotion(nextScene),
        });
        if (triggerGlide) {
          stageRef.current.triggerCameraGlide(glideDurationSec);
        }
        stageRef.current.setCameraTimelineProgress(0, !triggerGlide);
      }
    }
  };

  const snapshotAndStartTransition = (fromIdx: number) => {
    const canvas = compositorCanvasRef.current;
    if (!canvas) return;
    const fromScene = productionRef.current.scenes[fromIdx];
    const style: SceneTransitionStyle = fromScene?.transitionStyle ?? 'crossfade';
    if (style === 'cut') {
      transitionAnimRef.current.active = false;
      activeTransitionIdxRef.current = null;
      setActiveTransitionFromIndex(null);
      return;
    }

    if (!prevFrameCanvasRef.current) {
      const offscreen = document.createElement('canvas');
      offscreen.width = canvas.width;
      offscreen.height = canvas.height;
      prevFrameCanvasRef.current = offscreen;
    }
    const prevCanvas = prevFrameCanvasRef.current;
    if (prevCanvas.width !== canvas.width || prevCanvas.height !== canvas.height) {
      prevCanvas.width = canvas.width;
      prevCanvas.height = canvas.height;
    }
    const prevCtx = prevCanvas.getContext('2d');
    if (!prevCtx) return;

    prevCtx.clearRect(0, 0, prevCanvas.width, prevCanvas.height);
    prevCtx.drawImage(canvas, 0, 0);

    const duration = Math.min(1.5, Math.max(0.2, fromScene?.transitionDurationSec ?? 0.55));
    transitionAnimRef.current = {
      active: true,
      style,
      elapsed: 0,
      duration,
    };
    activeTransitionIdxRef.current = fromIdx;
    setActiveTransitionFromIndex(fromIdx);
  };

  const handleApplyTransitionToAll = (
    style: SceneTransitionStyle,
    durationSec: number,
    delaySec: number
  ) => {
    productionRef.current.scenes.forEach((_, idx) => {
      onUpdateScene(idx, {
        transitionStyle: style,
        transitionDurationSec: durationSec,
        transitionDelaySec: delaySec,
      });
    });
  };

  const handlePreviewTransition = (fromIdx: number) => {
    if (isPlaying) return;
    const total = productionRef.current.scenes.length;
    const toIdx = Math.min(total - 1, fromIdx + 1);
    if (toIdx <= fromIdx) return;

    previewTokenRef.current += 1;
    const token = previewTokenRef.current;
    if (previewTimerRef.current !== null) {
      window.clearTimeout(previewTimerRef.current);
      previewTimerRef.current = null;
    }
    if (previewClearTimerRef.current !== null) {
      window.clearTimeout(previewClearTimerRef.current);
      previewClearTimerRef.current = null;
    }

    transitionAnimRef.current.active = false;
    setPreviewCameraSweep(false);
    syncSceneStageImmediate(fromIdx, false);
    stageRef.current?.setCameraTimelineProgress(1, true);
    onSelectScene(fromIdx);

    previewTimerRef.current = window.setTimeout(() => {
      previewTimerRef.current = null;
      if (!mountedRef.current || previewTokenRef.current !== token) return;

      const fromScene = productionRef.current.scenes[fromIdx];
      const style: SceneTransitionStyle = fromScene?.transitionStyle ?? 'crossfade';
      const duration = Math.min(1.5, Math.max(0.2, fromScene?.transitionDurationSec ?? 0.55));

      snapshotAndStartTransition(fromIdx);
      syncSceneStageImmediate(toIdx, true, Math.max(0.6, duration));
      onSelectScene(toIdx);

      const effectLabel =
        TRANSITION_EFFECTS.find((e) => e.id === style)?.label ?? 'Dissolve';

      setStatusMessage(
        `Previewing ${effectLabel} + Camera Glide (${String(fromIdx + 1).padStart(2, '0')} → ${String(toIdx + 1).padStart(2, '0')})...`
      );
      previewClearTimerRef.current = window.setTimeout(() => {
        previewClearTimerRef.current = null;
        if (!mountedRef.current || previewTokenRef.current !== token) return;
        setStatusMessage('');
      }, Math.round(duration * 1000) + 280);
    }, 85);
  };

  const stopPlayback = () => {
    playbackAbortRef.current.aborted = true;
    audioClockRef.current.active = false;
    transitionAnimRef.current.active = false;
    activeTransitionIdxRef.current = null;
    setActiveTransitionFromIndex(null);
    sceneElapsedRef.current = 0;
    previewTokenRef.current += 1;
    if (previewTimerRef.current !== null) {
      window.clearTimeout(previewTimerRef.current);
      previewTimerRef.current = null;
    }
    if (previewClearTimerRef.current !== null) {
      window.clearTimeout(previewClearTimerRef.current);
      previewClearTimerRef.current = null;
    }
    try {
      currentSourceNodeRef.current?.stop();
    } catch {
      // ignore
    }
    currentSourceNodeRef.current = null;
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      try {
        mediaRecorderRef.current.stop();
      } catch {
        // ignore
      }
    }
    stopMusicTrack();
    setPreviewingTrackId(null);
    setSimulatingSpeechDuck(false);
    setPreviewCameraSweep(false);
    setPreviewCameraProgress(0);
    setIsPlaying(false);
    setPlaybackMode('idle');
    setStatusMessage('');
  };

  const handlePlaySingleScene = async (startOffsetSec = 0) => {
    if (isPlaying) {
      stopPlayback();
      return;
    }
    setErrorMessage('');
    setPreviewingTrackId(null);
    setSimulatingSpeechDuck(false);
    setPreviewCameraSweep(false);
    setPreviewKaraokeActive(false);
    const signal = { aborted: false };
    playbackAbortRef.current = signal;
    setIsPlaying(true);
    setPlaybackMode('scene');
    syncSceneStageImmediate(safeSceneIndex, false);
    setStatusMessage(`Playing Scene ${safeSceneIndex + 1} with Gemini 3.8 voiceover...`);
    if (musicSettingsRef.current.trackId !== 'none') {
      startMusicTrack(musicSettingsRef.current.trackId);
    }
    try {
      await playSceneAudioAndWait(safeSceneIndex, signal, startOffsetSec);
    } catch (err) {
      if (playbackAbortRef.current === signal) {
        setErrorMessage(formatErrorMessage(err, 'Playback failed.'));
      }
    } finally {
      if (playbackAbortRef.current === signal) {
        audioClockRef.current.active = false;
        stopMusicTrack();
        setIsPlaying(false);
        setPlaybackMode('idle');
        setStatusMessage('');
      }
    }
  };

  const handlePlayFromOffset = async (sceneIndex: number, offsetSec: number) => {
    if (isPlaying) {
      stopPlayback();
      return;
    }
    if (sceneIndex !== safeSceneIndex) {
      onSelectScene(sceneIndex);
    }
    setErrorMessage('');
    setPreviewingTrackId(null);
    setSimulatingSpeechDuck(false);
    setPreviewCameraSweep(false);
    setPreviewKaraokeActive(false);
    const signal = { aborted: false };
    playbackAbortRef.current = signal;
    setIsPlaying(true);
    setPlaybackMode('scene');
    syncSceneStageImmediate(sceneIndex, false);
    setStatusMessage(`Auditioning Scene ${sceneIndex + 1} from ${offsetSec.toFixed(1)}s...`);
    if (musicSettingsRef.current.trackId !== 'none') {
      startMusicTrack(musicSettingsRef.current.trackId);
    }
    try {
      await playSceneAudioAndWait(sceneIndex, signal, offsetSec);
    } catch (err) {
      if (playbackAbortRef.current === signal) {
        setErrorMessage(formatErrorMessage(err, 'Playback failed.'));
      }
    } finally {
      if (playbackAbortRef.current === signal) {
        audioClockRef.current.active = false;
        stopMusicTrack();
        setIsPlaying(false);
        setPlaybackMode('idle');
        setStatusMessage('');
      }
    }
  };

  const handlePlayAllScenes = async () => {
    if (isPlaying) {
      stopPlayback();
      return;
    }
    setErrorMessage('');
    setPreviewingTrackId(null);
    setSimulatingSpeechDuck(false);
    setPreviewCameraSweep(false);
    setPreviewKaraokeActive(false);
    const signal = { aborted: false };
    playbackAbortRef.current = signal;
    setIsPlaying(true);
    setPlaybackMode('full');
    if (musicSettingsRef.current.trackId !== 'none') {
      startMusicTrack(musicSettingsRef.current.trackId);
    }

    try {
      for (let i = 0; i < production.scenes.length; i++) {
        if (signal.aborted) break;
        if (i > 0) {
          // Ensure incoming scene voice is ready BEFORE capturing the outgoing transition frame
          setStatusMessage(`Preparing Scene ${i + 1} of ${production.scenes.length}...`);
          await ensureSceneVoice(i);
          if (signal.aborted) break;

          const prevScene = productionRef.current.scenes[i - 1];
          const glideDur = Math.max(0.55, prevScene?.transitionDurationSec ?? 0.65);
          snapshotAndStartTransition(i - 1);
          syncSceneStageImmediate(i, true, glideDur);
          onSelectScene(i);
          await sleepWithAbort(45, signal);
        } else {
          syncSceneStageImmediate(0, false);
          onSelectScene(0);
          await sleepWithAbort(45, signal);
        }
        if (signal.aborted) break;
        setStatusMessage(`Playing Scene ${i + 1} of ${production.scenes.length}...`);
        await playSceneAudioAndWait(i, signal);
        if (!signal.aborted && i < production.scenes.length - 1) {
          const transitionMs = Math.round(
            (productionRef.current.scenes[i]?.transitionDelaySec ?? 0.35) * 1000
          );
          if (transitionMs > 0) {
            setStatusMessage(`Holding before Scene ${i + 2}...`);
            await sleepWithAbort(transitionMs, signal);
          }
        }
      }
    } catch (err) {
      if (playbackAbortRef.current === signal) {
        setErrorMessage(formatErrorMessage(err, 'Full playback error.'));
      }
    } finally {
      if (playbackAbortRef.current === signal) {
        audioClockRef.current.active = false;
        stopMusicTrack();
        setIsPlaying(false);
        setPlaybackMode('idle');
        setStatusMessage('');
      }
    }
  };

  const handleExportVideo = async () => {
    if (isPlaying) {
      stopPlayback();
      return;
    }
    const canvas = compositorCanvasRef.current;
    if (!canvas) return;
    if (typeof canvas.captureStream !== 'function' || typeof MediaRecorder === 'undefined') {
      setErrorMessage('Your browser does not support in-browser video recording (MediaRecorder). Try Chrome or Edge.');
      return;
    }
    if (production.scenes.length === 0) {
      setErrorMessage('Generate a storyboard with at least one scene before exporting.');
      return;
    }

    setErrorMessage('');
    setPreviewingTrackId(null);
    setSimulatingSpeechDuck(false);
    setPreviewCameraSweep(false);
    setPreviewKaraokeActive(false);
    const signal = { aborted: false };
    playbackAbortRef.current = signal;
    setIsPlaying(true);
    setPlaybackMode('exporting');

    try {
      // Step 1: Pre-generate all scene Gemini TTS voices before recording starts (paced to avoid RPM bursts)
      for (let i = 0; i < production.scenes.length; i++) {
        if (signal.aborted) return;
        const hadAudio = Boolean(productionRef.current.scenes[i]?.audioBase64);
        setStatusMessage(`Generating voiceover audio (${i + 1}/${production.scenes.length})...`);
        await ensureSceneVoice(i);
        if (!hadAudio && i < production.scenes.length - 1) {
          await sleepWithAbort(450, signal);
        }
      }
      if (signal.aborted) return;

      const { ctx, dest } = ensureAudioGraph();
      if (ctx.state === 'suspended') {
        await ctx.resume().catch(() => {});
      }
      if (musicSettingsRef.current.trackId !== 'none') {
        startMusicTrack(musicSettingsRef.current.trackId);
      }
      const canvasStream = canvas.captureStream(30);
      const combinedStream = new MediaStream([
        ...canvasStream.getVideoTracks(),
        ...dest.stream.getAudioTracks(),
      ]);

      try {
        const candidateMimeTypes = [
          'video/webm;codecs=vp9,opus',
          'video/webm;codecs=vp8,opus',
          'video/webm',
          'video/mp4',
        ];
        const supportedMimeType =
          candidateMimeTypes.find((m) => MediaRecorder.isTypeSupported(m)) ?? '';
        const recorderOptions: MediaRecorderOptions = supportedMimeType
          ? { mimeType: supportedMimeType, videoBitsPerSecond: 4_500_000 }
          : { videoBitsPerSecond: 4_500_000 };

        const recorder = new MediaRecorder(combinedStream, recorderOptions);
        const finalMimeType = recorder.mimeType || supportedMimeType || 'video/webm';
        mediaRecorderRef.current = recorder;

        const chunks: BlobPart[] = [];
        recorder.ondataavailable = (e) => {
          if (e.data && e.data.size > 0) chunks.push(e.data);
        };

        const startTime = performance.now();
        const stoppedPromise = new Promise<Blob>((resolve, reject) => {
          recorder.onstop = () => {
            resolve(new Blob(chunks, { type: finalMimeType }));
          };
          recorder.onerror = (ev) => {
            const err = (ev as unknown as { error?: Error }).error;
            reject(err || new Error('Video encoder failed during recording.'));
          };
        });

        recorder.start(250);

        for (let i = 0; i < production.scenes.length; i++) {
          if (signal.aborted) break;
          if (i > 0) {
            const prevScene = productionRef.current.scenes[i - 1];
            const glideDur = Math.max(0.55, prevScene?.transitionDurationSec ?? 0.65);
            snapshotAndStartTransition(i - 1);
            syncSceneStageImmediate(i, true, glideDur);
          } else {
            syncSceneStageImmediate(0, false);
          }
          onSelectScene(i);
          setStatusMessage(`Recording Scene ${i + 1} of ${production.scenes.length}...`);
          await sleepWithAbort(60, signal);
          if (signal.aborted) break;
          await playSceneAudioAndWait(i, signal);
          if (!signal.aborted && i < production.scenes.length - 1) {
            const transitionMs = Math.round(
              (productionRef.current.scenes[i]?.transitionDelaySec ?? 0.35) * 1000
            );
            if (transitionMs > 0) {
              await sleepWithAbort(transitionMs, signal);
            }
          }
        }

        if (recorder.state !== 'inactive') {
          recorder.stop();
        }
        const videoBlob = await stoppedPromise;

        if (!signal.aborted && videoBlob.size > 0) {
          const durationSec = Math.max(1, Math.round((performance.now() - startTime) / 1000));
          const blobUrl = URL.createObjectURL(videoBlob);
          onExportComplete({
            id: `reel-${Date.now()}`,
            title: production.videoTitle,
            channelName: production.channelName,
            skillName: production.skillName,
            durationSec,
            fileSizeBytes: videoBlob.size,
            mimeType: finalMimeType,
            blobUrl,
            createdAt: new Date().toISOString(),
          });
          setStatusMessage('Video rendered and saved to Exported Reels.');
        }
      } finally {
        if (playbackAbortRef.current === signal) {
          stopMusicTrack();
        }
        mediaRecorderRef.current = null;
        // Stop ONLY temporary canvas capture video tracks; preserve singleton dest.stream audio tracks for repeat exports
        canvasStream.getTracks().forEach((t) => t.stop());
      }
    } catch (err) {
      if (playbackAbortRef.current === signal) {
        setErrorMessage(formatErrorMessage(err, 'Video export failed.'));
      }
    } finally {
      if (playbackAbortRef.current === signal) {
        audioClockRef.current.active = false;
        stopMusicTrack();
        setIsPlaying(false);
        setPlaybackMode('idle');
      }
    }
  };

  const handleSearchSceneClips = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!clipQueryInput.trim() || searchingClips) return;
    setErrorMessage('');
    setSearchingClips(true);
    try {
      failedClipIdsRef.current.clear();
      await onSearchClipsForScene(safeSceneIndex, clipQueryInput.trim());
    } catch (err) {
      setErrorMessage(formatErrorMessage(err, 'Failed to search video clips.'));
    } finally {
      setSearchingClips(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Hidden offscreen Three.js 3D render host + hidden CORS-safe B-roll video element */}
      <div
        ref={threeHostRef}
        aria-hidden="true"
        className="fixed -left-[9999px] top-0 w-[960px] h-[540px] pointer-events-none opacity-0"
      />
      <video ref={brollVideoRef} className="hidden" playsInline muted loop crossOrigin="anonymous" />

      {/* Main 16:9 Broadcast Compositor Stage */}
      <div className="relative rounded-xl overflow-hidden border vs-border bg-[#070a10] shadow-xs">
        <canvas
          ref={compositorCanvasRef}
          width={1280}
          height={720}
          className="w-full aspect-video block bg-[#070a10]"
        />

        {statusMessage && (
          <div className="absolute top-14 left-6 bg-slate-950/90 border border-slate-700 px-3 py-1.5 rounded-md text-xs text-slate-200 flex items-center gap-2">
            <Loader2 className="w-3.5 h-3.5 animate-spin text-amber-400" />
            <span>{statusMessage}</span>
          </div>
        )}
      </div>

      {errorMessage && (
        <div className="rounded-lg border vs-alert-error px-4 py-2.5 text-sm">
          {errorMessage}
        </div>
      )}

      {/* Unified Bottom Stage Control Dock (Zero Viewport Occlusion) */}
      <div className="rounded-xl border vs-surface p-4 space-y-4 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Transport & Export Controls */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => handlePlaySingleScene()}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border vs-elevated text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {isPlaying && playbackMode === 'scene' ? (
                <>
                  <Pause className="w-4 h-4" /> Stop Scene
                </>
              ) : (
                <>
                  <Play className="w-4 h-4" /> Play Scene
                </>
              )}
            </button>

            <button
              type="button"
              onClick={handlePlayAllScenes}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border vs-elevated text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {isPlaying && playbackMode === 'full' ? (
                <>
                  <Pause className="w-4 h-4" /> Stop Video
                </>
              ) : (
                <>
                  <Film className="w-4 h-4" /> Play Full Video
                </>
              )}
            </button>

            <button
              type="button"
              onClick={handleExportVideo}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-red-600 hover:bg-red-500 text-sm font-semibold text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {playbackMode === 'exporting' ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" /> Stop Recording
                </>
              ) : (
                <>
                  <Download className="w-4 h-4" /> Render & Export Video (.webm)
                </>
              )}
            </button>
          </div>

          {/* 3D Presenter Archetype & Camera Presets */}
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-1 vs-inset p-1 rounded-lg border vs-border">
              {(['alex', 'nova', 'orion', 'vega'] as CharacterArchetype[]).map((arch) => (
                <button
                  key={arch}
                  type="button"
                  onClick={() => onChangeCharacter(arch)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md capitalize transition-colors whitespace-nowrap cursor-pointer ${
                    production.characterArchetype === arch
                      ? 'vs-elevated vs-text'
                      : 'vs-text-muted hover:vs-text'
                  }`}
                >
                  {arch}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1 vs-inset p-1 rounded-lg border vs-border">
              <Camera className="w-3.5 h-3.5 vs-text-muted ml-1.5 mr-1" />
              {(['medium', 'closeup', 'wide', 'over_shoulder'] as CameraPreset[]).map((cam) => (
                <button
                  key={cam}
                  type="button"
                  onClick={() => {
                    const nextMotion: CameraKeyframeConfig = {
                      ...activeCameraMotion,
                      startPreset: cam,
                      endPreset:
                        activeCameraMotion.motionStyle === 'hold'
                          ? cam
                          : activeCameraMotion.endPreset,
                    };
                    onUpdateScene(safeSceneIndex, {
                      cameraPreset: cam,
                      cameraMotion: nextMotion,
                    });
                    if (playbackModeRef.current === 'idle') {
                      stageRef.current?.setCameraTimelineProgress(0);
                    }
                  }}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    activeCameraMotion.startPreset === cam
                      ? 'vs-elevated vs-text'
                      : 'vs-text-muted hover:vs-text'
                  }`}
                >
                  {cam === 'over_shoulder' ? 'Angle' : cam.charAt(0).toUpperCase() + cam.slice(1)}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Scene Strip & Layout Switcher */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 pt-3 border-t vs-border">
          {/* Scene Timeline Selector */}
          <div className="lg:col-span-7 flex flex-wrap gap-2">
            {production.scenes.map((sc, idx) => (
              <button
                key={sc.id}
                type="button"
                onClick={() => onSelectScene(idx)}
                className={`text-left px-3 py-2 rounded-lg border transition-colors cursor-pointer min-w-[130px] flex-1 ${
                  idx === safeSceneIndex
                    ? 'border-red-500/70 vs-surface-selected vs-text'
                    : 'vs-inset vs-border vs-text-muted hover:vs-text hover:vs-border-strong'
                }`}
              >
                <div className="flex items-center justify-between text-[11px] font-mono vs-text-muted">
                  <span>{String(idx + 1).padStart(2, '0')}</span>
                  <span>{sc.audioBase64 ? 'Voice Ready' : 'Draft'}</span>
                </div>
                <div className="text-xs font-semibold truncate mt-0.5 vs-text">{sc.title}</div>
              </button>
            ))}
          </div>

          {/* Active Scene Layout & Mood */}
          <div className="lg:col-span-5 flex flex-wrap items-center justify-end gap-2">
            <div className="flex items-center gap-1 vs-inset p-1 rounded-lg border vs-border">
              {(
                [
                  ['split_screen', 'Split'],
                  ['pip_host', 'PiP Host'],
                  ['broll_cutaway', 'Full Clip'],
                  ['stage_focus', '3D Stage'],
                ] as Array<[SceneLayoutMode, string]>
              ).map(([mode, label]) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => onUpdateScene(safeSceneIndex, { layoutMode: mode })}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    activeScene?.layoutMode === mode
                      ? 'bg-red-600 text-white'
                      : 'vs-text-muted hover:vs-text'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => handleGenerateVoiceClick()}
              disabled={!activeScene || generatingVoiceFor === safeSceneIndex}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border vs-elevated disabled:opacity-50 text-xs font-medium cursor-pointer whitespace-nowrap"
            >
              {generatingVoiceFor === safeSceneIndex ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Volume2 className="w-3.5 h-3.5" />
              )}
              {activeScene?.audioBase64 ? 'Regenerate Voice' : 'Generate Voice'}
            </button>
          </div>
        </div>

        {/* Interactive Speech Pacing & Scene Transition Waveform Timeline */}
        <AudioWaveformTimeline
          scenes={production.scenes}
          activeSceneIndex={safeSceneIndex}
          activeTransitionFromIndex={activeTransitionFromIndex}
          accentColor={accentColor}
          appTheme={appTheme}
          isPlaying={isPlaying}
          isGeneratingVoice={generatingVoiceFor === safeSceneIndex}
          liveElapsedRef={sceneElapsedRef}
          onSelectScene={onSelectScene}
          onUpdateScene={onUpdateScene}
          onApplyTransitionToAll={handleApplyTransitionToAll}
          onPreviewTransition={handlePreviewTransition}
          onGenerateVoice={(idx) => handleGenerateVoiceClick(idx)}
          onPlayFromOffset={handlePlayFromOffset}
          onStopPlayback={stopPlayback}
          onScrubPosition={(sec, durationSec) => {
            if (playbackModeRef.current === 'idle') {
              setPreviewCameraSweep(false);
              sceneElapsedRef.current = sec;
              sceneDurationRef.current = durationSec;
              const p = durationSec > 0 ? Math.min(1, Math.max(0, sec / durationSec)) : 0;
              stageRef.current?.setCameraTimelineProgress(p, true);
            }
          }}
        />

        {/* Multi-Costume Switcher Strip & Customize Button */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t vs-border">
          <div className="flex items-center gap-2 overflow-x-auto pb-0.5 flex-1">
            <span className="text-xs font-medium vs-text-muted whitespace-nowrap shrink-0 flex items-center gap-1.5">
              <Shirt className="w-3.5 h-3.5 vs-accent-red" /> Costume:
            </span>
            {[...customCostumes, ...BUILTIN_COSTUMES].map((costume) => {
              const isSelected = (activeCostume?.id ?? '') === costume.id;
              const thumb = costume.photoRefId ? costumePhotoMap[costume.photoRefId] : null;
              return (
                <button
                  key={costume.id}
                  type="button"
                  onClick={() => onSelectCostume(costume)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    isSelected
                      ? 'border-red-500 vs-surface-selected vs-text'
                      : 'vs-inset vs-border vs-text-secondary hover:vs-border-strong'
                  }`}
                >
                  {thumb ? (
                    <img
                      src={thumb}
                      alt={costume.name}
                      className="w-4 h-4 rounded-sm object-cover"
                    />
                  ) : (
                    <span
                      className="w-3 h-3 rounded-sm border vs-border-strong shrink-0"
                      style={{
                        background: `linear-gradient(135deg, ${costume.suitColor}, ${costume.accentColor})`,
                      }}
                    />
                  )}
                  <span>{costume.name}</span>
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                setCameraDrawerOpen((open) => {
                  const next = !open;
                  if (next) {
                    setMusicDrawerOpen(false);
                    setSubtitleDrawerOpen(false);
                    setWardrobeOpen(false);
                  } else {
                    setPreviewCameraSweep(false);
                    setPreviewCameraProgress(0);
                  }
                  return next;
                });
              }}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg border text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-red-500 ${
                cameraDrawerOpen
                  ? 'border-red-500 bg-red-600 text-white'
                  : 'vs-elevated'
              }`}
            >
              <Camera className="w-3.5 h-3.5" />
              {cameraDrawerOpen
                ? 'Close Camera Motion'
                : `Camera · ${getPresetShortLabel(activeCameraMotion.startPreset)}→${getPresetShortLabel(activeCameraMotion.endPreset)} (${getMotionShortLabel(activeCameraMotion.motionStyle)})`}
            </button>

            <button
              type="button"
              onClick={() => {
                setMusicDrawerOpen((open) => {
                  const next = !open;
                  if (next) {
                    setCameraDrawerOpen(false);
                    setPreviewCameraSweep(false);
                    setSubtitleDrawerOpen(false);
                    setWardrobeOpen(false);
                  }
                  return next;
                });
              }}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg border text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-red-500 ${
                musicDrawerOpen
                  ? 'border-red-500 bg-red-600 text-white'
                  : 'vs-elevated'
              }`}
            >
              <Music className="w-3.5 h-3.5" />
              {musicDrawerOpen
                ? 'Close Music Mixer'
                : activeMusicMeta
                  ? `Music · ${activeMusicMeta.title}`
                  : 'Background Music'}
            </button>

            <button
              type="button"
              onClick={() => {
                setSubtitleDrawerOpen((open) => {
                  const next = !open;
                  if (next) {
                    setCameraDrawerOpen(false);
                    setPreviewCameraSweep(false);
                    setWardrobeOpen(false);
                    setMusicDrawerOpen(false);
                  }
                  return next;
                });
              }}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg border text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-red-500 ${
                subtitleDrawerOpen
                  ? 'border-red-500 bg-red-600 text-white'
                  : 'vs-elevated'
              }`}
            >
              <Type className="w-3.5 h-3.5" />
              {subtitleDrawerOpen ? 'Close Subtitle Studio' : 'Subtitle Style'}
            </button>

            <button
              type="button"
              onClick={() => {
                setWardrobeOpen((open) => {
                  const next = !open;
                  if (next) {
                    setCameraDrawerOpen(false);
                    setPreviewCameraSweep(false);
                    setSubtitleDrawerOpen(false);
                    setMusicDrawerOpen(false);
                  }
                  return next;
                });
              }}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg border text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-red-500 ${
                wardrobeOpen
                  ? 'border-red-500 bg-red-600 text-white'
                  : 'vs-elevated'
              }`}
            >
              <Shirt className="w-3.5 h-3.5" />
              {wardrobeOpen ? 'Close Costume Studio' : 'Customize / Photo Costume'}
            </button>
          </div>
        </div>
      </div>

      {/* Expandable 3D Camera Pan & Zoom Keyframes Drawer (Zero Viewport Occlusion) */}
      {cameraDrawerOpen && activeScene && (
        <CameraMotionDrawer
          sceneNumber={safeSceneIndex + 1}
          sceneTitle={activeScene.title}
          sceneCount={production.scenes.length}
          motion={activeCameraMotion}
          isPreviewingSweep={previewCameraSweep}
          previewSweepProgress={previewCameraProgress}
          isPlaybackActive={isPlaying}
          onChangeMotion={(patch) => {
            const nextMotion: CameraKeyframeConfig = {
              ...activeCameraMotion,
              ...patch,
            };
            onUpdateScene(safeSceneIndex, {
              cameraPreset: nextMotion.startPreset,
              cameraMotion: nextMotion,
            });
          }}
          onReplaceMotion={(nextMotion) => {
            onUpdateScene(safeSceneIndex, {
              cameraPreset: nextMotion.startPreset,
              cameraMotion: nextMotion,
            });
          }}
          onApplyToAllScenes={() => {
            if (onApplyCameraMotionToAll) {
              onApplyCameraMotionToAll(activeCameraMotion);
            } else {
              production.scenes.forEach((_, idx) => {
                onUpdateScene(idx, {
                  cameraPreset: activeCameraMotion.startPreset,
                  cameraMotion: { ...activeCameraMotion },
                });
              });
            }
          }}
          onTogglePreviewSweep={() => {
            if (isPlaying) return;
            setPreviewCameraSweep((prev) => {
              const next = !prev;
              previewCameraElapsedRef.current = 0;
              setPreviewCameraProgress(0);
              if (!next) {
                stageRef.current?.setCameraTimelineProgress(0);
              }
              return next;
            });
          }}
          onClose={() => {
            setCameraDrawerOpen(false);
            setPreviewCameraSweep(false);
            setPreviewCameraProgress(0);
            if (playbackModeRef.current === 'idle') {
              stageRef.current?.setCameraTimelineProgress(0);
            }
          }}
        />
      )}

      {/* Expandable Background Cinematic Music & Auto-Ducking Drawer */}
      {musicDrawerOpen && (
        <BackgroundMusicDrawer
          settings={activeMusic}
          previewingTrackId={previewingTrackId}
          simulatingSpeechDuck={simulatingSpeechDuck}
          liveDuckAttenuation={liveDuckAttenuation}
          isPlaybackActive={isPlaying}
          onChangeSettings={handleUpdateMusicSettings}
          onTogglePreviewTrack={handleTogglePreviewMusicTrack}
          onToggleSimulateDuck={handleToggleSimulateDuck}
          onClose={() => {
            setMusicDrawerOpen(false);
            if (!isPlaying && previewingTrackId) {
              stopMusicTrack();
              setPreviewingTrackId(null);
              setSimulatingSpeechDuck(false);
            }
          }}
        />
      )}

      {/* Expandable Subtitle & Karaoke Styling Drawer (Zero Viewport Occlusion) */}
      {subtitleDrawerOpen && activeScene && (
        <SubtitleStylingDrawer
          sceneNumber={safeSceneIndex + 1}
          sceneTitle={activeScene.title}
          sceneCount={production.scenes.length}
          style={activeSubtitleStyle}
          isPreviewingKaraoke={previewKaraokeActive}
          onChangeStyle={(patch) =>
            onUpdateScene(safeSceneIndex, {
              subtitleStyle: { ...activeSubtitleStyle, ...patch },
            })
          }
          onReplaceStyle={(next) =>
            onUpdateScene(safeSceneIndex, { subtitleStyle: next })
          }
          onApplyToAllScenes={() => {
            if (onApplySubtitleStyleToAll) {
              onApplySubtitleStyleToAll(activeSubtitleStyle);
            } else {
              production.scenes.forEach((_, idx) => {
                onUpdateScene(idx, { subtitleStyle: { ...activeSubtitleStyle } });
              });
            }
          }}
          onTogglePreviewKaraoke={() => setPreviewKaraokeActive((v) => !v)}
          onClose={() => {
            setSubtitleDrawerOpen(false);
            setPreviewKaraokeActive(false);
          }}
        />
      )}

      {/* Expandable Multi-Costume & Own-Photo Customizer (Zero Viewport Occlusion) */}
      {wardrobeOpen && (
        <CostumeWardrobePanel
          customCostumes={customCostumes}
          activeCostumeId={activeCostume?.id ?? ''}
          photoMap={costumePhotoMap}
          onSelectCostume={onSelectCostume}
          onPreviewCostumeChange={(costume, photoUrl) => {
            setPreviewCostume(costume);
            setPreviewPhotoUrl(photoUrl);
          }}
          onSaveNewCostume={onSaveNewCostume}
          onUpdateCostume={onUpdateCostume}
          onDeleteCostume={onDeleteCostume}
          onPhotoStored={onPhotoStored}
          onClose={() => setWardrobeOpen(false)}
        />
      )}

      {/* Scene Editor & Internet Video Clip Picker */}
      {activeScene && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Left: Script, Mood, Ticker & Citation */}
          <div className="lg:col-span-6 rounded-xl border vs-surface p-5 space-y-4 shadow-xs">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold vs-text">
                Scene {safeSceneIndex + 1} Script & Direction
              </h3>
              <span className="text-xs font-mono vs-text-muted">
                {activeScene.sectionType} · {videoReadyState === 'ready' ? 'Clip Loaded' : videoReadyState}
              </span>
            </div>

            <div>
              <label className="block text-xs font-medium vs-text-muted mb-1.5">
                Spoken Narration (Gemini 3.8 TTS)
              </label>
              <textarea
                rows={3}
                value={activeScene.narration}
                onChange={(e) =>
                  onUpdateScene(safeSceneIndex, {
                    narration: e.target.value,
                    audioBase64: undefined,
                    audioDurationSec: undefined,
                  })
                }
                className="w-full rounded-lg border vs-input px-3 py-2 text-sm focus:outline-none focus:border-red-500"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium vs-text-muted mb-1.5">
                  Lower-Third Headline
                </label>
                <input
                  type="text"
                  value={activeScene.lowerThirdHeadline}
                  onChange={(e) =>
                    onUpdateScene(safeSceneIndex, { lowerThirdHeadline: e.target.value })
                  }
                  className="w-full rounded-lg border vs-input px-3 py-1.5 text-sm focus:outline-none focus:border-red-500"
                />
              </div>
              <div>
                <label className="block text-xs font-medium vs-text-muted mb-1.5">
                  3D Character Gesture Mood
                </label>
                <select
                  value={activeScene.characterMood}
                  onChange={(e) =>
                    onUpdateScene(safeSceneIndex, {
                      characterMood: e.target.value as StoryboardScene['characterMood'],
                    })
                  }
                  className="w-full rounded-lg border vs-input px-3 py-1.5 text-sm focus:outline-none focus:border-red-500"
                >
                  <option value="explain">Explain (Balanced Gestures)</option>
                  <option value="excited">Excited (High Energy)</option>
                  <option value="analytical">Analytical (Point & Examine)</option>
                  <option value="breaking">Breaking News (Emphatic)</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium vs-text-muted mb-1.5">
                Live Topic Update Ticker
              </label>
              <input
                type="text"
                value={activeScene.updateTicker}
                onChange={(e) => onUpdateScene(safeSceneIndex, { updateTicker: e.target.value })}
                className="w-full rounded-lg border vs-input px-3 py-1.5 text-sm focus:outline-none focus:border-red-500"
              />
            </div>

            {production.sources.length > 0 && (
              <div>
                <label className="block text-xs font-medium vs-text-muted mb-1.5">
                  Grounded Source Cited On-Screen
                </label>
                <select
                  value={activeScene.sourceIndex}
                  onChange={(e) =>
                    onUpdateScene(safeSceneIndex, { sourceIndex: Number(e.target.value) })
                  }
                  className="w-full rounded-lg border vs-input px-3 py-1.5 text-sm focus:outline-none focus:border-red-500"
                >
                  {production.sources.map((src, sIdx) => (
                    <option key={src.url} value={sIdx}>
                      {src.domain} — {src.title.slice(0, 60)}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {/* Right: Internet Video Clip Picker & Custom Search */}
          <div className="lg:col-span-6 rounded-xl border vs-surface p-5 space-y-4 shadow-xs">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-base font-semibold vs-text">
                Internet Video Clips (Auto-Fetched)
              </h3>
              <span className="text-xs vs-text-muted">
                Wikimedia · NASA · Internet Archive
              </span>
            </div>

            <form onSubmit={handleSearchSceneClips} className="flex gap-2">
              <div className="relative flex-1">
                <Search className="w-4 h-4 vs-text-muted absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={clipQueryInput}
                  onChange={(e) => setClipQueryInput(e.target.value)}
                  placeholder="Search internet B-roll video clips (e.g. rocket launch, microchip)..."
                  className="w-full rounded-lg border vs-input pl-9 pr-3 py-1.5 text-sm focus:outline-none focus:border-red-500"
                />
              </div>
              <button
                type="submit"
                disabled={searchingClips}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg border vs-elevated text-xs font-medium cursor-pointer whitespace-nowrap"
              >
                {searchingClips ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <RefreshCw className="w-3.5 h-3.5" />
                )}
                Find Clips
              </button>
            </form>

            {activeScene.clips.length === 0 ? (
              <div className="rounded-lg border border-dashed vs-border-strong p-6 text-center text-sm vs-text-muted">
                No internet video clips matched yet. Try searching a broader visual keyword above.
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-3">
                {activeScene.clips.map((clip) => {
                  const isSelected = clip.id === (selectedClip?.id ?? '');
                  return (
                    <button
                      key={clip.id}
                      type="button"
                      onClick={() => {
                        failedClipIdsRef.current.delete(clip.id);
                        onUpdateScene(safeSceneIndex, { selectedClipId: clip.id });
                      }}
                      className={`text-left rounded-lg overflow-hidden border transition-colors cursor-pointer vs-inset ${
                        isSelected
                          ? 'border-red-500 ring-1 ring-red-500/40'
                          : 'vs-border hover:vs-border-strong'
                      }`}
                    >
                      <div className="relative aspect-video bg-slate-900 overflow-hidden">
                        {clip.thumbnailUrl ? (
                          <img
                            src={clip.thumbnailUrl}
                            alt={clip.title}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center text-slate-500">
                            <Sparkles className="w-5 h-5" />
                          </div>
                        )}
                        <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent" />
                        <div className="absolute bottom-1.5 left-2 right-2 flex items-center justify-between text-[11px] text-slate-200">
                          <span className="truncate">{clip.provider}</span>
                          {isSelected && <span className="text-red-400 font-semibold">Active</span>}
                        </div>
                      </div>
                      <div className="p-2.5">
                        <div className="text-xs font-medium vs-text truncate">
                          {clip.title}
                        </div>
                        <div className="text-[11px] vs-text-muted truncate mt-0.5">
                          {clip.attribution}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
