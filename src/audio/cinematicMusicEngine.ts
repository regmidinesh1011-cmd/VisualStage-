import type { BackgroundMusicTrackId } from '../types';

export interface MusicTrackMeta {
  id: Exclude<BackgroundMusicTrackId, 'none'>;
  title: string;
  mood: string;
  bpm: number;
  keyLabel: string;
  description: string;
  bars: number;
}

export const CINEMATIC_MUSIC_TRACKS: MusicTrackMeta[] = [
  {
    id: 'ambient_horizon',
    title: 'Ambient Horizon',
    mood: 'Calm Editorial',
    bpm: 90,
    keyLabel: 'C Maj7',
    description: 'Warm layered synth pads and airy fifth chimes for explainers and essays.',
    bars: 4,
  },
  {
    id: 'tech_pulse',
    title: 'Pulse Protocol',
    mood: 'Modern Tech',
    bpm: 112,
    keyLabel: 'D Min9',
    description: 'Crisp muted arpeggio pulse and deep sub bass for tech and product breakdowns.',
    bars: 4,
  },
  {
    id: 'breaking_tension',
    title: 'Broadcast Tension',
    mood: 'Investigative',
    bpm: 120,
    keyLabel: 'E Min',
    description: 'Focused low-end rhythmic ostinato and subtle clock tick for breaking stories.',
    bars: 4,
  },
  {
    id: 'warm_acoustic',
    title: 'Studio Lo-Fi Keys',
    mood: 'Conversational',
    bpm: 84,
    keyLabel: 'G Maj9',
    description: 'Mellow electric piano chords with gentle vinyl warmth for commentary reels.',
    bars: 4,
  },
  {
    id: 'epic_rise',
    title: 'Cinematic Rise',
    mood: 'Documentary',
    bpm: 96,
    keyLabel: 'A Min',
    description: 'Wide orchestral-style harmonic swells and resonant brass fifths.',
    bars: 4,
  },
];

export const DEFAULT_BACKGROUND_MUSIC = {
  trackId: 'none' as BackgroundMusicTrackId,
  volume: 0.32,
  duckingLevel: 0.75,
};

function midiToHz(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

// Cache synthesized stereo buffers per AudioContext + track + sampleRate
const CONTEXT_BUFFER_CACHE = new WeakMap<AudioContext, Map<string, AudioBuffer>>();

function smoothEnvelope(tInSeg: number, segDur: number, attack: number, release: number): number {
  if (tInSeg < 0 || tInSeg > segDur) return 0;
  const att = attack > 0 ? Math.min(1, tInSeg / attack) : 1;
  const rel = release > 0 ? Math.min(1, (segDur - tInSeg) / release) : 1;
  return Math.min(att, rel);
}

export function synthesizeMusicTrackBuffer(
  ctx: AudioContext,
  trackId: Exclude<BackgroundMusicTrackId, 'none'>
): AudioBuffer {
  const sampleRate = ctx.sampleRate;
  const cacheKey = `${trackId}:${sampleRate}`;
  let ctxCache = CONTEXT_BUFFER_CACHE.get(ctx);
  if (!ctxCache) {
    ctxCache = new Map<string, AudioBuffer>();
    CONTEXT_BUFFER_CACHE.set(ctx, ctxCache);
  }
  const cached = ctxCache.get(cacheKey);
  if (cached) return cached;

  const meta =
    CINEMATIC_MUSIC_TRACKS.find((t) => t.id === trackId) ?? CINEMATIC_MUSIC_TRACKS[0];
  const beatSec = 60 / meta.bpm;
  const barSec = beatSec * 4;
  const totalDuration = barSec * meta.bars;
  const totalSamples = Math.max(sampleRate, Math.round(totalDuration * sampleRate));

  const buffer = ctx.createBuffer(2, totalSamples, sampleRate);
  const left = buffer.getChannelData(0);
  const right = buffer.getChannelData(1);

  const twoPi = Math.PI * 2;

  // Chord voicings per bar (4 bars)
  const chordMap: Record<Exclude<BackgroundMusicTrackId, 'none'>, number[][]> = {
    ambient_horizon: [
      [48, 55, 60, 64, 67, 71], // Cmaj7
      [45, 52, 57, 60, 64, 67], // Am7
      [41, 48, 53, 57, 60, 64], // Fmaj7
      [43, 50, 55, 59, 62, 67], // G6
    ],
    tech_pulse: [
      [38, 50, 57, 62, 65, 69], // Dm
      [34, 46, 53, 58, 62, 65], // Bbmaj7
      [36, 48, 55, 60, 64, 67], // C
      [33, 45, 52, 57, 60, 64], // Am
    ],
    breaking_tension: [
      [40, 52, 59, 64, 67], // Em
      [40, 52, 59, 64, 67], // Em
      [36, 48, 55, 60, 64], // C
      [38, 50, 57, 62, 66], // D
    ],
    warm_acoustic: [
      [43, 55, 59, 62, 66, 69], // Gmaj9
      [40, 52, 55, 59, 62, 67], // Em9
      [36, 48, 52, 55, 59, 62], // Cmaj9
      [38, 50, 54, 57, 60, 64], // D9sus
    ],
    epic_rise: [
      [33, 45, 52, 57, 60, 64], // Am
      [29, 41, 48, 53, 57, 60], // F
      [36, 48, 55, 60, 64, 67], // C
      [31, 43, 50, 55, 59, 62], // G
    ],
  };

  const chords = chordMap[trackId];

  // One-pole low-pass filter state per channel for warm analog tone
  let lpL = 0;
  let lpR = 0;
  const cutoffAlpha =
    trackId === 'breaking_tension'
      ? 0.24
      : trackId === 'tech_pulse'
        ? 0.28
        : trackId === 'warm_acoustic'
          ? 0.16
          : 0.19;

  for (let i = 0; i < totalSamples; i++) {
    const t = i / sampleRate;
    const barPos = t / barSec;
    const barIdx = Math.floor(barPos) % meta.bars;
    const tInBar = t - barIdx * barSec;
    const chord = chords[barIdx];

    let sigL = 0;
    let sigR = 0;

    // 1. Warm harmonic pad / keys bed across chord tones (seamless bar crossfade)
    const padEnv = smoothEnvelope(tInBar, barSec, 0.35, 0.45);
    for (let n = 0; n < chord.length; n++) {
      const freq = midiToHz(chord[n]);
      // Subtle stereo detune so pad feels wide without phasing harshly
      const detune = n % 2 === 0 ? 1.0018 : 0.9982;
      const panL = 0.5 + (n % 2 === 0 ? 0.22 : -0.22);
      const panR = 1 - panL;

      const fund = Math.sin(twoPi * freq * t);
      const fifth = 0.28 * Math.sin(twoPi * freq * 1.5 * detune * t);
      const oct = n > 0 ? 0.14 * Math.sin(twoPi * freq * 2 * t) : 0;
      const weight = n === 0 ? 0.34 : 0.16;

      const voice = (fund + fifth + oct) * weight * (0.65 + 0.35 * padEnv);
      sigL += voice * panL;
      sigR += voice * panR;
    }

    // 2. Track-specific rhythmic & melodic character
    if (trackId === 'ambient_horizon') {
      // Gentle quarter-note crystalline bell chime
      const stepDur = beatSec;
      const stepIdx = Math.floor(t / stepDur);
      const tStep = t - stepIdx * stepDur;
      const bellMidi = chord[2 + (stepIdx % (chord.length - 2))] + 12;
      const bellFreq = midiToHz(bellMidi);
      const bellEnv = Math.exp(-tStep * 3.8) * Math.min(1, tStep / 0.015);
      const bell = Math.sin(twoPi * bellFreq * t) * 0.14 * bellEnv;
      const pan = stepIdx % 2 === 0 ? 0.65 : 0.35;
      sigL += bell * pan;
      sigR += bell * (1 - pan);
    } else if (trackId === 'tech_pulse') {
      // Crisp 8th-note muted synth arpeggio + sub punch on beat 1 & 3
      const stepDur = beatSec / 2;
      const stepIdx = Math.floor(t / stepDur);
      const tStep = t - stepIdx * stepDur;
      const arpNote = chord[1 + (stepIdx % (chord.length - 1))];
      const arpFreq = midiToHz(arpNote);
      const arpEnv = Math.exp(-tStep * 11) * Math.min(1, tStep / 0.006);
      const arp =
        (Math.sin(twoPi * arpFreq * t) + 0.35 * Math.sin(twoPi * arpFreq * 2 * t)) *
        0.18 *
        arpEnv;
      const pan = 0.5 + Math.sin(stepIdx * 0.9) * 0.24;
      sigL += arp * pan;
      sigR += arp * (1 - pan);

      const beatIdx = Math.floor(t / beatSec);
      const tBeat = t - beatIdx * beatSec;
      const kickEnv = Math.exp(-tBeat * 14);
      const kick = Math.sin(twoPi * (48 + 42 * Math.exp(-tBeat * 30)) * tBeat) * 0.2 * kickEnv;
      sigL += kick * 0.5;
      sigR += kick * 0.5;
    } else if (trackId === 'breaking_tension') {
      // 16th-note broadcast clock pulse + 8th-note low string ostinato
      const tickDur = beatSec / 4;
      const tickIdx = Math.floor(t / tickDur);
      const tTick = t - tickIdx * tickDur;
      const tickEnv = Math.exp(-tTick * 42);
      const accent = tickIdx % 4 === 0 ? 1.0 : 0.45;
      const tickFreq = tickIdx % 4 === 0 ? 1320 : 880;
      const tick = Math.sin(twoPi * tickFreq * tTick) * 0.065 * accent * tickEnv;
      sigL += tick * 0.55;
      sigR += tick * 0.45;

      const eighthDur = beatSec / 2;
      const eighthIdx = Math.floor(t / eighthDur);
      const tEighth = t - eighthIdx * eighthDur;
      const ostEnv = Math.exp(-tEighth * 7.5) * Math.min(1, tEighth / 0.01);
      const rootFreq = midiToHz(chord[0] + (eighthIdx % 2 === 1 ? 12 : 0));
      const ost =
        (Math.sin(twoPi * rootFreq * t) + 0.4 * Math.sin(twoPi * rootFreq * 1.5 * t)) *
        0.22 *
        ostEnv;
      sigL += ost * 0.5;
      sigR += ost * 0.5;
    } else if (trackId === 'warm_acoustic') {
      // Soft Rhodes chord stabs on beat 1 & 2.5 with mellow vibrato
      const halfBar = barSec / 2;
      const stabIdx = Math.floor(t / halfBar);
      const tStab = t - stabIdx * halfBar;
      const stabEnv = Math.exp(-tStab * 2.2) * Math.min(1, tStab / 0.012);
      const vibrato = 1 + 0.002 * Math.sin(twoPi * 4.5 * t);
      let keys = 0;
      for (let k = 1; k < Math.min(5, chord.length); k++) {
        const f = midiToHz(chord[k]) * vibrato;
        keys += (Math.sin(twoPi * f * t) + 0.18 * Math.sin(twoPi * f * 3 * t)) * 0.085;
      }
      sigL += keys * stabEnv * 0.54;
      sigR += keys * stabEnv * 0.46;
    } else if (trackId === 'epic_rise') {
      // Sweeping 2-beat low brass swell + high harmonic fifth shimmer
      const swellDur = beatSec * 2;
      const swellIdx = Math.floor(t / swellDur);
      const tSwell = t - swellIdx * swellDur;
      const swellEnv = Math.sin((Math.PI * tSwell) / swellDur);
      const bassFreq = midiToHz(chord[0]);
      const brass =
        (Math.sin(twoPi * bassFreq * t) +
          0.45 * Math.sin(twoPi * bassFreq * 2 * t) +
          0.2 * Math.sin(twoPi * bassFreq * 3 * t)) *
        0.19 *
        swellEnv;
      sigL += brass * 0.52;
      sigR += brass * 0.48;
    }

    // Apply gentle warm low-pass smoothing
    lpL += cutoffAlpha * (sigL - lpL);
    lpR += cutoffAlpha * (sigR - lpR);

    // Seamless cross-loop boundary fade (12ms at loop start/end for zero clicks)
    const boundaryFadeSamples = Math.min(512, Math.floor(sampleRate * 0.012));
    let loopWin = 1;
    if (i < boundaryFadeSamples) {
      loopWin = i / boundaryFadeSamples;
    } else if (i > totalSamples - boundaryFadeSamples) {
      loopWin = (totalSamples - i) / boundaryFadeSamples;
    }

    // Soft-clip limiter to guarantee headroom
    left[i] = Math.tanh(lpL * 1.15) * 0.72 * loopWin;
    right[i] = Math.tanh(lpR * 1.15) * 0.72 * loopWin;
  }

  if (ctxCache.size >= 8) {
    const oldest = ctxCache.keys().next().value;
    if (oldest) ctxCache.delete(oldest);
  }
  ctxCache.set(cacheKey, buffer);
  return buffer;
}
