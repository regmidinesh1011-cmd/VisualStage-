import type {
  CameraEasingStyle,
  CameraKeyframeConfig,
  CameraMotionStyle,
  CameraPreset,
  StoryboardScene,
} from '../types';

export const BASE_CAMERA_FOV = 36;

export interface CameraMotionPresetMeta {
  id: CameraMotionStyle;
  label: string;
  shortLabel: string;
  description: string;
  buildConfig: (anchorPreset: CameraPreset) => CameraKeyframeConfig;
}

export const CAMERA_PRESET_OPTIONS: Array<{
  id: CameraPreset;
  label: string;
  shortLabel: string;
}> = [
  { id: 'medium', label: 'Medium Shot', shortLabel: 'Med' },
  { id: 'closeup', label: 'Close-Up', shortLabel: 'Close' },
  { id: 'wide', label: 'Wide Studio', shortLabel: 'Wide' },
  { id: 'over_shoulder', label: '3/4 Angle', shortLabel: 'Angle' },
];

export const CAMERA_EASING_OPTIONS: Array<{
  id: CameraEasingStyle;
  label: string;
}> = [
  { id: 'cinematic', label: 'Cinematic' },
  { id: 'ease_in_out', label: 'Smooth' },
  { id: 'ease_out', label: 'Settle' },
  { id: 'linear', label: 'Linear' },
];

export const CAMERA_MOTION_PRESETS: CameraMotionPresetMeta[] = [
  {
    id: 'hold',
    label: 'Static Lock',
    shortLabel: 'Lock',
    description: 'Hold framing steady without drift',
    buildConfig: (anchor) => ({
      startPreset: anchor,
      endPreset: anchor,
      motionStyle: 'hold',
      panAmount: 0,
      tiltAmount: 0,
      zoomDelta: 0,
      easing: 'ease_in_out',
    }),
  },
  {
    id: 'dolly_in',
    label: 'Dolly In',
    shortLabel: 'Dolly In',
    description: 'Slowly push forward toward presenter',
    buildConfig: (anchor) => ({
      startPreset: anchor === 'closeup' ? 'medium' : anchor,
      endPreset: anchor === 'wide' ? 'medium' : 'closeup',
      motionStyle: 'dolly_in',
      panAmount: 0,
      tiltAmount: 0.08,
      zoomDelta: -4,
      easing: 'cinematic',
    }),
  },
  {
    id: 'dolly_out',
    label: 'Dolly Out',
    shortLabel: 'Dolly Out',
    description: 'Pull back smoothly to reveal the set',
    buildConfig: (anchor) => ({
      startPreset: anchor === 'wide' ? 'medium' : anchor,
      endPreset: 'wide',
      motionStyle: 'dolly_out',
      panAmount: 0.06,
      tiltAmount: -0.05,
      zoomDelta: 4,
      easing: 'ease_in_out',
    }),
  },
  {
    id: 'pan_left',
    label: 'Truck Left',
    shortLabel: 'Pan L',
    description: 'Lateral slider track across stage left',
    buildConfig: (anchor) => ({
      startPreset: anchor,
      endPreset: anchor,
      motionStyle: 'pan_left',
      panAmount: -0.65,
      tiltAmount: 0,
      zoomDelta: -1.5,
      easing: 'ease_in_out',
    }),
  },
  {
    id: 'pan_right',
    label: 'Truck Right',
    shortLabel: 'Pan R',
    description: 'Lateral slider track across stage right',
    buildConfig: (anchor) => ({
      startPreset: anchor,
      endPreset: anchor,
      motionStyle: 'pan_right',
      panAmount: 0.65,
      tiltAmount: 0,
      zoomDelta: -1.5,
      easing: 'ease_in_out',
    }),
  },
  {
    id: 'orbit_arc',
    label: 'Orbit Arc',
    shortLabel: 'Orbit',
    description: 'Curved broadcast sweep from angle to hero frame',
    buildConfig: (anchor) => ({
      startPreset: anchor === 'over_shoulder' ? 'over_shoulder' : 'medium',
      endPreset: anchor === 'over_shoulder' ? 'medium' : 'over_shoulder',
      motionStyle: 'orbit_arc',
      panAmount: anchor === 'over_shoulder' ? 0.35 : -0.35,
      tiltAmount: 0.12,
      zoomDelta: -2.5,
      easing: 'cinematic',
    }),
  },
  {
    id: 'crane_up',
    label: 'Crane Rise',
    shortLabel: 'Crane',
    description: 'Elevated crane rise with gentle widen',
    buildConfig: (anchor) => ({
      startPreset: anchor,
      endPreset: anchor === 'closeup' ? 'medium' : 'wide',
      motionStyle: 'crane_up',
      panAmount: 0.12,
      tiltAmount: 0.72,
      zoomDelta: 3,
      easing: 'ease_out',
    }),
  },
  {
    id: 'dramatic_push',
    label: 'Dramatic Push',
    shortLabel: 'Push Zoom',
    description: 'Tight telephoto zoom punch for key claims',
    buildConfig: () => ({
      startPreset: 'wide',
      endPreset: 'closeup',
      motionStyle: 'dramatic_push',
      panAmount: -0.1,
      tiltAmount: 0.15,
      zoomDelta: -8,
      easing: 'cinematic',
    }),
  },
];

export const DEFAULT_CAMERA_MOTION: CameraKeyframeConfig = {
  startPreset: 'medium',
  endPreset: 'closeup',
  motionStyle: 'dolly_in',
  panAmount: 0,
  tiltAmount: 0.08,
  zoomDelta: -3.5,
  easing: 'cinematic',
};

export function clampNum(val: unknown, min: number, max: number, fallback: number): number {
  if (typeof val !== 'number' || !Number.isFinite(val)) return fallback;
  return Math.min(max, Math.max(min, val));
}

export function resolveSceneCameraMotion(
  scene?: Pick<StoryboardScene, 'cameraPreset' | 'cameraMotion' | 'sectionType'> | null
): CameraKeyframeConfig {
  const basePreset: CameraPreset = scene?.cameraPreset ?? 'medium';
  const raw = scene?.cameraMotion;

  if (raw) {
    return {
      startPreset: raw.startPreset ?? basePreset,
      endPreset: raw.endPreset ?? basePreset,
      motionStyle: raw.motionStyle ?? 'dolly_in',
      panAmount: clampNum(raw.panAmount, -1, 1, 0),
      tiltAmount: clampNum(raw.tiltAmount, -1, 1, 0),
      zoomDelta: clampNum(raw.zoomDelta, -12, 12, 0),
      easing: raw.easing ?? 'cinematic',
    };
  }

  // Provide expressive, section-aware defaults for productions created before keyframes
  const section = scene?.sectionType;
  if (section === 'hook') {
    return {
      startPreset: basePreset === 'closeup' ? 'wide' : basePreset,
      endPreset: 'closeup',
      motionStyle: 'dramatic_push',
      panAmount: 0,
      tiltAmount: 0.12,
      zoomDelta: -6,
      easing: 'cinematic',
    };
  }
  if (section === 'evidence' || section === 'update') {
    return {
      startPreset: basePreset,
      endPreset: basePreset === 'over_shoulder' ? 'medium' : basePreset,
      motionStyle: section === 'update' ? 'pan_right' : 'pan_left',
      panAmount: section === 'update' ? 0.45 : -0.45,
      tiltAmount: 0.05,
      zoomDelta: -2,
      easing: 'ease_in_out',
    };
  }
  if (section === 'outro') {
    return {
      startPreset: basePreset === 'wide' ? 'medium' : basePreset,
      endPreset: 'wide',
      motionStyle: 'dolly_out',
      panAmount: 0.08,
      tiltAmount: 0.1,
      zoomDelta: 4,
      easing: 'ease_in_out',
    };
  }

  return {
    startPreset: basePreset,
    endPreset: basePreset === 'closeup' ? 'closeup' : 'closeup',
    motionStyle: 'dolly_in',
    panAmount: 0,
    tiltAmount: 0.06,
    zoomDelta: -3.5,
    easing: 'cinematic',
  };
}

export function applyCameraEasing(t: number, easing: CameraEasingStyle): number {
  const u = Math.min(1, Math.max(0, t));
  switch (easing) {
    case 'linear':
      return u;
    case 'ease_out':
      return 1 - Math.pow(1 - u, 3);
    case 'ease_in_out':
      return u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2;
    case 'cinematic':
    default: {
      // Smooth quintic S-curve with gentle ease-in and long filmic settle
      const s = u * u * u * (u * (u * 6 - 15) + 10);
      return 0.15 * u + 0.85 * s;
    }
  }
}

export function getPresetShortLabel(preset: CameraPreset): string {
  return CAMERA_PRESET_OPTIONS.find((o) => o.id === preset)?.shortLabel ?? 'Med';
}

export function getMotionShortLabel(style: CameraMotionStyle): string {
  return CAMERA_MOTION_PRESETS.find((p) => p.id === style)?.shortLabel ?? 'Dolly In';
}
