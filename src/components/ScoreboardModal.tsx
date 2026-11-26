import React from 'react';
import { Dices, RefreshCw, Trophy, Vote, X } from 'lucide-react';
import type { RoomMember, RoomState } from '../types/game';
import { getMapById, getNextRotationMapId } from '../game/mapsCatalog';
import { MapPreviewArt } from './MapPreviewArt';
import { WardenAvatar } from './WardenAvatar';

interface ScoreboardModalProps {
  open: boolean;
  room: RoomState | null;
  localPlayerId: string;
  isMatchFinished: boolean;
  onClose: () => void;
  onRematch: () => void;
  onReturnLobby: () => void;
  onVoteMap: (mapId: string) => void;
}

function formatClock(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

export const ScoreboardModal: React.FC<ScoreboardModalProps> = ({
  open,
  room,
  localPlayerId,
  isMatchFinished,
  onClose,
  onRematch,
  onReturnLobby,
  onVoteMap,
}) => {
  if (!room || (!open && !isMatchFinished)) return null;

  const self = room.members.find((m) => m.id === localPlayerId);
  const localWon = isMatchFinished && room.winner !== 'draw' && self?.team === room.winner;
  const isDraw = isMatchFinished && room.winner === 'draw';
  const currentMap = getMapById(room.mapId);
  const nextRotMap = getMapById(getNextRotationMapId(room.mapId).mapId);

  const voteCounts: Record<string, number> = {};
  Object.values(room.votes || {}).forEach((mid) => {
    voteCounts[mid] = (voteCounts[mid] ?? 0) + 1;
  });
  const myVote = room.votes?.[localPlayerId];

  const sortTeam = (list: RoomMember[]) =>
    [...list].sort((a, b) => b.kills - a.kills || b.captures - a.captures || b.damageDealt - a.damageDealt);

  const solar = sortTeam(room.members.filter((m) => m.team === 'solar'));
  const eclipse = sortTeam(room.members.filter((m) => m.team === 'eclipse'));

  const renderTable = (title: string, list: RoomMember[], accent: 'amber' | 'rose') => (
    <div className={`bg-stone-950/85 border rounded-xl overflow-hidden ${accent === 'amber' ? 'border-amber-500/40' : 'border-rose-500/40'}`}>
      <div className="px-4 py-2.5 border-b border-stone-800 flex items-center justify-between">
        <span className={`text-xs font-bold uppercase tracking-wider ${accent === 'amber' ? 'text-amber-300' : 'text-rose-300'}`}>
          {title}
        </span>
        <span className="font-mono-num text-base font-bold text-stone-100">
          {accent === 'amber' ? room.scores.solar : room.scores.eclipse} pts
        </span>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="text-[11px] text-stone-400 border-b border-stone-800/80">
              <th className="py-2 px-3">Warden</th>
              <th className="py-2 px-2 text-right">K</th>
              <th className="py-2 px-2 text-right">D</th>
              <th className="py-2 px-2 text-right">A</th>
              <th className="py-2 px-2 text-right">Cap</th>
              <th className="py-2 px-2 text-right">Dmg</th>
              <th className="py-2 px-3 text-right">Ping</th>
            </tr>
          </thead>
          <tbody>
            {list.map((m) => (
              <tr
                key={m.id}
                className={`border-b border-stone-900/70 ${m.id === localPlayerId ? 'bg-stone-800/45' : ''}`}
              >
                <td className="py-2 px-3">
                  <div className="flex items-center gap-2">
                    <WardenAvatar avatarId={m.avatarId} size="sm" team={m.team} />
                    <span className="font-medium text-stone-100">{m.username}</span>
                  </div>
                </td>
                <td className="py-2 px-2 text-right font-mono-num text-amber-300 font-semibold">{m.kills}</td>
                <td className="py-2 px-2 text-right font-mono-num text-stone-300">{m.deaths}</td>
                <td className="py-2 px-2 text-right font-mono-num text-stone-400">{m.assists}</td>
                <td className="py-2 px-2 text-right font-mono-num text-sky-300">{m.captures}</td>
                <td className="py-2 px-2 text-right font-mono-num text-stone-300">{m.damageDealt}</td>
                <td className="py-2 px-3 text-right font-mono-num text-emerald-400">{m.pingMs}ms</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center bg-black/82 p-3 sm:p-5">
      <div className="bg-stone-900 border border-stone-700 rounded-2xl w-full max-w-3xl max-h-[90vh] overflow-y-auto p-5 sm:p-6 shadow-2xl animate-modal-spring">
        <div className="flex items-center justify-between mb-4">
          <div>
            {isMatchFinished ? (
              <div className="flex items-center gap-2.5 animate-banner-burst">
                <Trophy className={`w-6 h-6 ${localWon ? 'text-amber-400' : isDraw ? 'text-sky-400' : 'text-rose-400'}`} />
                <h2 className={`font-display text-2xl sm:text-3xl font-bold ${localWon ? 'text-amber-300' : isDraw ? 'text-sky-300' : 'text-rose-300'}`}>
                  {isDraw ? 'Match Draw' : localWon ? 'Victory' : 'Defeat'}
                </h2>
              </div>
            ) : (
              <h2 className="font-display text-xl font-bold text-stone-100">
                Match Scoreboard · {room.name}
              </h2>
            )}
            <p className="text-xs text-stone-400 font-mono-num mt-0.5">
              {currentMap.name} ({currentMap.weatherLabel}) ·{' '}
              {isMatchFinished
                ? `Final Score: Solar ${room.scores.solar} — ${room.scores.eclipse} Eclipse`
                : `Time Remaining: ${formatClock(room.timeRemaining)} · Target ${room.scoreLimit} pts`}
            </p>
          </div>
          {!isMatchFinished && (
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-lg bg-stone-800 hover:bg-stone-700 text-stone-300 cursor-pointer transition-transform duration-150 active:scale-95"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        <div className="space-y-4">
          {renderTable('Solar Wardens', solar, 'amber')}
          {renderTable('Eclipse Vanguard', eclipse, 'rose')}
        </div>

        {/* Post-Match Next Map Voting / Preview */}
        {isMatchFinished && (
          <div className="mt-5 bg-stone-950/85 border border-stone-800 rounded-xl p-4 space-y-2.5">
            {room.selectionMode === 'vote' ? (
              <>
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-stone-100 flex items-center gap-1.5">
                    <Vote className="w-4 h-4 text-amber-400" />
                    Vote for Next Map
                  </span>
                  <span className="text-stone-400">Winner launches on Rematch</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  {room.voteOptions.map((cid) => {
                    const cm = getMapById(cid);
                    const count = voteCounts[cid] ?? 0;
                    const voted = myVote === cid;
                    return (
                      <button
                        key={cid}
                        type="button"
                        onClick={() => onVoteMap(cid)}
                        className={`text-left rounded-xl overflow-hidden border transition-colors cursor-pointer bg-stone-900 ${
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
              </>
            ) : room.selectionMode === 'rotation' ? (
              <div className="flex items-center gap-3 text-xs text-stone-200">
                <div className="w-24 h-14 rounded-lg overflow-hidden border border-stone-700 shrink-0">
                  <MapPreviewArt map={nextRotMap} />
                </div>
                <div>
                  <p className="font-bold flex items-center gap-1.5 text-emerald-300">
                    <RefreshCw className="w-3.5 h-3.5" />
                    Next in Rotation: {nextRotMap.name}
                  </p>
                  <p className="text-stone-400 mt-0.5">
                    {nextRotMap.environment} · {nextRotMap.weatherLabel} · {nextRotMap.strategy}
                  </p>
                </div>
              </div>
            ) : room.selectionMode === 'random' ? (
              <div className="flex items-center gap-2 text-xs text-stone-300">
                <Dices className="w-4 h-4 text-sky-400" />
                <span>Random Map Mode: A fresh arena from the 24-map collection will roll when you Play Rematch.</span>
              </div>
            ) : (
              <div className="flex items-center justify-between text-xs text-stone-300">
                <span>
                  Current Arena: <strong className="text-stone-100">{currentMap.name}</strong> ({currentMap.weatherLabel})
                </span>
                <span className="text-stone-400">Return to Lobby to pick a different map</span>
              </div>
            )}
          </div>
        )}

        {isMatchFinished && (
          <div className="mt-5 flex flex-wrap justify-end gap-3">
            <button
              type="button"
              onClick={onReturnLobby}
              className="px-5 py-2.5 rounded-xl bg-stone-800 hover:bg-stone-700 border border-stone-600 text-xs font-semibold text-stone-100 cursor-pointer"
            >
              Return to Lobby
            </button>
            <button
              type="button"
              onClick={onRematch}
              className="px-6 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 text-xs font-bold cursor-pointer"
            >
              Play Rematch
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
