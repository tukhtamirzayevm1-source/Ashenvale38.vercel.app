import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

import type {
  CaptureBeaconSync,
  CharacterStance,
  Difficulty,
  EmoteId,
  EnemyKind,
  FloatingDamage,
  GamePhase,
  GraphicsQuality,
  HUDState,
  InventoryState,
  KillFeedItem,
  MinimapEntity,
  MissionStep,
  PlayerStats,
  RemoteNameplate,
  RemotePlayerSync,
  SaveData,
  TeamId,
  UpgradeLevels,
  VehicleSync,
  WeaponMode,
  WeatherType,
} from '../types/game';
import { soundEngine } from '../audio/soundEngine';
import { mpClient, type CombatFxPayload, type CombatHitPayload, type WorldSnapshotPayload } from '../services/multiplayerClient';
import { createProceduralTextures, type ProceduralTextureSet } from './textures';
import {
  buildAnimatedGrass,
  buildLakeWater,
  buildTerrainMesh,
  createWavingBanner,
  getBiomeAt,
  getBiomeLabel,
  groundHeightAt,
  PLAYABLE_RADIUS,
  WATER_LEVEL,
  WORLD_RADIUS,
  type StaticCollider,
  type WaterUniforms,
  type WindUniforms,
} from './terrain';
import {
  applyTeamTintToRig,
  createBrazier,
  createCaptureBeaconMesh,
  createCrateMesh,
  createEnemyRig,
  createHawkMesh,
  createHoverSkiffMesh,
  createNpcRig,
  createPineTreeGroup,
  createPlayerRig,
  createRuinArch,
  createSecretChest,
  createShardPickup,
  createStoneColumn,
  type CaptureBeaconVisual,
  type CharacterRig,
  type HoverSkiffVisual,
} from './models';
import { createCharacterAnimState, updateCharacterAnimation, type CharacterAnimState } from './characterAnimator';
import { SkyWeatherSystem } from './skyWeather';
import { ParticleSystem } from './particles';
import { DEFAULT_MAP_ID, getMapById } from './mapsCatalog';
import { buildMultiplayerMapScene, sampleMapHeight, type BuiltMapScene } from './mapBuilder';
import type { MapDefinition } from '../types/game';

// Module-level scratch vectors to prevent per-frame GC
const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();
const _camTarget = new THREE.Vector3();
const _camIdeal = new THREE.Vector3();
const _projVec = new THREE.Vector3();

const CinematicShader = {
  uniforms: {
    tDiffuse: { value: null },
    uVignette: { value: 0.35 },
    uMotionBlur: { value: 0.0 },
    uHitPulse: { value: 0.0 },
  },
  vertexShader: `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform float uVignette;
    uniform float uMotionBlur;
    uniform float uHitPulse;
    varying vec2 vUv;

    void main() {
      vec2 dir = vUv - 0.5;
      float dist = length(dir);
      vec3 col = texture2D(tDiffuse, vUv).rgb;

      // Subtle radial velocity motion blur + DOF edge softness
      float blurAmt = uMotionBlur * dist * 0.025 + smoothstep(0.42, 0.78, dist) * 0.0025;
      if (blurAmt > 0.0005) {
        vec2 stepUv = normalize(dir + 0.0001) * blurAmt;
        col += texture2D(tDiffuse, vUv - stepUv).rgb * 0.5;
        col += texture2D(tDiffuse, vUv + stepUv).rgb * 0.5;
        col *= 0.5;
      }

      // Subtle chromatic pulse on heavy hit
      if (uHitPulse > 0.01) {
        float off = uHitPulse * 0.007 * dist;
        col.r = mix(col.r, texture2D(tDiffuse, vUv + vec2(off, 0.0)).r, 0.7);
        col.b = mix(col.b, texture2D(tDiffuse, vUv - vec2(off, 0.0)).b, 0.7);
      }

      // Cinematic vignette
      float vig = smoothstep(0.88, 0.32, dist);
      col *= mix(1.0 - uVignette, 1.0, vig);

      gl_FragColor = vec4(col, 1.0);
    }
  `,
};

interface EnemyEntity {
  id: string;
  kind: EnemyKind;
  rig: CharacterRig;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  yaw: number;
  hp: number;
  maxHp: number;
  damage: number;
  speed: number;
  aggroRange: number;
  attackRange: number;
  homePos: THREE.Vector3;
  state: 'idle' | 'patrol' | 'chase' | 'windup' | 'attack' | 'recover' | 'dead';
  stateTimer: number;
  hitFlash: number;
  attackHitDone: boolean;
  bossPhase: 1 | 2;
  bossSummoned: boolean;
  telegraphRing?: THREE.Mesh;
}

interface Projectile {
  mesh: THREE.Mesh;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  damage: number;
  life: number;
  fromPlayer: boolean;
}

interface CheckpointBrazier {
  id: string;
  name: string;
  pos: THREE.Vector3;
  lit: boolean;
  flameMesh: THREE.Mesh;
  light: THREE.PointLight;
}

interface DestructibleProp {
  id: string;
  mesh: THREE.Group;
  pos: THREE.Vector3;
  hp: number;
  broken: boolean;
}

interface CollectibleShard {
  id: string;
  mesh: THREE.Group;
  pos: THREE.Vector3;
  collected: boolean;
}

interface SecretChest {
  id: string;
  title: string;
  lore: string;
  mesh: THREE.Group;
  pos: THREE.Vector3;
  opened: boolean;
}

interface CutsceneFrame {
  speaker: string;
  line: string;
  camPos: THREE.Vector3;
  lookAt: THREE.Vector3;
  duration: number;
}

export interface EngineCallbacks {
  onReady: () => void;
  onHUDUpdate: (hud: HUDState) => void;
  onPhaseChange: (phase: GamePhase) => void;
  onOpenForge: () => void;
  onOpenMap: () => void;
}

export class GameEngine {
  private container: HTMLElement;
  private callbacks: EngineCallbacks;

  private isSoftwareGl: boolean;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private composer: EffectComposer | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private cinematicPass: ShaderPass | null = null;

  private textures: ProceduralTextureSet;
  private skyWeather: SkyWeatherSystem;
  private particles: ParticleSystem;
  private waterUniforms: WaterUniforms;
  private windUniformSets: WindUniforms[] = [];

  private playerRig: CharacterRig;
  private playerAnimState: CharacterAnimState;
  private elderRig: CharacterRig;
  private smithRig: CharacterRig;

  private spWorldGroup = new THREE.Group();
  private spColliders: StaticCollider[] = [];
  private spDestructibles: DestructibleProp[] = [];
  private colliders: StaticCollider[] = [];
  private braziers: CheckpointBrazier[] = [];
  private destructibles: DestructibleProp[] = [];
  private shards: CollectibleShard[] = [];
  private secrets: SecretChest[] = [];
  private enemies: EnemyEntity[] = [];
  private projectiles: Projectile[] = [];
  private hawks: { group: THREE.Group; wingL: THREE.Mesh; wingR: THREE.Mesh; center: THREE.Vector3; radius: number; speed: number; phase: number }[] = [];

  // Multiplayer state
  private mpActive = false;
  private mpRoomCode = '';
  private activeMapDef: MapDefinition | null = null;
  private activeMapScene: BuiltMapScene | null = null;
  private mpLocalId = '';
  private mpLocalTeam: TeamId = 'solar';
  private mpTimeRemaining = 180;
  private mpScores = { solar: 0, eclipse: 0 };
  private mpScoreLimit = 200;
  private mpAlive = true;
  private mpRespawnIn = 0;
  private mpMountedVehicleId: string | null = null;
  private mpMountedVehicleName: string | null = null;
  private mpAnticheatNotice: string | null = null;
  private mpAnticheatTimer = 0;
  private mpSyncTimer = 0;
  private mpKillFeed: KillFeedItem[] = [];
  private mpUnsub: (() => void) | null = null;
  private remotePlayers = new Map<
    string,
    { rig: CharacterRig; animState: CharacterAnimState; sync: RemotePlayerSync; pos: THREE.Vector3; yaw: number; hitFlash: number; attackTimer: number }
  >();
  private mpVehicles = new Map<
    string,
    { visual: HoverSkiffVisual; sync: VehicleSync; pos: THREE.Vector3; yaw: number; prevSpeed: number; canopyOpen: number }
  >();
  private mpBeacons = new Map<string, { visual: CaptureBeaconVisual; sync: CaptureBeaconSync }>();

  // Simulation state
  private phase: GamePhase = 'loading';
  private difficulty: Difficulty = 'warden';
  private graphicsQuality: GraphicsQuality = 'high';

  private playerPos = new THREE.Vector3(0, 0.35, 11);
  private playerVel = new THREE.Vector3();
  private playerYaw = Math.PI;
  private playerOnGround = true;
  private coyoteTimer = 0;

  // Combat & Action state
  private attackTimer = 0;
  private attackDuration = 0;
  private attackIsHeavy = false;
  private attackHitDealt = false;
  private comboStep = 0;
  private comboResetTimer = 0;
  private dodgeTimer = 0;
  private dodgeCooldown = 0;
  private dodgeDir = new THREE.Vector3();
  private invulnTimer = 0;
  private guardTime = 0;
  private isGuarding = false;
  private playerHitFlash = 0;
  private hitstopTimer = 0;
  private shakeIntensity = 0;
  private footstepTimer = 0;
  private leafTimer = 0;

  // Camera state
  private camYaw = Math.PI;
  private camPitch = 0.34;
  private camDistance = 7.4;
  private currentFov = 58;
  private isDraggingCam = false;
  private lastMouseX = 0;
  private lastMouseY = 0;

  // Input & Stance state
  private keys: Record<string, boolean> = {};
  private joyX = 0;
  private joyY = 0;
  private mobileSprint = false;
  private isCrouching = false;
  private isProne = false;
  private isSwimming = false;
  private isClimbing = false;
  private climbTimer = 0;
  private weaponSwitchTimer = 0;
  private steerInput = 0;
  private isBraking = false;
  private activeEmote: EmoteId | null = null;
  private activeEmoteTimer = 0;
  private matchResult: 'victory' | 'defeat' | null = null;
  private levelUpEvent: { level: number; timestamp: number } | null = null;
  private isAiming = false;
  private weaponMode: WeaponMode = 'blade';
  private ammo = 6;
  private maxAmmo = 6;
  private reloadTimer = 0;
  private reloadDuration = 0.85;
  private justPressedAttack: 'light' | 'heavy' | null = null;
  private justPressedDodge = false;
  private justPressedJump = false;

  // RPG State
  private stats: PlayerStats = {
    hp: 120,
    maxHp: 120,
    stamina: 100,
    maxStamina: 100,
    xp: 0,
    xpToNext: 100,
    level: 1,
    essence: 80,
    attackPower: 22,
    defense: 6,
  };
  private upgrades: UpgradeLevels = {
    blade: 1,
    armor: 1,
    vitality: 1,
    endurance: 1,
  };
  private inventory: InventoryState = {
    potions: 3,
    tonics: 2,
    shards: 0,
    loreScrolls: [],
    secretsFound: 0,
  };

  private missionIndex = 0;
  private missionProgress = 0;
  private enemiesDefeated = 0;
  private timeOfDay = 0.72; // Golden sunset start
  private autoTimeCycle = true;
  private weather: WeatherType = 'clear';
  private autoWeather = true;
  private weatherTimer = 75;

  // Cutscenes & Dialogue
  private cutsceneFrames: CutsceneFrame[] = [];
  private cutsceneStep = 0;
  private cutsceneTimer = 0;
  private bossIntroPlayed = false;
  private dialogueState: { speaker: string; text: string; timer: number } | null = null;
  private toastMessage: string | null = null;
  private toastTimer = 0;

  // Floating Damage Numbers
  private floatingDamages: FloatingDamage[] = [];
  private nextDamageId = 1;

  // Loop & Timers
  private clock = new THREE.Clock();
  private elapsed = 0;
  private frameId = 0;
  private hudEmitTimer = 0;
  private fpsAccum = 0;
  private fpsFrames = 0;
  private currentFps = 60;
  private disposed = false;

  constructor(container: HTMLElement, callbacks: EngineCallbacks) {
    this.container = container;
    this.callbacks = callbacks;

    this.isSoftwareGl = (() => {
      try {
        const probe = document.createElement('canvas');
        const gl = probe.getContext('webgl2');
        if (!gl) return true;
        const ext = gl.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
        const gpu = String(gl.getParameter(param));
        gl.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return true;
      }
    })();

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const canvas = this.renderer.domElement;
    canvas.style.display = 'block';
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    container.appendChild(canvas);

    this.scene = new THREE.Scene();
    const aspect = (container.clientWidth || window.innerWidth) / (container.clientHeight || window.innerHeight);
    this.camera = new THREE.PerspectiveCamera(58, aspect, 0.15, 360);

    // Mandatory Studio Environment Reflections (IBL)
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    // Procedural Textures & Systems
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.textures = createProceduralTextures(maxAniso);
    this.skyWeather = new SkyWeatherSystem(this.scene, this.isSoftwareGl);
    this.particles = new ParticleSystem(this.scene, this.textures);

    // Single-Player Valley World Container
    this.scene.add(this.spWorldGroup);

    // Build Terrain, Animated Grass & Reflective Lake Water inside spWorldGroup
    const terrainMesh = buildTerrainMesh(this.textures);
    this.spWorldGroup.add(terrainMesh);
    const grass = buildAnimatedGrass(this.isSoftwareGl);
    this.windUniformSets.push(grass.uniforms);
    this.spWorldGroup.add(grass.mesh);
    const water = buildLakeWater(this.textures);
    this.waterUniforms = water.uniforms;
    this.spWorldGroup.add(water.mesh);

    // Build World Architecture, Props, NPCs, Enemies
    this.buildWorldEnvironment();
    this.spColliders = [...this.colliders];
    this.spDestructibles = [...this.destructibles];

    // Player Rig & Hierarchical Animator
    this.playerRig = createPlayerRig(this.textures);
    this.playerAnimState = createCharacterAnimState(this.playerYaw, this.weaponMode);
    this.playerPos.y = groundHeightAt(this.playerPos.x, this.playerPos.z);
    this.playerRig.root.position.copy(this.playerPos);
    this.playerRig.root.rotation.y = this.playerYaw;
    this.scene.add(this.playerRig.root);

    // NPCs in Sanctuary
    this.elderRig = createNpcRig('elder', this.textures);
    this.elderRig.root.position.set(-4.5, groundHeightAt(-4.5, 5.5), 5.5);
    this.elderRig.root.rotation.y = 0.65;
    this.scene.add(this.elderRig.root);
    this.colliders.push({ x: -4.5, z: 5.5, radius: 0.65 });

    this.smithRig = createNpcRig('smith', this.textures);
    this.smithRig.root.position.set(4.5, groundHeightAt(4.5, 5.5), 5.5);
    this.smithRig.root.rotation.y = -0.65;
    this.scene.add(this.smithRig.root);
    this.colliders.push({ x: 4.5, z: 5.5, radius: 0.65 });

    // Spawn Enemies & Boss
    this.spawnInitialEnemies();

    // Post-processing on Hardware GPU
    if (!this.isSoftwareGl) {
      const w = container.clientWidth || window.innerWidth;
      const h = container.clientHeight || window.innerHeight;
      this.composer = new EffectComposer(this.renderer);
      this.composer.addPass(new RenderPass(this.scene, this.camera));
      this.bloomPass = new UnrealBloomPass(new THREE.Vector2(w, h), 0.34, 0.35, 0.88);
      this.composer.addPass(this.bloomPass);
      this.cinematicPass = new ShaderPass(CinematicShader);
      this.composer.addPass(this.cinematicPass);
      this.composer.addPass(new OutputPass());
    }

    // Bind events
    this.bindEvents();
    this.bindMultiplayerEvents();

    // Pre-warm shaders on GPU
    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    // Start loop & notify ready
    this.phase = 'title';
    this.callbacks.onPhaseChange('title');
    this.callbacks.onReady();
    this.emitHUD();
    this.startLoop();
  }

  private buildWorldEnvironment(): void {
    const stoneMat = new THREE.MeshStandardMaterial({
      color: 0x767067,
      map: this.textures.stoneColor,
      bumpMap: this.textures.stoneBump,
      bumpScale: 0.14,
      roughness: 0.88,
      metalness: 0.05,
    });
    const bronzeMat = new THREE.MeshStandardMaterial({
      color: 0xc89545,
      roughness: 0.3,
      metalness: 0.86,
    });

    // 1. Sunwatch Sanctuary Plaza Ring & Arch
    const plaza = new THREE.Mesh(new THREE.CylinderGeometry(11.5, 12.2, 0.3, 24), stoneMat);
    plaza.position.set(0, groundHeightAt(0, 8) - 0.1, 8);
    plaza.receiveShadow = true;
    this.spWorldGroup.add(plaza);

    const northArch = createRuinArch(this.textures, 6.2, 5.4);
    northArch.position.set(0, groundHeightAt(0, -3.5), -3.5);
    this.spWorldGroup.add(northArch);
    this.colliders.push({ x: -3.1, z: -3.5, radius: 0.7 }, { x: 3.1, z: -3.5, radius: 0.7 });

    // Waving Sanctuary Banners flanking North Arch
    for (const bx of [-4.2, 4.2]) {
      const banner = createWavingBanner(0xd97706, 4.3);
      banner.group.position.set(bx, groundHeightAt(bx, -3.2), -3.2);
      this.spWorldGroup.add(banner.group);
      this.windUniformSets.push(banner.uniforms);
    }

    // Anvil next to Forge-Master Orin
    const anvil = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.65, 0.55), new THREE.MeshStandardMaterial({ color: 0x374151, roughness: 0.35, metalness: 0.85 }));
    anvil.position.set(5.4, groundHeightAt(5.4, 6.5) + 0.32, 6.5);
    anvil.castShadow = true;
    this.spWorldGroup.add(anvil);
    this.colliders.push({ x: 5.4, z: 6.5, radius: 0.6 });

    // 2. Lake Veridian Wooden Dock
    const dockGroup = new THREE.Group();
    const dockWood = new THREE.MeshStandardMaterial({ color: 0x6f4e37, map: this.textures.woodColor, roughness: 0.88 });
    const deck = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.24, 9.5), dockWood);
    deck.position.set(0, 0.35, 0);
    deck.castShadow = true;
    deck.receiveShadow = true;
    dockGroup.add(deck);
    for (let pz = -4; pz <= 4; pz += 4) {
      for (const px of [-1.4, 1.4]) {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 2.1, 8), dockWood);
        post.position.set(px, -0.35, pz);
        dockGroup.add(post);
      }
    }
    dockGroup.position.set(-21.5, WATER_LEVEL + 0.25, 16);
    dockGroup.rotation.y = Math.PI / 2;
    this.spWorldGroup.add(dockGroup);

    // 3. Sunken Ruin Aqueducts (42, -16)
    const archConfigs = [
      { x: 32, z: -16, ry: Math.PI / 2 },
      { x: 42, z: -26, ry: 0 },
      { x: 52, z: -16, ry: Math.PI / 2 },
    ];
    archConfigs.forEach((ac) => {
      const arch = createRuinArch(this.textures, 5.5, 5.2);
      arch.position.set(ac.x, groundHeightAt(ac.x, ac.z), ac.z);
      arch.rotation.y = ac.ry;
      this.spWorldGroup.add(arch);
      const dx = Math.cos(ac.ry) * 2.75;
      const dz = -Math.sin(ac.ry) * 2.75;
      this.colliders.push({ x: ac.x - dx, z: ac.z - dz, radius: 0.7 }, { x: ac.x + dx, z: ac.z + dz, radius: 0.7 });
    });

    // Broken & Intact Ruin Columns
    const colPositions: [number, number, number][] = [
      [37, -10, 4.2],
      [47, -10, 2.8],
      [37, -22, 3.6],
      [47, -22, 4.5],
      [-8, -22, 3.4],
      [8, -22, 3.4],
      [-8, -36, 4.0],
      [8, -36, 4.0],
    ];
    colPositions.forEach(([cx, cz, ch]) => {
      const col = createStoneColumn(this.textures, ch);
      col.position.set(cx, groundHeightAt(cx, cz), cz);
      this.spWorldGroup.add(col);
      this.colliders.push({ x: cx, z: cz, radius: 0.75 });
    });

    // 4. Eclipse Citadel Arena (0, -64)
    const citadelFloor = new THREE.Mesh(
      new THREE.CylinderGeometry(19, 20.5, 0.5, 32),
      new THREE.MeshStandardMaterial({ color: 0x26222c, map: this.textures.stoneColor, roughness: 0.65, metalness: 0.35 }),
    );
    citadelFloor.position.set(0, groundHeightAt(0, -64) - 0.1, -64);
    citadelFloor.receiveShadow = true;
    this.spWorldGroup.add(citadelFloor);

    const sealRing = new THREE.Mesh(
      new THREE.RingGeometry(8.5, 9.2, 48),
      new THREE.MeshStandardMaterial({ color: 0xf43f5e, emissive: 0xe11d48, emissiveIntensity: 1.3, side: THREE.DoubleSide }),
    );
    sealRing.rotation.x = -Math.PI / 2;
    sealRing.position.set(0, groundHeightAt(0, -64) + 0.18, -64);
    this.spWorldGroup.add(sealRing);

    for (let i = 0; i < 6; i++) {
      const ang = (i / 6) * Math.PI * 2 + 0.3;
      const px = Math.cos(ang) * 17.5;
      const pz = -64 + Math.sin(ang) * 17.5;
      if (Math.abs(px) < 4 && pz > -52) continue; // Keep entrance clear
      const pillar = createStoneColumn(this.textures, 5.5);
      pillar.position.set(px, groundHeightAt(px, pz), pz);
      const cap = new THREE.Mesh(new THREE.OctahedronGeometry(0.45, 0), bronzeMat);
      cap.position.y = 5.9;
      pillar.add(cap);
      this.spWorldGroup.add(pillar);
      this.colliders.push({ x: px, z: pz, radius: 0.8 });
    }

    // 5. Checkpoint Braziers (4 across the valley)
    const brazierDefs = [
      { id: 'cp_sanctuary', name: 'Sanctuary Hearth', x: 0, z: 8, lit: true },
      { id: 'cp_woods', name: 'Whispering Crossroads', x: -16, z: 12, lit: false },
      { id: 'cp_ruins', name: 'Aqueduct Gate', x: 26, z: -12, lit: false },
      { id: 'cp_citadel', name: 'Citadel Approach', x: 0, z: -45, lit: false },
    ];
    brazierDefs.forEach((bd) => {
      const b = createBrazier(this.textures, bd.lit);
      b.group.position.set(bd.x, groundHeightAt(bd.x, bd.z), bd.z);
      this.spWorldGroup.add(b.group);
      this.colliders.push({ x: bd.x, z: bd.z, radius: 0.85 });
      this.braziers.push({
        id: bd.id,
        name: bd.name,
        pos: b.group.position.clone(),
        lit: bd.lit,
        flameMesh: b.flameMesh,
        light: b.light,
      });
    });

    // 6. Destructible Supply Crates
    const crateSpots: [number, number][] = [
      [-6.5, 13],
      [-5.3, 13.4],
      [-14, 15],
      [-20, 9],
      [29, -15],
      [38, -19],
      [48, -18],
      [51.5, -20.5],
      [-4, -42],
      [4.5, -42],
    ];
    crateSpots.forEach(([cx, cz], idx) => {
      const mesh = createCrateMesh(this.textures);
      const y = groundHeightAt(cx, cz);
      mesh.position.set(cx, y, cz);
      mesh.rotation.y = idx * 0.7;
      this.spWorldGroup.add(mesh);
      this.destructibles.push({
        id: `crate_${idx}`,
        mesh,
        pos: new THREE.Vector3(cx, y, cz),
        hp: 20,
        broken: false,
      });
    });

    // 7. Collectible Eclipse Shards (3)
    const shardSpots: [number, number][] = [
      [-36, 33], // South shore of Lake Veridian
      [42, -16], // Center of Sunken Aqueducts
      [-18, -28], // Northern Woods Clearing
    ];
    shardSpots.forEach(([sx, sz], idx) => {
      const mesh = createShardPickup();
      const y = groundHeightAt(sx, sz);
      mesh.position.set(sx, y, sz);
      this.spWorldGroup.add(mesh);
      this.shards.push({
        id: `shard_${idx}`,
        mesh,
        pos: new THREE.Vector3(sx, y, sz),
        collected: false,
      });
    });

    // 8. Hidden Secret Relic Chests (2)
    const secretDefs = [
      {
        id: 'secret_lake',
        title: 'Tidewarden’s Ledger',
        lore: 'Before the Eclipse fell, Lake Veridian mirrored the Sun-Crown. The Warden’s blade was quenched in these waters.',
        x: -56,
        z: 24,
      },
      {
        id: 'secret_ruins',
        title: 'Architect’s Seal',
        lore: 'Malakor was once the First Sentinel of the Aqueducts, hollowed out by shadow when the sky fractured.',
        x: 57,
        z: -24,
      },
    ];
    secretDefs.forEach((sd) => {
      const mesh = createSecretChest(this.textures);
      const y = groundHeightAt(sd.x, sd.z);
      mesh.position.set(sd.x, y, sd.z);
      mesh.rotation.y = -0.6;
      this.spWorldGroup.add(mesh);
      this.secrets.push({
        id: sd.id,
        title: sd.title,
        lore: sd.lore,
        mesh,
        pos: new THREE.Vector3(sd.x, y, sd.z),
        opened: false,
      });
    });

    // 9. Forests & Alpine Boulders (InstancedMesh for trees & rocks where >20 items!)
    this.populateInstancedForestAndRocks();

    // 10. Ambient Circling Hawks
    for (let i = 0; i < 4; i++) {
      const h = createHawkMesh();
      this.spWorldGroup.add(h.group);
      this.hawks.push({
        ...h,
        center: new THREE.Vector3((i - 1.5) * 24, 22 + i * 3, (i % 2 === 0 ? -1 : 1) * 18),
        radius: 14 + i * 4,
        speed: 0.35 + i * 0.06,
        phase: i * 1.6,
      });
    }
  }

  private populateInstancedForestAndRocks(): void {
    // Scatter 85 pine trees using composite prototype parts via InstancedMesh for trunks + foliage
    const treeCount = 85;
    const trunkGeo = new THREE.CylinderGeometry(0.18, 0.34, 2.6, 7);
    trunkGeo.translate(0, 1.3, 0);
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x4b3626, map: this.textures.woodColor, roughness: 0.92 });

    const crown1Geo = new THREE.ConeGeometry(1.75, 2.6, 8);
    crown1Geo.translate(0, 2.9, 0);
    const crown2Geo = new THREE.ConeGeometry(1.3, 2.3, 8);
    crown2Geo.translate(0, 4.3, 0);
    const crown3Geo = new THREE.ConeGeometry(0.85, 1.8, 8);
    crown3Geo.translate(0, 5.5, 0);
    const leafMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85, metalness: 0.02 });
    const treeWind: WindUniforms = { uTime: { value: 0 }, uWind: { value: 1.0 } };
    this.windUniformSets.push(treeWind);
    leafMat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = treeWind.uTime;
      shader.uniforms.uWind = treeWind.uWind;
      shader.vertexShader =
        `uniform float uTime;\nuniform float uWind;\n` +
        shader.vertexShader.replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
           vec3 instPos = vec3(0.0);
           #ifdef USE_INSTANCING
             instPos = instanceMatrix[3].xyz;
           #endif
           float hWeight = clamp((position.y - 1.6) / 4.2, 0.0, 1.0);
           transformed.x += sin(uTime * 1.8 + instPos.x * 0.22 + instPos.z * 0.2) * 0.16 * uWind * hWeight;
           transformed.z += cos(uTime * 1.4 + instPos.z * 0.25) * 0.09 * uWind * hWeight;`,
        );
    };

    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, treeCount);
    const crowns1 = new THREE.InstancedMesh(crown1Geo, leafMat, treeCount);
    const crowns2 = new THREE.InstancedMesh(crown2Geo, leafMat, treeCount);
    const crowns3 = new THREE.InstancedMesh(crown3Geo, leafMat, treeCount);
    [trunks, crowns1, crowns2, crowns3].forEach((im) => {
      im.castShadow = true;
      im.receiveShadow = true;
      this.spWorldGroup.add(im);
    });

    const dummy = new THREE.Object3D();
    const tint = new THREE.Color();
    let placed = 0;
    let seed = 42;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    while (placed < treeCount) {
      const ang = rand() * Math.PI * 2;
      const dist = 16 + rand() * (WORLD_RADIUS - 12);
      const tx = Math.cos(ang) * dist;
      const tz = Math.sin(ang) * dist;
      const ty = groundHeightAt(tx, tz);
      const biome = getBiomeAt(tx, tz);

      // Keep clear of water, sanctuary, ruins center, citadel, and main north road
      if (ty < WATER_LEVEL + 0.5) continue;
      if (biome === 'sanctuary' || biome === 'citadel') continue;
      if (Math.hypot(tx - 42, tz + 16) < 15) continue;
      if (Math.abs(tx) < 6 && tz < 14 && tz > -60) continue;

      const s = 0.85 + rand() * 0.5;
      dummy.position.set(tx, ty - 0.1, tz);
      dummy.rotation.set(0, rand() * Math.PI * 2, 0);
      dummy.scale.setScalar(s);
      dummy.updateMatrix();

      trunks.setMatrixAt(placed, dummy.matrix);
      crowns1.setMatrixAt(placed, dummy.matrix);
      crowns2.setMatrixAt(placed, dummy.matrix);
      crowns3.setMatrixAt(placed, dummy.matrix);

      // Subtle foliage hue variation (pine emerald to golden-moss)
      tint.setHSL(0.28 + (rand() - 0.5) * 0.08, 0.38 + rand() * 0.15, 0.22 + rand() * 0.1);
      crowns1.setColorAt(placed, tint);
      crowns2.setColorAt(placed, tint);
      crowns3.setColorAt(placed, tint);

      if (dist < PLAYABLE_RADIUS) {
        this.colliders.push({ x: tx, z: tz, radius: 0.55 * s });
      }
      placed++;
    }

    // Add 3 Hero Composite Pines right near Sanctuary border for extra close-up silhouettes
    [
      [-14, 2, 1.15],
      [15, 3, 1.25],
      [-13, 21, 1.05],
    ].forEach(([hx, hz, hs]) => {
      const heroTree = createPineTreeGroup(this.textures, hs);
      heroTree.position.set(hx, groundHeightAt(hx, hz) - 0.08, hz);
      this.spWorldGroup.add(heroTree);
      this.colliders.push({ x: hx, z: hz, radius: 0.6 * hs });
    });

    [trunks, crowns1, crowns2, crowns3].forEach((im) => {
      im.instanceMatrix.needsUpdate = true;
      if (im.instanceColor) im.instanceColor.needsUpdate = true;
      im.computeBoundingSphere();
    });

    // Instanced Alpine Boulders (60)
    const rockCount = 60;
    const rockGeo = new THREE.DodecahedronGeometry(1, 1);
    const rockMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: this.textures.stoneColor,
      bumpMap: this.textures.stoneBump,
      bumpScale: 0.12,
      roughness: 0.9,
    });
    const rocks = new THREE.InstancedMesh(rockGeo, rockMat, rockCount);
    rocks.castShadow = true;
    rocks.receiveShadow = true;
    this.spWorldGroup.add(rocks);

    let rPlaced = 0;
    while (rPlaced < rockCount) {
      const ang = rand() * Math.PI * 2;
      const dist = 18 + rand() * (WORLD_RADIUS - 14);
      const rx = Math.cos(ang) * dist;
      const rz = Math.sin(ang) * dist;
      if (Math.abs(rx) < 6 && rz < 14 && rz > -60) continue;
      if (Math.hypot(rx, rz - 8) < 14) continue;
      if (Math.hypot(rx, rz + 64) < 20) continue;

      const ry = groundHeightAt(rx, rz);
      const sx = 0.8 + rand() * 1.4;
      const sy = 0.55 + rand() * 0.9;
      const sz = 0.8 + rand() * 1.3;
      dummy.position.set(rx, ry + sy * 0.3, rz);
      dummy.rotation.set(rand() * 0.4, rand() * Math.PI * 2, rand() * 0.4);
      dummy.scale.set(sx, sy, sz);
      dummy.updateMatrix();
      rocks.setMatrixAt(rPlaced, dummy.matrix);
      tint.setHex(0x6e6a63).offsetHSL(0, 0, (rand() - 0.5) * 0.12);
      rocks.setColorAt(rPlaced, tint);

      if (dist < PLAYABLE_RADIUS && ry > WATER_LEVEL) {
        this.colliders.push({ x: rx, z: rz, radius: Math.max(sx, sz) * 0.78 });
      }
      rPlaced++;
    }
    rocks.instanceMatrix.needsUpdate = true;
    if (rocks.instanceColor) rocks.instanceColor.needsUpdate = true;
    rocks.computeBoundingSphere();
  }

  private spawnInitialEnemies(): void {
    // Clear existing
    for (const e of this.enemies) {
      this.scene.remove(e.rig.root);
      if (e.telegraphRing) this.scene.remove(e.telegraphRing);
    }
    this.enemies = [];

    const defs: { id: string; kind: EnemyKind; x: number; z: number }[] = [
      { id: 'stalker_1', kind: 'stalker', x: -12, z: -8 },
      { id: 'stalker_2', kind: 'stalker', x: -21, z: 2 },
      { id: 'stalker_3', kind: 'stalker', x: -30, z: 29 },
      { id: 'stalker_4', kind: 'stalker', x: -16, z: -26 },
      { id: 'sentinel_1', kind: 'sentinel', x: 34, z: -13 },
      { id: 'sentinel_2', kind: 'sentinel', x: 46, z: -20 },
      { id: 'mage_1', kind: 'mage', x: 42, z: -10 },
      { id: 'mage_2', kind: 'mage', x: -24, z: 28 },
      { id: 'boss_malakor', kind: 'boss', x: 0, z: -69 },
    ];

    defs.forEach((d) => this.spawnEnemy(d.id, d.kind, d.x, d.z));
  }

  private spawnEnemy(id: string, kind: EnemyKind, x: number, z: number): void {
    const diffMult = this.difficulty === 'adventurer' ? 0.75 : this.difficulty === 'eclipse' ? 1.4 : 1.0;
    const rig = createEnemyRig(kind, this.textures);
    const y = groundHeightAt(x, z);
    rig.root.position.set(x, y, z);
    this.scene.add(rig.root);

    const baseHp = kind === 'boss' ? 560 : kind === 'sentinel' ? 115 : kind === 'mage' ? 68 : 62;
    const baseDmg = kind === 'boss' ? 26 : kind === 'sentinel' ? 18 : kind === 'mage' ? 15 : 12;
    const speed = kind === 'stalker' ? 5.6 : kind === 'boss' ? 3.9 : kind === 'mage' ? 3.2 : 3.0;
    const aggroRange = kind === 'boss' ? 24 : kind === 'mage' ? 20 : 15;
    const attackRange = kind === 'boss' ? 4.2 : kind === 'mage' ? 14 : kind === 'sentinel' ? 2.6 : 2.1;

    let telegraphRing: THREE.Mesh | undefined;
    if (kind === 'boss' || kind === 'sentinel') {
      const rGeo = new THREE.RingGeometry(0.4, kind === 'boss' ? 5.2 : 3.0, 32);
      rGeo.rotateX(-Math.PI / 2);
      const rMat = new THREE.MeshBasicMaterial({
        color: 0xf43f5e,
        transparent: true,
        opacity: 0.42,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      telegraphRing = new THREE.Mesh(rGeo, rMat);
      telegraphRing.visible = false;
      this.scene.add(telegraphRing);
    }

    this.enemies.push({
      id,
      kind,
      rig,
      pos: new THREE.Vector3(x, y, z),
      vel: new THREE.Vector3(),
      yaw: 0,
      hp: Math.round(baseHp * diffMult),
      maxHp: Math.round(baseHp * diffMult),
      damage: Math.round(baseDmg * diffMult),
      speed,
      aggroRange,
      attackRange,
      homePos: new THREE.Vector3(x, y, z),
      state: 'patrol',
      stateTimer: Math.random() * 2,
      hitFlash: 0,
      attackHitDone: false,
      bossPhase: 1,
      bossSummoned: false,
      telegraphRing,
    });
  }

  // --- Public API for React UI ---
  public startNewGame(difficulty: Difficulty): void {
    this.exitMultiplayerMode();
    soundEngine.init();
    this.difficulty = difficulty;
    this.stats = {
      hp: 120,
      maxHp: 120,
      stamina: 100,
      maxStamina: 100,
      xp: 0,
      xpToNext: 100,
      level: 1,
      essence: 80,
      attackPower: 22,
      defense: 6,
    };
    this.upgrades = { blade: 1, armor: 1, vitality: 1, endurance: 1 };
    this.inventory = { potions: 3, tonics: 2, shards: 0, loreScrolls: [], secretsFound: 0 };
    this.missionIndex = 0;
    this.missionProgress = 0;
    this.enemiesDefeated = 0;
    this.bossIntroPlayed = false;
    this.playerPos.set(0, groundHeightAt(0, 11), 11);
    this.playerYaw = Math.PI;
    this.camYaw = Math.PI;

    // Reset world objects
    this.braziers.forEach((b, i) => {
      b.lit = i === 0;
      b.flameMesh.visible = b.lit;
      b.light.intensity = b.lit ? 7.5 : 0;
    });
    this.destructibles.forEach((d) => {
      d.broken = false;
      d.hp = 20;
      d.mesh.visible = true;
    });
    this.shards.forEach((s) => {
      s.collected = false;
      s.mesh.visible = true;
    });
    this.secrets.forEach((s) => {
      s.opened = false;
      s.mesh.scale.y = 1;
    });
    this.spawnInitialEnemies();
    this.applyUpgradeVisuals();

    this.phase = 'playing';
    this.callbacks.onPhaseChange('playing');

    // Opening Cinematic Cutscene
    this.playCutscene([
      {
        speaker: 'Chronicle of Ashenvale',
        line: 'When the Eclipse fractured the Sun-Crown, shadow constructs overran the valley.',
        camPos: new THREE.Vector3(-12, 11, 22),
        lookAt: new THREE.Vector3(0, 2, 6),
        duration: 4.5,
      },
      {
        speaker: 'Elder Lyra',
        line: 'Warden, speak with me at the Sanctuary Hearth. The valley awaits your Runeblade.',
        camPos: new THREE.Vector3(-3, 3.2, 12.5),
        lookAt: new THREE.Vector3(-4.5, 2.0, 5.5),
        duration: 4.2,
      },
    ]);
    this.emitHUD();
  }

  private getHeightAt(x: number, z: number): number {
    let h = this.mpActive && this.activeMapDef ? sampleMapHeight(this.activeMapDef, x, z) : groundHeightAt(x, z);
    if (this.mpActive && this.activeMapScene) {
      const elevY = this.activeMapScene.sampleElevatorHeight(x, z, this.playerPos.y);
      if (elevY !== null && elevY > h) h = elevY;
    }
    return h;
  }

  private getActivePlayableRadius(): number {
    if (this.mpActive && this.activeMapDef) {
      return this.activeMapDef.playableRadius;
    }
    return PLAYABLE_RADIUS;
  }

  private getActiveWaterLevel(): number {
    if (this.mpActive && this.activeMapDef) {
      return this.activeMapDef.hasWater ? this.activeMapDef.waterLevel : -8;
    }
    return WATER_LEVEL;
  }

  public startMultiplayerMatch(
    roomCode: string,
    localPlayerId: string,
    localTeam: TeamId,
    scoreLimit: number,
    mapId = DEFAULT_MAP_ID,
  ): void {
    soundEngine.init();
    this.exitMultiplayerMode();
    this.mpActive = true;
    this.mpRoomCode = roomCode;
    this.mpLocalId = localPlayerId;
    this.mpLocalTeam = localTeam;
    this.mpScoreLimit = scoreLimit;
    this.mpTimeRemaining = 180;
    this.mpScores = { solar: 0, eclipse: 0 };
    this.mpAlive = true;
    this.mpRespawnIn = 0;
    this.mpMountedVehicleId = null;
    this.mpMountedVehicleName = null;
    this.mpKillFeed = [];
    this.cutsceneFrames = [];
    this.dialogueState = null;

    // Build selected 3D multiplayer map & hide single-player valley
    const mapDef = getMapById(mapId);
    this.activeMapDef = mapDef;
    this.spWorldGroup.visible = false;
    const built = buildMultiplayerMapScene(mapDef, this.textures, this.isSoftwareGl);
    this.activeMapScene = built;
    this.scene.add(built.root);
    this.colliders = built.colliders;
    this.destructibles = built.destructibles;

    // Apply map atmosphere, sky palette & weather
    this.timeOfDay = mapDef.timeOfDay;
    this.weather = mapDef.weatherPreset;
    this.autoTimeCycle = false;
    this.autoWeather = false;
    this.skyWeather.setMapTintOverride(mapDef.skyZenith, mapDef.skyHorizon);

    // Hide SP enemies & NPCs in PvP Arena
    this.enemies.forEach((e) => {
      e.rig.root.visible = false;
      if (e.telegraphRing) e.telegraphRing.visible = false;
    });
    this.elderRig.root.visible = false;
    this.smithRig.root.visible = false;

    // Apply team tint to local player
    applyTeamTintToRig(this.playerRig, localTeam);
    this.stats = {
      hp: 140,
      maxHp: 140,
      stamina: 120,
      maxStamina: 120,
      xp: 0,
      xpToNext: 100,
      level: 5,
      essence: 0,
      attackPower: 28,
      defense: 8,
    };
    this.ammo = this.maxAmmo;
    this.isCrouching = false;
    this.isProne = false;
    this.matchResult = null;
    this.activeEmote = null;
    this.playerAnimState.respawnAura = 1.4;
    this.playerAnimState.getUpTimer = 0.5;

    const spawnPt = localTeam === 'solar' ? mapDef.teamSpawns.solar : mapDef.teamSpawns.eclipse;
    const startYaw = spawnPt.yaw ?? (localTeam === 'solar' ? Math.PI : 0);
    this.playerPos.set(spawnPt.x, this.getHeightAt(spawnPt.x, spawnPt.z), spawnPt.z);
    this.playerVel.set(0, 0, 0);
    this.playerYaw = startYaw;
    this.camYaw = startYaw + Math.PI;
    this.playerRig.root.visible = true;

    this.phase = 'playing';
    this.callbacks.onPhaseChange('playing');
    this.showToast(`${mapDef.name} · ${mapDef.weatherLabel} · ${localTeam === 'solar' ? 'Solar Wardens' : 'Eclipse Vanguard'}`);
    this.emitHUD();
  }

  public exitMultiplayerMode(): void {
    this.mpActive = false;
    this.mpRoomCode = '';
    this.mpMountedVehicleId = null;
    this.mpMountedVehicleName = null;
    this.remotePlayers.forEach((rp) => {
      this.scene.remove(rp.rig.root);
    });
    this.remotePlayers.clear();
    this.mpVehicles.forEach((v) => {
      this.scene.remove(v.visual.group);
    });
    this.mpVehicles.clear();
    this.mpBeacons.forEach((b) => {
      this.scene.remove(b.visual.group);
    });
    this.mpBeacons.clear();

    if (this.activeMapScene) {
      this.scene.remove(this.activeMapScene.root);
      this.activeMapScene.dispose();
      this.activeMapScene = null;
    }
    this.activeMapDef = null;
    this.skyWeather.clearMapTintOverride();
    this.spWorldGroup.visible = true;
    this.colliders = [...this.spColliders];
    this.destructibles = [...this.spDestructibles];
    this.autoTimeCycle = true;
    this.autoWeather = true;

    this.elderRig.root.visible = true;
    this.smithRig.root.visible = true;
    this.playerRig.root.visible = true;
    this.shards.forEach((s) => {
      s.mesh.visible = !s.collected;
    });
  }

  private bindMultiplayerEvents(): void {
    this.mpUnsub = mpClient.subscribe({
      onSnapshot: (snap: WorldSnapshotPayload) => {
        if (!this.mpActive) return;
        this.applyWorldSnapshot(snap);
      },
      onCombatFx: (fx: CombatFxPayload) => {
        if (!this.mpActive || fx.attackerId === this.mpLocalId) return;
        const pos = new THREE.Vector3(fx.x, fx.y, fx.z);
        const col = fx.team === 'solar' ? 0x38bdf8 : 0xf43f5e;
        if (fx.weaponMode === 'blade') {
          const yaw = Math.atan2(fx.dirX, fx.dirZ);
          this.particles.spawnSlashArc(pos, yaw, col, fx.heavy);
        } else {
          const origin = pos.clone().add(new THREE.Vector3(0, 1.35, 0));
          this.particles.spawnMuzzleFlash(origin, col);
          this.particles.spawnCasingEjection(origin, fx.dirZ, -fx.dirX, pos.y, col);
          const geo = new THREE.SphereGeometry(fx.heavy ? 0.26 : 0.18, 8, 8);
          const mat = new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: 3 });
          const mesh = new THREE.Mesh(geo, mat);
          mesh.position.copy(origin);
          this.scene.add(mesh);
          this.projectiles.push({
            mesh,
            pos: origin,
            vel: new THREE.Vector3(fx.dirX * 26, 0, fx.dirZ * 26),
            damage: 0,
            life: 0.9,
            fromPlayer: false,
          });
        }
        const rp = this.remotePlayers.get(fx.attackerId);
        if (rp) {
          rp.attackTimer = 0.28;
          rp.animState.recoilImpulse = 1.0;
        }
      },
      onCombatHit: (hit: CombatHitPayload) => {
        if (!this.mpActive) return;
        const pos = new THREE.Vector3(hit.x, hit.y + 1.6, hit.z);
        this.particles.spawnBurst(pos, 16, 0xfbbf24, 5, 0.45);
        if (hit.targetId === this.mpLocalId) {
          this.stats.hp = hit.targetHp;
          this.playerHitFlash = 1.0;
          this.playerAnimState.hitStagger = 1.0;
          this.shakeIntensity = 0.32;
          soundEngine.playHitImpact(true, false);
          this.pushFloatingDamage(pos, hit.damage, false, true);
        } else {
          const rp = this.remotePlayers.get(hit.targetId);
          if (rp) {
            rp.hitFlash = 1.0;
            rp.animState.hitStagger = 1.0;
          }
          if (hit.attackerId === this.mpLocalId) {
            soundEngine.playHitImpact(false, false);
            this.pushFloatingDamage(pos, hit.damage, hit.damage >= 35, false);
          }
        }
      },
      onKill: (kill: KillFeedItem) => {
        if (!this.mpActive) return;
        this.mpKillFeed = [kill, ...this.mpKillFeed].slice(0, 5);
      },
      onEmote: ({ playerId, emote }) => {
        if (!this.mpActive) return;
        const rp = this.remotePlayers.get(playerId);
        if (rp) {
          rp.animState.emoteKind = emote;
          rp.animState.emoteTimer = 2.6;
        }
      },
      onRespawn: (pos) => {
        if (!this.mpActive) return;
        this.mpAlive = true;
        this.mpRespawnIn = 0;
        this.mpMountedVehicleId = null;
        this.mpMountedVehicleName = null;
        this.isProne = false;
        this.isCrouching = false;
        this.stats.hp = this.stats.maxHp;
        this.ammo = this.maxAmmo;
        this.playerPos.set(pos.x, this.getHeightAt(pos.x, pos.z), pos.z);
        this.playerVel.set(0, 0, 0);
        this.playerYaw = pos.yaw;
        this.camYaw = pos.yaw + Math.PI;
        this.playerRig.root.visible = true;
        this.playerAnimState.getUpTimer = 0.65;
        this.playerAnimState.respawnAura = 1.4;
        this.particles.spawnShockwave(this.playerPos, 3.6, 0x38bdf8, 0.5);
        this.showToast('Respawned at Team Sanctuary');
      },
      onVehicleMounted: (vehicleId, vehicleName) => {
        if (!this.mpActive) return;
        this.mpMountedVehicleId = vehicleId;
        this.mpMountedVehicleName = vehicleName;
        if (vehicleId) {
          this.isProne = false;
          this.isCrouching = false;
          soundEngine.playChime('collect');
          this.showToast(`Piloting ${vehicleName}`);
        } else {
          this.showToast('Dismounted Hover-Skiff');
        }
      },
      onReconcile: (pos) => {
        if (!this.mpActive) return;
        this.playerPos.set(pos.x, this.getHeightAt(pos.x, pos.z), pos.z);
        this.playerVel.set(0, 0, 0);
        this.mpAnticheatNotice = pos.reason;
        this.mpAnticheatTimer = 3.0;
      },
      onMatchEnded: (room) => {
        if (!this.mpActive) return;
        this.matchResult =
          room.winner === 'draw' ? 'victory' : room.winner === this.mpLocalTeam ? 'victory' : 'defeat';
      },
    });
  }

  private applyWorldSnapshot(snap: WorldSnapshotPayload): void {
    this.mpTimeRemaining = snap.timeRemaining;
    this.mpScores = snap.scores;

    // Update local player authoritative HP / alive / respawn
    const selfMember = snap.members.find((m) => m.id === this.mpLocalId);
    if (selfMember) {
      this.stats.hp = selfMember.hp;
      this.mpAlive = selfMember.alive;
      this.mpRespawnIn = selfMember.respawnIn;
      this.playerRig.root.visible = selfMember.alive;
    }

    // Sync Remote Players
    const activeIds = new Set<string>();
    for (const p of snap.players) {
      if (p.id === this.mpLocalId) continue;
      activeIds.add(p.id);
      let entry = this.remotePlayers.get(p.id);
      if (!entry) {
        const rig = createPlayerRig(this.textures);
        applyTeamTintToRig(rig, p.team);
        rig.root.position.set(p.x, p.y, p.z);
        rig.root.rotation.y = p.yaw;
        this.scene.add(rig.root);
        const animState = createCharacterAnimState(p.yaw, p.weaponMode);
        animState.respawnAura = 1.2;
        entry = {
          rig,
          animState,
          sync: p,
          pos: new THREE.Vector3(p.x, p.y, p.z),
          yaw: p.yaw,
          hitFlash: 0,
          attackTimer: p.attacking ? 0.25 : 0,
        };
        this.remotePlayers.set(p.id, entry);
      } else {
        if (!entry.sync.alive && p.alive) {
          entry.animState.getUpTimer = 0.65;
          entry.animState.respawnAura = 1.4;
        }
        entry.sync = p;
        if (p.attacking) entry.attackTimer = 0.25;
      }
    }
    this.remotePlayers.forEach((entry, id) => {
      if (!activeIds.has(id)) {
        this.scene.remove(entry.rig.root);
        this.remotePlayers.delete(id);
      }
    });

    // Sync Vehicles
    for (const vs of snap.vehicles) {
      let ventry = this.mpVehicles.get(vs.id);
      if (!ventry) {
        const visual = createHoverSkiffMesh(this.textures);
        const gy = Math.max(this.getActiveWaterLevel() + 0.15, this.getHeightAt(vs.x, vs.z));
        visual.group.position.set(vs.x, gy, vs.z);
        visual.group.rotation.y = vs.yaw;
        this.scene.add(visual.group);
        ventry = { visual, sync: vs, pos: new THREE.Vector3(vs.x, gy, vs.z), yaw: vs.yaw, prevSpeed: vs.speed, canopyOpen: 1 };
        this.mpVehicles.set(vs.id, ventry);
      } else {
        ventry.sync = vs;
      }
    }

    // Sync Capture Beacons
    for (const bs of snap.beacons) {
      let bentry = this.mpBeacons.get(bs.id);
      if (!bentry) {
        const visual = createCaptureBeaconMesh(this.textures);
        visual.group.position.set(bs.x, this.getHeightAt(bs.x, bs.z), bs.z);
        this.scene.add(visual.group);
        bentry = { visual, sync: bs };
        this.mpBeacons.set(bs.id, bentry);
      } else {
        bentry.sync = bs;
      }
    }
  }

  public loadSave(save: SaveData): void {
    soundEngine.init();
    this.difficulty = save.difficulty;
    this.stats = { ...save.stats };
    this.upgrades = { ...save.upgrades };
    this.inventory = { ...save.inventory };
    this.missionIndex = save.missionIndex;
    this.missionProgress = save.missionProgress;
    this.enemiesDefeated = save.enemiesDefeated;
    this.timeOfDay = save.timeOfDay;
    this.weather = save.weather;
    this.playerPos.set(save.playerPos.x, groundHeightAt(save.playerPos.x, save.playerPos.z), save.playerPos.z);

    this.braziers.forEach((b) => {
      b.lit = save.litCheckpoints.includes(b.id);
      b.flameMesh.visible = b.lit;
      b.light.intensity = b.lit ? 7.5 : 0;
    });
    this.shards.forEach((s) => {
      s.collected = save.collectedIds.includes(s.id);
      s.mesh.visible = !s.collected;
    });
    this.secrets.forEach((s) => {
      s.opened = save.openedSecrets.includes(s.id);
    });
    this.spawnInitialEnemies();
    this.applyUpgradeVisuals();

    this.phase = 'playing';
    this.callbacks.onPhaseChange('playing');
    this.showToast('Journey Restored from Checkpoint');
    this.emitHUD();
  }

  public exportSaveData(): SaveData {
    return {
      version: 1,
      timestamp: Date.now(),
      difficulty: this.difficulty,
      stats: { ...this.stats },
      upgrades: { ...this.upgrades },
      inventory: { ...this.inventory, loreScrolls: [...this.inventory.loreScrolls] },
      missionIndex: this.missionIndex,
      missionProgress: this.missionProgress,
      playerPos: { x: this.playerPos.x, z: this.playerPos.z },
      litCheckpoints: this.braziers.filter((b) => b.lit).map((b) => b.id),
      collectedIds: this.shards.filter((s) => s.collected).map((s) => s.id),
      openedSecrets: this.secrets.filter((s) => s.opened).map((s) => s.id),
      timeOfDay: this.timeOfDay,
      weather: this.weather,
      enemiesDefeated: this.enemiesDefeated,
    };
  }

  public setPhase(next: GamePhase): void {
    this.phase = next;
    this.keys = {};
    if (next !== 'playing' && document.pointerLockElement) {
      document.exitPointerLock();
    }
    this.callbacks.onPhaseChange(next);
  }

  public setDifficulty(diff: Difficulty): void {
    this.difficulty = diff;
  }

  public setGraphicsQuality(q: GraphicsQuality): void {
    this.graphicsQuality = q;
    if (this.bloomPass) {
      this.bloomPass.enabled = q === 'high';
    }
    this.renderer.setPixelRatio(
      this.isSoftwareGl ? 1 : q === 'high' ? Math.min(window.devicePixelRatio, 2) : 1,
    );
  }

  public setTimeOfDay(t: number, autoCycle?: boolean): void {
    this.timeOfDay = ((t % 1) + 1) % 1;
    if (autoCycle !== undefined) this.autoTimeCycle = autoCycle;
    this.emitHUD();
  }

  public setWeather(w: WeatherType, auto?: boolean): void {
    this.weather = w;
    if (auto !== undefined) this.autoWeather = auto;
    this.emitHUD();
  }

  public purchaseUpgrade(kind: keyof UpgradeLevels): boolean {
    const level = this.upgrades[kind];
    if (level >= 5) return false;
    const cost = level * 60;
    if (this.stats.essence < cost) return false;

    this.stats.essence -= cost;
    this.upgrades[kind] = level + 1;

    if (kind === 'blade') this.stats.attackPower += 8;
    if (kind === 'armor') this.stats.defense += 4;
    if (kind === 'vitality') {
      this.stats.maxHp += 30;
      this.stats.hp = this.stats.maxHp;
    }
    if (kind === 'endurance') {
      this.stats.maxStamina += 25;
      this.stats.stamina = this.stats.maxStamina;
    }

    this.applyUpgradeVisuals();
    soundEngine.playChime('levelup');
    this.particles.spawnBurst(this.playerPos.clone().add(new THREE.Vector3(0, 1.2, 0)), 22, 0xfbbf24, 5, 0.7);
    this.emitHUD();
    return true;
  }

  public buyConsumable(kind: 'potion' | 'tonic'): boolean {
    const cost = 35;
    if (this.stats.essence < cost) return false;
    this.stats.essence -= cost;
    if (kind === 'potion') this.inventory.potions++;
    else this.inventory.tonics++;
    soundEngine.playChime('collect');
    this.emitHUD();
    return true;
  }

  public useConsumable(kind: 'potion' | 'tonic'): void {
    if (this.phase !== 'playing') return;
    if (kind === 'potion' && this.inventory.potions > 0 && this.stats.hp < this.stats.maxHp) {
      this.inventory.potions--;
      const heal = Math.round(this.stats.maxHp * 0.45);
      this.stats.hp = Math.min(this.stats.maxHp, this.stats.hp + heal);
      soundEngine.playChime('potion');
      this.particles.spawnBurst(this.playerPos.clone().add(new THREE.Vector3(0, 1, 0)), 18, 0x34d399, 3.5, 0.6);
      this.pushFloatingDamage(this.playerPos, heal, false, false, true);
      this.emitHUD();
    } else if (kind === 'tonic' && this.inventory.tonics > 0) {
      this.inventory.tonics--;
      this.stats.stamina = this.stats.maxStamina;
      soundEngine.playChime('potion');
      this.particles.spawnBurst(this.playerPos.clone().add(new THREE.Vector3(0, 1, 0)), 16, 0x38bdf8, 3.5, 0.6);
      this.emitHUD();
    }
  }

  public skipCutscene(): void {
    if (this.cutsceneFrames.length > 0) {
      this.cutsceneFrames = [];
      soundEngine.stopVoice();
      this.emitHUD();
    }
  }

  public respawnAtCheckpoint(): void {
    const lit = this.braziers.filter((b) => b.lit);
    const target = lit[lit.length - 1] || this.braziers[0];
    this.playerPos.set(target.pos.x, target.pos.y, target.pos.z + 2.5);
    this.playerVel.set(0, 0, 0);
    this.stats.hp = this.stats.maxHp;
    this.stats.stamina = this.stats.maxStamina;
    this.phase = 'playing';
    this.callbacks.onPhaseChange('playing');
    this.showToast(`Restored at ${target.name}`);
    this.emitHUD();
  }

  private applyUpgradeVisuals(): void {
    if (!this.playerRig.swordGlowMat || !this.playerRig.swordBlade) return;
    const tier = this.upgrades.blade;
    const colors = [0x38bdf8, 0x38bdf8, 0x34d399, 0xfbbf24, 0xf43f5e, 0xc084fc];
    const col = this.weaponMode === 'bow' ? 0x22d3ee : colors[tier] || 0x38bdf8;
    this.playerRig.swordGlowMat.emissive.setHex(col);
    this.playerRig.swordGlowMat.emissiveIntensity = this.weaponMode === 'bow' ? 1.8 : 0.45 + tier * 0.35;
    const s = 1 + (tier - 1) * 0.06;
    this.playerRig.swordBlade.scale.set(s, s, s);
  }

  // --- Mobile & Touch Action API (zero input delay) ---
  public setVirtualJoystick(x: number, y: number): void {
    this.joyX = THREE.MathUtils.clamp(x, -1, 1);
    this.joyY = THREE.MathUtils.clamp(y, -1, 1);
  }

  public rotateCamera(deltaYaw: number, deltaPitch: number): void {
    if (this.phase !== 'playing') return;
    this.camYaw -= deltaYaw;
    this.camPitch = THREE.MathUtils.clamp(this.camPitch + deltaPitch, 0.08, 1.05);
  }

  public resetCameraBehindPlayer(): void {
    this.camYaw = this.playerYaw + Math.PI;
    this.camPitch = 0.34;
  }

  public triggerAttack(heavy = false): void {
    if (this.phase !== 'playing') return;
    soundEngine.init();
    if (this.cutsceneFrames.length > 0) {
      this.skipCutscene();
      return;
    }
    this.justPressedAttack = heavy ? 'heavy' : 'light';
  }

  public setAiming(active: boolean): void {
    this.isAiming = active;
  }

  public triggerJump(): void {
    if (this.phase !== 'playing') return;
    soundEngine.init();
    this.justPressedJump = true;
  }

  public toggleCrouch(): void {
    if (this.phase !== 'playing') return;
    soundEngine.init();
    if (this.mobileSprint || this.keys['ShiftLeft'] || this.keys['ShiftRight']) {
      // Tactical dodge-slide when sprinting!
      this.justPressedDodge = true;
      this.mobileSprint = false;
    } else {
      this.isCrouching = !this.isCrouching;
      if (this.isCrouching) this.isProne = false;
    }
  }

  public toggleProne(): void {
    if (this.phase !== 'playing' || this.mpMountedVehicleId || this.isSwimming) return;
    soundEngine.init();
    if (this.isProne) {
      this.isProne = false;
      this.playerAnimState.getUpTimer = 0.55;
    } else {
      this.isProne = true;
      this.isCrouching = false;
      this.mobileSprint = false;
    }
    this.emitHUD();
  }

  public triggerEmote(emote: EmoteId): void {
    if (this.phase !== 'playing' || this.mpMountedVehicleId) return;
    soundEngine.init();
    this.activeEmote = emote;
    this.activeEmoteTimer = 2.6;
    this.isProne = false;
    this.isCrouching = false;
    if (this.mpActive) {
      mpClient.sendEmote(emote);
    }
    soundEngine.playChime('collect');
    this.emitHUD();
  }

  public setMatchResult(result: 'victory' | 'defeat' | null): void {
    this.matchResult = result;
  }

  private getCurrentStance(): CharacterStance {
    if (this.dodgeTimer > 0) return 'dodge';
    if (this.playerAnimState.getUpTimer > 0) return 'getup';
    if (this.isSwimming) return 'swim';
    if (this.isClimbing) return 'climb';
    if (!this.playerOnGround) return this.playerVel.y > 0.5 ? 'jump' : 'fall';
    if (this.isProne) return 'prone';
    if (this.isCrouching) return 'crouch';
    const spd = Math.hypot(this.playerVel.x, this.playerVel.z);
    if (spd > 8.5) return 'sprint';
    if (spd > 4.6) return 'run';
    if (spd > 0.4) return 'walk';
    return 'idle';
  }

  public toggleSprint(): void {
    if (this.phase !== 'playing') return;
    this.mobileSprint = !this.mobileSprint;
    if (this.mobileSprint) {
      this.isCrouching = false;
      this.isProne = false;
    }
  }

  public triggerReload(): void {
    if (this.phase !== 'playing') return;
    soundEngine.init();
    if (this.reloadTimer <= 0 && this.ammo < this.maxAmmo) {
      this.reloadTimer = this.reloadDuration;
      soundEngine.playChime('potion');
      const rightX = Math.cos(this.playerYaw);
      const rightZ = -Math.sin(this.playerYaw);
      this.particles.spawnCasingEjection(
        this.playerPos.clone().add(new THREE.Vector3(0, 1.25, 0)),
        rightX,
        rightZ,
        this.playerPos.y,
        0x22d3ee,
      );
      this.particles.spawnBurst(this.playerPos.clone().add(new THREE.Vector3(0, 1.2, 0)), 14, 0x22d3ee, 3.2, 0.5);
      if (this.mpActive) mpClient.sendReload();
    } else if (this.ammo === this.maxAmmo && this.stats.stamina < this.stats.maxStamina) {
      this.stats.stamina = Math.min(this.stats.maxStamina, this.stats.stamina + 25);
      soundEngine.playChime('collect');
    }
  }

  public toggleWeaponMode(): void {
    if (this.phase !== 'playing') return;
    soundEngine.init();
    this.weaponMode = this.weaponMode === 'blade' ? 'bow' : 'blade';
    this.weaponSwitchTimer = 0.38;
    this.applyUpgradeVisuals();
    soundEngine.playChime('collect');
    this.showToast(this.weaponMode === 'bow' ? 'Arcane Sunbow Active' : 'Runeblade & Shield Active');
    this.emitHUD();
  }

  public triggerInteract(): void {
    if (this.phase !== 'playing') return;
    soundEngine.init();
    this.handleInteract();
  }

  // --- Cutscenes & Mission Logic ---
  private playCutscene(frames: CutsceneFrame[]): void {
    this.cutsceneFrames = frames;
    this.cutsceneStep = 0;
    this.cutsceneTimer = frames[0]?.duration ?? 0;
    if (frames[0]) {
      soundEngine.speak(frames[0].line, 0.96, 0.95);
    }
  }

  private getCurrentMission(): MissionStep {
    const missions: MissionStep[] = [
      {
        id: 'speak_lyra',
        title: 'Awakening at Sunwatch',
        description: 'Speak with Elder Lyra by the Sanctuary Hearth (Press E).',
        locationName: 'Sunwatch Sanctuary',
        targetX: -4.5,
        targetZ: 5.5,
        progress: this.missionProgress,
        goal: 1,
        completed: this.missionIndex > 0,
      },
      {
        id: 'woods_hunt',
        title: 'Purge the Shadow Pack',
        description: 'Defeat corrupted beasts roaming Whispering Woods.',
        locationName: 'Whispering Woods',
        targetX: -16,
        targetZ: 4,
        progress: Math.min(4, this.missionProgress),
        goal: 4,
        completed: this.missionIndex > 1,
      },
      {
        id: 'collect_shards',
        title: 'Recover Eclipse Shards',
        description: 'Find all 3 ancient Eclipse Shards across Lake Veridian & the Aqueducts.',
        locationName: 'Lake Veridian & Aqueducts',
        targetX: this.shards.find((s) => !s.collected)?.pos.x ?? 42,
        targetZ: this.shards.find((s) => !s.collected)?.pos.z ?? -16,
        progress: this.inventory.shards,
        goal: 3,
        completed: this.missionIndex > 2,
      },
      {
        id: 'defeat_boss',
        title: 'Fall of the Eclipse Colossus',
        description: 'Ascend to the northern Eclipse Citadel and defeat Malakor.',
        locationName: 'Eclipse Citadel',
        targetX: 0,
        targetZ: -64,
        progress: this.missionProgress,
        goal: 1,
        completed: this.missionIndex > 3,
      },
    ];
    return missions[Math.min(this.missionIndex, missions.length - 1)];
  }

  private advanceMission(toIndex: number, toast: string): void {
    this.missionIndex = toIndex;
    this.missionProgress = 0;
    this.showToast(toast);
    soundEngine.playChime('levelup');
    this.autoSave();
    this.emitHUD();
  }

  private autoSave(): void {
    try {
      localStorage.setItem('ashenvale_save_v1', JSON.stringify(this.exportSaveData()));
    } catch {
      // Ignore storage quota issues
    }
  }

  private showToast(msg: string): void {
    this.toastMessage = msg;
    this.toastTimer = 3.6;
  }

  private grantXP(xp: number, essence: number): void {
    this.stats.xp += xp;
    this.stats.essence += essence;
    while (this.stats.xp >= this.stats.xpToNext) {
      this.stats.xp -= this.stats.xpToNext;
      this.stats.level++;
      this.stats.xpToNext = Math.round(this.stats.xpToNext * 1.35);
      this.stats.maxHp += 15;
      this.stats.maxStamina += 10;
      this.stats.attackPower += 4;
      this.stats.hp = this.stats.maxHp;
      this.stats.stamina = this.stats.maxStamina;
      this.playerAnimState.respawnAura = 1.4;
      this.levelUpEvent = { level: this.stats.level, timestamp: Date.now() };
      soundEngine.playChime('levelup');
      this.particles.spawnShockwave(this.playerPos, 4.2, 0xfbbf24, 0.7);
      this.showToast(`Level ${this.stats.level} Reached! Power & Vitality Increased`);
    }
  }

  // --- Input Handling ---
  private onKeyDown = (e: KeyboardEvent) => {
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) {
      if (this.phase === 'playing') e.preventDefault();
    }
    const wasDown = this.keys[e.code];
    this.keys[e.code] = true;

    if (this.phase !== 'playing') return;

    if (this.cutsceneFrames.length > 0 && (e.code === 'Space' || e.code === 'Enter')) {
      this.skipCutscene();
      return;
    }

    if (!wasDown) {
      if (e.code === 'Space') this.justPressedDodge = true;
      if (e.code === 'KeyV') this.triggerJump();
      if (e.code === 'KeyJ') this.justPressedAttack = 'light';
      if (e.code === 'KeyK') this.justPressedAttack = 'heavy';
      if (e.code === 'KeyC') this.toggleCrouch();
      if (e.code === 'KeyZ') this.toggleProne();
      if (e.code === 'KeyR') this.triggerReload();
      if (e.code === 'KeyTab') {
        e.preventDefault();
        this.toggleWeaponMode();
      }
      if (e.code === 'KeyE') this.handleInteract();
      if (e.code === 'Digit1') this.useConsumable('potion');
      if (e.code === 'Digit2') this.useConsumable('tonic');
      if (e.code === 'Digit3') this.triggerEmote('cheer');
      if (e.code === 'Digit4') this.triggerEmote('salute');
      if (e.code === 'Digit5') this.triggerEmote('taunt');
      if (e.code === 'Digit6') this.triggerEmote('victory');
      if (e.code === 'KeyM') this.callbacks.onOpenMap();
      if (e.code === 'KeyI' || e.code === 'KeyU') this.callbacks.onOpenForge();
    }
  };

  private onKeyUp = (e: KeyboardEvent) => {
    this.keys[e.code] = false;
  };

  private onBlur = () => {
    this.keys = {};
    this.isDraggingCam = false;
  };

  private onPointerDown = (e: PointerEvent) => {
    if (this.phase !== 'playing') return;
    soundEngine.init();
    if (this.cutsceneFrames.length > 0) {
      this.skipCutscene();
      return;
    }
    if (e.button === 0) {
      this.justPressedAttack = 'light';
      this.isDraggingCam = true;
      this.lastMouseX = e.clientX;
      this.lastMouseY = e.clientY;
    } else if (e.button === 2) {
      this.justPressedAttack = 'heavy';
      this.isDraggingCam = true;
      this.lastMouseX = e.clientX;
      this.lastMouseY = e.clientY;
    }
  };

  private onPointerMove = (e: PointerEvent) => {
    if (this.phase !== 'playing') return;
    if (document.pointerLockElement === this.renderer.domElement) {
      this.camYaw -= e.movementX * 0.0032;
      this.camPitch = THREE.MathUtils.clamp(this.camPitch + e.movementY * 0.0024, 0.08, 1.05);
    } else if (this.isDraggingCam) {
      const dx = e.clientX - this.lastMouseX;
      const dy = e.clientY - this.lastMouseY;
      this.lastMouseX = e.clientX;
      this.lastMouseY = e.clientY;
      this.camYaw -= dx * 0.0055;
      this.camPitch = THREE.MathUtils.clamp(this.camPitch + dy * 0.004, 0.08, 1.05);
    }
  };

  private onPointerUp = () => {
    this.isDraggingCam = false;
  };

  private onWheel = (e: WheelEvent) => {
    if (this.phase !== 'playing') return;
    this.camDistance = THREE.MathUtils.clamp(this.camDistance + e.deltaY * 0.005, 4.2, 13.5);
  };

  private onContextMenu = (e: MouseEvent) => {
    if (this.phase === 'playing') e.preventDefault();
  };

  private onResize = () => {
    if (this.disposed) return;
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    if (this.composer) {
      this.composer.setSize(w, h);
    }
    if (this.bloomPass) {
      this.bloomPass.resolution.set(w, h);
    }
  };

  private onContextLost = (e: Event) => {
    e.preventDefault();
  };

  private bindEvents(): void {
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
    window.addEventListener('resize', this.onResize);
    window.addEventListener('pointerup', this.onPointerUp);
    const dom = this.renderer.domElement;
    dom.addEventListener('pointerdown', this.onPointerDown);
    dom.addEventListener('pointermove', this.onPointerMove);
    dom.addEventListener('wheel', this.onWheel, { passive: true });
    dom.addEventListener('contextmenu', this.onContextMenu);
    dom.addEventListener('webglcontextlost', this.onContextLost);
  }

  // --- Interactions ---
  private getNearestInteractable(): {
    label: string;
    kind: 'npc' | 'brazier' | 'shrine' | 'chest';
    run: () => void;
  } | null {
    if (this.mpActive) {
      if (this.mpMountedVehicleId) {
        return {
          label: `Dismount ${this.mpMountedVehicleName ?? 'Hover-Skiff'}`,
          kind: 'shrine',
          run: () => mpClient.toggleVehicle(),
        };
      }
      for (const [, v] of this.mpVehicles) {
        if (!v.sync.driverId && Math.hypot(v.pos.x - this.playerPos.x, v.pos.z - this.playerPos.z) < 4.2) {
          return {
            label: `Pilot ${v.sync.name}`,
            kind: 'shrine',
            run: () => mpClient.toggleVehicle(),
          };
        }
      }
      return null;
    }

    if (this.playerPos.distanceTo(this.elderRig.root.position) < 3.6) {
      return {
        label: 'Speak with Elder Lyra',
        kind: 'npc',
        run: () => {
          const line =
            this.missionIndex === 0
              ? 'Take heart, Warden. Purge the Shadow Pack in the Whispering Woods and recover the 3 Eclipse Shards.'
              : this.missionIndex < 3
                ? 'Light the ancient braziers as you venture outward—they restore your spirit and anchor your path.'
                : 'The Eclipse Citadel gates stand open to the north. End Malakor’s reign and heal the sky!';
          this.dialogueState = { speaker: 'Elder Lyra', text: line, timer: 5.5 };
          soundEngine.speak(line, 1.08, 0.96);
          if (this.missionIndex === 0) {
            this.grantXP(60, 75);
            this.inventory.potions++;
            this.advanceMission(1, 'Mission Updated: Purge the Shadow Pack');
          }
          this.emitHUD();
        },
      };
    }

    if (this.playerPos.distanceTo(this.smithRig.root.position) < 3.6) {
      return {
        label: 'Open Forge & Upgrades',
        kind: 'npc',
        run: () => {
          const line = 'Bring me Eclipse Essence and I will temper your Runeblade and armor.';
          soundEngine.speak(line, 0.85, 0.95);
          this.callbacks.onOpenForge();
        },
      };
    }

    for (const b of this.braziers) {
      if (this.playerPos.distanceTo(b.pos) < 3.4) {
        return {
          label: b.lit ? `Rest & Save at ${b.name}` : `Ignite ${b.name}`,
          kind: 'brazier',
          run: () => {
            if (!b.lit) {
              b.lit = true;
              b.flameMesh.visible = true;
              b.light.intensity = 7.5;
              this.grantXP(50, 45);
              this.particles.spawnShockwave(b.pos, 4.5, 0xff9e2c, 0.65);
            }
            this.stats.hp = this.stats.maxHp;
            this.stats.stamina = this.stats.maxStamina;
            soundEngine.playChime('ignite');
            this.autoSave();
            this.showToast(`Checkpoint Lit & Saved: ${b.name}`);
            this.emitHUD();
          },
        };
      }
    }

    for (const sc of this.secrets) {
      if (!sc.opened && this.playerPos.distanceTo(sc.pos) < 3.2) {
        return {
          label: 'Open Ancient Relic Chest',
          kind: 'chest',
          run: () => {
            sc.opened = true;
            sc.mesh.scale.y = 0.72;
            this.inventory.secretsFound++;
            this.inventory.loreScrolls.push(`${sc.title}: ${sc.lore}`);
            this.inventory.potions++;
            this.grantXP(110, 120);
            soundEngine.playChime('levelup');
            this.particles.spawnBurst(sc.pos.clone().add(new THREE.Vector3(0, 0.8, 0)), 28, 0x34d399, 5, 0.7);
            this.dialogueState = { speaker: `Secret Discovered: ${sc.title}`, text: sc.lore, timer: 6.5 };
            soundEngine.speak(sc.lore, 1.0, 0.95);
            this.autoSave();
            this.emitHUD();
          },
        };
      }
    }

    return null;
  }

  private handleInteract(): void {
    const inter = this.getNearestInteractable();
    if (inter) inter.run();
  }

  // --- Main Loop ---
  private startLoop(): void {
    const tick = () => {
      if (this.disposed) return;
      const rawDt = this.clock.getDelta();
      const dt = Math.min(rawDt, 0.05);
      this.elapsed += dt;

      // FPS counter
      this.fpsAccum += rawDt;
      this.fpsFrames++;
      if (this.fpsAccum >= 0.5) {
        this.currentFps = Math.round(this.fpsFrames / this.fpsAccum);
        this.fpsAccum = 0;
        this.fpsFrames = 0;
      }

      if (this.phase === 'title') {
        this.updateTitleScene(dt);
      } else if (this.phase === 'playing') {
        this.updatePlaying(dt);
      }

      this.renderFrame();

      if (this.isSoftwareGl) {
        this.afterDraw(tick);
      } else {
        this.frameId = requestAnimationFrame(tick);
      }
    };

    if (this.isSoftwareGl) {
      this.afterDraw(tick);
    } else {
      this.frameId = requestAnimationFrame(tick);
    }
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync ? gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0) : null;
    gl.flush();
    const poll = () => {
      if (this.disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private renderFrame(): void {
    if (!this.isSoftwareGl && this.composer) {
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }
  }

  private updateTitleScene(dt: number): void {
    // Gentle atmospheric camera orbit around Sanctuary & Warden
    this.skyWeather.update(dt, this.elapsed, this.timeOfDay, this.weather, this.playerPos, this.scene);
    this.waterUniforms.uTime.value = this.elapsed;
    this.animateBraziersAndProps(dt);
    this.particles.update(dt);

    const orbitAngle = this.elapsed * 0.14;
    const cx = Math.sin(orbitAngle) * 10.5;
    const cz = 8 + Math.cos(orbitAngle) * 10.5;
    this.camera.position.set(cx, groundHeightAt(cx, cz) + 4.4, cz);
    this.camera.lookAt(0, 1.8, 8);
  }

  private updatePlaying(dt: number): void {
    // Hitstop freeze-frame on heavy impacts (30-60ms)
    if (this.hitstopTimer > 0) {
      this.hitstopTimer -= dt;
      this.updateCamera(dt);
      return;
    }

    // Dynamic Time of Day & Weather cycling
    if (this.autoTimeCycle) {
      this.timeOfDay = (this.timeOfDay + dt * 0.0045) % 1;
    }
    if (this.autoWeather) {
      this.weatherTimer -= dt;
      if (this.weatherTimer <= 0) {
        const order: WeatherType[] = ['clear', 'mist', 'rain', 'clear', 'ashfall'];
        const idx = (order.indexOf(this.weather) + 1) % order.length;
        this.weather = order[idx];
        this.weatherTimer = 65;
        this.showToast(`Weather shifted to ${this.weather.charAt(0).toUpperCase() + this.weather.slice(1)}`);
      }
    }

    this.skyWeather.update(dt, this.elapsed, this.timeOfDay, this.weather, this.playerPos, this.scene);
    this.waterUniforms.uTime.value = this.elapsed;
    const wind = this.skyWeather.getWindStrength(this.weather);
    for (const wu of this.windUniformSets) {
      wu.uTime.value = this.elapsed;
      wu.uWind.value = wind;
    }

    if (this.activeEmoteTimer > 0) {
      this.activeEmoteTimer -= dt;
      if (this.activeEmoteTimer <= 0) {
        this.activeEmoteTimer = 0;
        this.activeEmote = null;
      }
    }
    if (this.weaponSwitchTimer > 0) {
      this.weaponSwitchTimer = Math.max(0, this.weaponSwitchTimer - dt);
    }
    if (this.climbTimer > 0) {
      this.climbTimer -= dt;
      if (this.climbTimer <= 0) {
        this.climbTimer = 0;
        this.isClimbing = false;
      }
    }

    // Periodic falling leaves in forested areas
    const inForest = this.mpActive
      ? this.activeMapDef?.archetype === 'dense_forest' ||
        this.activeMapDef?.archetype === 'jungle_canopy' ||
        this.activeMapDef?.archetype === 'open_world'
      : getBiomeAt(this.playerPos.x, this.playerPos.z) === 'woods';
    if (inForest) {
      this.leafTimer -= dt * wind;
      if (this.leafTimer <= 0) {
        this.leafTimer = 0.22 + Math.random() * 0.28;
        this.particles.spawnFallingLeaf(this.playerPos, wind);
      }
    }

    // Cutscene director takes over camera if active
    if (this.cutsceneFrames.length > 0) {
      this.updateCutscene(dt);
      this.animateBraziersAndProps(dt);
      this.particles.update(dt);
      this.hudEmitTimer += dt;
      if (this.hudEmitTimer >= 0.06) {
        this.hudEmitTimer = 0;
        this.emitHUD();
      }
      return;
    }

    // Check Boss Arena entry for Boss Intro Cutscene (Single-player only)
    const distBoss = Math.hypot(this.playerPos.x, this.playerPos.z + 64);
    if (!this.mpActive && !this.bossIntroPlayed && distBoss < 22) {
      this.bossIntroPlayed = true;
      soundEngine.playBossRoar();
      this.playCutscene([
        {
          speaker: 'Malakor, the Eclipse Colossus',
          line: 'Mortal spark... you dare step beneath the shattered crown? Your light ends here!',
          camPos: new THREE.Vector3(6.5, groundHeightAt(0, -64) + 5.2, -55),
          lookAt: new THREE.Vector3(0, groundHeightAt(0, -69) + 3.2, -69),
          duration: 4.5,
        },
      ]);
    }

    // Player Movement, Combat & Grounding
    if (!this.mpActive || this.mpAlive) {
      this.updatePlayer(dt);
    }
    if (this.mpActive) {
      this.activeMapScene?.update(dt, this.elapsed, this.playerPos, wind);
      this.updateMultiplayerEntities(dt);
      this.mpSyncTimer += dt;
      if (this.mpSyncTimer >= 0.05) {
        this.mpSyncTimer = 0;
        if (this.mpAlive) {
          mpClient.sendPlayerState({
            x: this.playerPos.x,
            y: this.playerPos.y,
            z: this.playerPos.z,
            yaw: this.playerYaw,
            vx: this.playerVel.x,
            vz: this.playerVel.z,
            weaponMode: this.weaponMode,
            isAiming: this.isAiming,
            isCrouching: this.isCrouching,
            isSprinting: this.mobileSprint || Boolean(this.keys['ShiftLeft'] || this.keys['ShiftRight']),
            isGuarding: this.isGuarding,
            stance: this.getCurrentStance(),
            isJumping: !this.playerOnGround && !this.isSwimming,
            isProne: this.isProne,
            isReloading: this.reloadTimer > 0,
            isSwitching: this.weaponSwitchTimer > 0,
            steerInput: this.steerInput,
            isBraking: this.isBraking,
          });
        }
      }
    } else {
      this.updateEnemies(dt);
      this.animateBraziersAndProps(dt);
      this.animateNPCs(dt);
      this.animateHawks(dt);
    }
    this.updateProjectiles(dt);
    this.particles.update(dt);
    this.updateCamera(dt);

    // Update Environmental Audio
    let nearestFire = 999;
    for (const b of this.braziers) {
      if (b.lit) {
        nearestFire = Math.min(nearestFire, this.playerPos.distanceTo(b.pos));
      }
    }
    const fireProx = Math.max(0, 1 - nearestFire / 14);
    const boss = this.enemies.find((e) => e.kind === 'boss' && e.state !== 'dead');
    const anyAggro = this.enemies.some((e) => e.state !== 'dead' && (e.state === 'chase' || e.state === 'windup' || e.state === 'attack'));
    const intensity = !this.mpActive && boss && distBoss < 25 ? 'boss' : this.mpActive || anyAggro ? 'combat' : 'calm';
    soundEngine.updateEnvironment(this.weather, fireProx, intensity);

    // Timers for dialogue, toast, anti-cheat notice
    if (this.dialogueState) {
      this.dialogueState.timer -= dt;
      if (this.dialogueState.timer <= 0) this.dialogueState = null;
    }
    if (this.toastTimer > 0) {
      this.toastTimer -= dt;
      if (this.toastTimer <= 0) this.toastMessage = null;
    }
    if (this.mpAnticheatTimer > 0) {
      this.mpAnticheatTimer -= dt;
      if (this.mpAnticheatTimer <= 0) this.mpAnticheatNotice = null;
    }

    // Emit HUD at ~18Hz so React never bottlenecks 60fps WebGL loop
    this.hudEmitTimer += dt;
    if (this.hudEmitTimer >= 0.055) {
      this.hudEmitTimer = 0;
      this.emitHUD();
    }
  }

  private updateMultiplayerEntities(dt: number): void {
    const wind = this.skyWeather.getWindStrength(this.weather);
    const lowVis = this.skyWeather.isLowVisibility(this.timeOfDay, this.weather);

    // Smoothly interpolate Remote Players & drive full AAA rig animator
    this.remotePlayers.forEach((rp) => {
      rp.rig.root.visible = rp.sync.alive;
      if (!rp.sync.alive) return;

      _v1.set(rp.sync.x, rp.sync.y, rp.sync.z);
      rp.pos.lerp(_v1, 1 - Math.exp(-16 * dt));

      let diff = rp.sync.yaw - rp.yaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      rp.yaw += diff * (1 - Math.exp(-16 * dt));

      rp.rig.root.position.copy(rp.pos);
      rp.rig.root.rotation.y = rp.yaw;

      if (rp.attackTimer > 0) {
        rp.attackTimer = Math.max(0, rp.attackTimer - dt);
      }
      if (rp.animState.emoteTimer > 0) {
        rp.animState.emoteTimer = Math.max(0, rp.animState.emoteTimer - dt);
        if (rp.animState.emoteTimer <= 0) rp.animState.emoteKind = null;
      }

      if (rp.sync.vehicleId) {
        rp.rig.bodyPivot.position.y = THREE.MathUtils.damp(rp.rig.bodyPivot.position.y, 0.45, 14, dt);
        rp.rig.bodyPivot.rotation.x = THREE.MathUtils.damp(rp.rig.bodyPivot.rotation.x, 0.14, 14, dt);
        rp.rig.leftLegPivot.rotation.x = THREE.MathUtils.damp(rp.rig.leftLegPivot.rotation.x, -1.05, 14, dt);
        rp.rig.rightLegPivot.rotation.x = THREE.MathUtils.damp(rp.rig.rightLegPivot.rotation.x, -1.05, 14, dt);
        rp.rig.leftArmPivot.rotation.x = THREE.MathUtils.damp(rp.rig.leftArmPivot.rotation.x, -0.78, 14, dt);
        rp.rig.rightArmPivot.rotation.x = THREE.MathUtils.damp(rp.rig.rightArmPivot.rotation.x, -0.78, 14, dt);
      } else {
        const stance: CharacterStance =
          rp.sync.stance ?? (rp.sync.isProne ? 'prone' : rp.sync.isCrouching ? 'crouch' : 'idle');
        updateCharacterAnimation(
          rp.rig,
          rp.animState,
          {
            vx: rp.sync.vx,
            vy: 0,
            vz: rp.sync.vz,
            yaw: rp.yaw,
            grounded: !rp.sync.isJumping,
            stance,
            weaponMode: rp.sync.weaponMode,
            isAiming: rp.sync.isAiming,
            isGuarding: rp.sync.isGuarding,
            isCrouching: rp.sync.isCrouching,
            isProne: Boolean(rp.sync.isProne || stance === 'prone'),
            isSprinting: rp.sync.isSprinting,
            isSwimming: stance === 'swim',
            isClimbing: stance === 'climb',
            isReloading: Boolean(rp.sync.isReloading),
            isSwitching: Boolean(rp.sync.isSwitching),
            dodgeProgress: 0,
            attackProgress: rp.attackTimer > 0 ? 1 - rp.attackTimer / 0.28 : 0,
            comboStep: 1,
            isHeavyAttack: false,
            emote: rp.animState.emoteTimer > 0 ? rp.animState.emoteKind : rp.sync.emote ?? null,
            matchResult: this.matchResult,
            windStrength: wind,
            alive: rp.sync.alive,
          },
          dt,
          this.elapsed,
        );
      }

      if (rp.hitFlash > 0) {
        rp.hitFlash = Math.max(0, rp.hitFlash - dt * 5);
        this.applyHitFlash(rp.rig, rp.hitFlash);
      }
    });

    // Smoothly interpolate & articulate Hover-Skiff Vehicles
    this.mpVehicles.forEach((v) => {
      const isLocalDriver = v.sync.driverId === this.mpLocalId;
      if (isLocalDriver) {
        v.pos.set(this.playerPos.x, this.playerPos.y, this.playerPos.z);
        v.yaw = this.playerYaw;
      } else {
        const gy = Math.max(this.getActiveWaterLevel() + 0.22, this.getHeightAt(v.sync.x, v.sync.z));
        _v1.set(v.sync.x, gy, v.sync.z);
        v.pos.lerp(_v1, 1 - Math.exp(-15 * dt));
        let diff = v.sync.yaw - v.yaw;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        v.yaw += diff * (1 - Math.exp(-15 * dt));
      }

      const speed = isLocalDriver ? Math.hypot(this.playerVel.x, this.playerVel.z) : v.sync.speed;
      const accel = (speed - v.prevSpeed) / Math.max(0.01, dt);
      v.prevSpeed = speed;

      const steer = isLocalDriver ? this.steerInput : (v.sync.steerInput ?? 0);
      const braking = isLocalDriver ? this.isBraking : Boolean(v.sync.isBraking || accel < -8);

      const hoverBob = Math.sin(this.elapsed * 4.2 + v.pos.x) * 0.11;
      v.visual.group.position.set(v.pos.x, v.pos.y + hoverBob, v.pos.z);
      v.visual.group.rotation.y = v.yaw;

      // Chassis suspension pitch (accel squat vs braking dive) & steering bank roll
      const targetPitch = braking ? 0.14 : THREE.MathUtils.clamp(-accel * 0.008, -0.1, 0.1);
      const targetRoll = THREE.MathUtils.clamp(-steer * (0.14 + speed * 0.012), -0.34, 0.34);
      v.visual.chassisPivot.rotation.x = THREE.MathUtils.damp(v.visual.chassisPivot.rotation.x, targetPitch, 10, dt);
      v.visual.chassisPivot.rotation.z = THREE.MathUtils.damp(v.visual.chassisPivot.rotation.z, targetRoll, 10, dt);

      // Steering control vanes
      const targetVaneYaw = steer * 0.42;
      v.visual.vaneLeft.rotation.y = THREE.MathUtils.damp(v.visual.vaneLeft.rotation.y, targetVaneYaw, 14, dt);
      v.visual.vaneRight.rotation.y = THREE.MathUtils.damp(v.visual.vaneRight.rotation.y, targetVaneYaw, 14, dt);

      // Air-brake flaps & rear brake tail-light intensity
      const targetBrakeFlap = braking ? 0.65 : 0;
      v.visual.airBrakeL.rotation.x = THREE.MathUtils.damp(v.visual.airBrakeL.rotation.x, targetBrakeFlap, 14, dt);
      v.visual.airBrakeR.rotation.x = THREE.MathUtils.damp(v.visual.airBrakeR.rotation.x, targetBrakeFlap, 14, dt);
      v.visual.brakeLightMat.emissiveIntensity = THREE.MathUtils.damp(
        v.visual.brakeLightMat.emissiveIntensity,
        braking ? 3.8 : 0.6,
        14,
        dt,
      );

      // Canopy cockpit hatch opens smoothly when vacant, seals when piloted
      const targetCanopy = v.sync.driverId ? 0 : 0.68;
      v.canopyOpen = THREE.MathUtils.damp(v.canopyOpen, targetCanopy, 8, dt);
      v.visual.canopyPivot.rotation.x = -v.canopyOpen;

      // Turbine rotors spin proportional to velocity
      const rotorSpin = (4.5 + speed * 1.6) * dt;
      for (const rotor of v.visual.turbineRotors) {
        rotor.rotation.y += rotorSpin;
      }

      // Automatic headlights during night / dusk / fog / storm
      const lightsOn = lowVis && Boolean(v.sync.driverId);
      v.visual.headlightMat.emissiveIntensity = THREE.MathUtils.damp(
        v.visual.headlightMat.emissiveIntensity,
        lightsOn ? 3.2 : 0.4,
        8,
        dt,
      );
      if (v.visual.headlightSpot) {
        v.visual.headlightSpot.intensity = lightsOn ? 8.5 : 0;
      }

      const teamCol = v.sync.driverTeam === 'eclipse' ? 0xf43f5e : 0x38bdf8;
      v.visual.coreMat.emissive.setHex(teamCol);
      v.visual.thrusterMat.emissive.setHex(teamCol);

      if (speed > 4 && Math.random() < dt * 18) {
        this.particles.spawnBurst(v.pos.clone().add(new THREE.Vector3(0, 0.45, 0)), 2, teamCol, 2.2, 0.3);
      }
    });

    // Animate Capture Beacons
    this.mpBeacons.forEach((b) => {
      b.visual.crystal.rotation.y += dt * 1.8;
      b.visual.crystal.position.y = 1.9 + Math.sin(this.elapsed * 2.8 + b.sync.x) * 0.2;
      const col =
        b.sync.owner === 'solar'
          ? 0xf59e0b
          : b.sync.owner === 'eclipse'
            ? 0xf43f5e
            : b.sync.capturingTeam === 'solar'
              ? 0xfcd34d
              : b.sync.capturingTeam === 'eclipse'
                ? 0xfb7185
                : 0x94a3b8;
      b.visual.crystalMat.emissive.setHex(col);
      b.visual.ringMat.color.setHex(col);
      b.visual.ringMat.emissive.setHex(col);
      b.visual.beamMat.color.setHex(col);
    });
  }

  private updateCutscene(dt: number): void {
    const frame = this.cutsceneFrames[this.cutsceneStep];
    if (!frame) {
      this.cutsceneFrames = [];
      return;
    }
    this.camera.position.lerp(frame.camPos, 1 - Math.exp(-3.5 * dt));
    this.camera.lookAt(frame.lookAt);
    this.cutsceneTimer -= dt;
    if (this.cutsceneTimer <= 0) {
      this.cutsceneStep++;
      if (this.cutsceneStep >= this.cutsceneFrames.length) {
        this.cutsceneFrames = [];
      } else {
        const next = this.cutsceneFrames[this.cutsceneStep];
        this.cutsceneTimer = next.duration;
        soundEngine.speak(next.line, 0.96, 0.95);
      }
    }
  }

  private updatePlayer(dt: number): void {
    // Arrow keys optional camera turn
    if (this.keys['ArrowLeft']) this.camYaw += 2.1 * dt;
    if (this.keys['ArrowRight']) this.camYaw -= 2.1 * dt;

    this.dodgeCooldown = Math.max(0, this.dodgeCooldown - dt);
    this.invulnTimer = Math.max(0, this.invulnTimer - dt);
    this.comboResetTimer = Math.max(0, this.comboResetTimer - dt);
    if (this.comboResetTimer <= 0) this.comboStep = 0;

    // Guard / Parry (held Q/F or Aim in Blade mode)
    const wantGuard = (this.keys['KeyQ'] || this.keys['KeyF'] || (this.isAiming && this.weaponMode === 'blade')) && this.attackTimer <= 0 && this.dodgeTimer <= 0;
    if (wantGuard) {
      if (!this.isGuarding) this.guardTime = 0;
      this.guardTime += dt;
      this.isGuarding = true;
    } else {
      this.isGuarding = false;
      this.guardTime = 0;
    }

    // Reload progress
    if (this.reloadTimer > 0) {
      this.reloadTimer -= dt;
      if (this.reloadTimer <= 0) {
        this.reloadTimer = 0;
        this.ammo = this.maxAmmo;
        soundEngine.playChime('collect');
        this.showToast('Arcane Runes Recharged');
      }
    }

    // Movement Input (WASD + Virtual Joystick analog)
    let moveX = this.joyX;
    let moveZ = this.joyY;
    if (this.keys['KeyW'] || this.keys['ArrowUp']) moveZ -= 1;
    if (this.keys['KeyS'] || this.keys['ArrowDown']) moveZ += 1;
    if (this.keys['KeyA']) moveX -= 1;
    if (this.keys['KeyD']) moveX += 1;
    const joyMag = Math.min(1, Math.hypot(moveX, moveZ));
    const hasMove = joyMag > 0.08;

    const wantsSprint =
      (this.keys['ShiftLeft'] || this.keys['ShiftRight'] || this.mobileSprint) &&
      hasMove &&
      this.stats.stamina > 2 &&
      !this.isGuarding &&
      !this.isCrouching &&
      !this.isProne &&
      !this.isSwimming;

    // Stamina regen
    if (!this.isGuarding && this.dodgeTimer <= 0 && this.attackTimer <= 0 && !wantsSprint) {
      this.stats.stamina = Math.min(this.stats.maxStamina, this.stats.stamina + 24 * dt);
    }

    // Jump / Vault / Climb trigger
    if (this.justPressedJump) {
      this.justPressedJump = false;
      this.activeEmote = null;
      this.activeEmoteTimer = 0;

      let nearWall = false;
      for (const col of this.colliders) {
        const dist = Math.hypot(this.playerPos.x - col.x, this.playerPos.z - col.z);
        if (dist < col.radius + 1.05) {
          nearWall = true;
          break;
        }
      }

      if (nearWall && !this.mpMountedVehicleId && this.stats.stamina >= 10) {
        this.playerVel.y = 9.2;
        this.playerOnGround = false;
        this.isCrouching = false;
        this.isProne = false;
        this.isClimbing = true;
        this.climbTimer = 0.34;
        this.stats.stamina -= 10;
        soundEngine.playDodge();
        this.particles.spawnBurst(this.playerPos, 8, 0xd6d3d1, 2.6, 0.32, -6);
      } else if ((this.playerOnGround || this.coyoteTimer > 0) && this.stats.stamina >= 8) {
        this.playerVel.y = this.isSwimming ? 7.6 : 10.2;
        this.playerOnGround = false;
        this.coyoteTimer = 0;
        this.isCrouching = false;
        this.isProne = false;
        this.isSwimming = false;
        this.stats.stamina -= 8;
        soundEngine.playDodge();
        this.particles.spawnBurst(this.playerPos, 8, 0xd6d3d1, 2.5, 0.35, -6);
      }
    }

    // Dodge Roll trigger
    if (this.justPressedDodge) {
      this.justPressedDodge = false;
      if (this.dodgeTimer <= 0 && this.dodgeCooldown <= 0 && this.stats.stamina >= 22) {
        this.stats.stamina -= 22;
        this.dodgeTimer = 0.34;
        this.dodgeCooldown = 0.55;
        this.invulnTimer = 0.38;
        this.attackTimer = 0;
        this.isCrouching = false;
        this.isProne = false;
        this.activeEmote = null;
        this.activeEmoteTimer = 0;
        if (hasMove) {
          const ang = Math.atan2(moveX, moveZ) + this.camYaw;
          this.dodgeDir.set(Math.sin(ang), 0, Math.cos(ang)).normalize();
          this.playerYaw = Math.atan2(this.dodgeDir.x, this.dodgeDir.z);
        } else {
          this.dodgeDir.set(Math.sin(this.playerYaw), 0, Math.cos(this.playerYaw));
        }
        soundEngine.playDodge();
        this.particles.spawnBurst(this.playerPos, 10, 0xcbd5e1, 3.0, 0.35, -3);
      }
    }

    // Attack trigger (Melee Blade OR Ranged Arcane Sunbow)
    if (this.justPressedAttack) {
      const kind = this.justPressedAttack;
      this.justPressedAttack = null;
      if (this.attackTimer <= 0 && this.dodgeTimer <= 0) {
        this.activeEmote = null;
        this.activeEmoteTimer = 0;
        this.isProne = false;
        if (this.weaponMode === 'bow') {
          if (this.reloadTimer <= 0) {
            if (this.ammo > 0) {
              this.ammo--;
              this.attackIsHeavy = kind === 'heavy';
              this.attackDuration = 0.28;
              this.attackTimer = this.attackDuration;
              this.attackHitDealt = true;
              const target = this.findNearestEnemy(26);
              if (target && this.isAiming) {
                this.playerYaw = Math.atan2(target.pos.x - this.playerPos.x, target.pos.z - this.playerPos.z);
              } else {
                this.playerYaw = this.camYaw + Math.PI;
              }
              this.firePlayerArcaneBolt(kind === 'heavy', target);
              soundEngine.playSwordSwing(false);
              if (this.mpActive) {
                mpClient.sendAttack(kind === 'heavy', Math.sin(this.playerYaw), Math.cos(this.playerYaw));
              }
              if (this.ammo === 0) {
                this.reloadTimer = this.reloadDuration;
                if (this.mpActive) mpClient.sendReload();
              }
            } else {
              this.triggerReload();
            }
          }
        } else {
          const cost = kind === 'heavy' ? 24 : 10;
          if (this.stats.stamina >= cost) {
            this.stats.stamina -= cost;
            this.isCrouching = false;
            this.attackIsHeavy = kind === 'heavy';
            this.attackDuration = kind === 'heavy' ? 0.52 : 0.32;
            this.attackTimer = this.attackDuration;
            this.attackHitDealt = false;
            this.comboStep = kind === 'heavy' ? 0 : (this.comboStep % 3) + 1;
            this.comboResetTimer = 1.1;

            const nearestEnemy = this.findNearestEnemy(5.5);
            if (nearestEnemy) {
              this.playerYaw = Math.atan2(nearestEnemy.pos.x - this.playerPos.x, nearestEnemy.pos.z - this.playerPos.z);
            } else {
              this.playerYaw = this.camYaw + Math.PI;
            }

            soundEngine.playSwordSwing(this.attackIsHeavy);
            const slashCol = this.attackIsHeavy ? 0xfbbf24 : this.upgrades.blade >= 3 ? 0xc084fc : 0x38bdf8;
            this.particles.spawnSlashArc(this.playerPos, this.playerYaw, slashCol, this.attackIsHeavy);
            if (this.mpActive) {
              mpClient.sendAttack(this.attackIsHeavy, Math.sin(this.playerYaw), Math.cos(this.playerYaw));
            }
          }
        }
      }
    }

    // Track steering & braking for Hover-Skiff physics/animation
    this.steerInput = THREE.MathUtils.damp(this.steerInput, THREE.MathUtils.clamp(moveX, -1, 1), 12, dt);
    const curHorizSpeed = Math.hypot(this.playerVel.x, this.playerVel.z);
    this.isBraking =
      Boolean(this.mpMountedVehicleId) &&
      ((moveZ > 0.35 && curHorizSpeed > 2.5) || (!hasMove && curHorizSpeed > 4.5));

    // Velocity calculation
    if (this.dodgeTimer > 0) {
      this.dodgeTimer -= dt;
      this.playerVel.x = this.dodgeDir.x * 15.5;
      this.playerVel.z = this.dodgeDir.z * 15.5;
    } else if (this.attackTimer > 0 && this.weaponMode === 'blade') {
      this.attackTimer -= dt;
      const lunge = this.attackTimer > this.attackDuration * 0.55 ? (this.attackIsHeavy ? 6.5 : 4.2) : 0;
      this.playerVel.x = Math.sin(this.playerYaw) * lunge;
      this.playerVel.z = Math.cos(this.playerYaw) * lunge;

      if (!this.attackHitDealt && this.attackTimer <= this.attackDuration * 0.58) {
        this.attackHitDealt = true;
        this.performPlayerHitCheck();
      }
    } else if (hasMove) {
      if (this.attackTimer > 0) this.attackTimer -= dt;
      const ang = Math.atan2(moveX, moveZ) + this.camYaw;
      if (wantsSprint) {
        this.stats.stamina = Math.max(0, this.stats.stamina - 14 * dt);
      }
      const baseSpeed = this.mpMountedVehicleId
        ? wantsSprint
          ? 21.0
          : 15.5
        : this.isSwimming
          ? 4.6
          : this.isProne
            ? 2.4
            : this.isGuarding || this.isAiming
              ? 4.0
              : this.isCrouching
                ? 4.2
                : wantsSprint
                  ? 10.8
                  : 7.2;
      const moveSpeed = baseSpeed * Math.max(0.35, joyMag);
      const tx = Math.sin(ang) * moveSpeed;
      const tz = Math.cos(ang) * moveSpeed;
      this.playerVel.x = THREE.MathUtils.damp(this.playerVel.x, tx, 14, dt);
      this.playerVel.z = THREE.MathUtils.damp(this.playerVel.z, tz, 14, dt);

      const targetYaw =
        (this.isAiming || this.isGuarding) && !this.mpMountedVehicleId
          ? this.camYaw + Math.PI
          : Math.atan2(tx, tz);
      let diff = targetYaw - this.playerYaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      this.playerYaw += diff * (1 - Math.exp(-14 * dt));

      this.footstepTimer -= dt * (wantsSprint ? 1.45 : this.isProne ? 0.5 : this.isCrouching ? 0.65 : 1.0);
      if (this.footstepTimer <= 0 && (this.playerOnGround || this.isSwimming)) {
        this.footstepTimer = this.isSwimming ? 0.52 : 0.36;
        const inWater = this.isSwimming || this.playerPos.y < this.getActiveWaterLevel() + 0.15;
        soundEngine.playFootstep(getBiomeAt(this.playerPos.x, this.playerPos.z), inWater);
        if (inWater) {
          this.particles.spawnBurst(this.playerPos, 6, 0x93c5fd, 2.2, 0.35, -8);
        }
      }
    } else {
      if (this.attackTimer > 0) this.attackTimer -= dt;
      this.playerVel.x = THREE.MathUtils.damp(this.playerVel.x, 0, 14, dt);
      this.playerVel.z = THREE.MathUtils.damp(this.playerVel.z, 0, 14, dt);
    }

    // Apply motion + boundary + static obstacle collision
    this.playerPos.x += this.playerVel.x * dt;
    this.playerPos.z += this.playerVel.z * dt;

    const activeRadius = this.getActivePlayableRadius();
    const rFromCenter = Math.hypot(this.playerPos.x, this.playerPos.z);
    if (rFromCenter > activeRadius) {
      const scale = activeRadius / rFromCenter;
      this.playerPos.x *= scale;
      this.playerPos.z *= scale;
    }

    for (const col of this.colliders) {
      const dx = this.playerPos.x - col.x;
      const dz = this.playerPos.z - col.z;
      const dist = Math.hypot(dx, dz);
      const minD = col.radius + 0.45;
      if (dist < minD && dist > 0.0001) {
        const push = (minD - dist) / dist;
        this.playerPos.x += dx * push;
        this.playerPos.z += dz * push;
      }
    }

    // Ground height, swimming depth & landing feedback
    const waterLevel = this.getActiveWaterLevel();
    const rawGroundY = this.getHeightAt(this.playerPos.x, this.playerPos.z);
    const inDeepWater = !this.mpMountedVehicleId && rawGroundY < waterLevel - 0.55;
    const groundY = inDeepWater
      ? waterLevel - 0.55
      : Math.max(waterLevel - 0.35, rawGroundY);

    if (this.playerPos.y > groundY + 0.05) {
      this.playerVel.y -= 24 * dt;
      this.playerPos.y += this.playerVel.y * dt;
      this.coyoteTimer = Math.max(0, this.coyoteTimer - dt);
      this.playerOnGround = false;
      this.isSwimming = false;
    }
    if (this.playerPos.y <= groundY) {
      if (!this.playerOnGround && this.playerVel.y < -3.5) {
        this.particles.spawnBurst(
          this.playerPos,
          inDeepWater ? 14 : 10,
          inDeepWater ? 0x93c5fd : 0xd6d3d1,
          2.6,
          0.35,
          -5,
        );
      }
      this.playerPos.y = groundY;
      this.playerVel.y = 0;
      this.playerOnGround = true;
      this.coyoteTimer = 0.12;
      this.isSwimming = inDeepWater;
      if (inDeepWater) {
        this.isProne = false;
        this.isCrouching = false;
      }
    }

    // Collect nearby Eclipse Shards automatically on touch
    for (const s of this.shards) {
      if (!s.collected && this.playerPos.distanceTo(s.pos) < 1.9) {
        s.collected = true;
        s.mesh.visible = false;
        this.inventory.shards++;
        this.grantXP(85, 90);
        soundEngine.playChime('collect');
        this.particles.spawnBurst(s.pos.clone().add(new THREE.Vector3(0, 1, 0)), 26, 0x38bdf8, 5, 0.65);
        this.showToast(`Eclipse Shard Recovered (${this.inventory.shards}/3)`);
        if (this.inventory.shards >= 3 && this.missionIndex <= 2) {
          this.advanceMission(3, 'All Shards Recovered! Ascend to Eclipse Citadel');
        }
        this.emitHUD();
      }
    }

    // Animate Player Rig (full hierarchical FK/IK + expressions + cloth + combat recoil)
    this.animatePlayerRig(dt);
  }

  private animatePlayerRig(dt: number): void {
    const r = this.playerRig;
    r.root.position.copy(this.playerPos);
    r.root.rotation.y = this.playerYaw;

    if (this.mpMountedVehicleId) {
      r.bodyPivot.rotation.x = THREE.MathUtils.damp(r.bodyPivot.rotation.x, 0.14, 14, dt);
      r.bodyPivot.position.y = THREE.MathUtils.damp(r.bodyPivot.position.y, 0.48, 14, dt);
      r.leftLegPivot.rotation.x = THREE.MathUtils.damp(r.leftLegPivot.rotation.x, -1.05, 14, dt);
      r.rightLegPivot.rotation.x = THREE.MathUtils.damp(r.rightLegPivot.rotation.x, -1.05, 14, dt);
      r.leftArmPivot.rotation.x = THREE.MathUtils.damp(r.leftArmPivot.rotation.x, -0.78, 14, dt);
      r.rightArmPivot.rotation.x = THREE.MathUtils.damp(r.rightArmPivot.rotation.x, -0.78, 14, dt);
      if (r.capePivot) {
        r.capePivot.rotation.x = 0.35 + Math.sin(this.elapsed * 8) * 0.1;
      }
    } else {
      updateCharacterAnimation(
        r,
        this.playerAnimState,
        {
          vx: this.playerVel.x,
          vy: this.playerVel.y,
          vz: this.playerVel.z,
          yaw: this.playerYaw,
          grounded: this.playerOnGround,
          stance: this.getCurrentStance(),
          weaponMode: this.weaponMode,
          isAiming: this.isAiming,
          isGuarding: this.isGuarding,
          isCrouching: this.isCrouching,
          isProne: this.isProne,
          isSprinting: this.mobileSprint || Boolean(this.keys['ShiftLeft'] || this.keys['ShiftRight']),
          isSwimming: this.isSwimming,
          isClimbing: this.isClimbing,
          isReloading: this.reloadTimer > 0,
          isSwitching: this.weaponSwitchTimer > 0,
          dodgeProgress: this.dodgeTimer > 0 ? 1 - this.dodgeTimer / 0.34 : 0,
          attackProgress: this.attackTimer > 0 && this.attackDuration > 0 ? 1 - this.attackTimer / this.attackDuration : 0,
          comboStep: this.comboStep,
          isHeavyAttack: this.attackIsHeavy,
          emote: this.activeEmote,
          matchResult: this.matchResult,
          windStrength: this.skyWeather.getWindStrength(this.weather),
          alive: this.stats.hp > 0 && (!this.mpActive || this.mpAlive),
        },
        dt,
        this.elapsed,
      );
    }

    // Hit flash decay
    if (this.playerHitFlash > 0) {
      this.playerHitFlash = Math.max(0, this.playerHitFlash - dt * 5);
      this.applyHitFlash(r, this.playerHitFlash);
    }
  }

  private performPlayerHitCheck(): void {
    const reach = this.attackIsHeavy ? 4.0 : 3.2;
    const baseDmg = this.stats.attackPower * (this.attackIsHeavy ? 1.85 : this.comboStep === 3 ? 1.35 : 1.0);
    let hitAny = false;

    // 1. Check Enemies
    for (const e of this.enemies) {
      if (e.state === 'dead') continue;
      const dist = this.playerPos.distanceTo(e.pos);
      if (dist <= reach + (e.kind === 'boss' ? 1.3 : 0)) {
        const toEnemyX = (e.pos.x - this.playerPos.x) / (dist || 1);
        const toEnemyZ = (e.pos.z - this.playerPos.z) / (dist || 1);
        const fwdX = Math.sin(this.playerYaw);
        const fwdZ = Math.cos(this.playerYaw);
        const dot = toEnemyX * fwdX + toEnemyZ * fwdZ;
        if (dot > -0.15 || dist < 1.8) {
          hitAny = true;
          const isCrit = Math.random() < 0.22 || this.attackIsHeavy;
          const dmg = Math.round(baseDmg * (isCrit ? 1.3 : 1.0));
          e.hp -= dmg;
          e.hitFlash = 1.0;
          // Knockback (less on boss)
          const kb = e.kind === 'boss' ? 1.8 : 6.5;
          e.vel.x += toEnemyX * kb;
          e.vel.z += toEnemyZ * kb;

          this.particles.spawnBurst(e.pos.clone().add(new THREE.Vector3(0, 1.3, 0)), 16, 0xfbbf24, 5.5, 0.45);
          this.pushFloatingDamage(e.pos.clone().add(new THREE.Vector3(0, 2.0, 0)), dmg, isCrit, false);

          if (e.hp <= 0) {
            this.handleEnemyDeath(e);
          }
        }
      }
    }

    // 2. Check Destructible Crates
    for (const d of this.destructibles) {
      if (d.broken) continue;
      if (this.playerPos.distanceTo(d.pos) <= reach) {
        d.hp -= baseDmg;
        if (d.hp <= 0) {
          d.broken = true;
          d.mesh.visible = false;
          soundEngine.playBreakObject();
          this.particles.spawnCrateDebris(d.pos, d.pos.y);
          this.particles.spawnBurst(d.pos.clone().add(new THREE.Vector3(0, 0.6, 0)), 14, 0xb45309, 5.5, 0.65);
          this.stats.essence += 15;
          if (Math.random() < 0.35) {
            this.inventory.potions++;
            this.showToast('Found Health Potion in Crate!');
          }
        }
      }
    }

    if (hitAny) {
      soundEngine.playHitImpact(this.attackIsHeavy);
      this.hitstopTimer = this.attackIsHeavy ? 0.055 : 0.032;
      this.shakeIntensity = this.attackIsHeavy ? 0.38 : 0.16;
      if (this.attackIsHeavy) {
        this.particles.spawnShockwave(this.playerPos, 3.8, 0xfbbf24, 0.38);
      }
    }
  }

  private handleEnemyDeath(e: EnemyEntity): void {
    e.state = 'dead';
    e.rig.root.visible = false;
    if (e.telegraphRing) e.telegraphRing.visible = false;
    this.enemiesDefeated++;

    this.particles.spawnBurst(e.pos.clone().add(new THREE.Vector3(0, 1.2, 0)), 32, e.kind === 'boss' ? 0xf43f5e : 0xa855f7, 6, 0.8);

    if (e.kind === 'boss') {
      this.grantXP(400, 350);
      this.missionProgress = 1;
      soundEngine.playChime('levelup');
      soundEngine.speak('The Eclipse breaks. Dawn returns to Ashenvale.', 0.96, 0.94);
      this.phase = 'victory';
      this.callbacks.onPhaseChange('victory');
      this.autoSave();
      this.emitHUD();
      return;
    }

    const xpReward = e.kind === 'sentinel' ? 65 : e.kind === 'mage' ? 50 : 40;
    const essReward = e.kind === 'sentinel' ? 55 : e.kind === 'mage' ? 40 : 30;
    this.grantXP(xpReward, essReward);

    if (this.missionIndex === 1) {
      this.missionProgress++;
      if (this.missionProgress >= 4) {
        this.advanceMission(2, 'Shadow Pack Cleansed! Recover the 3 Eclipse Shards');
      }
    }
  }

  private updateEnemies(dt: number): void {
    for (const e of this.enemies) {
      if (e.state === 'dead') continue;

      if (e.hitFlash > 0) {
        e.hitFlash = Math.max(0, e.hitFlash - dt * 5.5);
        this.applyHitFlash(e.rig, e.hitFlash);
      }

      const distPlayer = e.pos.distanceTo(this.playerPos);
      const toPlayerX = (this.playerPos.x - e.pos.x) / (distPlayer || 1);
      const toPlayerZ = (this.playerPos.z - e.pos.z) / (distPlayer || 1);

      // Boss Phase 2 transition (<50% HP)
      if (e.kind === 'boss' && e.bossPhase === 1 && e.hp <= e.maxHp * 0.5) {
        e.bossPhase = 2;
        e.speed = 5.2;
        soundEngine.playBossRoar();
        this.particles.spawnShockwave(e.pos, 8.5, 0xf43f5e, 0.7);
        this.showToast('Malakor Enraged! Phase II Unleashed');
        if (!e.bossSummoned) {
          e.bossSummoned = true;
          this.spawnEnemy('boss_add_1', 'stalker', -8, -62);
          this.spawnEnemy('boss_add_2', 'stalker', 8, -62);
        }
      }

      // AI State Machine
      e.stateTimer -= dt;
      if (e.state === 'patrol' || e.state === 'idle') {
        const effectiveAggro = this.isCrouching ? e.aggroRange * 0.55 : e.aggroRange;
        if (distPlayer < effectiveAggro) {
          e.state = 'chase';
        } else {
          // Gentle patrol orbit around home
          const patAngle = this.elapsed * 0.5 + e.homePos.x;
          const tx = e.homePos.x + Math.cos(patAngle) * 3.5;
          const tz = e.homePos.z + Math.sin(patAngle) * 3.5;
          const dx = tx - e.pos.x;
          const dz = tz - e.pos.z;
          const d = Math.hypot(dx, dz);
          if (d > 0.4) {
            e.vel.x = (dx / d) * e.speed * 0.4;
            e.vel.z = (dz / d) * e.speed * 0.4;
            e.yaw = Math.atan2(dx, dz);
          }
        }
      } else if (e.state === 'chase') {
        if (distPlayer > e.aggroRange * 1.8 && e.kind !== 'boss') {
          e.state = 'patrol';
        } else {
          e.yaw = Math.atan2(toPlayerX, toPlayerZ);
          if (e.kind === 'mage' && distPlayer < 6.5) {
            // Arcane mage kites backward if player gets too close!
            e.vel.x = -toPlayerX * e.speed * 0.9;
            e.vel.z = -toPlayerZ * e.speed * 0.9;
          } else if (distPlayer > e.attackRange * 0.85) {
            e.vel.x = THREE.MathUtils.damp(e.vel.x, toPlayerX * e.speed, 8, dt);
            e.vel.z = THREE.MathUtils.damp(e.vel.z, toPlayerZ * e.speed, 8, dt);
          } else {
            e.vel.x *= 0.7;
            e.vel.z *= 0.7;
            e.state = 'windup';
            e.stateTimer = e.kind === 'boss' ? (e.bossPhase === 2 ? 0.55 : 0.75) : e.kind === 'sentinel' ? 0.65 : 0.45;
            e.attackHitDone = false;
            if (e.telegraphRing) {
              e.telegraphRing.visible = true;
              e.telegraphRing.position.set(e.pos.x, e.pos.y + 0.12, e.pos.z);
            }
          }
        }
      } else if (e.state === 'windup') {
        e.yaw = Math.atan2(toPlayerX, toPlayerZ);
        e.vel.multiplyScalar(0.85);
        if (e.telegraphRing) {
          e.telegraphRing.position.set(e.pos.x, e.pos.y + 0.12, e.pos.z);
        }
        if (e.stateTimer <= 0) {
          e.state = 'attack';
          e.stateTimer = 0.35;
          if (e.kind === 'stalker') {
            e.vel.x = toPlayerX * 13;
            e.vel.z = toPlayerZ * 13;
          }
        }
      } else if (e.state === 'attack') {
        if (!e.attackHitDone) {
          e.attackHitDone = true;
          if (e.telegraphRing) e.telegraphRing.visible = false;
          if (e.kind === 'mage') {
            this.spawnEnemyProjectile(e.pos.clone().add(new THREE.Vector3(0, 1.4, 0)), toPlayerX, toPlayerZ, e.damage);
          } else {
            const hitRadius = e.kind === 'boss' ? 5.5 : e.kind === 'sentinel' ? 3.2 : 2.3;
            if (e.kind === 'boss' || e.kind === 'sentinel') {
              this.particles.spawnShockwave(e.pos, hitRadius, 0xf43f5e, 0.42);
              soundEngine.playHitImpact(true);
              this.shakeIntensity = Math.max(this.shakeIntensity, 0.25);
            }
            if (distPlayer <= hitRadius) {
              this.damagePlayer(e.damage, e.pos);
            }
          }
        }
        if (e.stateTimer <= 0) {
          e.state = 'recover';
          e.stateTimer = e.kind === 'boss' ? (e.bossPhase === 2 ? 0.65 : 1.05) : 0.85;
        }
      } else if (e.state === 'recover') {
        e.vel.multiplyScalar(0.88);
        if (e.stateTimer <= 0) {
          e.state = 'chase';
        }
      }

      // Apply enemy movement & grounding
      e.pos.x += e.vel.x * dt;
      e.pos.z += e.vel.z * dt;
      e.vel.x *= Math.exp(-5 * dt);
      e.vel.z *= Math.exp(-5 * dt);
      e.pos.y = Math.max(WATER_LEVEL - 0.2, groundHeightAt(e.pos.x, e.pos.z));

      this.animateEnemyRig(e, dt);
    }
  }

  private animateEnemyRig(e: EnemyEntity, dt: number): void {
    const r = e.rig;
    r.root.position.copy(e.pos);
    r.root.rotation.y = e.yaw;

    const spd = Math.hypot(e.vel.x, e.vel.z);
    const cycle = this.elapsed * (e.kind === 'stalker' ? 11 : 7);
    const amp = Math.min(0.65, spd * 0.12);

    r.leftLegPivot.rotation.x = Math.sin(cycle) * amp;
    r.rightLegPivot.rotation.x = -Math.sin(cycle) * amp;

    if (e.kind === 'mage') {
      r.bodyPivot.position.y = Math.sin(this.elapsed * 3 + e.pos.x) * 0.18;
      if (r.orbitShards) r.orbitShards.rotation.y += dt * 2.4;
    } else if (e.state === 'windup') {
      r.rightArmPivot.rotation.x = -2.2;
      r.leftArmPivot.rotation.x = -1.6;
      if (r.jawPivot) r.jawPivot.rotation.x = 0.35;
    } else if (e.state === 'attack') {
      r.rightArmPivot.rotation.x = 0.8;
      r.leftArmPivot.rotation.x = 0.6;
      if (r.jawPivot) r.jawPivot.rotation.x = 0.45;
    } else {
      r.rightArmPivot.rotation.x = -Math.sin(cycle) * amp * 0.7;
      r.leftArmPivot.rotation.x = Math.sin(cycle) * amp * 0.7;
      if (r.jawPivot) r.jawPivot.rotation.x = 0;
    }

    if (r.coreMesh) {
      r.coreMesh.rotation.y += dt * 1.8;
    }
    if (r.haloPivot) {
      r.haloPivot.rotation.z += dt * (e.bossPhase === 2 ? 2.4 : 0.8);
    }
  }

  private spawnEnemyProjectile(origin: THREE.Vector3, dx: number, dz: number, damage: number): void {
    const geo = new THREE.SphereGeometry(0.26, 10, 10);
    const mat = new THREE.MeshStandardMaterial({
      color: 0xe879f9,
      emissive: 0xa855f7,
      emissiveIntensity: 2.5,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.copy(origin);
    this.scene.add(mesh);
    this.projectiles.push({
      mesh,
      pos: origin.clone(),
      vel: new THREE.Vector3(dx * 15.5, 0, dz * 15.5),
      damage,
      life: 2.6,
      fromPlayer: false,
    });
  }

  private firePlayerArcaneBolt(heavy: boolean, target: EnemyEntity | null): void {
    const origin = this.playerPos.clone().add(new THREE.Vector3(0, 1.35, 0));
    let dirX = Math.sin(this.playerYaw);
    let dirY = 0;
    let dirZ = Math.cos(this.playerYaw);

    if (target) {
      const aimTarget = target.pos.clone().add(new THREE.Vector3(0, target.kind === 'boss' ? 2.4 : 1.1, 0));
      const d = aimTarget.sub(origin).normalize();
      dirX = d.x;
      dirY = d.y;
      dirZ = d.z;
    }

    const muzzlePos = origin.clone().add(new THREE.Vector3(dirX * 0.55, 0.05, dirZ * 0.55));
    const boltCol = heavy ? 0xfbbf24 : 0x22d3ee;
    this.particles.spawnMuzzleFlash(muzzlePos, boltCol);
    this.particles.spawnCasingEjection(muzzlePos, dirZ, -dirX, this.playerPos.y, boltCol);
    this.playerAnimState.recoilImpulse = heavy ? 1.2 : 0.9;

    const geo = new THREE.SphereGeometry(heavy ? 0.28 : 0.18, 10, 10);
    const mat = new THREE.MeshStandardMaterial({
      color: 0x67e8f9,
      emissive: heavy ? 0xfbbf24 : 0x06b6d4,
      emissiveIntensity: 3.0,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.copy(origin);
    this.scene.add(mesh);
    this.projectiles.push({
      mesh,
      pos: origin,
      vel: new THREE.Vector3(dirX * 26, dirY * 26, dirZ * 26),
      damage: Math.round(this.stats.attackPower * (heavy ? 1.45 : 0.95)),
      life: 1.6,
      fromPlayer: true,
    });
  }

  private updateProjectiles(dt: number): void {
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.life -= dt;
      p.pos.addScaledVector(p.vel, dt);
      p.mesh.position.copy(p.pos);

      if (p.fromPlayer) {
        for (const e of this.enemies) {
          if (e.state === 'dead') continue;
          const centerY = e.pos.y + (e.kind === 'boss' ? 2.2 : 1.1);
          const hitRad = e.kind === 'boss' ? 2.0 : 1.15;
          if (Math.hypot(p.pos.x - e.pos.x, p.pos.z - e.pos.z) < hitRad && Math.abs(p.pos.y - centerY) < 2.2) {
            e.hp -= p.damage;
            e.hitFlash = 1.0;
            soundEngine.playHitImpact(false);
            this.particles.spawnBurst(p.pos, 16, 0x22d3ee, 4.5, 0.45);
            this.pushFloatingDamage(e.pos.clone().add(new THREE.Vector3(0, 2.0, 0)), p.damage, false, false);
            if (e.hp <= 0) this.handleEnemyDeath(e);
            p.life = 0;
            break;
          }
        }
        if (p.life > 0) {
          for (const d of this.destructibles) {
            if (d.broken) continue;
            if (p.pos.distanceTo(d.pos.clone().add(new THREE.Vector3(0, 0.5, 0))) < 1.1) {
              d.hp -= p.damage;
              if (d.hp <= 0) {
                d.broken = true;
                d.mesh.visible = false;
                soundEngine.playBreakObject();
                this.particles.spawnCrateDebris(d.pos, d.pos.y);
                this.particles.spawnBurst(d.pos.clone().add(new THREE.Vector3(0, 0.6, 0)), 12, 0xb45309, 5, 0.6);
                this.stats.essence += 15;
              }
              p.life = 0;
              break;
            }
          }
        }
      } else if (p.pos.distanceTo(this.playerPos.clone().add(new THREE.Vector3(0, 1.1, 0))) < 1.1) {
        this.damagePlayer(p.damage, p.pos);
        p.life = 0;
      }

      if (p.life <= 0) {
        this.scene.remove(p.mesh);
        p.mesh.geometry.dispose();
        (p.mesh.material as THREE.Material).dispose();
        this.projectiles.splice(i, 1);
      }
    }
  }

  private damagePlayer(rawDmg: number, sourcePos: THREE.Vector3): void {
    if (this.invulnTimer > 0 || this.phase !== 'playing') return;

    // Timed Parry (<0.28s of raising shield) negates 100% + stuns!
    if (this.isGuarding && this.guardTime < 0.28) {
      soundEngine.playHitImpact(false, true);
      this.particles.spawnBurst(this.playerPos.clone().add(new THREE.Vector3(0, 1.2, 0)), 22, 0xfde047, 6, 0.45);
      this.showToast('Perfect Parry!');
      this.stats.stamina = Math.min(this.stats.maxStamina, this.stats.stamina + 18);
      this.invulnTimer = 0.35;
      return;
    }

    let dmg = Math.max(2, rawDmg - Math.round(this.stats.defense * 0.65));
    if (this.isGuarding && this.stats.stamina >= 12) {
      dmg = Math.max(1, Math.round(dmg * 0.25));
      this.stats.stamina -= 12;
      soundEngine.playHitImpact(false, true);
    } else {
      soundEngine.playHitImpact(true, false);
    }

    this.stats.hp = Math.max(0, this.stats.hp - dmg);
    this.invulnTimer = 0.45;
    this.playerHitFlash = 1.0;
    this.playerAnimState.hitStagger = 1.0;
    this.shakeIntensity = 0.35;

    // Small knockback
    const dx = this.playerPos.x - sourcePos.x;
    const dz = this.playerPos.z - sourcePos.z;
    const len = Math.hypot(dx, dz) || 1;
    this.playerVel.x += (dx / len) * 6;
    this.playerVel.z += (dz / len) * 6;

    this.pushFloatingDamage(this.playerPos.clone().add(new THREE.Vector3(0, 1.8, 0)), dmg, false, true);

    if (this.stats.hp <= 0) {
      this.phase = 'gameover';
      this.callbacks.onPhaseChange('gameover');
    }
    this.emitHUD();
  }

  private applyHitFlash(rig: CharacterRig, amount: number): void {
    rig.originalEmissives.forEach((orig, mat) => {
      mat.emissive.copy(orig).lerp(new THREE.Color(0xffffff), amount * 0.85);
    });
  }

  private findNearestEnemy(maxRange: number): EnemyEntity | null {
    let best: EnemyEntity | null = null;
    let bestDist = maxRange;
    for (const e of this.enemies) {
      if (e.state === 'dead') continue;
      const d = this.playerPos.distanceTo(e.pos);
      if (d < bestDist) {
        bestDist = d;
        best = e;
      }
    }
    return best;
  }

  private pushFloatingDamage(worldPos: THREE.Vector3, amount: number, isCrit: boolean, isPlayerHit: boolean, isHeal = false): void {
    _projVec.copy(worldPos).project(this.camera);
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    const sx = ((_projVec.x + 1) / 2) * w;
    const sy = ((-_projVec.y + 1) / 2) * h;
    const id = this.nextDamageId++;
    this.floatingDamages.push({ id, x: sx, y: sy, amount, isCrit, isPlayerHit, isHeal });
    window.setTimeout(() => {
      this.floatingDamages = this.floatingDamages.filter((f) => f.id !== id);
    }, 850);
  }

  private animateBraziersAndProps(dt: number): void {
    for (const b of this.braziers) {
      if (!b.lit) continue;
      b.flameMesh.scale.y = 0.85 + Math.sin(this.elapsed * 14 + b.pos.x) * 0.22;
      b.flameMesh.scale.x = 0.9 + Math.cos(this.elapsed * 11 + b.pos.z) * 0.14;
      b.light.intensity = 6.8 + Math.sin(this.elapsed * 16 + b.pos.x) * 1.4;
      if (Math.random() < dt * 14) {
        this.particles.spawnFireSmoke(b.pos.clone().add(new THREE.Vector3(0, 0.95, 0)), Math.random() < 0.45);
      }
    }

    for (const s of this.shards) {
      if (s.collected) continue;
      s.mesh.children[1].rotation.y += dt * 1.8;
      s.mesh.children[1].position.y = 1.0 + Math.sin(this.elapsed * 2.5 + s.pos.x) * 0.15;
      s.mesh.children[2].rotation.z += dt * 1.2;
    }
  }

  private animateNPCs(dt: number): void {
    [this.elderRig, this.smithRig].forEach((npc) => {
      const dist = this.playerPos.distanceTo(npc.root.position);
      if (dist < 10) {
        const targetYaw = Math.atan2(this.playerPos.x - npc.root.position.x, this.playerPos.z - npc.root.position.z);
        let diff = targetYaw - npc.root.rotation.y;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        npc.root.rotation.y += diff * (1 - Math.exp(-5 * dt));
      }
      npc.bodyPivot.position.y = Math.sin(this.elapsed * 2.2) * 0.025;
      if (npc.jawPivot && this.dialogueState) {
        npc.jawPivot.rotation.x = Math.abs(Math.sin(this.elapsed * 14)) * 0.28;
      } else if (npc.jawPivot) {
        npc.jawPivot.rotation.x = 0;
      }
    });
  }

  private animateHawks(dt: number): void {
    for (const h of this.hawks) {
      const t = this.elapsed * h.speed + h.phase;
      const x = h.center.x + Math.cos(t) * h.radius;
      const z = h.center.z + Math.sin(t) * h.radius;
      const y = h.center.y + Math.sin(t * 2) * 1.8;
      h.group.position.set(x, y, z);
      h.group.rotation.y = -t;
      const flap = Math.sin(this.elapsed * 7 + h.phase) * 0.35;
      h.wingL.rotation.z = flap;
      h.wingR.rotation.z = -flap;
      void dt;
    }
  }

  private updateCamera(dt: number): void {
    const activeDist = this.isAiming ? Math.max(4.2, this.camDistance * 0.72) : this.camDistance;
    const horizDist = Math.cos(this.camPitch) * activeDist;
    const vertDist = Math.sin(this.camPitch) * activeDist;

    const targetYOffset = this.isCrouching ? 1.18 : 1.55;
    _camTarget.set(this.playerPos.x, this.playerPos.y + targetYOffset, this.playerPos.z);
    _camIdeal.set(
      this.playerPos.x + Math.sin(this.camYaw) * horizDist,
      this.playerPos.y + 1.6 + vertDist,
      this.playerPos.z + Math.cos(this.camYaw) * horizDist,
    );

    // Prevent camera from dipping below terrain
    const camGround = this.getHeightAt(_camIdeal.x, _camIdeal.z) + 0.65;
    if (_camIdeal.y < camGround) _camIdeal.y = camGround;

    // Exponential damping
    this.camera.position.lerp(_camIdeal, 1 - Math.exp(-13 * dt));

    // Decaying camera shake
    if (this.shakeIntensity > 0.005) {
      this.camera.position.x += (Math.random() - 0.5) * this.shakeIntensity;
      this.camera.position.y += (Math.random() - 0.5) * this.shakeIntensity * 0.7;
      this.shakeIntensity *= Math.exp(-12 * dt);
    } else {
      this.shakeIntensity = 0;
    }

    this.camera.lookAt(_camTarget);

    // Dynamic FOV kick & Aim Zoom
    const spd = Math.hypot(this.playerVel.x, this.playerVel.z);
    const targetFov = this.isAiming ? 48 : this.dodgeTimer > 0 ? 68 : spd > 8.5 ? 64 : 58;
    this.currentFov = THREE.MathUtils.damp(this.currentFov, targetFov, 8, dt);
    if (Math.abs(this.camera.fov - this.currentFov) > 0.05) {
      this.camera.fov = this.currentFov;
      this.camera.updateProjectionMatrix();
    }

    if (this.cinematicPass) {
      const mbTarget = this.dodgeTimer > 0 ? 0.9 : spd > 8.5 ? 0.35 : 0.0;
      this.cinematicPass.uniforms.uMotionBlur.value = THREE.MathUtils.damp(
        this.cinematicPass.uniforms.uMotionBlur.value,
        mbTarget,
        10,
        dt,
      );
      this.cinematicPass.uniforms.uHitPulse.value = this.playerHitFlash;
    }
  }

  private emitHUD(): void {
    const biome = getBiomeAt(this.playerPos.x, this.playerPos.z);
    const boss = this.enemies.find((e) => e.kind === 'boss');
    const distBoss = boss ? this.playerPos.distanceTo(boss.pos) : 999;
    const inter = this.getNearestInteractable();
    const mission = this.getCurrentMission();

    const minimapEntities: MinimapEntity[] = this.mpActive
      ? [
          ...Array.from(this.remotePlayers.values())
            .filter((rp) => rp.sync.alive)
            .map((rp) => ({
              x: rp.pos.x,
              z: rp.pos.z,
              kind: (rp.sync.team === this.mpLocalTeam ? 'npc' : 'enemy') as MinimapEntity['kind'],
            })),
          ...Array.from(this.mpBeacons.values()).map((b) => ({
            x: b.sync.x,
            z: b.sync.z,
            kind: (b.sync.owner === this.mpLocalTeam ? 'brazier' : 'objective') as MinimapEntity['kind'],
          })),
        ]
      : [
          ...this.enemies
            .filter((e) => e.state !== 'dead')
            .map((e) => ({ x: e.pos.x, z: e.pos.z, kind: (e.kind === 'boss' ? 'boss' : 'enemy') as MinimapEntity['kind'] })),
          ...this.braziers.map((b) => ({ x: b.pos.x, z: b.pos.z, kind: 'brazier' as const })),
          ...this.shards.filter((s) => !s.collected).map((s) => ({ x: s.pos.x, z: s.pos.z, kind: 'shard' as const })),
          ...this.secrets.filter((s) => !s.opened).map((s) => ({ x: s.pos.x, z: s.pos.z, kind: 'secret' as const })),
          { x: this.elderRig.root.position.x, z: this.elderRig.root.position.z, kind: 'npc' },
          { x: this.smithRig.root.position.x, z: this.smithRig.root.position.z, kind: 'npc' },
          { x: mission.targetX, z: mission.targetZ, kind: 'objective' },
        ];

    const cutFrame = this.cutsceneFrames[this.cutsceneStep];
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;

    const remoteNameplates: RemoteNameplate[] = [];
    if (this.mpActive) {
      this.remotePlayers.forEach((rp) => {
        if (!rp.sync.alive) return;
        _projVec.copy(rp.pos).add(new THREE.Vector3(0, 2.25, 0)).project(this.camera);
        if (_projVec.z > 1 || _projVec.z < -1) return;
        const sx = ((_projVec.x + 1) / 2) * w;
        const sy = ((-_projVec.y + 1) / 2) * h;
        if (sx < 0 || sx > w || sy < 0 || sy > h) return;
        remoteNameplates.push({
          id: rp.sync.id,
          username: rp.sync.username,
          team: rp.sync.team,
          x: sx,
          y: sy,
          hp: rp.sync.hp,
          maxHp: rp.sync.maxHp,
          alive: rp.sync.alive,
        });
      });
    }

    this.callbacks.onHUDUpdate({
      stats: { ...this.stats },
      upgrades: { ...this.upgrades },
      inventory: { ...this.inventory, loreScrolls: [...this.inventory.loreScrolls] },
      mission,
      missionIndex: this.missionIndex,
      totalMissions: 4,
      boss: {
        active: !this.mpActive && Boolean(boss && boss.state !== 'dead' && distBoss < 26),
        name: 'Malakor',
        title: 'The Eclipse Colossus',
        hp: boss ? Math.max(0, boss.hp) : 0,
        maxHp: boss ? boss.maxHp : 560,
        phase: boss ? boss.bossPhase : 1,
      },
      biome,
      biomeLabel: this.mpActive && this.activeMapDef ? this.activeMapDef.name : getBiomeLabel(biome),
      timeOfDay: this.timeOfDay,
      weather: this.weather,
      autoTimeCycle: this.autoTimeCycle,
      autoWeather: this.autoWeather,
      interactPrompt: inter ? { label: inter.label, actionKey: 'E', kind: inter.kind } : null,
      dialogue: this.dialogueState ? { speaker: this.dialogueState.speaker, text: this.dialogueState.text } : null,
      cutscene: cutFrame
        ? {
            active: true,
            speaker: cutFrame.speaker,
            line: cutFrame.line,
            stepIndex: this.cutsceneStep,
            totalSteps: this.cutsceneFrames.length,
          }
        : null,
      floatingDamages: [...this.floatingDamages],
      toastMessage: this.toastMessage,
      playerPos: { x: this.playerPos.x, z: this.playerPos.z, yaw: this.playerYaw },
      minimapEntities,
      isGuarding: this.isGuarding,
      isAiming: this.isAiming,
      isCrouching: this.isCrouching,
      isProne: this.isProne,
      isSwimming: this.isSwimming,
      isClimbing: this.isClimbing,
      stance: this.getCurrentStance(),
      isSprinting: this.mobileSprint || Boolean(this.keys['ShiftLeft'] || this.keys['ShiftRight']),
      weaponMode: this.weaponMode,
      isSwitchingWeapon: this.weaponSwitchTimer > 0,
      ammo: this.ammo,
      maxAmmo: this.maxAmmo,
      isReloading: this.reloadTimer > 0,
      reloadProgress: this.reloadTimer > 0 ? 1 - this.reloadTimer / this.reloadDuration : 1,
      activeEmote: this.activeEmote,
      levelUpEvent: this.levelUpEvent,
      lockedTargetScreen: (() => {
        if (!this.isAiming) return null;
        const t = this.findNearestEnemy(26);
        if (!t) return null;
        _projVec.copy(t.pos).add(new THREE.Vector3(0, t.kind === 'boss' ? 2.4 : 1.2, 0)).project(this.camera);
        if (_projVec.z > 1) return null;
        return { x: ((_projVec.x + 1) / 2) * w, y: ((-_projVec.y + 1) / 2) * h };
      })(),
      comboCount: this.comboStep,
      fps: this.currentFps,
      checkpointsLit: this.braziers.filter((b) => b.lit).length,
      totalCheckpoints: this.braziers.length,
      enemiesDefeated: this.enemiesDefeated,
      multiplayer: this.mpActive
        ? {
            active: true,
            roomCode: this.mpRoomCode,
            mapId: this.activeMapDef?.id ?? DEFAULT_MAP_ID,
            mapName: this.activeMapDef?.name ?? 'Sunwatch Heartland',
            localTeam: this.mpLocalTeam,
            timeRemaining: this.mpTimeRemaining,
            scores: { ...this.mpScores },
            scoreLimit: this.mpScoreLimit,
            respawnIn: this.mpRespawnIn,
            mountedVehicleName: this.mpMountedVehicleName,
            killFeed: [...this.mpKillFeed],
            remoteNameplates,
            beacons: Array.from(this.mpBeacons.values()).map((b) => b.sync),
            anticheatNotice: this.mpAnticheatNotice,
          }
        : null,
    });
  }

  public dispose(): void {
    this.disposed = true;
    this.mpUnsub?.();
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);

    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlur);
    window.removeEventListener('resize', this.onResize);
    window.removeEventListener('pointerup', this.onPointerUp);

    const dom = this.renderer.domElement;
    dom.removeEventListener('pointerdown', this.onPointerDown);
    dom.removeEventListener('pointermove', this.onPointerMove);
    dom.removeEventListener('wheel', this.onWheel);
    dom.removeEventListener('contextmenu', this.onContextMenu);
    dom.removeEventListener('webglcontextlost', this.onContextLost);

    this.scene.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.geometry.dispose();
        if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose());
        else obj.material.dispose();
      }
    });

    if (this.composer) this.composer.dispose();
    this.renderer.dispose();
    if (dom.parentElement === this.container) {
      this.container.removeChild(dom);
    }
  }
}
