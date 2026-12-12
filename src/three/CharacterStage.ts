import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { CameraPreset, CharacterArchetype, CharacterMood } from '../types';

interface CharacterLook {
  skin: number;
  suit: number;
  shirt: number;
  accent: number;
  hair: number;
  visorColor: number;
  hasVisor: boolean;
  hasGlasses: boolean;
  hasHeadset: boolean;
  deskTint: number;
}

const ARCHETYPE_LOOKS: Record<CharacterArchetype, CharacterLook> = {
  alex: {
    skin: 0xd9a07e,
    suit: 0x1e293b,
    shirt: 0xf1f5f9,
    accent: 0xef4444,
    hair: 0x231f20,
    visorColor: 0x38bdf8,
    hasVisor: false,
    hasGlasses: true,
    hasHeadset: true,
    deskTint: 0x111827,
  },
  nova: {
    skin: 0xc68b6b,
    suit: 0x0f172a,
    shirt: 0x334155,
    accent: 0x38bdf8,
    hair: 0x0f172a,
    visorColor: 0x38bdf8,
    hasVisor: true,
    hasGlasses: false,
    hasHeadset: true,
    deskTint: 0x0b1120,
  },
  orion: {
    skin: 0xe2b49a,
    suit: 0x292524,
    shirt: 0x1c1917,
    accent: 0xf59e0b,
    hair: 0x44403c,
    visorColor: 0xf59e0b,
    hasVisor: false,
    hasGlasses: true,
    hasHeadset: false,
    deskTint: 0x1c1917,
  },
  vega: {
    skin: 0x9c6644,
    suit: 0x18181b,
    shirt: 0x27272a,
    accent: 0xf97316,
    hair: 0x18181b,
    visorColor: 0xf97316,
    hasVisor: false,
    hasGlasses: false,
    hasHeadset: true,
    deskTint: 0x141418,
  },
};

export interface StageState {
  archetype: CharacterArchetype;
  mood: CharacterMood;
  cameraPreset: CameraPreset;
  voiceLevel: number; // 0..1 from Web Audio AnalyserNode
  accentColor: string;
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
  private leftEye: THREE.Mesh;
  private rightEye: THREE.Mesh;
  private leftBrow: THREE.Mesh;
  private rightBrow: THREE.Mesh;
  private leftShoulder: THREE.Group;
  private leftElbow: THREE.Group;
  private rightShoulder: THREE.Group;
  private rightElbow: THREE.Group;
  private backdropPanelMat: THREE.MeshStandardMaterial;
  private accentRingMat: THREE.MeshStandardMaterial;
  private deskAccentMat: THREE.MeshStandardMaterial;

  // Materials swapped on archetype change
  private skinMat: THREE.MeshStandardMaterial;
  private suitMat: THREE.MeshStandardMaterial;
  private shirtMat: THREE.MeshStandardMaterial;
  private accentMat: THREE.MeshStandardMaterial;
  private hairMat: THREE.MeshStandardMaterial;
  private visorGroup: THREE.Group;
  private glassesGroup: THREE.Group;
  private headsetGroup: THREE.Group;

  private state: StageState = {
    archetype: 'alex',
    mood: 'explain',
    cameraPreset: 'medium',
    voiceLevel: 0,
    accentColor: '#ef4444',
  };

  private clock = new THREE.Clock();
  private rafId = 0;
  private disposed = false;
  private blinkTimer = 0;
  private blinkAmount = 0;

  // Pre-allocated camera target vectors (zero GC in loop)
  private camPosTarget = new THREE.Vector3(0, 1.52, 3.15);
  private camLookTarget = new THREE.Vector3(0, 1.32, 0);
  private camLookCurrent = new THREE.Vector3(0, 1.32, 0);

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
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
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

    // Studio Floor + Subtle Grid Disc + Contact Shadow
    const floorGeo = new THREE.CylinderGeometry(6.5, 6.5, 0.08, 48);
    const floorMat = new THREE.MeshStandardMaterial({
      color: 0x0f1522,
      roughness: 0.78,
      metalness: 0.15,
    });
    const floorMesh = new THREE.Mesh(floorGeo, floorMat);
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
    const pillarMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.3,
      metalness: 0.85,
    });
    const leftPillar = new THREE.Mesh(pillarGeo, pillarMat);
    leftPillar.position.set(-2.7, 1.6, -1.56);
    const rightPillar = new THREE.Mesh(pillarGeo, pillarMat);
    rightPillar.position.set(2.7, 1.6, -1.56);
    this.rootGroup.add(leftPillar, rightPillar);

    // Broadcast Desk (bottom-center pivot)
    const deskGroup = new THREE.Group();
    const deskBaseGeo = new THREE.CylinderGeometry(0.95, 1.08, 0.78, 32, 1, false, -Math.PI * 0.42, Math.PI * 0.84);
    const deskBaseMat = new THREE.MeshStandardMaterial({
      color: 0x161e2e,
      roughness: 0.65,
      metalness: 0.25,
      side: THREE.DoubleSide,
    });
    const deskBase = new THREE.Mesh(deskBaseGeo, deskBaseMat);
    deskBase.position.y = 0.39;
    deskBase.castShadow = true;
    deskBase.receiveShadow = true;
    deskGroup.add(deskBase);

    const deskTopGeo = new THREE.BoxGeometry(2.15, 0.06, 0.62);
    const deskTopMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.22,
      metalness: 0.82,
    });
    const deskTop = new THREE.Mesh(deskTopGeo, deskTopMat);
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

    // Character Materials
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

    // Articulated 3D Character Group (10+ composite PBR parts)
    this.characterRoot = new THREE.Group();
    this.characterRoot.position.set(0, 0, 0);
    this.rootGroup.add(this.characterRoot);

    // Lower torso / waist support (seated/standing behind desk)
    const waistMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.2, 0.48, 24), this.suitMat);
    waistMesh.position.y = 0.65;
    waistMesh.castShadow = true;
    this.characterRoot.add(waistMesh);

    this.torsoGroup = new THREE.Group();
    this.torsoGroup.position.set(0, 0.9, 0);
    this.characterRoot.add(this.torsoGroup);

    // Sculpted Torso / Jacket
    const chestMesh = new THREE.Mesh(new THREE.CapsuleGeometry(0.21, 0.24, 12, 24), this.suitMat);
    chestMesh.scale.set(1.18, 1.0, 0.72);
    chestMesh.position.y = 0.22;
    chestMesh.castShadow = true;
    this.torsoGroup.add(chestMesh);

    // Inner Shirt & Collar
    const shirtMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.14, 0.26, 20), this.shirtMat);
    shirtMesh.position.set(0, 0.29, 0.09);
    shirtMesh.scale.set(0.95, 1, 0.65);
    this.torsoGroup.add(shirtMesh);

    // Tie / Chest Accent Emblem
    const accentTie = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.22, 0.03), this.accentMat);
    accentTie.position.set(0, 0.24, 0.16);
    this.torsoGroup.add(accentTie);

    // Neck + Head Group
    const neckMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.075, 0.12, 16), this.skinMat);
    neckMesh.position.set(0, 0.45, 0);
    this.torsoGroup.add(neckMesh);

    this.headGroup = new THREE.Group();
    this.headGroup.position.set(0, 0.56, 0.01);
    this.torsoGroup.add(this.headGroup);

    // Upper Cranium
    const cranium = new THREE.Mesh(new THREE.SphereGeometry(0.155, 28, 24), this.skinMat);
    cranium.scale.set(0.94, 1.08, 0.98);
    cranium.position.y = 0.08;
    cranium.castShadow = true;
    this.headGroup.add(cranium);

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

    // Eyes & Expressive Brows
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

    // Nose
    const nose = new THREE.Mesh(new THREE.ConeGeometry(0.016, 0.045, 10), this.skinMat);
    nose.position.set(0, 0.055, 0.155);
    nose.rotation.x = 0.35;
    this.headGroup.add(nose);

    // Optional Glasses Group
    this.glassesGroup = new THREE.Group();
    const frameMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, metalness: 0.85, roughness: 0.2 });
    const leftRim = new THREE.Mesh(new THREE.TorusGeometry(0.032, 0.004, 8, 20), frameMat);
    leftRim.position.set(-0.052, 0.088, 0.148);
    const rightRim = new THREE.Mesh(new THREE.TorusGeometry(0.032, 0.004, 8, 20), frameMat);
    rightRim.position.set(0.052, 0.088, 0.148);
    const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.005, 0.005), frameMat);
    bridge.position.set(0, 0.092, 0.15);
    this.glassesGroup.add(leftRim, rightRim, bridge);
    this.headGroup.add(this.glassesGroup);

    // Optional Cyber Visor Group
    this.visorGroup = new THREE.Group();
    const visorMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.165, 0.165, 0.055, 24, 1, true, -Math.PI * 0.32, Math.PI * 0.64),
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

    // Optional Studio Headset Group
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

    // Articulated Arms (Left & Right)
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

    // Apply initial look
    this.applyArchetypeLook('alex', '#ef4444');

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.resize(width, height);
    this.animate();
  }

  public updateState(partial: Partial<StageState>) {
    const prevArch = this.state.archetype;
    const prevAccent = this.state.accentColor;
    this.state = { ...this.state, ...partial };
    if (this.state.archetype !== prevArch || this.state.accentColor !== prevAccent) {
      this.applyArchetypeLook(this.state.archetype, this.state.accentColor);
    }
    this.updateCameraTargets(this.state.cameraPreset);
  }

  private applyArchetypeLook(archetype: CharacterArchetype, accentHex: string) {
    const look = ARCHETYPE_LOOKS[archetype] ?? ARCHETYPE_LOOKS.alex;
    this.skinMat.color.setHex(look.skin);
    this.suitMat.color.setHex(look.suit);
    this.shirtMat.color.setHex(look.shirt);
    this.hairMat.color.setHex(look.hair);

    const parsedAccent = new THREE.Color(accentHex || '#ef4444');
    this.accentMat.color.copy(parsedAccent);
    this.accentMat.emissive.copy(parsedAccent);
    this.accentRingMat.color.copy(parsedAccent);
    this.accentRingMat.emissive.copy(parsedAccent);
    this.deskAccentMat.color.copy(parsedAccent);
    this.deskAccentMat.emissive.copy(parsedAccent);

    this.glassesGroup.visible = look.hasGlasses;
    this.visorGroup.visible = look.hasVisor;
    this.headsetGroup.visible = look.hasHeadset;
  }

  private updateCameraTargets(preset: CameraPreset) {
    switch (preset) {
      case 'closeup':
        this.camPosTarget.set(0.08, 1.56, 2.05);
        this.camLookTarget.set(0, 1.48, 0.05);
        break;
      case 'wide':
        this.camPosTarget.set(0.35, 1.68, 4.15);
        this.camLookTarget.set(0, 1.25, 0);
        break;
      case 'over_shoulder':
        this.camPosTarget.set(-1.15, 1.64, 2.75);
        this.camLookTarget.set(0.1, 1.4, 0);
        break;
      case 'medium':
      default:
        this.camPosTarget.set(0.15, 1.52, 3.05);
        this.camLookTarget.set(0, 1.35, 0);
        break;
    }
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

    // Smooth camera preset damping
    this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, this.camPosTarget.x, 4.2, dt);
    this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, this.camPosTarget.y, 4.2, dt);
    this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, this.camPosTarget.z, 4.2, dt);
    this.camLookCurrent.x = THREE.MathUtils.damp(this.camLookCurrent.x, this.camLookTarget.x, 4.5, dt);
    this.camLookCurrent.y = THREE.MathUtils.damp(this.camLookCurrent.y, this.camLookTarget.y, 4.5, dt);
    this.camLookCurrent.z = THREE.MathUtils.damp(this.camLookCurrent.z, this.camLookTarget.z, 4.5, dt);
    this.camera.lookAt(this.camLookCurrent);

    // Natural Blinking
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

    // Real-Time Lip-Sync Jaw Animation driven by Web Audio voice amplitude
    const jawDrop = voice * 0.028 + (voice > 0.05 ? Math.sin(t * 28) * 0.008 * voice : 0);
    this.jawGroup.position.y = THREE.MathUtils.damp(this.jawGroup.position.y, -0.015 - jawDrop, 22, dt);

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
      // 'explain'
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
