import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  Download,
  Film,
  Loader2,
  Pause,
  Play,
  RefreshCw,
  Search,
  Sparkles,
  Volume2,
} from 'lucide-react';
import { ThreeCharacterStage } from '../three/CharacterStage';
import type {
  CameraPreset,
  CharacterArchetype,
  ExportedReel,
  InternetVideoClip,
  SceneLayoutMode,
  StoryboardScene,
  VideoProduction,
} from '../types';

interface VideoStudioStageProps {
  production: VideoProduction;
  activeSceneIndex: number;
  accentColor: string;
  onSelectScene: (index: number) => void;
  onUpdateScene: (index: number, patch: Partial<StoryboardScene>) => void;
  onChangeCharacter: (archetype: CharacterArchetype) => void;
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
  onSelectScene,
  onUpdateScene,
  onChangeCharacter,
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
  const currentSourceNodeRef = useRef<AudioBufferSourceNode | null>(null);
  const playbackAbortRef = useRef<{ aborted: boolean }>({ aborted: false });

  const [isPlaying, setIsPlaying] = useState(false);
  const [playbackMode, setPlaybackMode] = useState<'idle' | 'scene' | 'full' | 'exporting'>('idle');
  const [statusMessage, setStatusMessage] = useState<string>('');
  const [errorMessage, setErrorMessage] = useState<string>('');
  const [clipQueryInput, setClipQueryInput] = useState<string>('');
  const [searchingClips, setSearchingClips] = useState(false);
  const [generatingVoiceFor, setGeneratingVoiceFor] = useState<number | null>(null);
  const [videoReadyState, setVideoReadyState] = useState<'loading' | 'ready' | 'fallback'>('loading');

  const safeSceneIndex =
    production.scenes.length > 0
      ? Math.min(Math.max(0, activeSceneIndex), production.scenes.length - 1)
      : 0;
  const activeScene = production.scenes[safeSceneIndex];
  const selectedClip: InternetVideoClip | undefined =
    activeScene?.clips.find((c) => c.id === activeScene.selectedClipId) ?? activeScene?.clips[0];

  // Keep latest props in refs for the 30fps compositor loop
  const productionRef = useRef(production);
  const activeIdxRef = useRef(safeSceneIndex);
  const accentRef = useRef(accentColor);
  const sceneElapsedRef = useRef(0);
  const sceneDurationRef = useRef(8);

  productionRef.current = production;
  activeIdxRef.current = safeSceneIndex;
  accentRef.current = accentColor;

  useEffect(() => {
    if (activeScene) {
      setClipQueryInput(activeScene.videoSearchQuery);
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

  // Sync Three.js stage state with active scene & character
  useEffect(() => {
    if (!stageRef.current || !activeScene) return;
    stageRef.current.updateState({
      archetype: production.characterArchetype,
      mood: activeScene.characterMood,
      cameraPreset: activeScene.cameraPreset,
      accentColor,
    });
  }, [
    production.characterArchetype,
    activeScene?.characterMood,
    activeScene?.cameraPreset,
    accentColor,
  ]);

  // Load selected internet B-roll video into hidden <video> element with auto-fallback to next clip
  const failedClipIdsRef = useRef<Set<string>>(new Set());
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
      const nextWorking = activeScene?.clips.find((c) => !failedClipIdsRef.current.has(c.id));
      if (nextWorking && nextWorking.id !== selectedClip.id) {
        onUpdateScene(safeSceneIndex, { selectedClipId: nextWorking.id });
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

      // Measure real-time Web Audio TTS level for 3D character lip-sync
      let voiceLevel = 0;
      if (analyserRef.current) {
        analyserRef.current.getByteFrequencyData(freqData);
        let sum = 0;
        for (let i = 1; i < 18; i++) sum += freqData[i];
        voiceLevel = Math.min(1, sum / (17 * 115));
      }
      stageRef.current?.updateState({ voiceLevel });

      if (playbackMode !== 'idle') {
        sceneElapsedRef.current += dt;
      }

      const prod = productionRef.current;
      const idx = activeIdxRef.current;
      const scene = prod.scenes[idx] ?? prod.scenes[0];
      const accent = accentRef.current || '#ef4444';
      const W = canvas.width;
      const H = canvas.height;

      // Clear background
      ctx.fillStyle = '#070a10';
      ctx.fillRect(0, 0, W, H);

      const threeCanvas = stageRef.current?.renderer.domElement;
      const videoEl = brollVideoRef.current;
      const hasVideo = Boolean(videoEl && videoEl.readyState >= 2 && videoEl.videoWidth > 0);
      const layout = scene?.layoutMode ?? 'split_screen';

      const drawBrollPanel = (x: number, y: number, w: number, h: number) => {
        if (hasVideo && videoEl) {
          drawCoverImage(ctx, videoEl, videoEl.videoWidth, videoEl.videoHeight, x, y, w, h);
        } else {
          // Styled editorial motion backdrop while clip buffers
          const grad = ctx.createLinearGradient(x, y, x + w, y + h);
          grad.addColorStop(0, '#0f172a');
          grad.addColorStop(1, '#1e293b');
          ctx.fillStyle = grad;
          ctx.fillRect(x, y, w, h);

          ctx.strokeStyle = 'rgba(255,255,255,0.06)';
          ctx.lineWidth = 1;
          for (let gx = x + 40; gx < x + w; gx += 60) {
            ctx.beginPath();
            ctx.moveTo(gx, y);
            ctx.lineTo(gx, y + h);
            ctx.stroke();
          }
          ctx.fillStyle = 'rgba(241, 245, 249, 0.72)';
          ctx.font = '600 18px "Outfit", sans-serif';
          ctx.fillText(scene?.videoSearchQuery?.toUpperCase() || 'ARCHIVAL FOOTAGE', x + 32, y + h / 2);
        }
      };

      if (layout === 'split_screen') {
        // Left 54%: 3D Character Studio, Right 46%: Internet Video Clip
        const leftW = Math.round(W * 0.54);
        const rightW = W - leftW;
        if (threeCanvas) {
          drawCoverImage(ctx, threeCanvas, threeCanvas.width, threeCanvas.height, 0, 0, leftW, H);
        }
        drawBrollPanel(leftW, 0, rightW, H);
        ctx.fillStyle = 'rgba(255,255,255,0.14)';
        ctx.fillRect(leftW - 1, 0, 2, H);
      } else if (layout === 'pip_host') {
        // Fullscreen Internet Video Clip + Framed 3D Character PiP bottom-right
        drawBrollPanel(0, 0, W, H);
        const pipW = 340;
        const pipH = 215;
        const pipX = W - pipW - 28;
        const pipY = H - pipH - 76;
        ctx.save();
        drawRoundedRect(ctx, pipX, pipY, pipW, pipH, 12);
        ctx.clip();
        if (threeCanvas) {
          drawCoverImage(ctx, threeCanvas, threeCanvas.width, threeCanvas.height, pipX, pipY, pipW, pipH);
        }
        ctx.restore();
        ctx.strokeStyle = accent;
        ctx.lineWidth = 2.5;
        drawRoundedRect(ctx, pipX, pipY, pipW, pipH, 12);
        ctx.stroke();
      } else if (layout === 'broll_cutaway') {
        // Fullscreen Internet Video Clip with small corner host cameo
        drawBrollPanel(0, 0, W, H);
        const pipW = 210;
        const pipH = 140;
        const pipX = W - pipW - 24;
        const pipY = 72;
        ctx.save();
        drawRoundedRect(ctx, pipX, pipY, pipW, pipH, 10);
        ctx.clip();
        if (threeCanvas) {
          drawCoverImage(ctx, threeCanvas, threeCanvas.width, threeCanvas.height, pipX, pipY, pipW, pipH);
        }
        ctx.restore();
        ctx.strokeStyle = 'rgba(255,255,255,0.35)';
        ctx.lineWidth = 1.5;
        drawRoundedRect(ctx, pipX, pipY, pipW, pipH, 10);
        ctx.stroke();
      } else {
        // 'stage_focus': Fullscreen 3D Character Stage + Framed B-Roll Monitor top-right
        if (threeCanvas) {
          drawCoverImage(ctx, threeCanvas, threeCanvas.width, threeCanvas.height, 0, 0, W, H);
        }
        const monW = 370;
        const monH = 210;
        const monX = W - monW - 28;
        const monY = 74;
        ctx.save();
        drawRoundedRect(ctx, monX, monY, monW, monH, 10);
        ctx.clip();
        drawBrollPanel(monX, monY, monW, monH);
        ctx.restore();
        ctx.strokeStyle = 'rgba(255,255,255,0.28)';
        ctx.lineWidth = 2;
        drawRoundedRect(ctx, monX, monY, monW, monH, 10);
        ctx.stroke();
      }

      // Contrast Scrim at Bottom for Legible Broadcast Overlays
      const bottomScrim = ctx.createLinearGradient(0, H - 220, 0, H);
      bottomScrim.addColorStop(0, 'rgba(7, 10, 16, 0)');
      bottomScrim.addColorStop(0.55, 'rgba(7, 10, 16, 0.72)');
      bottomScrim.addColorStop(1, 'rgba(7, 10, 16, 0.94)');
      ctx.fillStyle = bottomScrim;
      ctx.fillRect(0, H - 220, W, 220);

      // Top-Left Channel & Scene Tag
      ctx.fillStyle = 'rgba(11, 14, 20, 0.82)';
      drawRoundedRect(ctx, 24, 20, 320, 34, 6);
      ctx.fill();
      ctx.fillStyle = accent;
      ctx.fillRect(24, 20, 5, 34);
      ctx.fillStyle = '#f8fafc';
      ctx.font = '600 13px "Plus Jakarta Sans", sans-serif';
      ctx.fillText(
        `${prod.channelName}  ·  Scene ${idx + 1}/${prod.scenes.length}`,
        38,
        42
      );

      // Top-Right Grounded Source Citation Overlay
      const srcItem = prod.sources[scene?.sourceIndex ?? 0] ?? prod.sources[0];
      if (srcItem) {
        const srcText = `Source: ${srcItem.domain} — ${srcItem.title}`.slice(0, 56);
        ctx.font = '500 12px "JetBrains Mono", monospace';
        const measured = Math.min(540, ctx.measureText(srcText).width + 28);
        ctx.fillStyle = 'rgba(11, 14, 20, 0.84)';
        drawRoundedRect(ctx, W - measured - 24, 20, measured, 32, 6);
        ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,0.14)';
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.fillStyle = '#cbd5e1';
        ctx.fillText(srcText, W - measured - 10, 40);
      }

      // Lower-Third Headline Card (Bottom-Left)
      if (scene?.lowerThirdHeadline) {
        ctx.fillStyle = accent;
        ctx.fillRect(28, H - 152, 6, 52);
        ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
        drawRoundedRect(ctx, 34, H - 152, 540, 52, 4);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.font = '700 22px "Outfit", sans-serif';
        ctx.fillText(scene.lowerThirdHeadline.slice(0, 44), 50, H - 122);
        ctx.fillStyle = '#94a3b8';
        ctx.font = '500 12px "Plus Jakarta Sans", sans-serif';
        ctx.fillText(
          `${prod.skillName}  ·  ${scene.sectionType.toUpperCase()}`,
          50,
          H - 105
        );
      }

      // Live Spoken Captions (Center-Bottom above Ticker)
      if (scene?.narration) {
        ctx.font = '600 17px "Plus Jakarta Sans", sans-serif';
        const lines = wrapLines(ctx, scene.narration, layout === 'pip_host' ? 760 : 880).slice(0, 2);
        if (lines.length > 0) {
          const boxW = Math.min(920, Math.max(...lines.map((l) => ctx.measureText(l).width)) + 36);
          const boxX = layout === 'pip_host' ? 28 : (W - boxW) / 2;
          const boxY = H - 92;
          ctx.fillStyle = 'rgba(7, 10, 16, 0.86)';
          drawRoundedRect(ctx, boxX, boxY, boxW, lines.length * 24 + 12, 6);
          ctx.fill();
          ctx.fillStyle = '#f8fafc';
          lines.forEach((line, li) => {
            ctx.fillText(line, boxX + 18, boxY + 23 + li * 23);
          });
        }
      }

      // Live Topic Update Ticker Bar (Bottom 34px)
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(0, H - 34, W, 34);
      ctx.fillStyle = accent;
      ctx.fillRect(0, H - 34, 128, 34);
      ctx.fillStyle = '#ffffff';
      ctx.font = '700 11px "JetBrains Mono", monospace';
      ctx.fillText('LIVE UPDATE', 22, H - 13);

      const tickerText =
        scene?.updateTicker ||
        prod.updates[idx % Math.max(1, prod.updates.length)]?.headline ||
        prod.topic;
      ctx.fillStyle = '#e2e8f0';
      ctx.font = '500 13px "Plus Jakarta Sans", sans-serif';
      ctx.fillText(tickerText.slice(0, 115), 146, H - 12);

      animId = requestAnimationFrame(renderFrame);
    };

    animId = requestAnimationFrame(renderFrame);
    return () => cancelAnimationFrame(animId);
  }, [playbackMode]);

  function ensureAudioGraph() {
    if (!audioCtxRef.current) {
      const AudioContextCtor = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AudioContextCtor();
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 128;
      const dest = ctx.createMediaStreamDestination();
      analyser.connect(ctx.destination);
      analyser.connect(dest);
      audioCtxRef.current = ctx;
      analyserRef.current = analyser;
      audioDestRef.current = dest;
    }
    if (audioCtxRef.current.state === 'suspended') {
      audioCtxRef.current.resume();
    }
    return {
      ctx: audioCtxRef.current,
      analyser: analyserRef.current!,
      dest: audioDestRef.current!,
    };
  }

  async function ensureSceneVoice(index: number): Promise<string> {
    const scenes = productionRef.current.scenes;
    const clampedIndex = scenes.length > 0 ? Math.min(Math.max(0, index), scenes.length - 1) : 0;
    const scene = scenes[clampedIndex];
    if (!scene) {
      throw new Error('No storyboard scene is available yet. Generate a storyboard first.');
    }
    if (!scene.narration?.trim()) {
      throw new Error('Add narration text for this scene before generating voice.');
    }
    if (scene.audioBase64) return scene.audioBase64;

    setGeneratingVoiceFor(clampedIndex);
    try {
      const res = await fetch('/api/tts/speak', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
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
      onUpdateScene(clampedIndex, { audioBase64: data.audioBase64 });
      return data.audioBase64;
    } finally {
      setGeneratingVoiceFor(null);
    }
  }

  const handleGenerateVoiceClick = async () => {
    setErrorMessage('');
    try {
      await ensureSceneVoice(safeSceneIndex);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Voice generation failed.');
    }
  };

  async function playSceneAudioAndWait(index: number, signal: { aborted: boolean }) {
    const base64 = await ensureSceneVoice(index);
    if (signal.aborted) return;

    const { ctx, analyser } = ensureAudioGraph();
    const arrayBuf = base64ToArrayBuffer(base64);
    const decoded = await ctx.decodeAudioData(arrayBuf.slice(0));
    onUpdateScene(index, { audioDurationSec: decoded.duration });

    sceneElapsedRef.current = 0;
    sceneDurationRef.current = decoded.duration;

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
          try {
            src.stop();
          } catch {
            // ignore
          }
          resolve();
        }
      }, 100);

      src.onended = () => {
        clearInterval(checkStop);
        if (currentSourceNodeRef.current === src) {
          currentSourceNodeRef.current = null;
        }
        resolve();
      };
      src.start(0);
    });
  }

  const stopPlayback = () => {
    playbackAbortRef.current.aborted = true;
    try {
      currentSourceNodeRef.current?.stop();
    } catch {
      // ignore
    }
    currentSourceNodeRef.current = null;
    setIsPlaying(false);
    setPlaybackMode('idle');
    setStatusMessage('');
  };

  const handlePlaySingleScene = async () => {
    if (isPlaying) {
      stopPlayback();
      return;
    }
    setErrorMessage('');
    const signal = { aborted: false };
    playbackAbortRef.current = signal;
    setIsPlaying(true);
    setPlaybackMode('scene');
    setStatusMessage(`Playing Scene ${safeSceneIndex + 1} with Gemini 3.8 voiceover...`);
    try {
      await playSceneAudioAndWait(safeSceneIndex, signal);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Playback failed');
    } finally {
      if (!signal.aborted) {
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
    const signal = { aborted: false };
    playbackAbortRef.current = signal;
    setIsPlaying(true);
    setPlaybackMode('full');

    try {
      for (let i = 0; i < production.scenes.length; i++) {
        if (signal.aborted) break;
        onSelectScene(i);
        setStatusMessage(`Playing Scene ${i + 1} of ${production.scenes.length}...`);
        // Small tick so React & video element swap cleanly
        await new Promise((r) => setTimeout(r, 250));
        await playSceneAudioAndWait(i, signal);
      }
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Full playback error');
    } finally {
      if (!signal.aborted) {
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
          await new Promise((r) => setTimeout(r, 450));
        }
      }
      if (signal.aborted) return;

      const { dest } = ensureAudioGraph();
      const canvasStream = canvas.captureStream(30);
      const combinedStream = new MediaStream([
        ...canvasStream.getVideoTracks(),
        ...dest.stream.getAudioTracks(),
      ]);

      const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp9,opus')
        ? 'video/webm;codecs=vp9,opus'
        : 'video/webm';

      const recorder = new MediaRecorder(combinedStream, {
        mimeType,
        videoBitsPerSecond: 4_500_000,
      });

      const chunks: BlobPart[] = [];
      recorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) chunks.push(e.data);
      };

      const startTime = performance.now();
      const stoppedPromise = new Promise<Blob>((resolve) => {
        recorder.onstop = () => {
          resolve(new Blob(chunks, { type: mimeType }));
        };
      });

      recorder.start(250);

      for (let i = 0; i < production.scenes.length; i++) {
        if (signal.aborted) break;
        onSelectScene(i);
        setStatusMessage(`Recording Scene ${i + 1} of ${production.scenes.length}...`);
        await new Promise((r) => setTimeout(r, 350));
        await playSceneAudioAndWait(i, signal);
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
          mimeType,
          blobUrl,
          createdAt: new Date().toISOString(),
        });
        setStatusMessage('Video rendered and saved to Exported Reels.');
      }
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Video export failed');
    } finally {
      setIsPlaying(false);
      setPlaybackMode('idle');
    }
  };

  const handleSearchSceneClips = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!clipQueryInput.trim() || searchingClips) return;
    setSearchingClips(true);
    try {
      await onSearchClipsForScene(safeSceneIndex, clipQueryInput.trim());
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
      <div className="relative rounded-xl overflow-hidden border border-slate-800 bg-[#070a10]">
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
        <div className="rounded-lg border border-red-500/40 bg-red-950/40 px-4 py-2.5 text-sm text-red-200">
          {errorMessage}
        </div>
      )}

      {/* Unified Bottom Stage Control Dock (Zero Viewport Occlusion) */}
      <div className="rounded-xl border border-slate-800 bg-[#121722] p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Transport & Export Controls */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handlePlaySingleScene}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-sm font-medium text-slate-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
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
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-sm font-medium text-slate-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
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
            <div className="flex items-center gap-1 bg-slate-900/80 p-1 rounded-lg border border-slate-800">
              {(['alex', 'nova', 'orion', 'vega'] as CharacterArchetype[]).map((arch) => (
                <button
                  key={arch}
                  type="button"
                  onClick={() => onChangeCharacter(arch)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md capitalize transition-colors whitespace-nowrap cursor-pointer ${
                    production.characterArchetype === arch
                      ? 'bg-slate-700 text-white'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {arch}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1 bg-slate-900/80 p-1 rounded-lg border border-slate-800">
              <Camera className="w-3.5 h-3.5 text-slate-400 ml-1.5 mr-1" />
              {(['medium', 'closeup', 'wide', 'over_shoulder'] as CameraPreset[]).map((cam) => (
                <button
                  key={cam}
                  type="button"
                  onClick={() => onUpdateScene(safeSceneIndex, { cameraPreset: cam })}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    activeScene?.cameraPreset === cam
                      ? 'bg-slate-700 text-white'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {cam === 'over_shoulder' ? 'Angle' : cam.charAt(0).toUpperCase() + cam.slice(1)}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Scene Strip & Layout Switcher */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 pt-3 border-t border-slate-800/80">
          {/* Scene Timeline Selector */}
          <div className="lg:col-span-7 flex flex-wrap gap-2">
            {production.scenes.map((sc, idx) => (
              <button
                key={sc.id}
                type="button"
                onClick={() => onSelectScene(idx)}
                className={`text-left px-3 py-2 rounded-lg border transition-colors cursor-pointer min-w-[130px] flex-1 ${
                  idx === safeSceneIndex
                    ? 'border-red-500/70 bg-slate-800/90 text-white'
                    : 'border-slate-800 bg-slate-900/60 text-slate-400 hover:text-slate-200 hover:border-slate-700'
                }`}
              >
                <div className="flex items-center justify-between text-[11px] font-mono text-slate-400">
                  <span>0{idx + 1}</span>
                  <span>{sc.audioBase64 ? 'Voice Ready' : 'Draft'}</span>
                </div>
                <div className="text-xs font-semibold truncate mt-0.5">{sc.title}</div>
              </button>
            ))}
          </div>

          {/* Active Scene Layout & Mood */}
          <div className="lg:col-span-5 flex flex-wrap items-center justify-end gap-2">
            <div className="flex items-center gap-1 bg-slate-900/80 p-1 rounded-lg border border-slate-800">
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
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={handleGenerateVoiceClick}
              disabled={!activeScene || generatingVoiceFor === safeSceneIndex}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-700 bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-xs font-medium text-slate-200 cursor-pointer whitespace-nowrap"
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
      </div>

      {/* Scene Editor & Internet Video Clip Picker */}
      {activeScene && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Left: Script, Mood, Ticker & Citation */}
          <div className="lg:col-span-6 rounded-xl border border-slate-800 bg-[#121722] p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-white">
                Scene {safeSceneIndex + 1} Script & Direction
              </h3>
              <span className="text-xs font-mono text-slate-400">
                {activeScene.sectionType} · {videoReadyState === 'ready' ? 'Clip Loaded' : videoReadyState}
              </span>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1.5">
                Spoken Narration (Gemini 3.8 TTS)
              </label>
              <textarea
                rows={3}
                value={activeScene.narration}
                onChange={(e) =>
                  onUpdateScene(safeSceneIndex, {
                    narration: e.target.value,
                    audioBase64: undefined,
                  })
                }
                className="w-full rounded-lg border border-slate-700 bg-slate-950/70 px-3 py-2 text-sm text-slate-100 focus:outline-none focus:border-red-500"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1.5">
                  Lower-Third Headline
                </label>
                <input
                  type="text"
                  value={activeScene.lowerThirdHeadline}
                  onChange={(e) =>
                    onUpdateScene(safeSceneIndex, { lowerThirdHeadline: e.target.value })
                  }
                  className="w-full rounded-lg border border-slate-700 bg-slate-950/70 px-3 py-1.5 text-sm text-slate-100 focus:outline-none focus:border-red-500"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1.5">
                  3D Character Gesture Mood
                </label>
                <select
                  value={activeScene.characterMood}
                  onChange={(e) =>
                    onUpdateScene(safeSceneIndex, {
                      characterMood: e.target.value as StoryboardScene['characterMood'],
                    })
                  }
                  className="w-full rounded-lg border border-slate-700 bg-slate-950/70 px-3 py-1.5 text-sm text-slate-100 focus:outline-none focus:border-red-500"
                >
                  <option value="explain">Explain (Balanced Gestures)</option>
                  <option value="excited">Excited (High Energy)</option>
                  <option value="analytical">Analytical (Point & Examine)</option>
                  <option value="breaking">Breaking News (Emphatic)</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1.5">
                Live Topic Update Ticker
              </label>
              <input
                type="text"
                value={activeScene.updateTicker}
                onChange={(e) => onUpdateScene(safeSceneIndex, { updateTicker: e.target.value })}
                className="w-full rounded-lg border border-slate-700 bg-slate-950/70 px-3 py-1.5 text-sm text-slate-100 focus:outline-none focus:border-red-500"
              />
            </div>

            {production.sources.length > 0 && (
              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1.5">
                  Grounded Source Cited On-Screen
                </label>
                <select
                  value={activeScene.sourceIndex}
                  onChange={(e) =>
                    onUpdateScene(safeSceneIndex, { sourceIndex: Number(e.target.value) })
                  }
                  className="w-full rounded-lg border border-slate-700 bg-slate-950/70 px-3 py-1.5 text-sm text-slate-100 focus:outline-none focus:border-red-500"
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
          <div className="lg:col-span-6 rounded-xl border border-slate-800 bg-[#121722] p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-base font-semibold text-white">
                Internet Video Clips (Auto-Fetched)
              </h3>
              <span className="text-xs text-slate-400">
                Wikimedia · NASA · Internet Archive
              </span>
            </div>

            <form onSubmit={handleSearchSceneClips} className="flex gap-2">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={clipQueryInput}
                  onChange={(e) => setClipQueryInput(e.target.value)}
                  placeholder="Search internet B-roll video clips (e.g. rocket launch, microchip)..."
                  className="w-full rounded-lg border border-slate-700 bg-slate-950/70 pl-9 pr-3 py-1.5 text-sm text-slate-100 focus:outline-none focus:border-red-500"
                />
              </div>
              <button
                type="submit"
                disabled={searchingClips}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-medium text-slate-100 cursor-pointer whitespace-nowrap"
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
              <div className="rounded-lg border border-dashed border-slate-700 p-6 text-center text-sm text-slate-400">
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
                      onClick={() => onUpdateScene(safeSceneIndex, { selectedClipId: clip.id })}
                      className={`text-left rounded-lg overflow-hidden border transition-colors cursor-pointer bg-slate-950/70 ${
                        isSelected
                          ? 'border-red-500 ring-1 ring-red-500/40'
                          : 'border-slate-800 hover:border-slate-600'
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
                        <div className="text-xs font-medium text-slate-100 truncate">
                          {clip.title}
                        </div>
                        <div className="text-[11px] text-slate-400 truncate mt-0.5">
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
