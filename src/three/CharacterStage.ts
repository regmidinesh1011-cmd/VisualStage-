import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  applyCameraEasing,
  BASE_CAMERA_FOV,
  DEFAULT_CAMERA_MOTION,
} from '../lib/cameraMotion';
import type {
  AppTheme,
  CameraKeyframeConfig,
  CameraPreset,
  CharacterArchetype,
  CharacterCostume,
  CharacterMood,
  CostumeEyewear,
  CostumeHeadwear,
  CostumeOutfitStyle,
  CostumePhotoMode,
} from '../types';

interface CharacterLook {
  skin: number;
  suit: number;
  shirt: number;
  accent: number;
  hair: number;
  outfitStyle: CostumeOutfitStyle;
  headwear: CostumeHeadwear;
  eyewear: CostumeEyewear;
  badgeText: string;
}

const ARCHETYPE_LOOKS: Record<CharacterArchetype, CharacterLook> = {
  alex: {
    skin: 0xd9a07e,
    suit: 0x1e293b,
    shirt: 0xf1f5f9,
    accent: 0xef4444,
    hair: 0x231f20,
    outfitStyle: 'suit',
    headwear: 'headset',
    eyewear: 'glasses',
    badgeText: 'LIVE',
  },
  nova: {
    skin: 0xc68b6b,
    suit: 0x0f172a,
    shirt: 0x334155,
    accent: 0x38bdf8,
    hair: 0x0f172a,
    outfitStyle: 'armor',
    headwear: 'cyber_visor',
    eyewear: 'visor',
    badgeText: 'AI',
  },
  orion: {
    skin: 0xe2b49a,
    suit: 0x292524,
    shirt: 0x1c1917,
    accent: 0xf59e0b,
    hair: 0x44403c,
    outfitStyle: 'jacket',
    headwear: 'none',
    eyewear: 'glasses',
    badgeText: 'PRESS',
  },
  vega: {
    skin: 0x9c6644,
    suit: 0x18181b,
    shirt: 0x27272a,
    accent: 0xf97316,
    hair: 0x18181b,
    outfitStyle: 'jersey',
    headwear: 'headset',
    eyewear: 'none',
    badgeText: '10',
  },
};

export interface StageState {
  archetype: CharacterArchetype;
  mood: CharacterMood;
  cameraPreset: CameraPreset;
  cameraMotion?: CameraKeyframeConfig | null;
  cameraProgress?: number;
  voiceLevel: number; // 0..1 from Web Audio AnalyserNode
  accentColor: string;
  appTheme?: AppTheme;
  costume: CharacterCostume | null;
  photoDataUrl: string | null;
}

export class ThreeCharacterStage {
  public readonly renderer: THREE.WebGLRenderer;
  public readonly scene: THREE.Scene;
  public readonly camera: THREE.PerspectiveCamera;
  public readonly isSoftwareGl: boolean;

  private rootGroup: THREE.Group;
  private characterRoot: THREE.Group;
  private torsoGroup: THREE.Group;
  private headGroup: THREE.Group;
  private jawGroup: THREE.Group;
  private craniumMesh: THREE.Mesh;
  private noseMesh: THREE.Mesh;
  private leftEye: THREE.Mesh;
  private rightEye: THREE.Mesh;
  private leftBrow: THREE.Mesh;
  private rightBrow: THREE.Mesh;
  private leftShoulder: THREE.Group;
  private leftElbow: THREE.Group;
  private rightShoulder: THREE.Group;
  private rightElbow: THREE.Group;
  private floorMat: THREE.MeshStandardMaterial;
  private backdropPanelMat: THREE.MeshStandardMaterial;
  private pillarMat: THREE.MeshStandardMaterial;
  private deskBaseMat: THREE.MeshStandardMaterial;
  private deskTopMat: THREE.MeshStandardMaterial;
  private accentRingMat: THREE.MeshStandardMaterial;
  private deskAccentMat: THREE.MeshStandardMaterial;

  // Dynamic materials
  private skinMat: THREE.MeshStandardMaterial;
  private suitMat: THREE.MeshStandardMaterial;
  private shirtMat: THREE.MeshStandardMaterial;
  private accentMat: THREE.MeshStandardMaterial;
  private hairMat: THREE.MeshStandardMaterial;

  // Costume outfit silhouette groups
  private suitLapelsGroup: THREE.Group;
  private jerseyTrimGroup: THREE.Group;
  private hoodieGroup: THREE.Group;
  private armorGroup: THREE.Group;
  private jacketGroup: THREE.Group;
  private tieMesh: THREE.Mesh;

  // Chest badge / jersey crest mesh & procedural texture
  private chestEmblemMesh: THREE.Mesh;
  private chestEmblemMat: THREE.MeshStandardMaterial;
  private chestEmblemTexture: THREE.CanvasTexture | null = null;

  // Own-photo curved talking face portrait mesh & texture
  private facePhotoMesh: THREE.Mesh;
  private facePhotoMat: THREE.MeshStandardMaterial;
  private facePhotoTexture: THREE.CanvasTexture | null = null;
  private facePhotoActive = false;

  // Headwear & Eyewear groups
  private glassesGroup: THREE.Group;
  private shadesGroup: THREE.Group;
  private visorGroup: THREE.Group;
  private headsetGroup: THREE.Group;
  private capGroup: THREE.Group;
  private crownBandGroup: THREE.Group;

  private state: StageState = {
    archetype: 'alex',
    mood: 'explain',
    cameraPreset: 'medium',
    cameraMotion: { ...DEFAULT_CAMERA_MOTION },
    cameraProgress: 0,
    voiceLevel: 0,
    accentColor: '#ef4444',
    appTheme: 'default',
    costume: null,
    photoDataUrl: null,
  };

  private clock = new THREE.Clock();
  private rafId = 0;
  private disposed = false;
  private blinkTimer = 0;
  private blinkAmount = 0;
  private textureBuildSeq = 0;

  // Pre-allocated camera keyframe & cross-scene glide vectors (zero GC in loop)
  private camPosTarget = new THREE.Vector3(0.15, 1.52, 3.05);
  private camLookTarget = new THREE.Vector3(0, 1.35, 0);
  private camLookCurrent = new THREE.Vector3(0, 1.35, 0);
  private camFovTarget = BASE_CAMERA_FOV;

  private camStartPos = new THREE.Vector3();
  private camEndPos = new THREE.Vector3();
  private camStartLook = new THREE.Vector3();
  private camEndLook = new THREE.Vector3();
  private camDesiredPos = new THREE.Vector3();
  private camDesiredLook = new THREE.Vector3();

  private glideActive = false;
  private glideElapsed = 0;
  private glideDuration = 0.75;
  private glideFromPos = new THREE.Vector3(0.15, 1.52, 3.05);
  private glideFromLook = new THREE.Vector3(0, 1.35, 0);
  private glideFromFov = BASE_CAMERA_FOV;

  constructor(private container: HTMLElement) {
    this.isSoftwareGl = (() => {
      const gl = document.createElement('canvas').getContext('webgl2');
      if (!gl) return true;
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
      const gpu = String(gl.getParameter(param));
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    })();

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: true, // Required for 2D+3D canvas video export
      alpha: false,
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.style.display = 'block';
    this.container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x0b0f17);
    this.scene.fog = new THREE.FogExp2(0x0b0f17, 0.065);

    const width = Math.max(container.clientWidth, 640);
    const height = Math.max(container.clientHeight, 360);
    this.camera = new THREE.PerspectiveCamera(36, width / height, 0.1, 40);
    this.camera.position.copy(this.camPosTarget);
    this.camera.lookAt(this.camLookCurrent);

    // Procedural Studio Environment (RoomEnvironment)
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const envScene = new RoomEnvironment();
    this.scene.environment = pmrem.fromScene(envScene, 0.04).texture;
    envScene.dispose();
    pmrem.dispose();

    // 3-Point Warm/Cool Studio Lighting Rig
    const hemiLight = new THREE.HemisphereLight(0x93c5fd, 0x1e293b, 0.65);
    this.scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfff1e6, 2.1);
    keyLight.position.set(2.8, 4.2, 3.4);
    keyLight.castShadow = !this.isSoftwareGl;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.near = 0.5;
    keyLight.shadow.camera.far = 14;
    keyLight.shadow.camera.left = -2.5;
    keyLight.shadow.camera.right = 2.5;
    keyLight.shadow.camera.top = 3;
    keyLight.shadow.camera.bottom = -1;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    this.scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x38bdf8, 1.45);
    rimLight.position.set(-3.0, 2.6, -2.5);
    this.scene.add(rimLight);

    const fillLight = new THREE.PointLight(0xfef3c7, 0.7, 10);
    fillLight.position.set(-2.0, 1.5, 2.4);
    this.scene.add(fillLight);

    // Studio Set Root
    this.rootGroup = new THREE.Group();
    this.scene.add(this.rootGroup);

    // Studio Floor + Accent Ring
    const floorGeo = new THREE.CylinderGeometry(6.5, 6.5, 0.08, 48);
    this.floorMat = new THREE.MeshStandardMaterial({
      color: 0x0f1522,
      roughness: 0.78,
      metalness: 0.15,
    });
    const floorMesh = new THREE.Mesh(floorGeo, this.floorMat);
    floorMesh.position.y = -0.04;
    floorMesh.receiveShadow = true;
    this.rootGroup.add(floorMesh);

    const ringGeo = new THREE.RingGeometry(1.42, 1.47, 64);
    const ringMat = new THREE.MeshStandardMaterial({
      color: 0xef4444,
      emissive: 0xef4444,
      emissiveIntensity: 0.65,
      roughness: 0.3,
      metalness: 0.8,
      side: THREE.DoubleSide,
    });
    this.accentRingMat = ringMat;
    const ringMesh = new THREE.Mesh(ringGeo, ringMat);
    ringMesh.rotation.x = -Math.PI / 2;
    ringMesh.position.y = 0.015;
    this.rootGroup.add(ringMesh);

    // Studio Backdrop Wall & Architectural Light Columns
    this.backdropPanelMat = new THREE.MeshStandardMaterial({
      color: 0x131b2b,
      roughness: 0.55,
      metalness: 0.35,
    });
    const backdropGeo = new THREE.BoxGeometry(5.6, 3.1, 0.12);
    const backdropMesh = new THREE.Mesh(backdropGeo, this.backdropPanelMat);
    backdropMesh.position.set(0, 1.55, -1.65);
    backdropMesh.receiveShadow = true;
    this.rootGroup.add(backdropMesh);

    const pillarGeo = new THREE.BoxGeometry(0.12, 3.2, 0.22);
    this.pillarMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.3,
      metalness: 0.85,
    });
    const leftPillar = new THREE.Mesh(pillarGeo, this.pillarMat);
    leftPillar.position.set(-2.7, 1.6, -1.56);
    const rightPillar = new THREE.Mesh(pillarGeo, this.pillarMat);
    rightPillar.position.set(2.7, 1.6, -1.56);
    this.rootGroup.add(leftPillar, rightPillar);

    // Broadcast Desk
    const deskGroup = new THREE.Group();
    const deskBaseGeo = new THREE.CylinderGeometry(
      0.95,
      1.08,
      0.78,
      32,
      1,
      false,
      -Math.PI * 0.42,
      Math.PI * 0.84
    );
    this.deskBaseMat = new THREE.MeshStandardMaterial({
      color: 0x161e2e,
      roughness: 0.65,
      metalness: 0.25,
      side: THREE.DoubleSide,
    });
    const deskBase = new THREE.Mesh(deskBaseGeo, this.deskBaseMat);
    deskBase.position.y = 0.39;
    deskBase.castShadow = true;
    deskBase.receiveShadow = true;
    deskGroup.add(deskBase);

    const deskTopGeo = new THREE.BoxGeometry(2.15, 0.06, 0.62);
    this.deskTopMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.22,
      metalness: 0.82,
    });
    const deskTop = new THREE.Mesh(deskTopGeo, this.deskTopMat);
    deskTop.position.set(0, 0.8, 0.42);
    deskTop.castShadow = true;
    deskTop.receiveShadow = true;
    deskGroup.add(deskTop);

    this.deskAccentMat = new THREE.MeshStandardMaterial({
      color: 0xef4444,
      emissive: 0xef4444,
      emissiveIntensity: 0.7,
      roughness: 0.25,
      metalness: 0.7,
    });
    const deskStrip = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.018, 0.02), this.deskAccentMat);
    deskStrip.position.set(0, 0.79, 0.735);
    deskGroup.add(deskStrip);

    // Studio Condenser Microphone on Desk
    const micStand = new THREE.Mesh(
      new THREE.CylinderGeometry(0.012, 0.02, 0.24, 12),
      new THREE.MeshStandardMaterial({ color: 0x64748b, metalness: 0.9, roughness: 0.2 })
    );
    micStand.position.set(0.36, 0.94, 0.45);
    const micHead = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.026, 0.045, 8, 16),
      new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.92, roughness: 0.18 })
    );
    micHead.position.set(0.36, 1.07, 0.45);
    micHead.rotation.z = 0.22;
    deskGroup.add(micStand, micHead);

    deskGroup.position.set(0, 0, 0.15);
    this.rootGroup.add(deskGroup);

    // Character PBR Materials
    this.skinMat = new THREE.MeshStandardMaterial({ color: 0xd9a07e, roughness: 0.58, metalness: 0.05 });
    this.suitMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.72, metalness: 0.12 });
    this.shirtMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.65, metalness: 0.04 });
    this.accentMat = new THREE.MeshStandardMaterial({
      color: 0xef4444,
      emissive: 0xef4444,
      emissiveIntensity: 0.22,
      roughness: 0.35,
      metalness: 0.45,
    });
    this.hairMat = new THREE.MeshStandardMaterial({ color: 0x231f20, roughness: 0.82, metalness: 0.08 });

    // Articulated 3D Character Group
    this.characterRoot = new THREE.Group();
    this.characterRoot.position.set(0, 0, 0);
    this.rootGroup.add(this.characterRoot);

    const waistMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.2, 0.48, 24), this.suitMat);
    waistMesh.position.y = 0.65;
    waistMesh.castShadow = true;
    this.characterRoot.add(waistMesh);

    this.torsoGroup = new THREE.Group();
    this.torsoGroup.position.set(0, 0.9, 0);
    this.characterRoot.add(this.torsoGroup);

    // Sculpted Torso / Outer Garment
    const chestMesh = new THREE.Mesh(new THREE.CapsuleGeometry(0.21, 0.24, 12, 24), this.suitMat);
    chestMesh.scale.set(1.18, 1.0, 0.72);
    chestMesh.position.y = 0.22;
    chestMesh.castShadow = true;
    this.torsoGroup.add(chestMesh);

    // Inner Shirt / Jersey Chest Core
    const shirtMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.125, 0.145, 0.26, 20), this.shirtMat);
    shirtMesh.position.set(0, 0.29, 0.09);
    shirtMesh.scale.set(0.95, 1, 0.65);
    this.torsoGroup.add(shirtMesh);

    // Classic Tie (used by Suit costume)
    this.tieMesh = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.2, 0.03), this.accentMat);
    this.tieMesh.position.set(0, 0.24, 0.16);
    this.torsoGroup.add(this.tieMesh);

    // 1) Suit Blazer Lapels
    this.suitLapelsGroup = new THREE.Group();
    const lapelGeo = new THREE.BoxGeometry(0.055, 0.24, 0.035);
    const leftLapel = new THREE.Mesh(lapelGeo, this.suitMat);
    leftLapel.position.set(-0.085, 0.27, 0.15);
    leftLapel.rotation.z = -0.22;
    const rightLapel = new THREE.Mesh(lapelGeo, this.suitMat);
    rightLapel.position.set(0.085, 0.27, 0.15);
    rightLapel.rotation.z = 0.22;
    this.suitLapelsGroup.add(leftLapel, rightLapel);
    this.torsoGroup.add(this.suitLapelsGroup);

    // 2) Sports Jersey Trim (V-collar + racing shoulder stripes)
    this.jerseyTrimGroup = new THREE.Group();
    const jerseyCollar = new THREE.Mesh(
      new THREE.TorusGeometry(0.115, 0.022, 10, 24, Math.PI * 1.35),
      this.accentMat
    );
    jerseyCollar.rotation.x = Math.PI / 2.2;
    jerseyCollar.rotation.z = Math.PI * 0.82;
    jerseyCollar.position.set(0, 0.41, 0.035);
    const stripeGeo = new THREE.BoxGeometry(0.14, 0.025, 0.08);
    const stripeL = new THREE.Mesh(stripeGeo, this.accentMat);
    stripeL.position.set(-0.2, 0.41, 0.01);
    stripeL.rotation.z = 0.26;
    const stripeR = new THREE.Mesh(stripeGeo, this.accentMat);
    stripeR.position.set(0.2, 0.41, 0.01);
    stripeR.rotation.z = -0.26;
    this.jerseyTrimGroup.add(jerseyCollar, stripeL, stripeR);
    this.torsoGroup.add(this.jerseyTrimGroup);

    // 3) Creator Tech Hoodie (sculpted hood rim + drawstrings)
    this.hoodieGroup = new THREE.Group();
    const hoodRim = new THREE.Mesh(
      new THREE.TorusGeometry(0.155, 0.048, 12, 24),
      this.suitMat
    );
    hoodRim.rotation.x = Math.PI * 0.42;
    hoodRim.position.set(0, 0.42, -0.04);
    const stringGeo = new THREE.CylinderGeometry(0.008, 0.008, 0.16, 8);
    const stringL = new THREE.Mesh(stringGeo, this.shirtMat);
    stringL.position.set(-0.042, 0.31, 0.16);
    const stringR = new THREE.Mesh(stringGeo, this.shirtMat);
    stringR.position.set(0.042, 0.31, 0.16);
    this.hoodieGroup.add(hoodRim, stringL, stringR);
    this.torsoGroup.add(this.hoodieGroup);

    // 4) Cyber Analyst Armor (pauldrons + chest reactor strip)
    this.armorGroup = new THREE.Group();
    const pauldronGeo = new THREE.SphereGeometry(0.11, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.65);
    const armorTrimMat = new THREE.MeshStandardMaterial({
      color: 0x334155,
      roughness: 0.28,
      metalness: 0.85,
    });
    const pauldronL = new THREE.Mesh(pauldronGeo, armorTrimMat);
    pauldronL.position.set(-0.25, 0.39, 0.01);
    pauldronL.rotation.z = 0.35;
    const pauldronR = new THREE.Mesh(pauldronGeo, armorTrimMat);
    pauldronR.position.set(0.25, 0.39, 0.01);
    pauldronR.rotation.z = -0.35;
    const armorBelt = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.028, 0.04), this.accentMat);
    armorBelt.position.set(0, 0.35, 0.155);
    this.armorGroup.add(pauldronL, pauldronR, armorBelt);
    this.torsoGroup.add(this.armorGroup);

    // 5) Documentary Field Jacket (high collar + pocket flaps)
    this.jacketGroup = new THREE.Group();
    const jacketCollar = new THREE.Mesh(
      new THREE.CylinderGeometry(0.115, 0.128, 0.09, 20, 1, true, Math.PI * 0.25, Math.PI * 1.5),
      this.suitMat
    );
    jacketCollar.position.set(0, 0.43, -0.01);
    const pocketGeo = new THREE.BoxGeometry(0.085, 0.06, 0.025);
    const pocketL = new THREE.Mesh(pocketGeo, this.shirtMat);
    pocketL.position.set(-0.125, 0.22, 0.155);
    const pocketR = new THREE.Mesh(pocketGeo, this.shirtMat);
    pocketR.position.set(0.125, 0.22, 0.155);
    this.jacketGroup.add(jacketCollar, pocketL, pocketR);
    this.torsoGroup.add(this.jacketGroup);

    // Chest Emblem / Jersey Crest / Photo Badge Plane
    this.chestEmblemMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.45,
      metalness: 0.1,
      transparent: true,
    });
    this.chestEmblemMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.15, 0.15), this.chestEmblemMat);
    this.chestEmblemMesh.position.set(0, 0.23, 0.172);
    this.torsoGroup.add(this.chestEmblemMesh);

    // Neck + Head Group
    const neckMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.075, 0.12, 16), this.skinMat);
    neckMesh.position.set(0, 0.45, 0);
    this.torsoGroup.add(neckMesh);

    this.headGroup = new THREE.Group();
    this.headGroup.position.set(0, 0.56, 0.01);
    this.torsoGroup.add(this.headGroup);

    // Upper Cranium
    this.craniumMesh = new THREE.Mesh(new THREE.SphereGeometry(0.155, 28, 24), this.skinMat);
    this.craniumMesh.scale.set(0.94, 1.08, 0.98);
    this.craniumMesh.position.y = 0.08;
    this.craniumMesh.castShadow = true;
    this.headGroup.add(this.craniumMesh);

    // Curved Own-Photo Face Mask Shell (hugged cleanly in front of cranium)
    const faceGeo = new THREE.PlaneGeometry(0.24, 0.25, 16, 16);
    const posAttr = faceGeo.attributes.position;
    const rx = 0.148;
    const ry = 0.168;
    const rz = 0.157;
    for (let i = 0; i < posAttr.count; i++) {
      const vx = posAttr.getX(i);
      const vy = posAttr.getY(i);
      const norm = (vx * vx) / (rx * rx) + (vy * vy) / (ry * ry);
      const vz = rz * Math.sqrt(Math.max(0.08, 1 - Math.min(0.92, norm)));
      posAttr.setZ(i, vz);
    }
    faceGeo.computeVertexNormals();
    this.facePhotoMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.62,
      metalness: 0.04,
      transparent: true,
      alphaTest: 0.04,
    });
    this.facePhotoMesh = new THREE.Mesh(faceGeo, this.facePhotoMat);
    this.facePhotoMesh.position.set(0, 0.082, 0);
    this.facePhotoMesh.visible = false;
    this.headGroup.add(this.facePhotoMesh);

    // Sculpted Hair Cap
    const hairTop = new THREE.Mesh(
      new THREE.SphereGeometry(0.162, 24, 18, 0, Math.PI * 2, 0, Math.PI * 0.58),
      this.hairMat
    );
    hairTop.position.set(0, 0.095, -0.01);
    hairTop.rotation.x = -0.22;
    hairTop.scale.set(0.96, 1.05, 1.02);
    this.headGroup.add(hairTop);

    // Animated Jaw / Mouth Assembly (driven by voiceLevel)
    this.jawGroup = new THREE.Group();
    this.jawGroup.position.set(0, -0.015, 0.09);
    this.headGroup.add(this.jawGroup);

    const mouthCavity = new THREE.Mesh(
      new THREE.BoxGeometry(0.068, 0.028, 0.03),
      new THREE.MeshStandardMaterial({ color: 0x3f1d28, roughness: 0.9 })
    );
    this.jawGroup.add(mouthCavity);

    const chinMesh = new THREE.Mesh(new THREE.SphereGeometry(0.062, 16, 12), this.skinMat);
    chinMesh.scale.set(1.2, 0.65, 0.85);
    chinMesh.position.set(0, -0.032, 0.005);
    this.jawGroup.add(chinMesh);

    // Eyes, Brows & Nose
    const eyeGeo = new THREE.SphereGeometry(0.019, 14, 14);
    const eyeMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.1, metalness: 0.2 });
    this.leftEye = new THREE.Mesh(eyeGeo, eyeMat);
    this.leftEye.position.set(-0.052, 0.088, 0.138);
    this.rightEye = new THREE.Mesh(eyeGeo, eyeMat);
    this.rightEye.position.set(0.052, 0.088, 0.138);
    this.headGroup.add(this.leftEye, this.rightEye);

    const browGeo = new THREE.BoxGeometry(0.042, 0.01, 0.014);
    this.leftBrow = new THREE.Mesh(browGeo, this.hairMat);
    this.leftBrow.position.set(-0.052, 0.122, 0.144);
    this.rightBrow = new THREE.Mesh(browGeo, this.hairMat);
    this.rightBrow.position.set(0.052, 0.122, 0.144);
    this.headGroup.add(this.leftBrow, this.rightBrow);

    this.noseMesh = new THREE.Mesh(new THREE.ConeGeometry(0.016, 0.045, 10), this.skinMat);
    this.noseMesh.position.set(0, 0.055, 0.155);
    this.noseMesh.rotation.x = 0.35;
    this.headGroup.add(this.noseMesh);

    // Eyewear: Clear Glasses
    this.glassesGroup = new THREE.Group();
    const frameMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, metalness: 0.85, roughness: 0.2 });
    const leftRim = new THREE.Mesh(new THREE.TorusGeometry(0.032, 0.004, 8, 20), frameMat);
    leftRim.position.set(-0.052, 0.088, 0.155);
    const rightRim = new THREE.Mesh(new THREE.TorusGeometry(0.032, 0.004, 8, 20), frameMat);
    rightRim.position.set(0.052, 0.088, 0.155);
    const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.005, 0.005), frameMat);
    bridge.position.set(0, 0.092, 0.156);
    this.glassesGroup.add(leftRim, rightRim, bridge);
    this.headGroup.add(this.glassesGroup);

    // Eyewear: Tinted Studio Shades
    this.shadesGroup = new THREE.Group();
    const lensMat = new THREE.MeshPhysicalMaterial({
      color: 0x09090b,
      roughness: 0.1,
      metalness: 0.85,
      clearcoat: 1,
    });
    const lensL = new THREE.Mesh(new THREE.BoxGeometry(0.062, 0.04, 0.012), lensMat);
    lensL.position.set(-0.052, 0.088, 0.158);
    const lensR = new THREE.Mesh(new THREE.BoxGeometry(0.062, 0.04, 0.012), lensMat);
    lensR.position.set(0.052, 0.088, 0.158);
    const shadeBar = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.009, 0.012), this.accentMat);
    shadeBar.position.set(0, 0.106, 0.159);
    this.shadesGroup.add(lensL, lensR, shadeBar);
    this.headGroup.add(this.shadesGroup);

    // Headwear / Eyewear: Cyber Visor
    this.visorGroup = new THREE.Group();
    const visorMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.168, 0.168, 0.055, 24, 1, true, -Math.PI * 0.32, Math.PI * 0.64),
      new THREE.MeshPhysicalMaterial({
        color: 0x38bdf8,
        emissive: 0x0284c7,
        emissiveIntensity: 0.45,
        roughness: 0.12,
        metalness: 0.85,
        transparent: true,
        opacity: 0.82,
        side: THREE.DoubleSide,
      })
    );
    visorMesh.position.set(0, 0.09, 0.005);
    this.visorGroup.add(visorMesh);
    this.headGroup.add(this.visorGroup);

    // Headwear: Studio Headset
    this.headsetGroup = new THREE.Group();
    const bandMat = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.85, roughness: 0.25 });
    const headband = new THREE.Mesh(new THREE.TorusGeometry(0.165, 0.012, 10, 28, Math.PI), bandMat);
    headband.position.set(0, 0.1, 0);
    const earCupL = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, 0.03, 16), this.accentMat);
    earCupL.rotation.z = Math.PI / 2;
    earCupL.position.set(-0.16, 0.07, 0);
    const earCupR = earCupL.clone();
    earCupR.position.set(0.16, 0.07, 0);
    this.headsetGroup.add(headband, earCupL, earCupR);
    this.headGroup.add(this.headsetGroup);

    // Headwear: Creator Snapback Cap
    this.capGroup = new THREE.Group();
    const capCrown = new THREE.Mesh(
      new THREE.SphereGeometry(0.168, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.52),
      this.suitMat
    );
    capCrown.position.set(0, 0.112, -0.005);
    capCrown.scale.set(0.97, 0.96, 1.04);
    const capBrim = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.016, 0.15), this.accentMat);
    capBrim.position.set(0, 0.145, 0.16);
    capBrim.rotation.x = 0.08;
    this.capGroup.add(capCrown, capBrim);
    this.headGroup.add(this.capGroup);

    // Headwear: Championship Gold Crown Band
    this.crownBandGroup = new THREE.Group();
    const crownRing = new THREE.Mesh(new THREE.TorusGeometry(0.156, 0.015, 10, 28), this.accentMat);
    crownRing.rotation.x = Math.PI / 2 - 0.18;
    crownRing.position.set(0, 0.17, -0.005);
    const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.025), this.accentMat);
    gem.position.set(0, 0.2, 0.145);
    this.crownBandGroup.add(crownRing, gem);
    this.headGroup.add(this.crownBandGroup);

    // Articulated Arms
    this.leftShoulder = new THREE.Group();
    this.leftShoulder.position.set(-0.27, 0.36, 0);
    this.torsoGroup.add(this.leftShoulder);

    const upperArmGeo = new THREE.CapsuleGeometry(0.056, 0.2, 8, 16);
    const leftUpper = new THREE.Mesh(upperArmGeo, this.suitMat);
    leftUpper.position.set(0, -0.13, 0);
    leftUpper.castShadow = true;
    this.leftShoulder.add(leftUpper);

    this.leftElbow = new THREE.Group();
    this.leftElbow.position.set(0, -0.26, 0);
    this.leftShoulder.add(this.leftElbow);

    const forearmGeo = new THREE.CapsuleGeometry(0.046, 0.19, 8, 16);
    const leftFore = new THREE.Mesh(forearmGeo, this.suitMat);
    leftFore.position.set(0, -0.11, 0);
    leftFore.castShadow = true;
    this.leftElbow.add(leftFore);

    const handGeo = new THREE.SphereGeometry(0.048, 14, 14);
    const leftHand = new THREE.Mesh(handGeo, this.skinMat);
    leftHand.scale.set(0.9, 1.15, 0.7);
    leftHand.position.set(0, -0.24, 0);
    this.leftElbow.add(leftHand);

    this.rightShoulder = new THREE.Group();
    this.rightShoulder.position.set(0.27, 0.36, 0);
    this.torsoGroup.add(this.rightShoulder);

    const rightUpper = new THREE.Mesh(upperArmGeo, this.suitMat);
    rightUpper.position.set(0, -0.13, 0);
    rightUpper.castShadow = true;
    this.rightShoulder.add(rightUpper);

    this.rightElbow = new THREE.Group();
    this.rightElbow.position.set(0, -0.26, 0);
    this.rightShoulder.add(this.rightElbow);

    const rightFore = new THREE.Mesh(forearmGeo, this.suitMat);
    rightFore.position.set(0, -0.11, 0);
    rightFore.castShadow = true;
    this.rightElbow.add(rightFore);

    const rightHand = new THREE.Mesh(handGeo, this.skinMat);
    rightHand.scale.set(0.9, 1.15, 0.7);
    rightHand.position.set(0, -0.24, 0);
    this.rightElbow.add(rightHand);

    // Apply initial look & stage palette
    this.applyAppearance();
    this.applyStageTheme(this.state.appTheme ?? 'default');

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.resize(width, height);
    this.animate();
  }

  public updateState(partial: Partial<StageState>) {
    const prevArch = this.state.archetype;
    const prevAccent = this.state.accentColor;
    const prevCostume = this.state.costume;
    const prevPhoto = this.state.photoDataUrl;
    const prevTheme = this.state.appTheme;

    this.state = { ...this.state, ...partial };

    const appearanceChanged =
      this.state.archetype !== prevArch ||
      this.state.accentColor !== prevAccent ||
      this.state.costume !== prevCostume ||
      this.state.photoDataUrl !== prevPhoto;

    if (appearanceChanged) {
      this.applyAppearance();
    }
    if (this.state.appTheme !== prevTheme) {
      this.applyStageTheme(this.state.appTheme ?? 'default');
    }
    this.evaluateCameraTargets();
  }

  public setVoiceLevel(level: number) {
    this.state.voiceLevel = level;
  }

  public setCameraTimelineProgress(progress: number, instant = false) {
    const clamped = THREE.MathUtils.clamp(progress, 0, 1);
    this.state.cameraProgress = clamped;
    this.evaluateCameraTargets();
    if (instant) {
      this.glideActive = false;
      this.camera.position.copy(this.camPosTarget);
      this.camLookCurrent.copy(this.camLookTarget);
      this.camera.lookAt(this.camLookCurrent);
      if (Math.abs(this.camera.fov - this.camFovTarget) > 0.01) {
        this.camera.fov = this.camFovTarget;
        this.camera.updateProjectionMatrix();
      }
    }
  }

  public triggerCameraGlide(durationSec = 0.75) {
    this.glideFromPos.copy(this.camera.position);
    this.glideFromLook.copy(this.camLookCurrent);
    this.glideFromFov = this.camera.fov;
    this.glideElapsed = 0;
    this.glideDuration = THREE.MathUtils.clamp(durationSec, 0.25, 1.8);
    this.glideActive = true;
  }

  private applyStageTheme(theme: AppTheme) {
    if (theme === 'light') {
      this.scene.background = new THREE.Color(0xdbe4f0);
      this.scene.fog = new THREE.FogExp2(0xdbe4f0, 0.042);
      this.floorMat.color.setHex(0xcbd5e1);
      this.backdropPanelMat.color.setHex(0xe2e8f0);
      this.pillarMat.color.setHex(0x94a3b8);
      this.deskBaseMat.color.setHex(0x64748b);
      this.deskTopMat.color.setHex(0x475569);
    } else if (theme === 'dark') {
      this.scene.background = new THREE.Color(0x030407);
      this.scene.fog = new THREE.FogExp2(0x030407, 0.068);
      this.floorMat.color.setHex(0x07090f);
      this.backdropPanelMat.color.setHex(0x0b101b);
      this.pillarMat.color.setHex(0x141a26);
      this.deskBaseMat.color.setHex(0x0d121d);
      this.deskTopMat.color.setHex(0x141b29);
    } else {
      this.scene.background = new THREE.Color(0x0b0f17);
      this.scene.fog = new THREE.FogExp2(0x0b0f17, 0.065);
      this.floorMat.color.setHex(0x0f1522);
      this.backdropPanelMat.color.setHex(0x131b2b);
      this.pillarMat.color.setHex(0x1e293b);
      this.deskBaseMat.color.setHex(0x161e2e);
      this.deskTopMat.color.setHex(0x1e293b);
    }
  }

  private applyAppearance() {
    const baseLook = ARCHETYPE_LOOKS[this.state.archetype] ?? ARCHETYPE_LOOKS.alex;
    const costume = this.state.costume;

    if (costume) {
      this.skinMat.color.set(costume.skinColor || '#d9a07e');
      this.suitMat.color.set(costume.suitColor || '#1e293b');
      this.shirtMat.color.set(costume.shirtColor || '#f1f5f9');
      this.hairMat.color.set(costume.hairColor || '#231f20');
    } else {
      this.skinMat.color.setHex(baseLook.skin);
      this.suitMat.color.setHex(baseLook.suit);
      this.shirtMat.color.setHex(baseLook.shirt);
      this.hairMat.color.setHex(baseLook.hair);
    }

    const effectiveAccent = costume?.accentColor || this.state.accentColor || '#ef4444';
    const parsedAccent = new THREE.Color(effectiveAccent);
    this.accentMat.color.copy(parsedAccent);
    this.accentMat.emissive.copy(parsedAccent);
    this.accentRingMat.color.copy(parsedAccent);
    this.accentRingMat.emissive.copy(parsedAccent);
    this.deskAccentMat.color.copy(parsedAccent);
    this.deskAccentMat.emissive.copy(parsedAccent);

    const outfitStyle: CostumeOutfitStyle = costume?.outfitStyle ?? baseLook.outfitStyle;
    const headwear: CostumeHeadwear = costume?.headwear ?? baseLook.headwear;
    const eyewear: CostumeEyewear = costume?.eyewear ?? baseLook.eyewear;
    const badgeText = costume?.badgeText ?? baseLook.badgeText;
    const photoMode: CostumePhotoMode = costume?.photoMode ?? 'none';

    // Toggle 3D outfit geometry silhouettes
    this.suitLapelsGroup.visible = outfitStyle === 'suit';
    this.tieMesh.visible = outfitStyle === 'suit';
    this.jerseyTrimGroup.visible = outfitStyle === 'jersey';
    this.hoodieGroup.visible = outfitStyle === 'hoodie';
    this.armorGroup.visible = outfitStyle === 'armor';
    this.jacketGroup.visible = outfitStyle === 'jacket';

    // Toggle Headwear & Eyewear
    this.headsetGroup.visible = headwear === 'headset';
    this.capGroup.visible = headwear === 'cap';
    this.crownBandGroup.visible = headwear === 'crown_band';

    this.glassesGroup.visible = eyewear === 'glasses';
    this.shadesGroup.visible = eyewear === 'shades';
    this.visorGroup.visible = eyewear === 'visor' || headwear === 'cyber_visor';

    void this.rebuildTextures(
      outfitStyle,
      badgeText,
      effectiveAccent,
      costume?.shirtColor || `#${new THREE.Color(baseLook.shirt).getHexString()}`,
      photoMode,
      this.state.photoDataUrl
    );
  }

  private loadImageElement(src: string): Promise<HTMLImageElement> {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('Failed to decode costume photo'));
      img.src = src;
    });
  }

  private async rebuildTextures(
    outfitStyle: CostumeOutfitStyle,
    badgeText: string,
    accentHex: string,
    shirtHex: string,
    photoMode: CostumePhotoMode,
    photoDataUrl: string | null
  ) {
    const seq = ++this.textureBuildSeq;
    let photoImg: HTMLImageElement | null = null;

    if (photoDataUrl && photoMode !== 'none') {
      try {
        photoImg = await this.loadImageElement(photoDataUrl);
      } catch {
        photoImg = null;
      }
    }

    if (this.disposed || seq !== this.textureBuildSeq) return;

    // 1. Face Photo Portrait Texture
    const useFacePhoto = Boolean(photoImg && (photoMode === 'face' || photoMode === 'both'));
    this.facePhotoActive = useFacePhoto;
    this.facePhotoMesh.visible = useFacePhoto;
    this.leftEye.visible = !useFacePhoto;
    this.rightEye.visible = !useFacePhoto;
    this.leftBrow.visible = !useFacePhoto;
    this.rightBrow.visible = !useFacePhoto;
    this.noseMesh.visible = !useFacePhoto;

    if (useFacePhoto && photoImg) {
      const faceCanvas = document.createElement('canvas');
      faceCanvas.width = 512;
      faceCanvas.height = 512;
      const fctx = faceCanvas.getContext('2d');
      if (fctx) {
        fctx.clearRect(0, 0, 512, 512);
        fctx.save();
        fctx.beginPath();
        fctx.ellipse(256, 256, 224, 236, 0, 0, Math.PI * 2);
        fctx.clip();
        fctx.drawImage(photoImg, 0, 0, 512, 512);

        // Soft studio lighting vignette at rim so portrait blends seamlessly with 3D head
        const edgeGrad = fctx.createRadialGradient(256, 256, 155, 256, 256, 236);
        edgeGrad.addColorStop(0, 'rgba(0,0,0,0)');
        edgeGrad.addColorStop(0.75, 'rgba(0,0,0,0.08)');
        edgeGrad.addColorStop(1, 'rgba(0,0,0,0.42)');
        fctx.fillStyle = edgeGrad;
        fctx.fillRect(0, 0, 512, 512);
        fctx.restore();

        const nextFaceTex = new THREE.CanvasTexture(faceCanvas);
        nextFaceTex.colorSpace = THREE.SRGBColorSpace;
        nextFaceTex.anisotropy = this.renderer.capabilities.getMaxAnisotropy();
        nextFaceTex.needsUpdate = true;

        this.facePhotoTexture?.dispose();
        this.facePhotoTexture = nextFaceTex;
        this.facePhotoMat.map = nextFaceTex;
        this.facePhotoMat.needsUpdate = true;
      }
    } else if (this.facePhotoTexture) {
      this.facePhotoMat.map = null;
      this.facePhotoMat.needsUpdate = true;
      this.facePhotoTexture.dispose();
      this.facePhotoTexture = null;
    }

    // 2. Chest Badge / Jersey Crest Texture
    const useBadgePhoto = Boolean(photoImg && (photoMode === 'badge' || photoMode === 'both'));
    const showBadge = useBadgePhoto || outfitStyle !== 'suit' || Boolean(badgeText.trim());
    this.chestEmblemMesh.visible = showBadge;

    if (showBadge) {
      const bCanvas = document.createElement('canvas');
      bCanvas.width = 256;
      bCanvas.height = 256;
      const bctx = bCanvas.getContext('2d');
      if (bctx) {
        bctx.clearRect(0, 0, 256, 256);

        // Shield / Crest card
        bctx.fillStyle = shirtHex;
        bctx.beginPath();
        bctx.roundRect(18, 18, 220, 220, 32);
        bctx.fill();

        bctx.lineWidth = 10;
        bctx.strokeStyle = accentHex;
        bctx.stroke();

        if (useBadgePhoto && photoImg) {
          bctx.save();
          bctx.beginPath();
          bctx.roundRect(32, 30, 192, badgeText.trim() ? 142 : 196, 22);
          bctx.clip();
          bctx.drawImage(photoImg, 32, 30, 192, badgeText.trim() ? 142 : 196);
          bctx.restore();
        } else {
          // Bold sports jersey stripes or studio crest pattern
          bctx.fillStyle = accentHex;
          bctx.fillRect(28, 32, 200, 26);
          bctx.fillRect(28, 198, 200, 26);
        }

        const label = badgeText.trim().slice(0, 14).toUpperCase();
        if (label) {
          bctx.fillStyle = useBadgePhoto ? 'rgba(15, 23, 42, 0.9)' : 'transparent';
          if (useBadgePhoto) {
            bctx.fillRect(28, 178, 200, 48);
          }
          bctx.fillStyle = '#ffffff';
          const fontSize = label.length <= 3 ? 84 : label.length <= 7 ? 42 : 26;
          bctx.font = `800 ${fontSize}px "Outfit", sans-serif`;
          bctx.textAlign = 'center';
          bctx.textBaseline = 'middle';
          bctx.fillText(label, 128, useBadgePhoto ? 202 : 128);
        }

        const nextBadgeTex = new THREE.CanvasTexture(bCanvas);
        nextBadgeTex.colorSpace = THREE.SRGBColorSpace;
        nextBadgeTex.anisotropy = this.renderer.capabilities.getMaxAnisotropy();
        nextBadgeTex.needsUpdate = true;

        this.chestEmblemTexture?.dispose();
        this.chestEmblemTexture = nextBadgeTex;
        this.chestEmblemMat.map = nextBadgeTex;
        this.chestEmblemMat.needsUpdate = true;
      }
    }
  }

  private writePresetPose(
    preset: CameraPreset,
    outPos: THREE.Vector3,
    outLook: THREE.Vector3
  ): number {
    switch (preset) {
      case 'closeup':
        outPos.set(0.08, 1.56, 2.05);
        outLook.set(0, 1.48, 0.05);
        return 33;
      case 'wide':
        outPos.set(0.35, 1.68, 4.15);
        outLook.set(0, 1.25, 0);
        return 39;
      case 'over_shoulder':
        outPos.set(-1.15, 1.64, 2.75);
        outLook.set(0.1, 1.4, 0);
        return 35;
      case 'medium':
      default:
        outPos.set(0.15, 1.52, 3.05);
        outLook.set(0, 1.35, 0);
        return 36;
    }
  }

  private evaluateCameraTargets() {
    const motion = this.state.cameraMotion;
    if (!motion) {
      this.camFovTarget = this.writePresetPose(
        this.state.cameraPreset,
        this.camPosTarget,
        this.camLookTarget
      );
      return;
    }

    const startFov = this.writePresetPose(
      motion.startPreset ?? this.state.cameraPreset,
      this.camStartPos,
      this.camStartLook
    );
    const endFovBase = this.writePresetPose(
      motion.endPreset ?? motion.startPreset ?? this.state.cameraPreset,
      this.camEndPos,
      this.camEndLook
    );

    const progress = THREE.MathUtils.clamp(this.state.cameraProgress ?? 0, 0, 1);
    const u = applyCameraEasing(progress, motion.easing ?? 'cinematic');

    this.camPosTarget.lerpVectors(this.camStartPos, this.camEndPos, u);
    this.camLookTarget.lerpVectors(this.camStartLook, this.camEndLook, u);

    // Apply lateral pan, vertical crane/tilt, and curved orbit arc offsets
    const panTravel = (u - 0.35) * THREE.MathUtils.clamp(motion.panAmount, -1, 1);
    const tiltTravel = (u - 0.35) * THREE.MathUtils.clamp(motion.tiltAmount, -1, 1);

    this.camPosTarget.x += panTravel * 0.85;
    this.camLookTarget.x += panTravel * 0.18;

    this.camPosTarget.y += tiltTravel * 0.42;
    this.camLookTarget.y += tiltTravel * 0.14;

    if (motion.motionStyle === 'orbit_arc') {
      const arcBell = Math.sin(u * Math.PI);
      this.camPosTarget.z -= arcBell * 0.24;
      this.camPosTarget.x += arcBell * (motion.panAmount >= 0 ? 0.16 : -0.16);
    }

    const endFov = THREE.MathUtils.clamp(
      endFovBase + THREE.MathUtils.clamp(motion.zoomDelta, -12, 12),
      22,
      52
    );
    this.camFovTarget = THREE.MathUtils.lerp(startFov, endFov, u);
  }

  public resize(width: number, height: number) {
    if (this.disposed || width <= 0 || height <= 0) return;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height, false);
  }

  private animate = () => {
    if (this.disposed) return;

    const dt = Math.min(this.clock.getDelta(), 0.05);
    const t = this.clock.getElapsedTime();
    const voice = THREE.MathUtils.clamp(this.state.voiceLevel, 0, 1);

    this.evaluateCameraTargets();

    let desiredFov = this.camFovTarget;
    let followSpeed = 5.4;

    if (this.glideActive) {
      this.glideElapsed += dt;
      const rawG = THREE.MathUtils.clamp(
        this.glideElapsed / Math.max(0.2, this.glideDuration),
        0,
        1
      );
      // Smooth quintic blend from outgoing scene's live world pose into incoming scene trajectory
      const g = rawG * rawG * rawG * (rawG * (rawG * 6 - 15) + 10);
      this.camDesiredPos.lerpVectors(this.glideFromPos, this.camPosTarget, g);
      this.camDesiredLook.lerpVectors(this.glideFromLook, this.camLookTarget, g);
      desiredFov = THREE.MathUtils.lerp(this.glideFromFov, this.camFovTarget, g);
      followSpeed = 12;
      if (rawG >= 1) {
        this.glideActive = false;
      }
    } else {
      this.camDesiredPos.copy(this.camPosTarget);
      this.camDesiredLook.copy(this.camLookTarget);
    }

    this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, this.camDesiredPos.x, followSpeed, dt);
    this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, this.camDesiredPos.y, followSpeed, dt);
    this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, this.camDesiredPos.z, followSpeed, dt);
    this.camLookCurrent.x = THREE.MathUtils.damp(this.camLookCurrent.x, this.camDesiredLook.x, followSpeed + 0.5, dt);
    this.camLookCurrent.y = THREE.MathUtils.damp(this.camLookCurrent.y, this.camDesiredLook.y, followSpeed + 0.5, dt);
    this.camLookCurrent.z = THREE.MathUtils.damp(this.camLookCurrent.z, this.camDesiredLook.z, followSpeed + 0.5, dt);
    this.camera.lookAt(this.camLookCurrent);

    const nextFov = THREE.MathUtils.damp(this.camera.fov, desiredFov, followSpeed, dt);
    if (Math.abs(nextFov - this.camera.fov) > 0.01) {
      this.camera.fov = nextFov;
      this.camera.updateProjectionMatrix();
    }

    // Natural Blinking (when stylized 3D eyes are visible)
    this.blinkTimer += dt;
    if (this.blinkTimer > 3.6) {
      this.blinkAmount = Math.min(1, this.blinkAmount + dt * 16);
      if (this.blinkTimer > 3.74) {
        this.blinkTimer = 0;
      }
    } else {
      this.blinkAmount = Math.max(0, this.blinkAmount - dt * 14);
    }
    const eyeScaleY = 1 - this.blinkAmount * 0.88;
    this.leftEye.scale.y = eyeScaleY;
    this.rightEye.scale.y = eyeScaleY;

    // Real-Time Lip-Sync Jaw & Speech Micro-Motion driven by Web Audio voice amplitude
    const jawDrop = voice * 0.028 + (voice > 0.05 ? Math.sin(t * 28) * 0.008 * voice : 0);
    this.jawGroup.position.y = THREE.MathUtils.damp(this.jawGroup.position.y, -0.015 - jawDrop, 22, dt);
    if (this.facePhotoActive) {
      // Subtle expressive squash/stretch speech bounce on custom photo face + visible jaw articulation
      const faceScaleY = 1 + voice * 0.035 + (voice > 0.05 ? Math.sin(t * 24) * 0.015 * voice : 0);
      this.facePhotoMesh.scale.set(1 - voice * 0.015, faceScaleY, 1);
    } else {
      this.facePhotoMesh.scale.set(1, 1, 1);
    }

    // Mood-based Procedural Body & Arm Kinematics
    let targetTorsoLean = 0.03;
    let targetTorsoYaw = Math.sin(t * 0.8) * 0.05;
    let targetHeadPitch = Math.sin(t * 1.4) * 0.03 - voice * 0.05;
    let targetHeadYaw = Math.sin(t * 0.9) * 0.08;
    let targetBrowY = 0.122 + voice * 0.008;

    let lShoulderX = -0.38;
    let lShoulderZ = 0.14;
    let lElbowX = -1.05;
    let rShoulderX = -0.42;
    let rShoulderZ = -0.16;
    let rElbowX = -1.1;

    if (this.state.mood === 'excited') {
      targetTorsoLean = 0.07 + Math.sin(t * 3.2) * 0.02;
      targetHeadPitch = Math.sin(t * 4.0) * 0.05 - voice * 0.08;
      lShoulderX = -0.72 - Math.sin(t * 3.8) * 0.18 * (0.4 + voice);
      lShoulderZ = 0.34;
      lElbowX = -1.25;
      rShoulderX = -0.72 + Math.sin(t * 3.8) * 0.18 * (0.4 + voice);
      rShoulderZ = -0.34;
      rElbowX = -1.25;
      targetBrowY = 0.128 + voice * 0.01;
    } else if (this.state.mood === 'analytical') {
      targetTorsoYaw = -0.1 + Math.sin(t * 0.7) * 0.04;
      targetHeadYaw = 0.12 + Math.sin(t * 1.1) * 0.06;
      lShoulderX = -0.25;
      lElbowX = -0.8;
      rShoulderX = -0.82 - voice * 0.16;
      rShoulderZ = -0.22;
      rElbowX = -1.35 + Math.sin(t * 2.6) * 0.12 * (0.3 + voice);
    } else if (this.state.mood === 'breaking') {
      targetTorsoLean = 0.1;
      targetHeadPitch = -0.04 + Math.sin(t * 3.0) * 0.03;
      lShoulderX = -0.62 - Math.sin(t * 4.5) * 0.14 * (0.35 + voice);
      lElbowX = -1.15;
      rShoulderX = -0.65 - Math.cos(t * 4.5) * 0.14 * (0.35 + voice);
      rElbowX = -1.15;
    } else {
      lShoulderX = -0.45 - Math.sin(t * 2.2) * 0.12 * (0.35 + voice);
      lElbowX = -1.12 + Math.cos(t * 2.2) * 0.08;
      rShoulderX = -0.48 - Math.cos(t * 2.0) * 0.12 * (0.35 + voice);
      rElbowX = -1.15 + Math.sin(t * 2.0) * 0.08;
    }

    // Breathing + Smooth Joint Damping
    this.torsoGroup.position.y = 0.9 + Math.sin(t * 1.7) * 0.008;
    this.torsoGroup.rotation.x = THREE.MathUtils.damp(this.torsoGroup.rotation.x, targetTorsoLean, 6, dt);
    this.torsoGroup.rotation.y = THREE.MathUtils.damp(this.torsoGroup.rotation.y, targetTorsoYaw, 5, dt);

    this.headGroup.rotation.x = THREE.MathUtils.damp(this.headGroup.rotation.x, targetHeadPitch, 8, dt);
    this.headGroup.rotation.y = THREE.MathUtils.damp(this.headGroup.rotation.y, targetHeadYaw, 7, dt);
    this.leftBrow.position.y = THREE.MathUtils.damp(this.leftBrow.position.y, targetBrowY, 10, dt);
    this.rightBrow.position.y = THREE.MathUtils.damp(this.rightBrow.position.y, targetBrowY, 10, dt);

    this.leftShoulder.rotation.x = THREE.MathUtils.damp(this.leftShoulder.rotation.x, lShoulderX, 8, dt);
    this.leftShoulder.rotation.z = THREE.MathUtils.damp(this.leftShoulder.rotation.z, lShoulderZ, 8, dt);
    this.leftElbow.rotation.x = THREE.MathUtils.damp(this.leftElbow.rotation.x, lElbowX, 8, dt);

    this.rightShoulder.rotation.x = THREE.MathUtils.damp(this.rightShoulder.rotation.x, rShoulderX, 8, dt);
    this.rightShoulder.rotation.z = THREE.MathUtils.damp(this.rightShoulder.rotation.z, rShoulderZ, 8, dt);
    this.rightElbow.rotation.x = THREE.MathUtils.damp(this.rightElbow.rotation.x, rElbowX, 8, dt);

    this.renderer.render(this.scene, this.camera);

    if (this.isSoftwareGl) {
      this.afterDraw(() => {
        if (!this.disposed) this.rafId = window.setTimeout(this.animate, 0);
      });
    } else {
      this.rafId = requestAnimationFrame(this.animate);
    }
  };

  private afterDraw(cb: () => void) {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (!gl || typeof gl.fenceSync !== 'function') {
      this.rafId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) return;
      const status = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (status === gl.UNSIGNALED) {
        this.rafId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.rafId = window.setTimeout(cb, 75);
      }
    };
    this.rafId = window.setTimeout(poll, 5);
  }

  public dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.rafId);
    clearTimeout(this.rafId);
    this.facePhotoTexture?.dispose();
    this.chestEmblemTexture?.dispose();
    this.scene.environment?.dispose();
    this.scene.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        mesh.geometry?.dispose();
        if (Array.isArray(mesh.material)) {
          mesh.material.forEach((m) => m.dispose());
        } else {
          mesh.material?.dispose();
        }
      }
    });
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
