import { useCallback, useEffect, useRef, useState } from 'react';
import { soundEngine } from './audio/soundEngine';
import { GameEngine } from './game/GameEngine';
import { DEFAULT_GYRO_SETTINGS, GyroscopeController, type GyroSensorState } from './game/gyroscope';
import { mpClient, type RoomInvitePayload } from './services/multiplayerClient';
import { TitleScreen } from './components/TitleScreen';
import { GameHUD } from './components/GameHUD';
import { DEFAULT_MOBILE_CONFIG, MobileControls } from './components/MobileControls';
import { ForgeModal, MapModal, PauseModal } from './components/Modals';
import { MultiplayerModal } from './components/MultiplayerModal';
import { ScoreboardModal } from './components/ScoreboardModal';
import type {
  AudioSettings,
  ConnectionStatus,
  Difficulty,
  GamePhase,
  GraphicsQuality,
  GyroSettings,
  HUDState,
  MatchMode,
  MobileControlConfig,
  OnlinePlayerSummary,
  PlayerProfile,
  RoomState,
  RoomSummary,
  SaveData,
  UpgradeLevels,
  WeatherType,
} from './types/game';

const SAVE_KEY = 'ashenvale_save_v1';
const MOBILE_CFG_KEY = 'ashenvale_mobile_cfg_v1';
const GYRO_CFG_KEY = 'ashenvale_gyro_v1';

function readSavedGame(): SaveData | null {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SaveData;
    if (parsed && parsed.version === 1) return parsed;
    return null;
  } catch {
    return null;
  }
}

function readMobileConfig(): MobileControlConfig {
  try {
    const raw = localStorage.getItem(MOBILE_CFG_KEY);
    if (!raw) return DEFAULT_MOBILE_CONFIG;
    const parsed = JSON.parse(raw) as Partial<MobileControlConfig>;
    return {
      ...DEFAULT_MOBILE_CONFIG,
      ...parsed,
      joystickOffset: {
        ...DEFAULT_MOBILE_CONFIG.joystickOffset,
        ...(parsed.joystickOffset ?? {}),
      },
      buttonOffsets: {
        ...DEFAULT_MOBILE_CONFIG.buttonOffsets,
        ...(parsed.buttonOffsets ?? {}),
      },
    };
  } catch {
    return DEFAULT_MOBILE_CONFIG;
  }
}

function readGyroSettings(): GyroSettings {
  try {
    const raw = localStorage.getItem(GYRO_CFG_KEY);
    if (!raw) return DEFAULT_GYRO_SETTINGS;
    return { ...DEFAULT_GYRO_SETTINGS, ...(JSON.parse(raw) as Partial<GyroSettings>) };
  } catch {
    return DEFAULT_GYRO_SETTINGS;
  }
}

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<GameEngine | null>(null);
  const gyroRef = useRef<GyroscopeController | null>(null);

  const [phase, setPhase] = useState<GamePhase>('loading');
  const [difficulty, setDifficulty] = useState<Difficulty>('warden');
  const [graphics, setGraphics] = useState<GraphicsQuality>('high');
  const [audio, setAudio] = useState<AudioSettings>(() => soundEngine.getSettings());
  const [hud, setHud] = useState<HUDState | null>(null);
  const [forgeOpen, setForgeOpen] = useState(false);
  const [mapOpen, setMapOpen] = useState(false);
  const [hasSave, setHasSave] = useState<boolean>(() => readSavedGame() !== null);
  const [mobileConfig, setMobileConfig] = useState<MobileControlConfig>(() => readMobileConfig());
  const [mobileEditMode, setMobileEditMode] = useState(false);
  const [gyroSettings, setGyroSettings] = useState<GyroSettings>(() => readGyroSettings());
  const [gyroSensorState, setGyroSensorState] = useState<GyroSensorState>('idle');

  // Multiplayer state
  const [mpOpen, setMpOpen] = useState(false);
  const [scoreboardOpen, setScoreboardOpen] = useState(false);
  const [mpStatus, setMpStatus] = useState<ConnectionStatus>('disconnected');
  const [mpPing, setMpPing] = useState(0);
  const [mpProfile, setMpProfile] = useState<PlayerProfile>(() => mpClient.getProfile());
  const [onlinePlayers, setOnlinePlayers] = useState<OnlinePlayerSummary[]>([]);
  const [publicRooms, setPublicRooms] = useState<RoomSummary[]>([]);
  const [currentRoom, setCurrentRoom] = useState<RoomState | null>(null);
  const [searchingMode, setSearchingMode] = useState<MatchMode | null>(null);
  const [pendingInvite, setPendingInvite] = useState<RoomInvitePayload | null>(null);
  const [mpError, setMpError] = useState<string | null>(null);

  const handleUpdateMobileConfig = useCallback((next: MobileControlConfig) => {
    setMobileConfig(next);
    try {
      localStorage.setItem(MOBILE_CFG_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage failure
    }
  }, []);

  const handleResetMobileLayout = useCallback(() => {
    handleUpdateMobileConfig(DEFAULT_MOBILE_CONFIG);
  }, [handleUpdateMobileConfig]);

  const handleUpdateGyroSettings = useCallback((next: GyroSettings) => {
    setGyroSettings(next);
    gyroRef.current?.updateSettings(next);
    try {
      localStorage.setItem(GYRO_CFG_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage failure
    }
  }, []);

  const handleCalibrateGyro = useCallback(() => {
    if (!gyroSettings.enabled) {
      const next = { ...gyroSettings, enabled: true };
      handleUpdateGyroSettings(next);
    }
    gyroRef.current?.calibrate();
  }, [gyroSettings, handleUpdateGyroSettings]);

  // Initialize GameEngine + GyroscopeController
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const engine = new GameEngine(container, {
      onReady: () => {},
      onHUDUpdate: (nextHud) => setHud(nextHud),
      onPhaseChange: (nextPhase) => setPhase(nextPhase),
      onOpenForge: () => {
        setMapOpen(false);
        setForgeOpen((prev) => !prev);
      },
      onOpenMap: () => {
        setForgeOpen(false);
        setMapOpen((prev) => !prev);
      },
    });
    engineRef.current = engine;

    const gyro = new GyroscopeController(
      (dyaw, dpitch) => {
        engineRef.current?.rotateCamera(dyaw, dpitch);
      },
      (s) => setGyroSensorState(s),
    );
    gyro.updateSettings(readGyroSettings());
    gyroRef.current = gyro;

    return () => {
      gyro.dispose();
      gyroRef.current = null;
      engine.dispose();
      engineRef.current = null;
      soundEngine.dispose();
    };
  }, []);

  // Initialize WebSocket Multiplayer Client
  useEffect(() => {
    const unsub = mpClient.subscribe({
      onStatusChange: (status, pingMs) => {
        setMpStatus(status);
        setMpPing(pingMs);
      },
      onProfileAck: (prof) => {
        setMpProfile(prof);
        // Auto-join room from URL query param ?room=CODE if present
        const params = new URLSearchParams(window.location.search);
        const inviteCode = params.get('room');
        if (inviteCode && inviteCode.trim()) {
          mpClient.joinRoom(inviteCode.trim().toUpperCase());
          setMpOpen(true);
          window.history.replaceState({}, '', window.location.pathname);
        }
      },
      onPresence: (list, rooms) => {
        setOnlinePlayers(list);
        setPublicRooms(rooms);
      },
      onRoomState: (room) => {
        setCurrentRoom(room);
        if (room) {
          setSearchingMode(null);
          setMpError(null);
        }
      },
      onMatchStarted: (room) => {
        setCurrentRoom(room);
        setSearchingMode(null);
        setMpOpen(false);
        setScoreboardOpen(false);
        setForgeOpen(false);
        setMapOpen(false);
        const prof = mpClient.getProfile();
        const me = room.members.find((m) => m.id === prof.id);
        engineRef.current?.setMatchResult(null);
        engineRef.current?.startMultiplayerMatch(room.code, prof.id, me?.team ?? 'solar', room.scoreLimit, room.mapId);
      },
      onMatchEnded: (room) => {
        setCurrentRoom(room);
        setScoreboardOpen(true);
        const prof = mpClient.getProfile();
        const me = room.members.find((m) => m.id === prof.id);
        const res = room.winner === 'draw' ? 'victory' : room.winner === me?.team ? 'victory' : 'defeat';
        engineRef.current?.setMatchResult(res);
      },
      onSnapshot: (snap) => {
        setCurrentRoom((prev) =>
          prev
            ? {
                ...prev,
                timeRemaining: snap.timeRemaining,
                scores: snap.scores,
                members: snap.members,
              }
            : prev,
        );
      },
      onInvite: (inv) => {
        setPendingInvite(inv);
      },
      onError: (msg) => {
        setMpError(msg);
      },
    });

    mpClient.connect();
    return () => {
      unsub();
      mpClient.dispose();
    };
  }, []);

  // Global Escape / Tab handler
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Escape') {
        if (scoreboardOpen && currentRoom?.status !== 'finished') {
          setScoreboardOpen(false);
          return;
        }
        if (mpOpen) {
          setMpOpen(false);
          return;
        }
        if (mobileEditMode) {
          setMobileEditMode(false);
          return;
        }
        if (forgeOpen) {
          setForgeOpen(false);
          return;
        }
        if (mapOpen) {
          setMapOpen(false);
          return;
        }
        if (phase === 'playing') {
          engineRef.current?.setPhase('paused');
        } else if (phase === 'paused') {
          engineRef.current?.setPhase('playing');
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [phase, forgeOpen, mapOpen, mobileEditMode, mpOpen, scoreboardOpen, currentRoom?.status]);

  const handleStartNew = useCallback(() => {
    setForgeOpen(false);
    setMapOpen(false);
    setMobileEditMode(false);
    setMpOpen(false);
    engineRef.current?.startNewGame(difficulty);
  }, [difficulty]);

  const handleContinue = useCallback(() => {
    const save = readSavedGame();
    if (save) {
      setForgeOpen(false);
      setMapOpen(false);
      setMobileEditMode(false);
      setMpOpen(false);
      engineRef.current?.loadSave(save);
    } else {
      handleStartNew();
    }
  }, [handleStartNew]);

  const handleSave = useCallback(() => {
    if (!engineRef.current) return;
    try {
      const data = engineRef.current.exportSaveData();
      localStorage.setItem(SAVE_KEY, JSON.stringify(data));
      setHasSave(true);
    } catch {
      // Ignore storage error
    }
  }, []);

  const handleLoad = useCallback(() => {
    const save = readSavedGame();
    if (save && engineRef.current) {
      engineRef.current.loadSave(save);
    }
  }, []);

  const handleReturnTitle = useCallback(() => {
    setForgeOpen(false);
    setMapOpen(false);
    setMobileEditMode(false);
    setScoreboardOpen(false);
    engineRef.current?.exitMultiplayerMode();
    if (currentRoom) mpClient.leaveRoom();
    setHasSave(readSavedGame() !== null);
    engineRef.current?.setPhase('title');
  }, [currentRoom]);

  const handleSetAudio = useCallback((partial: Partial<AudioSettings>) => {
    soundEngine.setSettings(partial);
    setAudio(soundEngine.getSettings());
  }, []);

  const handleToggleMute = useCallback(() => {
    const nextMuted = !audio.muted;
    handleSetAudio({ muted: nextMuted });
  }, [audio.muted, handleSetAudio]);

  const handleSetGraphics = useCallback((g: GraphicsQuality) => {
    setGraphics(g);
    engineRef.current?.setGraphicsQuality(g);
  }, []);

  const handleSetTime = useCallback((t: number, auto: boolean) => {
    engineRef.current?.setTimeOfDay(t, auto);
  }, []);

  const handleSetWeather = useCallback((w: WeatherType, auto: boolean) => {
    engineRef.current?.setWeather(w, auto);
  }, []);

  const handleUpgrade = useCallback((kind: keyof UpgradeLevels) => {
    engineRef.current?.purchaseUpgrade(kind);
  }, []);

  const handleBuyConsumable = useCallback((kind: 'potion' | 'tonic') => {
    engineRef.current?.buyConsumable(kind);
  }, []);

  const handleJoystickMove = useCallback((x: number, y: number) => {
    engineRef.current?.setVirtualJoystick(x, y);
  }, []);

  const handleCameraRotate = useCallback((dyaw: number, dpitch: number) => {
    engineRef.current?.rotateCamera(dyaw, dpitch);
  }, []);

  const handleCameraReset = useCallback(() => {
    engineRef.current?.resetCameraBehindPlayer();
  }, []);

  const handleAttack = useCallback((heavy?: boolean) => {
    engineRef.current?.triggerAttack(heavy);
  }, []);

  const handleAimChange = useCallback((active: boolean) => {
    engineRef.current?.setAiming(active);
    gyroRef.current?.setAiming(active);
  }, []);

  const handleJump = useCallback(() => {
    engineRef.current?.triggerJump();
  }, []);

  const handleCrouch = useCallback(() => {
    engineRef.current?.toggleCrouch();
  }, []);

  const handleSprint = useCallback(() => {
    engineRef.current?.toggleSprint();
  }, []);

  const handleReload = useCallback(() => {
    engineRef.current?.triggerReload();
  }, []);

  const handleWeaponSwitch = useCallback(() => {
    engineRef.current?.toggleWeaponMode();
  }, []);

  const handleInteract = useCallback(() => {
    engineRef.current?.triggerInteract();
  }, []);

  const isMatchFinished = Boolean(hud?.multiplayer && currentRoom?.status === 'finished');

  return (
    <div className="relative w-screen h-screen overflow-hidden bg-stone-950">
      {/* Isolated Full-Viewport WebGL Container */}
      <div ref={mountRef} className="w-full h-full" />

      {/* Loading & Title Screen */}
      <TitleScreen
        phase={phase}
        difficulty={difficulty}
        hasSave={hasSave}
        onlineCount={onlinePlayers.length}
        onSelectDifficulty={(d) => {
          setDifficulty(d);
          engineRef.current?.setDifficulty(d);
        }}
        onStartNew={handleStartNew}
        onContinue={handleContinue}
        onOpenMultiplayer={() => setMpOpen(true)}
      />

      {/* Playing HUD */}
      {phase === 'playing' && hud && (
        <GameHUD
          hud={hud}
          muted={audio.muted}
          touchControlsEnabled={mobileConfig.enabled}
          gyroEnabled={gyroSettings.enabled}
          connectionStatus={mpStatus}
          pingMs={mpPing}
          onUsePotion={() => engineRef.current?.useConsumable('potion')}
          onUseTonic={() => engineRef.current?.useConsumable('tonic')}
          onOpenForge={() => {
            setMapOpen(false);
            setForgeOpen(true);
          }}
          onOpenMap={() => {
            setForgeOpen(false);
            setMapOpen(true);
          }}
          onOpenScoreboard={() => setScoreboardOpen((v) => !v)}
          onCalibrateGyro={handleCalibrateGyro}
          onPause={() => engineRef.current?.setPhase('paused')}
          onToggleMute={handleToggleMute}
          onToggleTouchControls={() =>
            handleUpdateMobileConfig({ ...mobileConfig, enabled: !mobileConfig.enabled })
          }
          onCustomizeTouchLayout={() => {
            setForgeOpen(false);
            setMapOpen(false);
            if (!mobileConfig.enabled) {
              handleUpdateMobileConfig({ ...mobileConfig, enabled: true });
            }
            setMobileEditMode((v) => !v);
          }}
          onSkipCutscene={() => engineRef.current?.skipCutscene()}
          onToggleProne={() => engineRef.current?.toggleProne()}
          onTriggerEmote={(emote) => engineRef.current?.triggerEmote(emote)}
        />
      )}

      {/* Futuristic Premium Mobile Control Overlay */}
      {phase === 'playing' && hud && !forgeOpen && !mapOpen && !mpOpen && !isMatchFinished && (
        <MobileControls
          hud={hud}
          config={mobileConfig}
          editMode={mobileEditMode}
          gyroOnlyCamera={gyroSettings.enabled && gyroSettings.mode === 'gyroOnly'}
          onUpdateConfig={handleUpdateMobileConfig}
          onJoystickMove={handleJoystickMove}
          onCameraRotate={handleCameraRotate}
          onCameraReset={handleCameraReset}
          onAttack={handleAttack}
          onAimChange={handleAimChange}
          onJump={handleJump}
          onCrouch={handleCrouch}
          onProne={() => engineRef.current?.toggleProne()}
          onSprint={handleSprint}
          onReload={handleReload}
          onWeaponSwitch={handleWeaponSwitch}
          onInteract={handleInteract}
          onDoneEdit={() => setMobileEditMode(false)}
        />
      )}

      {/* Multiplayer Lobby & Matchmaking Modal */}
      <MultiplayerModal
        open={mpOpen}
        status={mpStatus}
        pingMs={mpPing}
        profile={mpProfile}
        onlinePlayers={onlinePlayers}
        publicRooms={publicRooms}
        currentRoom={currentRoom}
        searchingMode={searchingMode}
        pendingInvite={pendingInvite}
        errorMsg={mpError}
        onClose={() => setMpOpen(false)}
        onUpdateProfile={(name, avatarId) => mpClient.updateProfile(name, avatarId)}
        onJoinMatchmaking={(mode) => {
          setSearchingMode(mode);
          mpClient.joinMatchmaking(mode);
        }}
        onCancelMatchmaking={() => {
          setSearchingMode(null);
          mpClient.cancelMatchmaking();
        }}
        onCreateRoom={(name, isPrivate, mode, mapId, selectionMode) =>
          mpClient.createRoom(name, isPrivate, mode, mapId, selectionMode)
        }
        onJoinRoom={(code) => mpClient.joinRoom(code)}
        onLeaveRoom={() => mpClient.leaveRoom()}
        onSwitchTeam={(team) => mpClient.switchTeam(team)}
        onToggleReady={() => mpClient.toggleReady()}
        onStartMatch={() => mpClient.startMatch()}
        onInvitePlayer={(id) => mpClient.invitePlayer(id)}
        onSetRoomMap={(payload) => mpClient.setRoomMap(payload)}
        onVoteMap={(mapId) => mpClient.voteMap(mapId)}
        onAcceptInvite={() => {
          if (pendingInvite) {
            mpClient.joinRoom(pendingInvite.roomCode);
            setPendingInvite(null);
            setMpOpen(true);
          }
        }}
        onDismissInvite={() => setPendingInvite(null)}
      />

      {/* Live Scoreboard & Post-Match Victory/Defeat Screen */}
      <ScoreboardModal
        open={scoreboardOpen}
        room={currentRoom}
        localPlayerId={mpProfile.id}
        isMatchFinished={isMatchFinished}
        onClose={() => setScoreboardOpen(false)}
        onRematch={() => mpClient.rematch()}
        onVoteMap={(mapId) => mpClient.voteMap(mapId)}
        onReturnLobby={() => {
          setScoreboardOpen(false);
          engineRef.current?.exitMultiplayerMode();
          engineRef.current?.setPhase('title');
          setMpOpen(true);
        }}
      />

      {/* Forge, Map, Pause, Victory, Game Over Modals */}
      {hud && (
        <>
          <ForgeModal
            open={forgeOpen && phase === 'playing'}
            hud={hud}
            onClose={() => setForgeOpen(false)}
            onUpgrade={handleUpgrade}
            onBuyConsumable={handleBuyConsumable}
          />
          <MapModal
            open={mapOpen && phase === 'playing'}
            hud={hud}
            onClose={() => setMapOpen(false)}
          />
          <PauseModal
            phase={phase}
            hud={hud}
            audio={audio}
            graphics={graphics}
            mobileConfig={mobileConfig}
            gyroSettings={gyroSettings}
            gyroSensorState={gyroSensorState}
            onResume={() => engineRef.current?.setPhase('playing')}
            onSave={handleSave}
            onLoad={handleLoad}
            onRespawn={() => engineRef.current?.respawnAtCheckpoint()}
            onReturnTitle={handleReturnTitle}
            onSetTime={handleSetTime}
            onSetWeather={handleSetWeather}
            onSetAudio={handleSetAudio}
            onSetGraphics={handleSetGraphics}
            onUpdateMobileConfig={handleUpdateMobileConfig}
            onEnterEditMobileLayout={() => {
              if (!mobileConfig.enabled) {
                handleUpdateMobileConfig({ ...mobileConfig, enabled: true });
              }
              engineRef.current?.setPhase('playing');
              setMobileEditMode(true);
            }}
            onResetMobileLayout={handleResetMobileLayout}
            onUpdateGyroSettings={handleUpdateGyroSettings}
            onCalibrateGyro={handleCalibrateGyro}
          />
        </>
      )}
    </div>
  );
}
