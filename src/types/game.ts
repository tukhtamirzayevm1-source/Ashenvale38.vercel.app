export type GamePhase = 'loading' | 'title' | 'playing' | 'paused' | 'victory' | 'gameover';

export type Difficulty = 'adventurer' | 'warden' | 'eclipse';

export type WeatherType =
  | 'clear'
  | 'sunny'
  | 'mist'
  | 'fog'
  | 'rain'
  | 'storm'
  | 'snow'
  | 'dust'
  | 'ashfall';

export type MapSizeCategory = 'small' | 'medium' | 'large';
export type MapCategory = 'urban' | 'nature' | 'tactical' | 'scifi';
export type MapSelectionMode = 'manual' | 'vote' | 'random' | 'rotation';
export type MapStrategy = 'Close Quarters' | 'Long-Range' | 'Team Tactics' | 'High Mobility';
export type MapDifficulty = 'Casual' | 'Tactical' | 'Competitive' | 'Hardcore';
export type MapWeatherLabel =
  | 'Sunny'
  | 'Rainy'
  | 'Stormy'
  | 'Foggy'
  | 'Snowy'
  | 'Dust storm'
  | 'Night'
  | 'Sunset'
  | 'Sunrise';

export type MapArchetype =
  | 'open_world'
  | 'small_arena'
  | 'tactical_bridge'
  | 'urban_city'
  | 'modern_downtown'
  | 'desert_dunes'
  | 'snowy_mountain'
  | 'tropical_island'
  | 'dense_forest'
  | 'jungle_canopy'
  | 'beach_cove'
  | 'coastal_city'
  | 'industrial_factory'
  | 'military_base'
  | 'airport_runway'
  | 'harbor_dock'
  | 'village_hamlet'
  | 'countryside_pasture'
  | 'canyon_gorge'
  | 'underground_vault'
  | 'night_city'
  | 'abandoned_town'
  | 'scifi_orbital'
  | 'stadium_arena';

export interface MapPoint {
  x: number;
  z: number;
  yaw?: number;
}

export interface MapBeaconDef {
  id: string;
  name: string;
  x: number;
  z: number;
}

export interface MapVehicleDef {
  id: string;
  name: string;
  x: number;
  z: number;
  yaw: number;
}

export interface MapDefinition {
  id: string;
  name: string;
  subtitle: string;
  category: MapCategory;
  sizeCategory: MapSizeCategory;
  playableRadius: number;
  environment: string;
  archetype: MapArchetype;
  weatherPreset: WeatherType;
  weatherLabel: MapWeatherLabel;
  timeOfDay: number;
  lightingLabel: 'Sunny' | 'Sunrise' | 'Sunset' | 'Night';
  playerCountLabel: string;
  recommendedMode: 'control' | 'skirmish';
  difficulty: MapDifficulty;
  strategy: MapStrategy;
  strategyTip: string;
  hasWater: boolean;
  waterLevel: number;
  waterColor: number;
  skyZenith: number;
  skyHorizon: number;
  groundPrimary: number;
  groundSecondary: number;
  roadColor: number;
  accentColor: number;
  teamSpawns: {
    solar: MapPoint;
    eclipse: MapPoint;
  };
  vehicleSpawns: MapVehicleDef[];
  beaconPositions: MapBeaconDef[];
}

export type BiomeType = 'sanctuary' | 'woods' | 'lake' | 'ruins' | 'citadel';

export type EnemyKind = 'stalker' | 'sentinel' | 'mage' | 'boss';

export type GraphicsQuality = 'high' | 'balanced';

export interface PlayerStats {
  hp: number;
  maxHp: number;
  stamina: number;
  maxStamina: number;
  xp: number;
  xpToNext: number;
  level: number;
  essence: number;
  attackPower: number;
  defense: number;
}

export interface UpgradeLevels {
  blade: number;   // 1..5
  armor: number;   // 1..5
  vitality: number; // 1..5
  endurance: number; // 1..5
}

export interface InventoryState {
  potions: number;
  tonics: number;
  shards: number;
  loreScrolls: string[];
  secretsFound: number;
}

export interface MissionStep {
  id: string;
  title: string;
  description: string;
  locationName: string;
  targetX: number;
  targetZ: number;
  progress: number;
  goal: number;
  completed: boolean;
}

export interface BossHUD {
  active: boolean;
  name: string;
  title: string;
  hp: number;
  maxHp: number;
  phase: 1 | 2;
}

export interface FloatingDamage {
  id: number;
  x: number;
  y: number;
  amount: number;
  isCrit: boolean;
  isPlayerHit: boolean;
  isHeal?: boolean;
}

export interface CutsceneState {
  active: boolean;
  speaker: string;
  line: string;
  stepIndex: number;
  totalSteps: number;
}

export interface InteractPrompt {
  label: string;
  actionKey: string;
  kind: 'npc' | 'brazier' | 'shrine' | 'chest' | 'portal';
}

export interface MinimapEntity {
  x: number;
  z: number;
  kind: 'enemy' | 'boss' | 'npc' | 'brazier' | 'shard' | 'secret' | 'objective';
}

export type WeaponMode = 'blade' | 'bow';

export type MobileHandedness = 'right' | 'left';

export type MobileActionId =
  | 'attack'
  | 'aim'
  | 'jump'
  | 'crouch'
  | 'sprint'
  | 'reload'
  | 'interact'
  | 'weaponSwitch'
  | 'cameraReset';

export interface MobileControlOffset {
  x: number;
  y: number;
}

export interface MobileControlConfig {
  enabled: boolean;
  handedness: MobileHandedness;
  scale: number; // 0.75 .. 1.35
  opacity: number; // 0.35 .. 1.0
  joystickSize: number; // 116 .. 168
  joystickOffset: MobileControlOffset;
  buttonOffsets: Record<MobileActionId, MobileControlOffset>;
}

export type GyroMode = 'hybrid' | 'gyroOnly' | 'aimOnly';
export type GyroPreset = 'precision' | 'balanced' | 'swift' | 'custom';

export interface GyroSettings {
  enabled: boolean;
  mode: GyroMode;
  preset: GyroPreset;
  sensitivityX: number; // 0.2 .. 3.0
  sensitivityY: number; // 0.2 .. 3.0
  smoothing: number;    // 0.1 .. 0.9
  invertY: boolean;
}

export type TeamId = 'solar' | 'eclipse';
export type ConnectionStatus = 'disconnected' | 'connecting' | 'connected' | 'reconnecting';
export type MatchMode = 'skirmish' | 'control';
export type RoomStatus = 'lobby' | 'countdown' | 'in_match' | 'finished';

export interface PlayerProfile {
  id: string;
  username: string;
  avatarId: number; // 0..5
  skillRating: number;
}

export interface OnlinePlayerSummary {
  id: string;
  username: string;
  avatarId: number;
  skillRating: number;
  status: 'online' | 'in-lobby' | 'in-match';
  roomCode: string | null;
}

export interface RoomMember {
  id: string;
  username: string;
  avatarId: number;
  skillRating: number;
  team: TeamId;
  ready: boolean;
  isHost: boolean;
  connected: boolean;
  pingMs: number;
  kills: number;
  deaths: number;
  assists: number;
  captures: number;
  damageDealt: number;
  hp: number;
  maxHp: number;
  alive: boolean;
  respawnIn: number;
}

export interface RoomSummary {
  code: string;
  name: string;
  isPrivate: boolean;
  mode: MatchMode;
  status: RoomStatus;
  mapId: string;
  selectionMode: MapSelectionMode;
  playerCount: number;
  maxPlayers: number;
  avgSkill: number;
}

export interface RoomState {
  code: string;
  name: string;
  isPrivate: boolean;
  mode: MatchMode;
  status: RoomStatus;
  hostId: string;
  countdown: number;
  timeRemaining: number;
  scoreLimit: number;
  mapId: string;
  selectionMode: MapSelectionMode;
  voteOptions: string[];
  votes: Record<string, string>;
  rotationIndex: number;
  scores: { solar: number; eclipse: number };
  winner: TeamId | 'draw' | null;
  members: RoomMember[];
}

export type CharacterStance =
  | 'idle'
  | 'walk'
  | 'run'
  | 'sprint'
  | 'crouch'
  | 'prone'
  | 'jump'
  | 'fall'
  | 'land'
  | 'dodge'
  | 'swim'
  | 'climb'
  | 'getup';

export type EmoteId = 'cheer' | 'salute' | 'taunt' | 'victory';

export interface RemotePlayerSync {
  id: string;
  username: string;
  avatarId: number;
  team: TeamId;
  x: number;
  y: number;
  z: number;
  yaw: number;
  vx: number;
  vz: number;
  hp: number;
  maxHp: number;
  alive: boolean;
  weaponMode: WeaponMode;
  isAiming: boolean;
  isCrouching: boolean;
  isSprinting: boolean;
  isGuarding: boolean;
  attacking: boolean;
  vehicleId: string | null;
  stance?: CharacterStance;
  isJumping?: boolean;
  isProne?: boolean;
  isReloading?: boolean;
  isSwitching?: boolean;
  emote?: EmoteId | null;
  emoteSeq?: number;
  steerInput?: number;
  isBraking?: boolean;
}

export interface VehicleSync {
  id: string;
  name: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  speed: number;
  driverId: string | null;
  driverTeam: TeamId | null;
  steerInput?: number;
  isBraking?: boolean;
}

export interface CaptureBeaconSync {
  id: string;
  name: string;
  x: number;
  z: number;
  owner: TeamId | 'neutral';
  capturingTeam: TeamId | null;
  progress: number; // -100 (eclipse) .. +100 (solar)
}

export interface KillFeedItem {
  id: number;
  killerName: string;
  killerTeam: TeamId;
  victimName: string;
  victimTeam: TeamId;
  weapon: WeaponMode;
  timestamp: number;
}

export interface RemoteNameplate {
  id: string;
  username: string;
  team: TeamId;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  alive: boolean;
}

export interface MultiplayerMatchHUD {
  active: boolean;
  roomCode: string;
  mapId: string;
  mapName: string;
  localTeam: TeamId;
  timeRemaining: number;
  scores: { solar: number; eclipse: number };
  scoreLimit: number;
  respawnIn: number;
  mountedVehicleName: string | null;
  killFeed: KillFeedItem[];
  remoteNameplates: RemoteNameplate[];
  beacons: CaptureBeaconSync[];
  anticheatNotice: string | null;
}

export interface HUDState {
  stats: PlayerStats;
  upgrades: UpgradeLevels;
  inventory: InventoryState;
  mission: MissionStep;
  missionIndex: number;
  totalMissions: number;
  boss: BossHUD;
  biome: BiomeType;
  biomeLabel: string;
  timeOfDay: number; // 0..1 (0.25 = sunrise, 0.5 = noon, 0.75 = sunset, 0/1 = midnight)
  weather: WeatherType;
  autoTimeCycle: boolean;
  autoWeather: boolean;
  interactPrompt: InteractPrompt | null;
  dialogue: { speaker: string; text: string } | null;
  cutscene: CutsceneState | null;
  floatingDamages: FloatingDamage[];
  toastMessage: string | null;
  playerPos: { x: number; z: number; yaw: number };
  minimapEntities: MinimapEntity[];
  isGuarding: boolean;
  isAiming: boolean;
  isCrouching: boolean;
  isProne: boolean;
  isSprinting: boolean;
  isSwimming: boolean;
  isClimbing: boolean;
  stance: CharacterStance;
  weaponMode: WeaponMode;
  isSwitchingWeapon: boolean;
  ammo: number;
  maxAmmo: number;
  isReloading: boolean;
  reloadProgress: number;
  activeEmote: EmoteId | null;
  levelUpEvent: { level: number; timestamp: number } | null;
  lockedTargetScreen: { x: number; y: number } | null;
  comboCount: number;
  fps: number;
  checkpointsLit: number;
  totalCheckpoints: number;
  enemiesDefeated: number;
  multiplayer: MultiplayerMatchHUD | null;
}

export interface AudioSettings {
  muted: boolean;
  musicVolume: number;
  sfxVolume: number;
  voiceOver: boolean;
}

export interface SaveData {
  version: number;
  timestamp: number;
  difficulty: Difficulty;
  stats: PlayerStats;
  upgrades: UpgradeLevels;
  inventory: InventoryState;
  missionIndex: number;
  missionProgress: number;
  playerPos: { x: number; z: number };
  litCheckpoints: string[];
  collectedIds: string[];
  openedSecrets: string[];
  timeOfDay: number;
  weather: WeatherType;
  enemiesDefeated: number;
}
