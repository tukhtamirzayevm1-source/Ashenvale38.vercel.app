import type {
  CaptureBeaconSync,
  CharacterStance,
  ConnectionStatus,
  EmoteId,
  KillFeedItem,
  MapSelectionMode,
  MatchMode,
  OnlinePlayerSummary,
  PlayerProfile,
  RemotePlayerSync,
  RoomMember,
  RoomState,
  RoomSummary,
  TeamId,
  VehicleSync,
  WeaponMode,
} from '../types/game';

const PROFILE_KEY = 'ashenvale_mp_profile_v1';

export function loadOrCreateProfile(): PlayerProfile {
  try {
    const raw = localStorage.getItem(PROFILE_KEY);
    if (raw) {
      const p = JSON.parse(raw) as Partial<PlayerProfile>;
      if (p.id && p.username) {
        return {
          id: p.id,
          username: p.username,
          avatarId: typeof p.avatarId === 'number' ? p.avatarId : 0,
          skillRating: typeof p.skillRating === 'number' ? p.skillRating : 1000,
        };
      }
    }
  } catch {
    // Ignore storage error
  }
  const id = `w_${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36).slice(-4)}`;
  const profile: PlayerProfile = {
    id,
    username: `Warden_${id.slice(2, 6).toUpperCase()}`,
    avatarId: Math.floor(Math.random() * 6),
    skillRating: 1000,
  };
  saveProfile(profile);
  return profile;
}

export function saveProfile(profile: PlayerProfile): void {
  try {
    localStorage.setItem(PROFILE_KEY, JSON.stringify(profile));
  } catch {
    // Ignore storage error
  }
}

export interface WorldSnapshotPayload {
  timeRemaining: number;
  scores: { solar: number; eclipse: number };
  players: RemotePlayerSync[];
  vehicles: VehicleSync[];
  beacons: CaptureBeaconSync[];
  members: RoomMember[];
}

export interface CombatFxPayload {
  attackerId: string;
  team: TeamId;
  weaponMode: WeaponMode;
  heavy: boolean;
  x: number;
  y: number;
  z: number;
  dirX: number;
  dirZ: number;
}

export interface CombatHitPayload {
  attackerId: string;
  targetId: string;
  damage: number;
  targetHp: number;
  x: number;
  y: number;
  z: number;
}

export interface RoomInvitePayload {
  fromName: string;
  roomCode: string;
  roomName: string;
  mode: MatchMode;
}

export interface MultiplayerEvents {
  onStatusChange?: (status: ConnectionStatus, pingMs: number) => void;
  onProfileAck?: (profile: PlayerProfile) => void;
  onPresence?: (players: OnlinePlayerSummary[], rooms: RoomSummary[]) => void;
  onRoomState?: (room: RoomState | null) => void;
  onMatchStarted?: (room: RoomState) => void;
  onMatchEnded?: (room: RoomState) => void;
  onSnapshot?: (snap: WorldSnapshotPayload) => void;
  onCombatFx?: (fx: CombatFxPayload) => void;
  onCombatHit?: (hit: CombatHitPayload) => void;
  onKill?: (kill: KillFeedItem) => void;
  onRespawn?: (pos: { x: number; y: number; z: number; yaw: number }) => void;
  onVehicleMounted?: (vehicleId: string | null, vehicleName: string | null) => void;
  onReconcile?: (pos: { x: number; y: number; z: number; reason: string }) => void;
  onInvite?: (invite: RoomInvitePayload) => void;
  onEmote?: (payload: { playerId: string; emote: EmoteId; seq: number }) => void;
  onError?: (msg: string) => void;
}

export class MultiplayerClient {
  private ws: WebSocket | null = null;
  private profile: PlayerProfile;
  private status: ConnectionStatus = 'disconnected';
  private pingMs = 0;
  private reconnectAttempt = 0;
  private reconnectTimer: number | null = null;
  private pingTimer: number | null = null;
  private disposed = false;
  private seq = 1;
  private listeners = new Set<MultiplayerEvents>();

  constructor() {
    this.profile = loadOrCreateProfile();
  }

  public getProfile(): PlayerProfile {
    return this.profile;
  }

  public getStatus(): ConnectionStatus {
    return this.status;
  }

  public getPing(): number {
    return this.pingMs;
  }

  public subscribe(events: MultiplayerEvents): () => void {
    this.listeners.add(events);
    return () => {
      this.listeners.delete(events);
    };
  }

  private emit<K extends keyof MultiplayerEvents>(key: K, ...args: Parameters<NonNullable<MultiplayerEvents[K]>>): void {
    this.listeners.forEach((l) => {
      const fn = l[key] as ((...a: Parameters<NonNullable<MultiplayerEvents[K]>>) => void) | undefined;
      fn?.(...args);
    });
  }

  private setStatus(next: ConnectionStatus): void {
    this.status = next;
    this.emit('onStatusChange', this.status, this.pingMs);
  }

  public connect(): void {
    if (this.disposed) return;
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) return;

    this.setStatus(this.reconnectAttempt > 0 ? 'reconnecting' : 'connecting');
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const url = `${proto}//${window.location.host}/ws`;

    try {
      const ws = new WebSocket(url);
      this.ws = ws;

      ws.onopen = () => {
        this.reconnectAttempt = 0;
        this.setStatus('connected');
        this.send({
          type: 'auth:hello',
          playerId: this.profile.id,
          username: this.profile.username,
          avatarId: this.profile.avatarId,
          skillRating: this.profile.skillRating,
        });
        this.startHeartbeat();
      };

      ws.onmessage = (ev) => {
        let msg: Record<string, unknown>;
        try {
          msg = JSON.parse(String(ev.data)) as Record<string, unknown>;
        } catch {
          return;
        }
        this.handleMessage(msg);
      };

      ws.onclose = () => {
        this.stopHeartbeat();
        this.ws = null;
        if (!this.disposed) {
          this.scheduleReconnect();
        }
      };

      ws.onerror = () => {
        // onclose handles reconnect
      };
    } catch {
      this.scheduleReconnect();
    }
  }

  private scheduleReconnect(): void {
    if (this.disposed || this.reconnectTimer !== null) return;
    this.setStatus('reconnecting');
    const delay = Math.min(8000, 900 * Math.pow(1.6, this.reconnectAttempt));
    this.reconnectAttempt++;
    this.reconnectTimer = window.setTimeout(() => {
      this.reconnectTimer = null;
      this.connect();
    }, delay);
  }

  private startHeartbeat(): void {
    this.stopHeartbeat();
    this.pingTimer = window.setInterval(() => {
      this.send({ type: 'ping', ts: Date.now(), lastRtt: this.pingMs });
    }, 2000);
  }

  private stopHeartbeat(): void {
    if (this.pingTimer !== null) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
  }

  private handleMessage(msg: Record<string, unknown>): void {
    const type = String(msg.type || '');
    switch (type) {
      case 'pong': {
        const ts = Number(msg.ts || 0);
        if (ts > 0) {
          this.pingMs = Math.max(1, Date.now() - ts);
          this.emit('onStatusChange', this.status, this.pingMs);
        }
        break;
      }
      case 'auth:ack': {
        const prof = msg.profile as PlayerProfile;
        if (prof) {
          this.profile = prof;
          saveProfile(prof);
          this.emit('onProfileAck', prof);
        }
        if (msg.reconnectedRoom) {
          const room = msg.reconnectedRoom as RoomState;
          this.emit('onRoomState', room);
          if (room.status === 'in_match') {
            this.emit('onMatchStarted', room);
          }
        }
        break;
      }
      case 'presence:update': {
        this.emit(
          'onPresence',
          (msg.onlinePlayers as OnlinePlayerSummary[]) || [],
          (msg.publicRooms as RoomSummary[]) || [],
        );
        break;
      }
      case 'room:joined':
      case 'room:state': {
        this.emit('onRoomState', msg.room as RoomState);
        break;
      }
      case 'room:left': {
        this.emit('onRoomState', null);
        break;
      }
      case 'match:started': {
        this.emit('onMatchStarted', msg.room as RoomState);
        break;
      }
      case 'match:ended': {
        this.emit('onMatchEnded', msg.room as RoomState);
        break;
      }
      case 'world:snapshot': {
        this.emit('onSnapshot', {
          timeRemaining: Number(msg.timeRemaining || 0),
          scores: msg.scores as { solar: number; eclipse: number },
          players: (msg.players as RemotePlayerSync[]) || [],
          vehicles: (msg.vehicles as VehicleSync[]) || [],
          beacons: (msg.beacons as CaptureBeaconSync[]) || [],
          members: (msg.members as RoomMember[]) || [],
        });
        break;
      }
      case 'combat:fx': {
        this.emit('onCombatFx', msg as unknown as CombatFxPayload);
        break;
      }
      case 'combat:hit': {
        this.emit('onCombatHit', msg as unknown as CombatHitPayload);
        break;
      }
      case 'combat:kill': {
        this.emit('onKill', msg.kill as KillFeedItem);
        break;
      }
      case 'player:respawn': {
        this.emit('onRespawn', {
          x: Number(msg.x || 0),
          y: Number(msg.y || 0.4),
          z: Number(msg.z || 0),
          yaw: Number(msg.yaw || 0),
        });
        break;
      }
      case 'vehicle:mounted': {
        this.emit(
          'onVehicleMounted',
          (msg.vehicleId as string | null) ?? null,
          (msg.vehicleName as string | null) ?? null,
        );
        break;
      }
      case 'anticheat:reconcile': {
        this.emit('onReconcile', {
          x: Number(msg.x || 0),
          y: Number(msg.y || 0.4),
          z: Number(msg.z || 0),
          reason: String(msg.reason || 'Position reconciled'),
        });
        break;
      }
      case 'room:invited': {
        this.emit('onInvite', msg as unknown as RoomInvitePayload);
        break;
      }
      case 'player:emote': {
        this.emit('onEmote', {
          playerId: String(msg.playerId || ''),
          emote: (msg.emote as EmoteId) || 'cheer',
          seq: Number(msg.seq || 0),
        });
        break;
      }
      case 'error': {
        this.emit('onError', String(msg.message || 'Server error'));
        break;
      }
    }
  }

  private send(payload: Record<string, unknown>): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    this.ws.send(JSON.stringify(payload));
  }

  public updateProfile(username: string, avatarId: number): void {
    this.profile = { ...this.profile, username, avatarId };
    saveProfile(this.profile);
    this.send({ type: 'auth:profile', username, avatarId });
    this.emit('onProfileAck', this.profile);
  }

  public createRoom(
    name: string,
    isPrivate: boolean,
    mode: MatchMode,
    mapId?: string,
    selectionMode?: MapSelectionMode,
  ): void {
    this.send({ type: 'room:create', name, isPrivate, mode, mapId, selectionMode });
  }

  public setRoomMap(payload: {
    mapId?: string;
    selectionMode?: MapSelectionMode;
    refreshVotes?: boolean;
  }): void {
    this.send({ type: 'room:set_map', ...payload });
  }

  public voteMap(mapId: string): void {
    this.send({ type: 'room:vote_map', mapId });
  }

  public joinRoom(code: string): void {
    this.send({ type: 'room:join', code });
  }

  public leaveRoom(): void {
    this.send({ type: 'room:leave' });
  }

  public joinMatchmaking(mode: MatchMode): void {
    this.send({ type: 'matchmaking:join', mode });
  }

  public cancelMatchmaking(): void {
    this.send({ type: 'matchmaking:leave' });
  }

  public invitePlayer(targetPlayerId: string): void {
    this.send({ type: 'room:invite', targetPlayerId });
  }

  public switchTeam(team: TeamId): void {
    this.send({ type: 'room:team', team });
  }

  public toggleReady(): void {
    this.send({ type: 'room:ready' });
  }

  public startMatch(): void {
    this.send({ type: 'match:start' });
  }

  public rematch(): void {
    this.send({ type: 'match:rematch' });
  }

  public sendPlayerState(state: {
    x: number;
    y: number;
    z: number;
    yaw: number;
    vx: number;
    vz: number;
    weaponMode: WeaponMode;
    isAiming: boolean;
    isCrouching: boolean;
    isSprinting: boolean;
    isGuarding: boolean;
    stance?: CharacterStance;
    isJumping?: boolean;
    isProne?: boolean;
    isReloading?: boolean;
    isSwitching?: boolean;
    steerInput?: number;
    isBraking?: boolean;
  }): void {
    this.send({ type: 'player:state', seq: this.seq++, ...state });
  }

  public sendEmote(emote: EmoteId): void {
    this.send({ type: 'player:emote', emote });
  }

  public sendAttack(heavy: boolean, dirX: number, dirZ: number): void {
    this.send({ type: 'combat:attack', heavy, dirX, dirZ });
  }

  public sendReload(): void {
    this.send({ type: 'combat:reload' });
  }

  public toggleVehicle(): void {
    this.send({ type: 'vehicle:toggle' });
  }

  public dispose(): void {
    this.disposed = true;
    this.stopHeartbeat();
    if (this.reconnectTimer !== null) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    this.ws?.close();
    this.ws = null;
  }
}

export const mpClient = new MultiplayerClient();
