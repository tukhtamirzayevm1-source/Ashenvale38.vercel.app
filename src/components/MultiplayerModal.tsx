import React, { useMemo, useState } from 'react';
import {
  Check,
  CloudSun,
  Compass,
  Copy,
  Crown,
  Dices,
  Globe,
  Layers,
  Lock,
  Map as MapIcon,
  RefreshCw,
  Search,
  Shield,
  Swords,
  UserPlus,
  Users,
  Vote,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import type {
  ConnectionStatus,
  MapCategory,
  MapDefinition,
  MapSelectionMode,
  MapSizeCategory,
  MatchMode,
  OnlinePlayerSummary,
  PlayerProfile,
  RoomState,
  RoomSummary,
  TeamId,
} from '../types/game';
import { DEFAULT_MAP_ID, MAPS_CATALOG, getMapById, getNextRotationMapId } from '../game/mapsCatalog';
import type { RoomInvitePayload } from '../services/multiplayerClient';
import { MapPreviewArt } from './MapPreviewArt';
import { WardenAvatar } from './WardenAvatar';

interface MultiplayerModalProps {
  open: boolean;
  status: ConnectionStatus;
  pingMs: number;
  profile: PlayerProfile;
  onlinePlayers: OnlinePlayerSummary[];
  publicRooms: RoomSummary[];
  currentRoom: RoomState | null;
  searchingMode: MatchMode | null;
  pendingInvite: RoomInvitePayload | null;
  errorMsg: string | null;
  onClose: () => void;
  onUpdateProfile: (username: string, avatarId: number) => void;
  onJoinMatchmaking: (mode: MatchMode) => void;
  onCancelMatchmaking: () => void;
  onCreateRoom: (
    name: string,
    isPrivate: boolean,
    mode: MatchMode,
    mapId?: string,
    selectionMode?: MapSelectionMode,
  ) => void;
  onJoinRoom: (code: string) => void;
  onLeaveRoom: () => void;
  onSwitchTeam: (team: TeamId) => void;
  onToggleReady: () => void;
  onStartMatch: () => void;
  onInvitePlayer: (playerId: string) => void;
  onSetRoomMap: (payload: { mapId?: string; selectionMode?: MapSelectionMode; refreshVotes?: boolean }) => void;
  onVoteMap: (mapId: string) => void;
  onAcceptInvite: () => void;
  onDismissInvite: () => void;
}

const SELECTION_MODE_META: { id: MapSelectionMode; label: string; desc: string }[] = [
  { id: 'manual', label: 'Host Pick', desc: 'Host chooses the arena' },
  { id: 'vote', label: 'Map Vote', desc: 'Players vote from 3 arenas' },
  { id: 'random', label: 'Random', desc: 'Random arena each match' },
  { id: 'rotation', label: 'Rotation', desc: 'Cycles all 24 maps' },
];

const CATEGORY_TABS: { id: 'all' | MapCategory; label: string }[] = [
  { id: 'all', label: 'All (24)' },
  { id: 'urban', label: 'Urban' },
  { id: 'nature', label: 'Nature' },
  { id: 'tactical', label: 'Tactical' },
  { id: 'scifi', label: 'Sci-Fi' },
];

function difficultyBadgeClass(diff: MapDefinition['difficulty']): string {
  switch (diff) {
    case 'Casual':
      return 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40';
    case 'Tactical':
      return 'bg-sky-500/20 text-sky-300 border-sky-500/40';
    case 'Competitive':
      return 'bg-amber-500/20 text-amber-300 border-amber-500/40';
    case 'Hardcore':
      return 'bg-rose-500/20 text-rose-300 border-rose-500/40';
  }
}

export const MultiplayerModal: React.FC<MultiplayerModalProps> = ({
  open,
  status,
  pingMs,
  profile,
  onlinePlayers,
  publicRooms,
  currentRoom,
  searchingMode,
  pendingInvite,
  errorMsg,
  onClose,
  onUpdateProfile,
  onJoinMatchmaking,
  onCancelMatchmaking,
  onCreateRoom,
  onJoinRoom,
  onLeaveRoom,
  onSwitchTeam,
  onToggleReady,
  onStartMatch,
  onInvitePlayer,
  onSetRoomMap,
  onVoteMap,
  onAcceptInvite,
  onDismissInvite,
}) => {
  const [tab, setTab] = useState<'play' | 'players'>('play');
  const [nameInput, setNameInput] = useState(profile.username);
  const [avatarInput, setAvatarInput] = useState(profile.avatarId);
  const [roomNameInput, setRoomNameInput] = useState('');
  const [roomMode, setRoomMode] = useState<MatchMode>('control');
  const [roomPrivate, setRoomPrivate] = useState(false);
  const [createMapId, setCreateMapId] = useState(DEFAULT_MAP_ID);
  const [createSelectionMode, setCreateSelectionMode] = useState<MapSelectionMode>('vote');
  const [joinCode, setJoinCode] = useState('');
  const [copiedCode, setCopiedCode] = useState(false);

  // Map Browser Drawer State (shared for Create Room & Active Lobby)
  const [mapBrowserTarget, setMapBrowserTarget] = useState<'create' | 'lobby' | null>(null);
  const [catFilter, setCatFilter] = useState<'all' | MapCategory>('all');
  const [sizeFilter, setSizeFilter] = useState<'all' | MapSizeCategory>('all');
  const [mapSearch, setMapSearch] = useState('');

  const filteredMaps = useMemo(() => {
    const q = mapSearch.trim().toLowerCase();
    return MAPS_CATALOG.filter((m) => {
      if (catFilter !== 'all' && m.category !== catFilter) return false;
      if (sizeFilter !== 'all' && m.sizeCategory !== sizeFilter) return false;
      if (!q) return true;
      return (
        m.name.toLowerCase().includes(q) ||
        m.environment.toLowerCase().includes(q) ||
        m.weatherLabel.toLowerCase().includes(q) ||
        m.strategy.toLowerCase().includes(q)
      );
    });
  }, [catFilter, sizeFilter, mapSearch]);

  if (!open) return null;

  const isHost = currentRoom?.hostId === profile.id;
  const selfMember = currentRoom?.members.find((m) => m.id === profile.id);
  const solarTeam = currentRoom?.members.filter((m) => m.team === 'solar') ?? [];
  const eclipseTeam = currentRoom?.members.filter((m) => m.team === 'eclipse') ?? [];

  const activeLobbyMap = currentRoom ? getMapById(currentRoom.mapId) : getMapById(createMapId);
  const createSelectedMap = getMapById(createMapId);
  const nextRotMap = currentRoom ? getMapById(getNextRotationMapId(currentRoom.mapId).mapId) : null;

  const voteCounts: Record<string, number> = {};
  if (currentRoom) {
    Object.values(currentRoom.votes).forEach((mid) => {
      voteCounts[mid] = (voteCounts[mid] ?? 0) + 1;
    });
  }
  const myVoteMapId = currentRoom ? currentRoom.votes[profile.id] : undefined;

  const handleCopyInvite = () => {
    if (!currentRoom) return;
    const shareUrl = `${window.location.origin}${window.location.pathname}?room=${currentRoom.code}`;
    navigator.clipboard?.writeText(shareUrl).catch(() => {});
    setCopiedCode(true);
    window.setTimeout(() => setCopiedCode(false), 1800);
  };

  const handlePickMapFromBrowser = (mapId: string) => {
    if (mapBrowserTarget === 'create') {
      setCreateMapId(mapId);
    } else if (mapBrowserTarget === 'lobby' && isHost) {
      onSetRoomMap({ mapId, selectionMode: 'manual' });
    }
    setMapBrowserTarget(null);
  };

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center bg-black/84 p-3 sm:p-5">
      <div className="bg-stone-900 border border-stone-700/80 rounded-2xl w-full max-w-5xl max-h-[92vh] overflow-y-auto shadow-2xl animate-modal-spring">
        {/* Header Bar with Connection Indicator & Profile */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 border-b border-stone-800">
          <div className="flex items-center gap-3">
            <WardenAvatar avatarId={profile.avatarId} size="md" />
            <div>
              <div className="flex items-center gap-2">
                <h2 className="font-display text-lg sm:text-xl font-bold text-stone-100">
                  Multiplayer Arena
                </h2>
                <span
                  className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-mono-num border ${
                    status === 'connected'
                      ? 'bg-emerald-950/70 border-emerald-500/50 text-emerald-300'
                      : status === 'reconnecting' || status === 'connecting'
                        ? 'bg-amber-950/70 border-amber-500/50 text-amber-300'
                        : 'bg-rose-950/70 border-rose-500/50 text-rose-300'
                  }`}
                >
                  {status === 'connected' ? <Wifi className="w-3 h-3" /> : <WifiOff className="w-3 h-3" />}
                  {status === 'connected' ? `${pingMs}ms` : status === 'reconnecting' ? 'Reconnecting' : 'Connecting'}
                </span>
              </div>
              <p className="text-xs text-stone-400">
                {profile.username} · Skill Rating{' '}
                <span className="font-mono-num text-amber-400">{profile.skillRating}</span> ·{' '}
                {onlinePlayers.length} Online · {MAPS_CATALOG.length} Maps
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg bg-stone-800 hover:bg-stone-700 text-stone-300 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Pending Invite Banner */}
        {pendingInvite && (
          <div className="mx-5 mt-4 p-3.5 rounded-xl bg-sky-950/60 border border-sky-500/50 flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs text-sky-100">
              <span className="font-semibold text-sky-300">{pendingInvite.fromName}</span> invited you to{' '}
              <span className="font-semibold">{pendingInvite.roomName}</span> ({pendingInvite.mode.toUpperCase()} · {pendingInvite.roomCode})
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={onAcceptInvite}
                className="px-3 py-1.5 rounded-lg bg-sky-500 hover:bg-sky-400 text-stone-950 text-xs font-semibold cursor-pointer"
              >
                Join Match
              </button>
              <button
                type="button"
                onClick={onDismissInvite}
                className="px-3 py-1.5 rounded-lg bg-stone-800 text-stone-300 text-xs cursor-pointer"
              >
                Decline
              </button>
            </div>
          </div>
        )}

        {errorMsg && (
          <div className="mx-5 mt-3 px-4 py-2 rounded-lg bg-rose-950/70 border border-rose-500/50 text-xs text-rose-200">
            {errorMsg}
          </div>
        )}

        {/* Map Catalog Browser Drawer (24 Maps) */}
        {mapBrowserTarget ? (
          <div className="p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="font-display text-base sm:text-lg font-bold text-stone-100 flex items-center gap-2">
                  <MapIcon className="w-4 h-4 text-amber-400" />
                  Select Multiplayer Map ({filteredMaps.length} of {MAPS_CATALOG.length})
                </h3>
                <p className="text-xs text-stone-400">
                  Every arena features custom architecture, terrain, lighting, weather, and tactical playstyles.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setMapBrowserTarget(null)}
                className="px-3.5 py-1.5 rounded-lg bg-stone-800 hover:bg-stone-700 border border-stone-600 text-xs font-medium text-stone-200 cursor-pointer"
              >
                Back
              </button>
            </div>

            {/* Category, Size & Search Filters */}
            <div className="flex flex-wrap items-center justify-between gap-2.5 bg-stone-950/80 border border-stone-800 rounded-xl p-3">
              <div className="flex flex-wrap gap-1.5">
                {CATEGORY_TABS.map((ct) => (
                  <button
                    key={ct.id}
                    type="button"
                    onClick={() => setCatFilter(ct.id)}
                    className={`px-3 py-1 rounded-lg text-xs font-medium cursor-pointer ${
                      catFilter === ct.id
                        ? 'bg-amber-500 text-stone-950 font-semibold'
                        : 'bg-stone-900 text-stone-300 border border-stone-800 hover:bg-stone-800'
                    }`}
                  >
                    {ct.label}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="flex gap-1 bg-stone-900 p-1 rounded-lg border border-stone-800">
                  {(['all', 'small', 'medium', 'large'] as const).map((sz) => (
                    <button
                      key={sz}
                      type="button"
                      onClick={() => setSizeFilter(sz)}
                      className={`px-2 py-0.5 rounded text-[11px] capitalize cursor-pointer ${
                        sizeFilter === sz ? 'bg-sky-500 text-stone-950 font-semibold' : 'text-stone-400'
                      }`}
                    >
                      {sz}
                    </button>
                  ))}
                </div>
                <input
                  type="text"
                  value={mapSearch}
                  onChange={(e) => setMapSearch(e.target.value)}
                  placeholder="Search map or weather..."
                  className="px-3 py-1 rounded-lg bg-stone-900 border border-stone-700 text-xs text-stone-100 w-44 focus:outline-none focus:border-amber-400"
                />
              </div>
            </div>

            {/* 24-Map Card Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 max-h-[54vh] overflow-y-auto pr-1">
              {filteredMaps.map((m) => {
                const isSelected =
                  mapBrowserTarget === 'create' ? m.id === createMapId : m.id === currentRoom?.mapId;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => handlePickMapFromBrowser(m.id)}
                    className={`text-left rounded-xl overflow-hidden border transition-colors cursor-pointer bg-stone-950/90 ${
                      isSelected
                        ? 'border-amber-400 ring-2 ring-amber-400/35'
                        : 'border-stone-800 hover:border-stone-600'
                    }`}
                  >
                    <div className="relative h-28 w-full overflow-hidden">
                      <MapPreviewArt map={m} />
                      <div className="absolute top-2 left-2 flex gap-1">
                        <span className="px-1.5 py-0.5 rounded bg-stone-950/85 text-[10px] font-medium text-stone-200 border border-stone-700/70">
                          {m.weatherLabel} · {m.lightingLabel}
                        </span>
                      </div>
                      <div className="absolute top-2 right-2">
                        <span className={`px-1.5 py-0.5 rounded text-[10px] font-semibold border ${difficultyBadgeClass(m.difficulty)}`}>
                          {m.difficulty}
                        </span>
                      </div>
                      <div className="absolute bottom-1.5 left-2 right-2 flex items-end justify-between">
                        <span className="text-xs font-bold text-stone-50 drop-shadow">{m.name}</span>
                        <span className="text-[10px] font-mono-num uppercase px-1.5 py-0.5 rounded bg-stone-950/80 text-amber-300">
                          {m.sizeCategory}
                        </span>
                      </div>
                    </div>
                    <div className="p-2.5 space-y-1">
                      <div className="flex items-center justify-between text-[11px] text-stone-300">
                        <span className="font-medium text-stone-200">{m.environment}</span>
                        <span className="font-mono-num text-stone-400">{m.playerCountLabel}</span>
                      </div>
                      <div className="flex items-center justify-between text-[10px] text-stone-400">
                        <span className="text-sky-300">{m.recommendedMode === 'control' ? 'Relic Control' : 'Team Skirmish'}</span>
                        <span className="text-amber-300 font-medium">{m.strategy}</span>
                      </div>
                      <p className="text-[11px] text-stone-400 line-clamp-2 leading-snug pt-0.5">
                        {m.strategyTip}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        ) : (
          <div className="p-5 space-y-5">
            {/* Active Room Lobby View */}
            {currentRoom ? (
              <div className="space-y-4">
                <div className="bg-stone-950/85 border border-stone-800 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      {currentRoom.isPrivate ? (
                        <Lock className="w-4 h-4 text-amber-400" />
                      ) : (
                        <Globe className="w-4 h-4 text-emerald-400" />
                      )}
                      <h3 className="text-base font-bold text-stone-100">{currentRoom.name}</h3>
                      <span className="font-mono-num text-xs px-2 py-0.5 rounded bg-stone-800 text-amber-300 border border-stone-700">
                        {currentRoom.code}
                      </span>
                    </div>
                    <p className="text-xs text-stone-400 mt-1">
                      Mode: {currentRoom.mode === 'control' ? 'Relic Control (Capture + Kills)' : 'Team Skirmish'} ·{' '}
                      {currentRoom.status === 'countdown'
                        ? `Launching in ${currentRoom.countdown}s...`
                        : `${currentRoom.members.length}/8 Players`}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={handleCopyInvite}
                      className="px-3 py-1.5 rounded-lg bg-stone-800 hover:bg-stone-700 border border-stone-700 text-xs text-stone-200 flex items-center gap-1.5 cursor-pointer"
                    >
                      {copiedCode ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5 text-sky-400" />}
                      {copiedCode ? 'Invite Copied!' : 'Copy Invite Link'}
                    </button>
                    <button
                      type="button"
                      onClick={onLeaveRoom}
                      className="px-3 py-1.5 rounded-lg bg-rose-950/70 hover:bg-rose-900/80 border border-rose-800/60 text-xs text-rose-200 cursor-pointer"
                    >
                      Leave Room
                    </button>
                  </div>
                </div>

                {/* Map Preview & Selection / Voting Section */}
                <div className="bg-stone-950/85 border border-stone-800 rounded-xl p-4 space-y-4">
                  <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-center">
                    {/* Featured Map Artwork */}
                    <div className="md:col-span-5 relative h-36 sm:h-40 rounded-xl overflow-hidden border border-stone-700/80">
                      <MapPreviewArt map={activeLobbyMap} />
                      <div className="absolute top-2.5 left-2.5 flex items-center gap-1.5">
                        <span className="px-2 py-0.5 rounded bg-stone-950/85 border border-stone-700 text-[11px] font-medium text-stone-100 flex items-center gap-1">
                          <CloudSun className="w-3 h-3 text-amber-400" />
                          {activeLobbyMap.weatherLabel} · {activeLobbyMap.lightingLabel}
                        </span>
                      </div>
                      <div className="absolute top-2.5 right-2.5">
                        <span className={`px-2 py-0.5 rounded text-[11px] font-semibold border ${difficultyBadgeClass(activeLobbyMap.difficulty)}`}>
                          {activeLobbyMap.difficulty}
                        </span>
                      </div>
                      <div className="absolute bottom-2 left-3 right-3 flex items-end justify-between">
                        <div>
                          <p className="font-display text-sm sm:text-base font-bold text-stone-50 drop-shadow">
                            {activeLobbyMap.name}
                          </p>
                          <p className="text-[11px] text-stone-300 drop-shadow">{activeLobbyMap.subtitle}</p>
                        </div>
                      </div>
                    </div>

                    {/* Map Specs & Host Controls */}
                    <div className="md:col-span-7 space-y-3">
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                        <div className="bg-stone-900/90 border border-stone-800 rounded-lg px-2.5 py-2">
                          <p className="text-[10px] text-stone-400 uppercase">Environment</p>
                          <p className="font-semibold text-stone-100 truncate">{activeLobbyMap.environment}</p>
                        </div>
                        <div className="bg-stone-900/90 border border-stone-800 rounded-lg px-2.5 py-2">
                          <p className="text-[10px] text-stone-400 uppercase">Players</p>
                          <p className="font-mono-num font-semibold text-stone-100">{activeLobbyMap.playerCountLabel}</p>
                        </div>
                        <div className="bg-stone-900/90 border border-stone-800 rounded-lg px-2.5 py-2">
                          <p className="text-[10px] text-stone-400 uppercase">Best Mode</p>
                          <p className="font-semibold text-sky-300">
                            {activeLobbyMap.recommendedMode === 'control' ? 'Relic Control' : 'Team Skirmish'}
                          </p>
                        </div>
                        <div className="bg-stone-900/90 border border-stone-800 rounded-lg px-2.5 py-2">
                          <p className="text-[10px] text-stone-400 uppercase">Strategy</p>
                          <p className="font-semibold text-amber-300">{activeLobbyMap.strategy}</p>
                        </div>
                      </div>

                      <p className="text-xs text-stone-300 bg-stone-900/70 border border-stone-800/90 rounded-lg px-3 py-2 flex items-start gap-2">
                        <Compass className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                        <span>{activeLobbyMap.strategyTip}</span>
                      </p>

                      {/* Selection Mode Controls */}
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-[11px] text-stone-400 mr-1">Map Rule:</span>
                          {SELECTION_MODE_META.map((sm) => (
                            <button
                              key={sm.id}
                              type="button"
                              disabled={!isHost || currentRoom.status !== 'lobby'}
                              onClick={() => onSetRoomMap({ selectionMode: sm.id })}
                              title={sm.desc}
                              className={`px-2.5 py-1 rounded-md text-[11px] font-medium border cursor-pointer disabled:cursor-default ${
                                currentRoom.selectionMode === sm.id
                                  ? 'bg-amber-500/20 border-amber-400 text-amber-200 font-semibold'
                                  : 'bg-stone-900 border-stone-800 text-stone-400 hover:text-stone-200'
                              }`}
                            >
                              {sm.label}
                            </button>
                          ))}
                        </div>

                        {isHost && currentRoom.status === 'lobby' && (
                          <button
                            type="button"
                            onClick={() => setMapBrowserTarget('lobby')}
                            className="px-3 py-1.5 rounded-lg bg-sky-500 hover:bg-sky-400 text-stone-950 font-semibold text-xs flex items-center gap-1.5 cursor-pointer"
                          >
                            <Layers className="w-3.5 h-3.5" />
                            Browse 24 Maps
                          </button>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Interactive Vote Panel (when selectionMode === 'vote') */}
                  {currentRoom.selectionMode === 'vote' && (
                    <div className="pt-3 border-t border-stone-800/80 space-y-2.5">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-stone-200 flex items-center gap-1.5">
                          <Vote className="w-4 h-4 text-amber-400" />
                          Vote for Match Map
                        </span>
                        {isHost && currentRoom.status === 'lobby' && (
                          <button
                            type="button"
                            onClick={() => onSetRoomMap({ refreshVotes: true })}
                            className="px-2.5 py-1 rounded bg-stone-800 hover:bg-stone-700 text-[11px] text-stone-200 flex items-center gap-1 cursor-pointer"
                          >
                            <RefreshCw className="w-3 h-3 text-sky-400" />
                            Reroll Candidates
                          </button>
                        )}
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                        {currentRoom.voteOptions.map((cid) => {
                          const cm = getMapById(cid);
                          const count = voteCounts[cid] ?? 0;
                          const voted = myVoteMapId === cid;
                          return (
                            <button
                              key={cid}
                              type="button"
                              onClick={() => onVoteMap(cid)}
                              className={`text-left rounded-xl overflow-hidden border transition-colors cursor-pointer bg-stone-900/90 ${
                                voted
                                  ? 'border-amber-400 ring-2 ring-amber-400/35'
                                  : 'border-stone-800 hover:border-stone-600'
                              }`}
                            >
                              <div className="relative h-20 w-full overflow-hidden">
                                <MapPreviewArt map={cm} />
                                <span className="absolute top-1.5 right-1.5 px-2 py-0.5 rounded-full bg-stone-950/90 border border-stone-700 font-mono-num text-[10px] font-bold text-amber-300">
                                  {count} {count === 1 ? 'vote' : 'votes'}
                                </span>
                                <span className="absolute bottom-1 left-2 text-xs font-bold text-stone-50 drop-shadow">
                                  {cm.name}
                                </span>
                              </div>
                              <div className="px-2.5 py-1.5 flex items-center justify-between text-[10px] text-stone-300">
                                <span>{cm.environment}</span>
                                <span className="text-sky-300">{cm.weatherLabel}</span>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {currentRoom.selectionMode === 'rotation' && nextRotMap && (
                    <div className="pt-2 border-t border-stone-800/80 flex items-center justify-between text-xs text-stone-300">
                      <span className="flex items-center gap-1.5">
                        <RefreshCw className="w-3.5 h-3.5 text-emerald-400" />
                        Auto-Rotation Active · Next map after this match:{' '}
                        <strong className="text-stone-100">{nextRotMap.name}</strong> ({nextRotMap.weatherLabel})
                      </span>
                    </div>
                  )}

                  {currentRoom.selectionMode === 'random' && (
                    <div className="pt-2 border-t border-stone-800/80 flex items-center gap-2 text-xs text-stone-300">
                      <Dices className="w-3.5 h-3.5 text-sky-400" />
                      <span>Random Map Mode: One of the 24 arenas will be rolled automatically when the match begins.</span>
                    </div>
                  )}
                </div>

                {/* Team Rosters */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {(['solar', 'eclipse'] as TeamId[]).map((teamId) => {
                    const list = teamId === 'solar' ? solarTeam : eclipseTeam;
                    const isSolar = teamId === 'solar';
                    return (
                      <div
                        key={teamId}
                        className={`rounded-xl border p-4 bg-stone-950/75 ${
                          isSolar ? 'border-amber-500/40' : 'border-rose-500/40'
                        }`}
                      >
                        <div className="flex items-center justify-between mb-3">
                          <span className={`text-sm font-bold flex items-center gap-1.5 ${isSolar ? 'text-amber-300' : 'text-rose-300'}`}>
                            {isSolar ? <Shield className="w-4 h-4" /> : <Swords className="w-4 h-4" />}
                            {isSolar ? 'Solar Wardens' : 'Eclipse Vanguard'} ({list.length}/4)
                          </span>
                          {selfMember && selfMember.team !== teamId && currentRoom.status === 'lobby' && (
                            <button
                              type="button"
                              onClick={() => onSwitchTeam(teamId)}
                              className="px-2.5 py-1 rounded bg-stone-800 hover:bg-stone-700 text-[11px] text-stone-200 cursor-pointer"
                            >
                              Switch Team
                            </button>
                          )}
                        </div>

                        <div className="space-y-2">
                          {list.length === 0 ? (
                            <p className="text-xs text-stone-500 py-3 text-center border border-dashed border-stone-800 rounded-lg">
                              Waiting for Wardens...
                            </p>
                          ) : (
                            list.map((m) => (
                              <div
                                key={m.id}
                                className="flex items-center justify-between bg-stone-900/90 border border-stone-800 rounded-lg px-3 py-2"
                              >
                                <div className="flex items-center gap-2.5">
                                  <WardenAvatar avatarId={m.avatarId} size="sm" team={teamId} />
                                  <div>
                                    <div className="text-xs font-semibold text-stone-100 flex items-center gap-1.5">
                                      {m.username}
                                      {m.isHost && <Crown className="w-3.5 h-3.5 text-amber-400" />}
                                    </div>
                                    <div className="text-[11px] text-stone-400 font-mono-num">
                                      SR {m.skillRating} · {m.pingMs}ms
                                    </div>
                                  </div>
                                </div>
                                <span
                                  className={`px-2 py-0.5 rounded text-[11px] font-semibold ${
                                    m.ready
                                      ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                                      : 'bg-stone-800 text-stone-400'
                                  }`}
                                >
                                  {m.ready ? 'Ready' : 'Not Ready'}
                                </span>
                              </div>
                            ))
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Invite Online Friends directly into this Lobby */}
                {onlinePlayers.filter((op) => op.id !== profile.id && op.roomCode !== currentRoom.code).length > 0 && (
                  <div className="bg-stone-950/70 border border-stone-800 rounded-xl p-3.5">
                    <p className="text-xs font-semibold text-stone-300 mb-2">Invite Online Players</p>
                    <div className="flex flex-wrap gap-2">
                      {onlinePlayers
                        .filter((op) => op.id !== profile.id && op.roomCode !== currentRoom.code)
                        .map((op) => (
                          <button
                            key={op.id}
                            type="button"
                            onClick={() => onInvitePlayer(op.id)}
                            className="px-2.5 py-1.5 rounded-lg bg-stone-900 hover:bg-stone-800 border border-stone-700 text-xs text-stone-200 flex items-center gap-1.5 cursor-pointer"
                          >
                            <UserPlus className="w-3.5 h-3.5 text-sky-400" />
                            <span>{op.username}</span>
                          </button>
                        ))}
                    </div>
                  </div>
                )}

                {/* Ready & Start Match Controls */}
                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <button
                    type="button"
                    onClick={onToggleReady}
                    className={`px-6 py-2.5 rounded-xl font-semibold text-sm cursor-pointer transition-colors ${
                      selfMember?.ready
                        ? 'bg-emerald-500 hover:bg-emerald-400 text-stone-950'
                        : 'bg-stone-800 hover:bg-stone-700 border border-stone-600 text-stone-100'
                    }`}
                  >
                    {selfMember?.ready ? 'Ready ✓' : 'Mark Ready'}
                  </button>

                  {isHost && (
                    <button
                      type="button"
                      onClick={onStartMatch}
                      className="px-7 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 font-bold text-sm cursor-pointer shadow-lg"
                    >
                      Launch Match Now
                    </button>
                  )}
                </div>
              </div>
            ) : (
              <>
                {/* Profile Editor + Navigation Tabs */}
                <div className="bg-stone-950/80 border border-stone-800 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
                  <div className="flex flex-wrap items-center gap-3">
                    <input
                      type="text"
                      maxLength={20}
                      value={nameInput}
                      onChange={(e) => setNameInput(e.target.value)}
                      placeholder="Warden Username"
                      className="px-3 py-1.5 rounded-lg bg-stone-900 border border-stone-700 text-xs text-stone-100 w-44 focus:outline-none focus:border-amber-400"
                    />
                    <div className="flex items-center gap-1.5">
                      {[0, 1, 2, 3, 4, 5].map((id) => (
                        <button
                          key={id}
                          type="button"
                          onClick={() => setAvatarInput(id)}
                          className={`rounded-full p-0.5 cursor-pointer ${
                            avatarInput === id ? 'ring-2 ring-amber-400' : 'opacity-65 hover:opacity-100'
                          }`}
                        >
                          <WardenAvatar avatarId={id} size="sm" />
                        </button>
                      ))}
                    </div>
                    <button
                      type="button"
                      onClick={() => onUpdateProfile(nameInput.trim() || profile.username, avatarInput)}
                      className="px-3 py-1.5 rounded-lg bg-stone-800 hover:bg-stone-700 border border-stone-600 text-xs font-medium text-stone-100 cursor-pointer"
                    >
                      Save Identity
                    </button>
                  </div>

                  <div className="flex gap-1.5 bg-stone-900 p-1 rounded-lg border border-stone-800">
                    <button
                      type="button"
                      onClick={() => setTab('play')}
                      className={`px-3 py-1.5 rounded-md text-xs font-medium cursor-pointer ${
                        tab === 'play' ? 'bg-amber-500 text-stone-950 font-semibold' : 'text-stone-300'
                      }`}
                    >
                      Matchmaking & Rooms
                    </button>
                    <button
                      type="button"
                      onClick={() => setTab('players')}
                      className={`px-3 py-1.5 rounded-md text-xs font-medium flex items-center gap-1.5 cursor-pointer ${
                        tab === 'players' ? 'bg-amber-500 text-stone-950 font-semibold' : 'text-stone-300'
                      }`}
                    >
                      <Users className="w-3.5 h-3.5" />
                      Online ({onlinePlayers.length})
                    </button>
                  </div>
                </div>

                {tab === 'play' ? (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {/* Skill-Based Matchmaking + Join by Code */}
                    <div className="space-y-4">
                      <div className="bg-stone-950/80 border border-stone-800 rounded-xl p-4 space-y-3">
                        <h3 className="text-sm font-bold text-stone-100 flex items-center gap-2">
                          <Search className="w-4 h-4 text-amber-400" />
                          Skill-Based Matchmaking
                        </h3>
                        <p className="text-xs text-stone-400">
                          Automatically pairs you into balanced Solar vs Eclipse teams across all 24 rotating maps near SR {profile.skillRating}.
                        </p>

                        {searchingMode ? (
                          <div className="flex items-center justify-between bg-amber-950/40 border border-amber-500/40 rounded-lg px-3 py-2.5">
                            <span className="text-xs text-amber-200 font-medium">
                              Searching {searchingMode.toUpperCase()} queue...
                            </span>
                            <button
                              type="button"
                              onClick={onCancelMatchmaking}
                              className="px-3 py-1 rounded bg-stone-800 text-xs text-stone-200 cursor-pointer"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <div className="grid grid-cols-2 gap-2.5">
                            <button
                              type="button"
                              onClick={() => onJoinMatchmaking('control')}
                              className="py-2.5 px-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 font-semibold text-xs cursor-pointer"
                            >
                              Quick Relic Control
                            </button>
                            <button
                              type="button"
                              onClick={() => onJoinMatchmaking('skirmish')}
                              className="py-2.5 px-3 rounded-xl bg-sky-500 hover:bg-sky-400 text-stone-950 font-semibold text-xs cursor-pointer"
                            >
                              Quick Team Skirmish
                            </button>
                          </div>
                        )}
                      </div>

                      {/* Join Private / Friend Room Code */}
                      <div className="bg-stone-950/80 border border-stone-800 rounded-xl p-4 space-y-2.5">
                        <h3 className="text-sm font-bold text-stone-100">Join Room by Invite Code</h3>
                        <div className="flex gap-2">
                          <input
                            type="text"
                            maxLength={8}
                            value={joinCode}
                            onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                            placeholder="Enter code (e.g. X7K9M2)"
                            className="flex-1 px-3 py-2 rounded-lg bg-stone-900 border border-stone-700 text-xs font-mono-num text-stone-100 uppercase focus:outline-none focus:border-amber-400"
                          />
                          <button
                            type="button"
                            disabled={!joinCode.trim()}
                            onClick={() => onJoinRoom(joinCode.trim())}
                            className="px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 disabled:opacity-45 text-stone-950 font-semibold text-xs cursor-pointer"
                          >
                            Join
                          </button>
                        </div>
                      </div>

                      {/* Public Room List */}
                      <div className="bg-stone-950/80 border border-stone-800 rounded-xl p-4">
                        <h3 className="text-sm font-bold text-stone-100 mb-2">
                          Public Matches ({publicRooms.length})
                        </h3>
                        {publicRooms.length === 0 ? (
                          <p className="text-xs text-stone-500 py-3 text-center">
                            No open public rooms yet. Use Quick Match or Create Lobby!
                          </p>
                        ) : (
                          <div className="space-y-2 max-h-40 overflow-y-auto">
                            {publicRooms.map((r) => {
                              const rMap = getMapById(r.mapId);
                              return (
                                <div
                                  key={r.code}
                                  className="flex items-center justify-between bg-stone-900 border border-stone-800 rounded-lg px-3 py-2 gap-2"
                                >
                                  <div className="min-w-0">
                                    <p className="text-xs font-semibold text-stone-100 truncate">{r.name}</p>
                                    <p className="text-[11px] text-stone-400 font-mono-num truncate">
                                      {rMap.name} ({rMap.weatherLabel}) · {r.mode.toUpperCase()} · {r.playerCount}/{r.maxPlayers}
                                    </p>
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() => onJoinRoom(r.code)}
                                    className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-stone-950 text-xs font-semibold cursor-pointer shrink-0"
                                  >
                                    Join
                                  </button>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Create Room with Selected Map Preview & Mode */}
                    <div className="bg-stone-950/80 border border-stone-800 rounded-xl p-4 space-y-3 flex flex-col justify-between">
                      <div className="space-y-3">
                        <h3 className="text-sm font-bold text-stone-100">Create Custom Match</h3>
                        <input
                          type="text"
                          maxLength={28}
                          value={roomNameInput}
                          onChange={(e) => setRoomNameInput(e.target.value)}
                          placeholder="Room Name (optional)"
                          className="w-full px-3 py-2 rounded-lg bg-stone-900 border border-stone-700 text-xs text-stone-100 focus:outline-none focus:border-amber-400"
                        />

                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex gap-1.5">
                            {(['control', 'skirmish'] as MatchMode[]).map((m) => (
                              <button
                                key={m}
                                type="button"
                                onClick={() => setRoomMode(m)}
                                className={`px-3 py-1.5 rounded-lg border text-xs capitalize cursor-pointer ${
                                  roomMode === m
                                    ? 'bg-sky-500/25 border-sky-400 text-sky-200 font-semibold'
                                    : 'bg-stone-900 border-stone-700 text-stone-300'
                                }`}
                              >
                                {m}
                              </button>
                            ))}
                          </div>
                          <button
                            type="button"
                            onClick={() => setRoomPrivate((v) => !v)}
                            className={`px-3 py-1.5 rounded-lg border text-xs flex items-center gap-1.5 cursor-pointer ${
                              roomPrivate
                                ? 'bg-amber-500/20 border-amber-400 text-amber-300'
                                : 'bg-stone-900 border-stone-700 text-stone-300'
                            }`}
                          >
                            {roomPrivate ? <Lock className="w-3.5 h-3.5" /> : <Globe className="w-3.5 h-3.5" />}
                            {roomPrivate ? 'Private' : 'Public'}
                          </button>
                        </div>

                        {/* Starting Map Preview Card */}
                        <div className="rounded-xl overflow-hidden border border-stone-800 bg-stone-900/90">
                          <div className="relative h-28 w-full overflow-hidden">
                            <MapPreviewArt map={createSelectedMap} />
                            <span className="absolute top-2 left-2 px-2 py-0.5 rounded bg-stone-950/85 text-[10px] text-stone-200 border border-stone-700/70">
                              {createSelectedMap.weatherLabel} · {createSelectedMap.lightingLabel}
                            </span>
                            <span className={`absolute top-2 right-2 px-2 py-0.5 rounded text-[10px] font-semibold border ${difficultyBadgeClass(createSelectedMap.difficulty)}`}>
                              {createSelectedMap.difficulty}
                            </span>
                            <div className="absolute bottom-1.5 left-2.5 right-2.5 flex items-end justify-between">
                              <div>
                                <p className="text-xs font-bold text-stone-50 drop-shadow">{createSelectedMap.name}</p>
                                <p className="text-[10px] text-stone-300 drop-shadow">
                                  {createSelectedMap.environment} · {createSelectedMap.playerCountLabel}
                                </p>
                              </div>
                              <button
                                type="button"
                                onClick={() => setMapBrowserTarget('create')}
                                className="px-2.5 py-1 rounded-lg bg-amber-500 hover:bg-amber-400 text-stone-950 font-semibold text-[11px] cursor-pointer shadow"
                              >
                                Choose Map (24)
                              </button>
                            </div>
                          </div>
                          <div className="px-3 py-2 text-[11px] text-stone-300 flex items-center justify-between border-t border-stone-800">
                            <span>Strategy: <strong className="text-amber-300">{createSelectedMap.strategy}</strong></span>
                            <span className="text-sky-300 uppercase font-mono-num text-[10px]">{createSelectedMap.sizeCategory}</span>
                          </div>
                        </div>

                        {/* Map Selection Rule */}
                        <div>
                          <p className="text-[11px] text-stone-400 mb-1.5">Lobby Map Selection Mode</p>
                          <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                            {SELECTION_MODE_META.map((sm) => (
                              <button
                                key={sm.id}
                                type="button"
                                onClick={() => setCreateSelectionMode(sm.id)}
                                className={`px-2 py-1.5 rounded-lg border text-[11px] font-medium cursor-pointer ${
                                  createSelectionMode === sm.id
                                    ? 'bg-amber-500/20 border-amber-400 text-amber-200 font-semibold'
                                    : 'bg-stone-900 border-stone-800 text-stone-400 hover:text-stone-200'
                                }`}
                              >
                                {sm.label}
                              </button>
                            ))}
                          </div>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() =>
                          onCreateRoom(
                            roomNameInput.trim(),
                            roomPrivate,
                            roomMode,
                            createMapId,
                            createSelectionMode,
                          )
                        }
                        className="w-full py-2.5 rounded-xl bg-stone-100 hover:bg-white text-stone-950 font-semibold text-xs cursor-pointer"
                      >
                        Create Lobby
                      </button>
                    </div>
                  </div>
                ) : (
                  /* Online Players Directory */
                  <div className="bg-stone-950/80 border border-stone-800 rounded-xl p-4">
                    <h3 className="text-sm font-bold text-stone-100 mb-3">
                      Online Wardens ({onlinePlayers.length})
                    </h3>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-72 overflow-y-auto">
                      {onlinePlayers.map((op) => (
                        <div
                          key={op.id}
                          className="flex items-center justify-between bg-stone-900 border border-stone-800 rounded-lg px-3 py-2"
                        >
                          <div className="flex items-center gap-2.5">
                            <WardenAvatar avatarId={op.avatarId} size="sm" />
                            <div>
                              <p className="text-xs font-semibold text-stone-100">
                                {op.username} {op.id === profile.id && <span className="text-amber-400">(You)</span>}
                              </p>
                              <p className="text-[11px] text-stone-400 font-mono-num">
                                SR {op.skillRating} · {op.status}
                              </p>
                            </div>
                          </div>
                          {op.roomCode && op.id !== profile.id && (
                            <button
                              type="button"
                              onClick={() => onJoinRoom(op.roomCode!)}
                              className="px-2.5 py-1 rounded bg-stone-800 hover:bg-stone-700 text-[11px] text-sky-300 cursor-pointer"
                            >
                              Join
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
