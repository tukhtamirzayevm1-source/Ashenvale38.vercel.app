import express from 'express';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer, WebSocket } from 'ws';
import {
  DEFAULT_MAP_ID,
  getMapById,
  getNextRotationMapId,
  MAPS_CATALOG,
  pickVoteCandidates,
} from './src/game/mapsCatalog.ts';

type TeamId = 'solar' | 'eclipse';
type MatchMode = 'skirmish' | 'control';
type RoomStatus = 'lobby' | 'countdown' | 'in_match' | 'finished';
type WeaponMode = 'blade' | 'bow';
type MapSelectionMode = 'manual' | 'vote' | 'random' | 'rotation';

interface ServerPlayer {
  id: string;
  username: string;
  avatarId: number;
  skillRating: number;
  ws: WebSocket | null;
  connected: boolean;
  lastSeen: number;
  roomCode: string | null;
  pingMs: number;
}

interface RoomMemberState {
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
  spawnShield: number;
  // Spatial & animation sync
  x: number;
  y: number;
  z: number;
  yaw: number;
  vx: number;
  vz: number;
  weaponMode: WeaponMode;
  ammo: number;
  isAiming: boolean;
  isCrouching: boolean;
  isSprinting: boolean;
  isGuarding: boolean;
  attackAnimTimer: number;
  stance: string;
  isJumping: boolean;
  isProne: boolean;
  isReloading: boolean;
  isSwitching: boolean;
  emote: string | null;
  emoteSeq: number;
  emoteTimer: number;
  steerInput: number;
  isBraking: boolean;
  vehicleId: string | null;
  // Anti-cheat tracking
  lastInputSeq: number;
  lastInputTime: number;
  lastAttackTime: number;
  violations: number;
  damagedBy: Map<string, number>;
}

interface VehicleState {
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

interface CaptureBeaconState {
  id: string;
  name: string;
  x: number;
  z: number;
  owner: TeamId | 'neutral';
  capturingTeam: TeamId | null;
  progress: number;
}

interface RoomInstance {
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
  votes: Map<string, string>;
  rotationIndex: number;
  matchesPlayed: number;
  scores: { solar: number; eclipse: number };
  winner: TeamId | 'draw' | null;
  members: Map<string, RoomMemberState>;
  vehicles: VehicleState[];
  beacons: CaptureBeaconState[];
  killCounter: number;
  scoreTickAccum: number;
  createdAt: number;
}

const PORT = Number(process.env.PORT || 3000);
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const players = new Map<string, ServerPlayer>();
const rooms = new Map<string, RoomInstance>();
const matchmakingQueue = new Map<string, { playerId: string; mode: MatchMode; joinedAt: number }>();

function makeRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return rooms.has(code) ? makeRoomCode() : code;
}

function sendJson(ws: WebSocket | null, payload: Record<string, unknown>): void {
  if (!ws || ws.readyState !== WebSocket.OPEN) return;
  ws.send(JSON.stringify(payload));
}

function createInitialVehicles(mapId: string): VehicleState[] {
  const mapDef = getMapById(mapId);
  return mapDef.vehicleSpawns.map((v) => ({
    id: v.id,
    name: v.name,
    x: v.x,
    y: 0.6,
    z: v.z,
    yaw: v.yaw,
    speed: 0,
    driverId: null,
    driverTeam: null,
  }));
}

function createInitialBeacons(mapId: string): CaptureBeaconState[] {
  const mapDef = getMapById(mapId);
  return mapDef.beaconPositions.map((b) => ({
    id: b.id,
    name: b.name,
    x: b.x,
    z: b.z,
    owner: 'neutral',
    capturingTeam: null,
    progress: 0,
  }));
}

function spawnCoordsForTeam(mapId: string, team: TeamId, index: number): { x: number; z: number; yaw: number } {
  const mapDef = getMapById(mapId);
  const base = team === 'solar' ? mapDef.teamSpawns.solar : mapDef.teamSpawns.eclipse;
  const offset = ((index % 4) - 1.5) * 3.0;
  const yaw = base.yaw ?? (team === 'solar' ? Math.PI : 0);
  const perpX = Math.cos(yaw) * offset;
  const perpZ = -Math.sin(yaw) * offset;
  return { x: base.x + perpX, z: base.z + perpZ, yaw };
}

function serializeRoomState(room: RoomInstance) {
  const votesObj: Record<string, string> = {};
  room.votes.forEach((mapId, pid) => {
    votesObj[pid] = mapId;
  });
  return {
    code: room.code,
    name: room.name,
    isPrivate: room.isPrivate,
    mode: room.mode,
    status: room.status,
    hostId: room.hostId,
    countdown: Math.ceil(room.countdown),
    timeRemaining: Math.max(0, Math.ceil(room.timeRemaining)),
    scoreLimit: room.scoreLimit,
    mapId: room.mapId,
    selectionMode: room.selectionMode,
    voteOptions: [...room.voteOptions],
    votes: votesObj,
    rotationIndex: room.rotationIndex,
    scores: { ...room.scores },
    winner: room.winner,
    members: Array.from(room.members.values()).map((m) => ({
      id: m.id,
      username: m.username,
      avatarId: m.avatarId,
      skillRating: m.skillRating,
      team: m.team,
      ready: m.ready,
      isHost: m.isHost,
      connected: m.connected,
      pingMs: m.pingMs,
      kills: m.kills,
      deaths: m.deaths,
      assists: m.assists,
      captures: m.captures,
      damageDealt: m.damageDealt,
      hp: Math.ceil(m.hp),
      maxHp: m.maxHp,
      alive: m.alive,
      respawnIn: Number(m.respawnIn.toFixed(1)),
    })),
  };
}

function broadcastRoom(room: RoomInstance, payload: Record<string, unknown>): void {
  const raw = JSON.stringify(payload);
  room.members.forEach((m) => {
    const p = players.get(m.id);
    if (p?.ws && p.ws.readyState === WebSocket.OPEN) {
      p.ws.send(raw);
    }
  });
}

function broadcastPresence(): void {
  const onlineList = Array.from(players.values())
    .filter((p) => p.connected)
    .map((p) => {
      const room = p.roomCode ? rooms.get(p.roomCode) : null;
      const status = room
        ? room.status === 'in_match'
          ? 'in-match'
          : 'in-lobby'
        : 'online';
      return {
        id: p.id,
        username: p.username,
        avatarId: p.avatarId,
        skillRating: p.skillRating,
        status,
        roomCode: p.roomCode,
      };
    });

  const publicRooms = Array.from(rooms.values())
    .filter((r) => !r.isPrivate && r.status !== 'finished')
    .map((r) => {
      const arr = Array.from(r.members.values());
      const avgSkill = arr.length > 0 ? Math.round(arr.reduce((s, m) => s + m.skillRating, 0) / arr.length) : 1000;
      return {
        code: r.code,
        name: r.name,
        isPrivate: r.isPrivate,
        mode: r.mode,
        status: r.status,
        mapId: r.mapId,
        selectionMode: r.selectionMode,
        playerCount: r.members.size,
        maxPlayers: 8,
        avgSkill,
      };
    });

  const msg = JSON.stringify({ type: 'presence:update', onlinePlayers: onlineList, publicRooms });
  players.forEach((p) => {
    if (p.ws && p.ws.readyState === WebSocket.OPEN) {
      p.ws.send(msg);
    }
  });
}

function createRoomMember(player: ServerPlayer, mapId: string, team: TeamId, isHost: boolean): RoomMemberState {
  const sp = spawnCoordsForTeam(mapId, team, 0);
  return {
    id: player.id,
    username: player.username,
    avatarId: player.avatarId,
    skillRating: player.skillRating,
    team,
    ready: isHost,
    isHost,
    connected: true,
    pingMs: player.pingMs,
    kills: 0,
    deaths: 0,
    assists: 0,
    captures: 0,
    damageDealt: 0,
    hp: 140,
    maxHp: 140,
    alive: true,
    respawnIn: 0,
    spawnShield: 2.0,
    x: sp.x,
    y: 0.4,
    z: sp.z,
    yaw: sp.yaw,
    vx: 0,
    vz: 0,
    weaponMode: 'blade',
    ammo: 6,
    isAiming: false,
    isCrouching: false,
    isSprinting: false,
    isGuarding: false,
    attackAnimTimer: 0,
    stance: 'idle',
    isJumping: false,
    isProne: false,
    isReloading: false,
    isSwitching: false,
    emote: null,
    emoteSeq: 0,
    emoteTimer: 0,
    steerInput: 0,
    isBraking: false,
    vehicleId: null,
    lastInputSeq: 0,
    lastInputTime: Date.now(),
    lastAttackTime: 0,
    violations: 0,
    damagedBy: new Map<string, number>(),
  };
}

function pickBalancedTeam(room: RoomInstance): TeamId {
  let solarCount = 0;
  let eclipseCount = 0;
  let solarSkill = 0;
  let eclipseSkill = 0;
  room.members.forEach((m) => {
    if (m.team === 'solar') {
      solarCount++;
      solarSkill += m.skillRating;
    } else {
      eclipseCount++;
      eclipseSkill += m.skillRating;
    }
  });
  if (solarCount !== eclipseCount) return solarCount < eclipseCount ? 'solar' : 'eclipse';
  return solarSkill <= eclipseSkill ? 'solar' : 'eclipse';
}

function resolveNextMapForMatch(room: RoomInstance): void {
  if (room.selectionMode === 'vote') {
    if (room.votes.size > 0) {
      const counts = new Map<string, number>();
      room.voteOptions.forEach((opt) => counts.set(opt, 0));
      room.votes.forEach((votedMapId) => {
        counts.set(votedMapId, (counts.get(votedMapId) ?? 0) + 1);
      });
      let bestCount = -1;
      let topMaps: string[] = [];
      counts.forEach((c, id) => {
        if (c > bestCount) {
          bestCount = c;
          topMaps = [id];
        } else if (c === bestCount) {
          topMaps.push(id);
        }
      });
      if (topMaps.length > 0) {
        room.mapId = topMaps[Math.floor(Math.random() * topMaps.length)];
      }
    } else if (room.voteOptions.length > 0) {
      room.mapId = room.voteOptions[0];
    }
  } else if (room.selectionMode === 'random') {
    const pool = MAPS_CATALOG.filter((m) => m.id !== room.mapId);
    const picked = pool[Math.floor(Math.random() * pool.length)] ?? MAPS_CATALOG[0];
    room.mapId = picked.id;
  } else if (room.selectionMode === 'rotation' && room.matchesPlayed > 0) {
    const next = getNextRotationMapId(room.mapId);
    room.mapId = next.mapId;
    room.rotationIndex = next.index;
  }
  const idx = MAPS_CATALOG.findIndex((m) => m.id === room.mapId);
  if (idx >= 0) room.rotationIndex = idx;
}

function startRoomMatch(room: RoomInstance): void {
  resolveNextMapForMatch(room);
  room.matchesPlayed += 1;
  room.votes.clear();
  room.voteOptions = pickVoteCandidates(room.mapId, 3);

  room.status = 'in_match';
  room.countdown = 0;
  room.timeRemaining = 180;
  room.scores = { solar: 0, eclipse: 0 };
  room.scoreLimit = room.mode === 'skirmish' ? 15 : 200;
  room.winner = null;
  room.vehicles = createInitialVehicles(room.mapId);
  room.beacons = createInitialBeacons(room.mapId);
  let solarIdx = 0;
  let eclipseIdx = 0;
  room.members.forEach((m) => {
    const idx = m.team === 'solar' ? solarIdx++ : eclipseIdx++;
    const sp = spawnCoordsForTeam(room.mapId, m.team, idx);
    m.kills = 0;
    m.deaths = 0;
    m.assists = 0;
    m.captures = 0;
    m.damageDealt = 0;
    m.hp = m.maxHp;
    m.alive = true;
    m.respawnIn = 0;
    m.spawnShield = 2.5;
    m.x = sp.x;
    m.y = 0.4;
    m.z = sp.z;
    m.yaw = sp.yaw;
    m.vx = 0;
    m.vz = 0;
    m.ammo = 6;
    m.vehicleId = null;
    m.damagedBy.clear();
  });
  broadcastRoom(room, {
    type: 'room:state',
    room: serializeRoomState(room),
  });
  broadcastRoom(room, {
    type: 'match:started',
    room: serializeRoomState(room),
  });
  broadcastPresence();
}

function finishRoomMatch(room: RoomInstance): void {
  room.status = 'finished';
  if (room.scores.solar > room.scores.eclipse) room.winner = 'solar';
  else if (room.scores.eclipse > room.scores.solar) room.winner = 'eclipse';
  else room.winner = 'draw';

  // Skill rating adjustment
  room.members.forEach((m) => {
    const p = players.get(m.id);
    if (!p) return;
    if (room.winner === m.team) {
      p.skillRating = Math.min(3000, p.skillRating + 24);
    } else if (room.winner !== 'draw') {
      p.skillRating = Math.max(400, p.skillRating - 14);
    }
    m.skillRating = p.skillRating;
  });

  broadcastRoom(room, { type: 'room:state', room: serializeRoomState(room) });
  broadcastRoom(room, { type: 'match:ended', room: serializeRoomState(room) });
  broadcastPresence();
}

function leaveCurrentRoom(player: ServerPlayer): void {
  if (!player.roomCode) return;
  const room = rooms.get(player.roomCode);
  player.roomCode = null;
  if (!room) return;

  const member = room.members.get(player.id);
  if (member?.vehicleId) {
    const v = room.vehicles.find((vh) => vh.id === member.vehicleId);
    if (v && v.driverId === player.id) {
      v.driverId = null;
      v.driverTeam = null;
      v.speed = 0;
    }
  }
  room.members.delete(player.id);

  if (room.members.size === 0) {
    rooms.delete(room.code);
  } else {
    if (room.hostId === player.id) {
      const nextHost = Array.from(room.members.values())[0];
      if (nextHost) {
        room.hostId = nextHost.id;
        nextHost.isHost = true;
      }
    }
    broadcastRoom(room, { type: 'room:state', room: serializeRoomState(room) });
  }
  broadcastPresence();
}

function joinRoom(player: ServerPlayer, room: RoomInstance): void {
  if (player.roomCode && player.roomCode !== room.code) {
    leaveCurrentRoom(player);
  }
  let member = room.members.get(player.id);
  if (!member) {
    if (room.members.size >= 8) {
      sendJson(player.ws, { type: 'error', message: 'Room is full (8/8 players).' });
      return;
    }
    const team = pickBalancedTeam(room);
    member = createRoomMember(player, room.mapId, team, room.members.size === 0);
    if (member.isHost) room.hostId = player.id;
    room.members.set(player.id, member);
  } else {
    member.connected = true;
    member.username = player.username;
    member.avatarId = player.avatarId;
  }
  player.roomCode = room.code;
  sendJson(player.ws, { type: 'room:joined', room: serializeRoomState(room) });
  broadcastRoom(room, { type: 'room:state', room: serializeRoomState(room) });
  broadcastPresence();
}

function tryMatchmaking(): void {
  const now = Date.now();
  for (const mode of ['control', 'skirmish'] as MatchMode[]) {
    const waiters = Array.from(matchmakingQueue.values())
      .filter((q) => q.mode === mode)
      .sort((a, b) => a.joinedAt - b.joinedAt);

    if (waiters.length === 0) continue;

    // 1. Try matching into an existing public lobby/match with close skill rating
    for (const entry of waiters) {
      const p = players.get(entry.playerId);
      if (!p || !p.connected) {
        matchmakingQueue.delete(entry.playerId);
        continue;
      }
      const waitSec = (now - entry.joinedAt) / 1000;
      const skillTolerance = 180 + waitSec * 60;

      const candidateRoom = Array.from(rooms.values()).find((r) => {
        if (r.isPrivate || r.mode !== mode || r.status === 'finished' || r.members.size >= 8) return false;
        const arr = Array.from(r.members.values());
        const avg = arr.length > 0 ? arr.reduce((s, m) => s + m.skillRating, 0) / arr.length : p.skillRating;
        return Math.abs(avg - p.skillRating) <= skillTolerance;
      });

      if (candidateRoom) {
        matchmakingQueue.delete(p.id);
        joinRoom(p, candidateRoom);
      }
    }

    // 2. If someone has waited >2.5s or >=2 players in queue with compatible skill, spin up a public room
    const remaining = Array.from(matchmakingQueue.values()).filter((q) => q.mode === mode);
    if (remaining.length >= 2) {
      const code = makeRoomCode();
      const first = players.get(remaining[0].playerId);
      if (first) {
        const initialMap = MAPS_CATALOG[Math.floor(Math.random() * MAPS_CATALOG.length)];
        const room: RoomInstance = {
          code,
          name: mode === 'control' ? `Control Arena #${code.slice(0, 3)}` : `Skirmish #${code.slice(0, 3)}`,
          isPrivate: false,
          mode,
          status: 'lobby',
          hostId: first.id,
          countdown: 0,
          timeRemaining: 180,
          scoreLimit: mode === 'skirmish' ? 15 : 200,
          mapId: initialMap.id,
          selectionMode: 'vote',
          voteOptions: pickVoteCandidates(initialMap.id, 3),
          votes: new Map(),
          rotationIndex: MAPS_CATALOG.indexOf(initialMap),
          matchesPlayed: 0,
          scores: { solar: 0, eclipse: 0 },
          winner: null,
          members: new Map(),
          vehicles: createInitialVehicles(initialMap.id),
          beacons: createInitialBeacons(initialMap.id),
          killCounter: 0,
          scoreTickAccum: 0,
          createdAt: now,
        };
        rooms.set(code, room);
        remaining.slice(0, 8).forEach((item) => {
          const pl = players.get(item.playerId);
          matchmakingQueue.delete(item.playerId);
          if (pl && pl.connected) joinRoom(pl, room);
        });
      }
    } else if (remaining.length === 1 && (now - remaining[0].joinedAt) > 2500) {
      const first = players.get(remaining[0].playerId);
      matchmakingQueue.delete(remaining[0].playerId);
      if (first && first.connected) {
        const code = makeRoomCode();
        const initialMap = MAPS_CATALOG[Math.floor(Math.random() * MAPS_CATALOG.length)];
        const room: RoomInstance = {
          code,
          name: mode === 'control' ? `Public Control #${code.slice(0, 3)}` : `Public Skirmish #${code.slice(0, 3)}`,
          isPrivate: false,
          mode,
          status: 'lobby',
          hostId: first.id,
          countdown: 0,
          timeRemaining: 180,
          scoreLimit: mode === 'skirmish' ? 15 : 200,
          mapId: initialMap.id,
          selectionMode: 'rotation',
          voteOptions: pickVoteCandidates(initialMap.id, 3),
          votes: new Map(),
          rotationIndex: MAPS_CATALOG.indexOf(initialMap),
          matchesPlayed: 0,
          scores: { solar: 0, eclipse: 0 },
          winner: null,
          members: new Map(),
          vehicles: createInitialVehicles(initialMap.id),
          beacons: createInitialBeacons(initialMap.id),
          killCounter: 0,
          scoreTickAccum: 0,
          createdAt: now,
        };
        rooms.set(code, room);
        joinRoom(first, room);
      }
    }
  }
}

async function bootstrap() {
  const app = express();
  app.use(express.json());

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, onlinePlayers: players.size, activeRooms: rooms.size });
  });

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', (ws) => {
    let activePlayerId: string | null = null;

    ws.on('message', (raw) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(String(raw)) as Record<string, unknown>;
      } catch {
        return;
      }

      const type = String(msg.type || '');

      if (type === 'auth:hello') {
        const reqId = typeof msg.playerId === 'string' && msg.playerId.trim() ? msg.playerId.trim().slice(0, 48) : `w_${Math.random().toString(36).slice(2, 10)}`;
        const username = typeof msg.username === 'string' && msg.username.trim() ? msg.username.trim().slice(0, 20) : `Warden_${reqId.slice(-4).toUpperCase()}`;
        const avatarId = Number.isFinite(Number(msg.avatarId)) ? Math.max(0, Math.min(5, Number(msg.avatarId))) : 0;
        const clientSkill = Number.isFinite(Number(msg.skillRating)) ? Math.max(400, Math.min(3000, Number(msg.skillRating))) : 1000;

        let p = players.get(reqId);
        if (!p) {
          p = {
            id: reqId,
            username,
            avatarId,
            skillRating: clientSkill,
            ws,
            connected: true,
            lastSeen: Date.now(),
            roomCode: null,
            pingMs: 20,
          };
          players.set(reqId, p);
        } else {
          p.ws = ws;
          p.connected = true;
          p.lastSeen = Date.now();
          p.username = username;
          p.avatarId = avatarId;
        }
        activePlayerId = p.id;

        // Reconnect into existing room if still active
        const existingRoom = p.roomCode ? rooms.get(p.roomCode) : null;
        if (existingRoom) {
          const member = existingRoom.members.get(p.id);
          if (member) {
            member.connected = true;
            member.username = p.username;
            member.avatarId = p.avatarId;
          }
          sendJson(ws, {
            type: 'auth:ack',
            profile: { id: p.id, username: p.username, avatarId: p.avatarId, skillRating: p.skillRating },
            reconnectedRoom: serializeRoomState(existingRoom),
          });
          broadcastRoom(existingRoom, { type: 'room:state', room: serializeRoomState(existingRoom) });
        } else {
          p.roomCode = null;
          sendJson(ws, {
            type: 'auth:ack',
            profile: { id: p.id, username: p.username, avatarId: p.avatarId, skillRating: p.skillRating },
            reconnectedRoom: null,
          });
        }
        broadcastPresence();
        return;
      }

      if (!activePlayerId) return;
      const player = players.get(activePlayerId);
      if (!player) return;
      player.lastSeen = Date.now();

      if (type === 'ping') {
        const ts = Number(msg.ts || 0);
        if (typeof msg.lastRtt === 'number' && Number.isFinite(msg.lastRtt)) {
          player.pingMs = Math.max(1, Math.min(999, Math.round(msg.lastRtt)));
          if (player.roomCode) {
            const r = rooms.get(player.roomCode);
            const m = r?.members.get(player.id);
            if (m) m.pingMs = player.pingMs;
          }
        }
        sendJson(ws, { type: 'pong', ts });
        return;
      }

      if (type === 'auth:profile') {
        if (typeof msg.username === 'string' && msg.username.trim()) {
          player.username = msg.username.trim().slice(0, 20);
        }
        if (Number.isFinite(Number(msg.avatarId))) {
          player.avatarId = Math.max(0, Math.min(5, Number(msg.avatarId)));
        }
        if (player.roomCode) {
          const r = rooms.get(player.roomCode);
          const m = r?.members.get(player.id);
          if (r && m) {
            m.username = player.username;
            m.avatarId = player.avatarId;
            broadcastRoom(r, { type: 'room:state', room: serializeRoomState(r) });
          }
        }
        broadcastPresence();
        return;
      }

      if (type === 'room:create') {
        const isPrivate = Boolean(msg.isPrivate);
        const mode: MatchMode = msg.mode === 'skirmish' ? 'skirmish' : 'control';
        const reqMapId = typeof msg.mapId === 'string' ? getMapById(msg.mapId).id : DEFAULT_MAP_ID;
        const reqSelMode: MapSelectionMode =
          msg.selectionMode === 'vote' || msg.selectionMode === 'random' || msg.selectionMode === 'rotation'
            ? msg.selectionMode
            : 'manual';
        const roomName = typeof msg.name === 'string' && msg.name.trim()
          ? msg.name.trim().slice(0, 28)
          : `${player.username}'s ${isPrivate ? 'Private' : 'Public'} Arena`;
        const code = makeRoomCode();
        const room: RoomInstance = {
          code,
          name: roomName,
          isPrivate,
          mode,
          status: 'lobby',
          hostId: player.id,
          countdown: 0,
          timeRemaining: 180,
          scoreLimit: mode === 'skirmish' ? 15 : 200,
          mapId: reqMapId,
          selectionMode: reqSelMode,
          voteOptions: pickVoteCandidates(reqMapId, 3),
          votes: new Map(),
          rotationIndex: Math.max(0, MAPS_CATALOG.findIndex((m) => m.id === reqMapId)),
          matchesPlayed: 0,
          scores: { solar: 0, eclipse: 0 },
          winner: null,
          members: new Map(),
          vehicles: createInitialVehicles(reqMapId),
          beacons: createInitialBeacons(reqMapId),
          killCounter: 0,
          scoreTickAccum: 0,
          createdAt: Date.now(),
        };
        rooms.set(code, room);
        matchmakingQueue.delete(player.id);
        joinRoom(player, room);
        return;
      }

      if (type === 'room:join') {
        const code = String(msg.code || '').trim().toUpperCase();
        const room = rooms.get(code);
        if (!room) {
          sendJson(ws, { type: 'error', message: `Room "${code}" not found.` });
          return;
        }
        matchmakingQueue.delete(player.id);
        joinRoom(player, room);
        return;
      }

      if (type === 'room:leave') {
        matchmakingQueue.delete(player.id);
        leaveCurrentRoom(player);
        sendJson(ws, { type: 'room:left' });
        return;
      }

      if (type === 'matchmaking:join') {
        const mode: MatchMode = msg.mode === 'skirmish' ? 'skirmish' : 'control';
        if (player.roomCode) leaveCurrentRoom(player);
        matchmakingQueue.set(player.id, { playerId: player.id, mode, joinedAt: Date.now() });
        sendJson(ws, { type: 'matchmaking:searching', mode });
        tryMatchmaking();
        return;
      }

      if (type === 'matchmaking:leave') {
        matchmakingQueue.delete(player.id);
        sendJson(ws, { type: 'matchmaking:cancelled' });
        return;
      }

      if (type === 'room:invite') {
        const targetId = String(msg.targetPlayerId || '');
        const target = players.get(targetId);
        if (!target || !target.connected || !player.roomCode) return;
        const room = rooms.get(player.roomCode);
        if (!room) return;
        sendJson(target.ws, {
          type: 'room:invited',
          fromName: player.username,
          roomCode: room.code,
          roomName: room.name,
          mode: room.mode,
        });
        return;
      }

      if (!player.roomCode) return;
      const room = rooms.get(player.roomCode);
      if (!room) return;
      const member = room.members.get(player.id);
      if (!member) return;

      if (type === 'room:team') {
        if (room.status !== 'lobby') return;
        const nextTeam: TeamId = msg.team === 'eclipse' ? 'eclipse' : 'solar';
        member.team = nextTeam;
        broadcastRoom(room, { type: 'room:state', room: serializeRoomState(room) });
        return;
      }

      if (type === 'room:set_map') {
        if (room.hostId !== player.id) return;
        if (room.status !== 'lobby' && room.status !== 'finished') return;
        if (typeof msg.mapId === 'string') {
          const valid = getMapById(msg.mapId);
          room.mapId = valid.id;
          room.rotationIndex = Math.max(0, MAPS_CATALOG.findIndex((m) => m.id === valid.id));
          room.vehicles = createInitialVehicles(valid.id);
          room.beacons = createInitialBeacons(valid.id);
        }
        if (
          msg.selectionMode === 'manual' ||
          msg.selectionMode === 'vote' ||
          msg.selectionMode === 'random' ||
          msg.selectionMode === 'rotation'
        ) {
          room.selectionMode = msg.selectionMode;
          if (msg.selectionMode === 'vote' && room.voteOptions.length === 0) {
            room.voteOptions = pickVoteCandidates(room.mapId, 3);
          }
        }
        if (msg.refreshVotes) {
          room.votes.clear();
          room.voteOptions = pickVoteCandidates(room.mapId, 3);
        }
        broadcastRoom(room, { type: 'room:state', room: serializeRoomState(room) });
        broadcastPresence();
        return;
      }

      if (type === 'room:vote_map') {
        if (room.status !== 'lobby' && room.status !== 'finished') return;
        const votedId = String(msg.mapId || '');
        if (!room.voteOptions.includes(votedId)) return;
        room.votes.set(player.id, votedId);
        broadcastRoom(room, { type: 'room:state', room: serializeRoomState(room) });
        return;
      }

      if (type === 'room:ready') {
        if (room.status !== 'lobby' && room.status !== 'countdown') return;
        member.ready = !member.ready;
        const allReady = room.members.size >= 1 && Array.from(room.members.values()).every((m) => m.ready);
        if (allReady && room.members.size >= 2 && room.status === 'lobby') {
          room.status = 'countdown';
          room.countdown = 3;
        } else if (!allReady && room.status === 'countdown') {
          room.status = 'lobby';
          room.countdown = 0;
        }
        broadcastRoom(room, { type: 'room:state', room: serializeRoomState(room) });
        return;
      }

      if (type === 'match:start') {
        if (room.hostId !== player.id) return;
        startRoomMatch(room);
        return;
      }

      if (type === 'match:rematch') {
        if (room.hostId !== player.id && room.status === 'finished') {
          member.ready = true;
          broadcastRoom(room, { type: 'room:state', room: serializeRoomState(room) });
          return;
        }
        if (room.status === 'finished') {
          startRoomMatch(room);
        }
        return;
      }

      // Live Gameplay Sync & Anti-Cheat Validation
      if (room.status !== 'in_match') return;

      if (type === 'player:state') {
        if (!member.alive) return;
        const now = Date.now();
        const seq = Number(msg.seq || 0);
        if (seq <= member.lastInputSeq && seq !== 0) return;
        member.lastInputSeq = seq;

        const dtSec = Math.max(0.016, Math.min(0.4, (now - member.lastInputTime) / 1000));
        member.lastInputTime = now;

        const nx = Number(msg.x);
        const ny = Number(msg.y);
        const nz = Number(msg.z);
        const nyaw = Number(msg.yaw);
        if (![nx, ny, nz, nyaw].every(Number.isFinite)) return;

        // Anti-cheat: speed & arena boundary clamp
        const maxSpeed = member.vehicleId ? 24 : 14.5;
        const maxDist = maxSpeed * dtSec + 2.8;
        const moveDist = Math.hypot(nx - member.x, nz - member.z);

        if (moveDist > maxDist) {
          member.violations++;
          sendJson(ws, {
            type: 'anticheat:reconcile',
            x: member.x,
            y: member.y,
            z: member.z,
            reason: 'Speed variance corrected by server',
          });
          return;
        }

        // Clamp within active map playable radius
        const mapLimit = getMapById(room.mapId).playableRadius + 2;
        const rad = Math.hypot(nx, nz);
        if (rad > mapLimit) {
          member.x = (nx / rad) * mapLimit;
          member.z = (nz / rad) * mapLimit;
        } else {
          member.x = nx;
          member.z = nz;
        }
        member.y = Math.max(-2, Math.min(28, ny));
        member.yaw = nyaw;
        member.vx = Number.isFinite(Number(msg.vx)) ? Number(msg.vx) : 0;
        member.vz = Number.isFinite(Number(msg.vz)) ? Number(msg.vz) : 0;
        member.weaponMode = msg.weaponMode === 'bow' ? 'bow' : 'blade';
        member.isAiming = Boolean(msg.isAiming);
        member.isCrouching = Boolean(msg.isCrouching);
        member.isSprinting = Boolean(msg.isSprinting);
        member.isGuarding = Boolean(msg.isGuarding);
        member.stance = typeof msg.stance === 'string' ? msg.stance.slice(0, 16) : 'idle';
        member.isJumping = Boolean(msg.isJumping);
        member.isProne = Boolean(msg.isProne);
        member.isReloading = Boolean(msg.isReloading);
        member.isSwitching = Boolean(msg.isSwitching);
        member.steerInput = Number.isFinite(Number(msg.steerInput)) ? Math.max(-1, Math.min(1, Number(msg.steerInput))) : 0;
        member.isBraking = Boolean(msg.isBraking);

        if (member.vehicleId) {
          const v = room.vehicles.find((vh) => vh.id === member.vehicleId);
          if (v && v.driverId === member.id) {
            v.x = member.x;
            v.y = member.y;
            v.z = member.z;
            v.yaw = member.yaw;
            v.speed = Math.hypot(member.vx, member.vz);
            v.steerInput = member.steerInput;
            v.isBraking = member.isBraking;
          }
        }
        return;
      }

      if (type === 'player:emote') {
        const validEmote =
          msg.emote === 'salute' || msg.emote === 'taunt' || msg.emote === 'victory' ? msg.emote : 'cheer';
        member.emote = validEmote;
        member.emoteSeq += 1;
        member.emoteTimer = 2.6;
        broadcastRoom(room, {
          type: 'player:emote',
          playerId: member.id,
          emote: validEmote,
          seq: member.emoteSeq,
        });
        return;
      }

      if (type === 'vehicle:toggle') {
        if (!member.alive) return;
        if (member.vehicleId) {
          const v = room.vehicles.find((vh) => vh.id === member.vehicleId);
          if (v && v.driverId === member.id) {
            v.driverId = null;
            v.driverTeam = null;
            v.speed = 0;
            v.steerInput = 0;
            v.isBraking = false;
          }
          member.vehicleId = null;
          sendJson(ws, { type: 'vehicle:mounted', vehicleId: null, vehicleName: null });
        } else {
          const near = room.vehicles.find((vh) => !vh.driverId && Math.hypot(vh.x - member.x, vh.z - member.z) < 4.5);
          if (near) {
            near.driverId = member.id;
            near.driverTeam = member.team;
            member.vehicleId = near.id;
            sendJson(ws, { type: 'vehicle:mounted', vehicleId: near.id, vehicleName: near.name });
          }
        }
        return;
      }

      if (type === 'combat:reload') {
        member.ammo = 6;
        return;
      }

      if (type === 'combat:attack') {
        if (!member.alive) return;
        const now = Date.now();
        const minCooldownMs = member.weaponMode === 'bow' ? 190 : 210;
        if (now - member.lastAttackTime < minCooldownMs) {
          member.violations++;
          sendJson(ws, { type: 'anticheat:warn', reason: 'Attack cooldown rate-limited' });
          return;
        }
        if (member.weaponMode === 'bow') {
          if (member.ammo <= 0) return;
          member.ammo -= 1;
        }
        member.lastAttackTime = now;
        member.attackAnimTimer = 0.28;

        const heavy = Boolean(msg.heavy);
        const dirX = Number.isFinite(Number(msg.dirX)) ? Number(msg.dirX) : Math.sin(member.yaw);
        const dirZ = Number.isFinite(Number(msg.dirZ)) ? Number(msg.dirZ) : Math.cos(member.yaw);
        const dirLen = Math.hypot(dirX, dirZ) || 1;
        const nx = dirX / dirLen;
        const nz = dirZ / dirLen;

        // Broadcast visual slash / bolt to room
        broadcastRoom(room, {
          type: 'combat:fx',
          attackerId: member.id,
          team: member.team,
          weaponMode: member.weaponMode,
          heavy,
          x: member.x,
          y: member.y,
          z: member.z,
          dirX: nx,
          dirZ: nz,
        });

        // Server-authoritative hit validation
        const maxRange = member.weaponMode === 'bow' ? 28 : 4.2;
        const minDot = member.weaponMode === 'bow' ? 0.86 : 0.2;
        const baseDmg = member.weaponMode === 'bow' ? (heavy ? 38 : 26) : (heavy ? 44 : 28);

        let bestTarget: RoomMemberState | null = null;
        let bestDist = maxRange;

        room.members.forEach((other) => {
          if (other.id === member.id || other.team === member.team || !other.alive || other.spawnShield > 0) return;
          const dx = other.x - member.x;
          const dz = other.z - member.z;
          const dist = Math.hypot(dx, dz);
          if (dist > maxRange || dist < 0.01) return;
          const dot = (dx / dist) * nx + (dz / dist) * nz;
          if (dot >= minDot && dist < bestDist) {
            bestDist = dist;
            bestTarget = other;
          }
        });

        if (bestTarget) {
          const target = bestTarget as RoomMemberState;
          const finalDmg = target.isGuarding ? Math.max(6, Math.round(baseDmg * 0.35)) : baseDmg;
          target.hp = Math.max(0, target.hp - finalDmg);
          target.damagedBy.set(member.id, Date.now());
          member.damageDealt += finalDmg;

          broadcastRoom(room, {
            type: 'combat:hit',
            attackerId: member.id,
            targetId: target.id,
            damage: finalDmg,
            targetHp: target.hp,
            x: target.x,
            y: target.y,
            z: target.z,
          });

          if (target.hp <= 0) {
            target.alive = false;
            target.respawnIn = 3.5;
            if (target.vehicleId) {
              const vh = room.vehicles.find((v) => v.id === target.vehicleId);
              if (vh && vh.driverId === target.id) {
                vh.driverId = null;
                vh.driverTeam = null;
                vh.speed = 0;
              }
              target.vehicleId = null;
            }
            target.deaths += 1;
            member.kills += 1;
            if (room.mode === 'skirmish') {
              room.scores[member.team] += 1;
            } else {
              room.scores[member.team] += 5;
            }

            // Credit assists within 6s
            const cutoff = Date.now() - 6000;
            target.damagedBy.forEach((ts, damagerId) => {
              if (damagerId !== member.id && ts >= cutoff) {
                const assister = room.members.get(damagerId);
                if (assister) assister.assists += 1;
              }
            });
            target.damagedBy.clear();

            room.killCounter += 1;
            broadcastRoom(room, {
              type: 'combat:kill',
              kill: {
                id: room.killCounter,
                killerName: member.username,
                killerTeam: member.team,
                victimName: target.username,
                victimTeam: target.team,
                weapon: member.weaponMode,
                timestamp: Date.now(),
              },
            });

            if (room.scores[member.team] >= room.scoreLimit) {
              finishRoomMatch(room);
            }
          }
        }
      }
    });

    ws.on('close', () => {
      if (!activePlayerId) return;
      const p = players.get(activePlayerId);
      if (!p) return;
      p.connected = false;
      p.ws = null;
      p.lastSeen = Date.now();
      matchmakingQueue.delete(p.id);
      if (p.roomCode) {
        const room = rooms.get(p.roomCode);
        const m = room?.members.get(p.id);
        if (room && m) {
          m.connected = false;
          broadcastRoom(room, { type: 'room:state', room: serializeRoomState(room) });
        }
      }
      broadcastPresence();
    });
  });

  // Authoritative 20Hz Simulation & Sync Tick
  let lastTick = Date.now();
  setInterval(() => {
    const now = Date.now();
    const dt = Math.min(0.15, (now - lastTick) / 1000);
    lastTick = now;

    tryMatchmaking();

    // Cleanup disconnected players after 45s grace window (reconnection support)
    players.forEach((p, id) => {
      if (!p.connected && now - p.lastSeen > 45000) {
        leaveCurrentRoom(p);
        players.delete(id);
      }
    });

    rooms.forEach((room) => {
      if (room.status === 'countdown') {
        room.countdown -= dt;
        if (room.countdown <= 0) {
          startRoomMatch(room);
        }
        return;
      }

      if (room.status !== 'in_match') return;

      // Match timer
      room.timeRemaining -= dt;
      if (room.timeRemaining <= 0) {
        finishRoomMatch(room);
        return;
      }

      // Respawn & spawn shield updates
      let solarIdx = 0;
      let eclipseIdx = 0;
      room.members.forEach((m) => {
        if (m.attackAnimTimer > 0) m.attackAnimTimer = Math.max(0, m.attackAnimTimer - dt);
        if (m.emoteTimer > 0) {
          m.emoteTimer = Math.max(0, m.emoteTimer - dt);
          if (m.emoteTimer === 0) m.emote = null;
        }
        if (m.spawnShield > 0) m.spawnShield = Math.max(0, m.spawnShield - dt);
        if (!m.alive) {
          m.respawnIn -= dt;
          if (m.respawnIn <= 0) {
            const idx = m.team === 'solar' ? solarIdx++ : eclipseIdx++;
            const sp = spawnCoordsForTeam(room.mapId, m.team, idx);
            m.alive = true;
            m.hp = m.maxHp;
            m.ammo = 6;
            m.respawnIn = 0;
            m.spawnShield = 2.0;
            m.x = sp.x;
            m.y = 0.4;
            m.z = sp.z;
            m.yaw = sp.yaw;
            const pl = players.get(m.id);
            sendJson(pl?.ws ?? null, {
              type: 'player:respawn',
              x: sp.x,
              y: 0.4,
              z: sp.z,
              yaw: sp.yaw,
            });
          }
        }
      });

      // Capture Beacons simulation
      for (const b of room.beacons) {
        let solarIn = 0;
        let eclipseIn = 0;
        const solarCapturers: RoomMemberState[] = [];
        const eclipseCapturers: RoomMemberState[] = [];

        room.members.forEach((m) => {
          if (!m.alive) return;
          if (Math.hypot(m.x - b.x, m.z - b.z) <= 6.8) {
            if (m.team === 'solar') {
              solarIn++;
              solarCapturers.push(m);
            } else {
              eclipseIn++;
              eclipseCapturers.push(m);
            }
          }
        });

        const net = solarIn - eclipseIn;
        if (net !== 0) {
          b.capturingTeam = net > 0 ? 'solar' : 'eclipse';
          const prevOwner = b.owner;
          b.progress = Math.max(-100, Math.min(100, b.progress + net * 24 * dt));
          if (b.progress >= 100 && prevOwner !== 'solar') {
            b.owner = 'solar';
            solarCapturers.forEach((m) => (m.captures += 1));
            room.scores.solar += 10;
          } else if (b.progress <= -100 && prevOwner !== 'eclipse') {
            b.owner = 'eclipse';
            eclipseCapturers.forEach((m) => (m.captures += 1));
            room.scores.eclipse += 10;
          } else if (Math.abs(b.progress) < 15) {
            b.owner = 'neutral';
          }
        } else {
          b.capturingTeam = null;
        }
      }

      // Passive objective score tick for Control mode
      if (room.mode === 'control') {
        room.scoreTickAccum += dt;
        if (room.scoreTickAccum >= 1.0) {
          room.scoreTickAccum -= 1.0;
          for (const b of room.beacons) {
            if (b.owner === 'solar') room.scores.solar += 2;
            else if (b.owner === 'eclipse') room.scores.eclipse += 2;
          }
          if (room.scores.solar >= room.scoreLimit || room.scores.eclipse >= room.scoreLimit) {
            finishRoomMatch(room);
            return;
          }
        }
      }

      // Broadcast authoritative world snapshot
      const snapshot = {
        type: 'world:snapshot',
        timeRemaining: Math.max(0, Math.ceil(room.timeRemaining)),
        scores: room.scores,
        players: Array.from(room.members.values()).map((m) => ({
          id: m.id,
          username: m.username,
          avatarId: m.avatarId,
          team: m.team,
          x: Number(m.x.toFixed(3)),
          y: Number(m.y.toFixed(3)),
          z: Number(m.z.toFixed(3)),
          yaw: Number(m.yaw.toFixed(3)),
          vx: Number(m.vx.toFixed(2)),
          vz: Number(m.vz.toFixed(2)),
          hp: Math.ceil(m.hp),
          maxHp: m.maxHp,
          alive: m.alive,
          weaponMode: m.weaponMode,
          isAiming: m.isAiming,
          isCrouching: m.isCrouching,
          isSprinting: m.isSprinting,
          isGuarding: m.isGuarding,
          attacking: m.attackAnimTimer > 0,
          vehicleId: m.vehicleId,
          stance: m.stance,
          isJumping: m.isJumping,
          isProne: m.isProne,
          isReloading: m.isReloading,
          isSwitching: m.isSwitching,
          emote: m.emote,
          emoteSeq: m.emoteSeq,
          steerInput: m.steerInput,
          isBraking: m.isBraking,
        })),
        vehicles: room.vehicles,
        beacons: room.beacons,
        members: serializeRoomState(room).members,
      };
      broadcastRoom(room, snapshot);
    });
  }, 50);

  // Vite middleware in dev, static dist in prod
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.join(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Ashenvale server listening on http://0.0.0.0:${PORT}`);
  });
}

bootstrap().catch((err) => {
  console.error('Server failed to start:', err);
  process.exit(1);
});
