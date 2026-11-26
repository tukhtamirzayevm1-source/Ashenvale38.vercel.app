import React, { useEffect, useRef, useState } from 'react';
import { Compass, Crosshair, Flame, Gamepad2, Hammer, Map as MapIcon, Pause, Shield, SlidersHorizontal, Sparkles, Trophy, Volume2, VolumeX, Wifi, WifiOff } from 'lucide-react';
import type { ConnectionStatus, EmoteId, HUDState } from '../types/game';

interface GameHUDProps {
  hud: HUDState;
  muted: boolean;
  touchControlsEnabled: boolean;
  gyroEnabled: boolean;
  connectionStatus: ConnectionStatus;
  pingMs: number;
  onUsePotion: () => void;
  onUseTonic: () => void;
  onOpenForge: () => void;
  onOpenMap: () => void;
  onOpenScoreboard: () => void;
  onCalibrateGyro: () => void;
  onPause: () => void;
  onToggleMute: () => void;
  onToggleTouchControls: () => void;
  onCustomizeTouchLayout: () => void;
  onSkipCutscene: () => void;
  onToggleProne: () => void;
  onTriggerEmote: (emote: EmoteId) => void;
}

function formatTimeLabel(t: number): string {
  const hrs = Math.floor(t * 24) % 24;
  const mins = Math.floor((t * 24 - Math.floor(t * 24)) * 60);
  const phase =
    t >= 0.2 && t < 0.32
      ? 'Sunrise'
      : t >= 0.32 && t < 0.68
        ? 'Day'
        : t >= 0.68 && t < 0.8
          ? 'Sunset'
          : 'Night';
  return `${phase} · ${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}`;
}

function formatMatchClock(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

export const GameHUD: React.FC<GameHUDProps> = ({
  hud,
  muted,
  touchControlsEnabled,
  gyroEnabled,
  connectionStatus,
  pingMs,
  onUsePotion,
  onUseTonic,
  onOpenForge,
  onOpenMap,
  onOpenScoreboard,
  onCalibrateGyro,
  onPause,
  onToggleMute,
  onToggleTouchControls,
  onCustomizeTouchLayout,
  onSkipCutscene,
  onToggleProne,
  onTriggerEmote,
}) => {
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [trailHpPct, setTrailHpPct] = useState(100);
  const [levelBanner, setLevelBanner] = useState<number | null>(null);
  const lastLevelTsRef = useRef(0);
  const minimapRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'KeyH') setDockCollapsed((v) => !v);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Trailing damage bar & Level-up celebration banner
  const curHpPct = Math.max(0, Math.min(100, (hud.stats.hp / hud.stats.maxHp) * 100));
  useEffect(() => {
    const t = window.setTimeout(() => setTrailHpPct(curHpPct), 220);
    return () => window.clearTimeout(t);
  }, [curHpPct]);

  useEffect(() => {
    if (hud.levelUpEvent && hud.levelUpEvent.timestamp > lastLevelTsRef.current) {
      lastLevelTsRef.current = hud.levelUpEvent.timestamp;
      setLevelBanner(hud.levelUpEvent.level);
      const t = window.setTimeout(() => setLevelBanner(null), 2800);
      return () => window.clearTimeout(t);
    }
  }, [hud.levelUpEvent]);

  // Draw crisp circular Minimap
  useEffect(() => {
    const canvas = minimapRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const size = 128;
    const r = size / 2;
    ctx.clearRect(0, 0, size, size);

    ctx.save();
    ctx.beginPath();
    ctx.arc(r, r, r - 2, 0, Math.PI * 2);
    ctx.clip();

    // Base valley tint
    ctx.fillStyle = '#181c17';
    ctx.fillRect(0, 0, size, size);

    const scale = 1.15; // px per meter around player
    const px = hud.playerPos.x;
    const pz = hud.playerPos.z;

    const toMini = (wx: number, wz: number) => ({
      x: r + (wx - px) * scale,
      y: r + (wz - pz) * scale,
    });

    if (hud.multiplayer) {
      // Tactical radar rings for multiplayer maps
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.16)';
      ctx.lineWidth = 1;
      for (const ringR of [22, 44]) {
        ctx.beginPath();
        ctx.arc(r, r, ringR, 0, Math.PI * 2);
        ctx.stroke();
      }
      for (const b of hud.multiplayer.beacons) {
        const bm = toMini(b.x, b.z);
        ctx.fillStyle =
          b.owner === 'solar'
            ? 'rgba(245, 158, 11, 0.35)'
            : b.owner === 'eclipse'
              ? 'rgba(244, 63, 94, 0.35)'
              : 'rgba(148, 163, 184, 0.25)';
        ctx.beginPath();
        ctx.arc(bm.x, bm.y, 10, 0, Math.PI * 2);
        ctx.fill();
      }
    } else {
      // Lake Veridian circle
      const lakePos = toMini(-36, 16);
      ctx.fillStyle = 'rgba(30, 100, 128, 0.55)';
      ctx.beginPath();
      ctx.arc(lakePos.x, lakePos.y, 22 * scale, 0, Math.PI * 2);
      ctx.fill();

      // Citadel circle
      const citPos = toMini(0, -64);
      ctx.fillStyle = 'rgba(136, 19, 55, 0.38)';
      ctx.beginPath();
      ctx.arc(citPos.x, citPos.y, 19 * scale, 0, Math.PI * 2);
      ctx.fill();

      // Sanctuary circle
      const sancPos = toMini(0, 8);
      ctx.fillStyle = 'rgba(217, 119, 6, 0.28)';
      ctx.beginPath();
      ctx.arc(sancPos.x, sancPos.y, 12 * scale, 0, Math.PI * 2);
      ctx.fill();
    }

    // Entities
    for (const ent of hud.minimapEntities) {
      const m = toMini(ent.x, ent.z);
      if (ent.kind === 'objective') {
        ctx.strokeStyle = '#fbbf24';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.arc(m.x, m.y, 5, 0, Math.PI * 2);
        ctx.stroke();
      } else {
        ctx.fillStyle =
          ent.kind === 'boss'
            ? '#f43f5e'
            : ent.kind === 'enemy'
              ? '#fb7185'
              : ent.kind === 'brazier'
                ? '#fb923c'
                : ent.kind === 'shard'
                  ? '#38bdf8'
                  : ent.kind === 'secret'
                    ? '#34d399'
                    : '#e7e5e4';
        ctx.beginPath();
        ctx.arc(m.x, m.y, ent.kind === 'boss' ? 4.2 : 2.6, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Player chevron in center
    ctx.translate(r, r);
    ctx.rotate(-hud.playerPos.yaw + Math.PI);
    ctx.fillStyle = '#fef3c7';
    ctx.beginPath();
    ctx.moveTo(0, -6);
    ctx.lineTo(4.5, 4);
    ctx.lineTo(0, 1.5);
    ctx.lineTo(-4.5, 4);
    ctx.closePath();
    ctx.fill();

    ctx.restore();

    // Border ring
    ctx.strokeStyle = 'rgba(214, 211, 209, 0.28)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(r, r, r - 1.5, 0, Math.PI * 2);
    ctx.stroke();
  }, [hud.playerPos, hud.minimapEntities, hud.multiplayer]);

  // Cutscene Letterbox Mode
  if (hud.cutscene?.active) {
    return (
      <div className="fixed inset-0 z-20 flex flex-col justify-between pointer-events-none">
        <div className="h-16 sm:h-20 bg-stone-950 w-full flex items-center justify-end px-6">
          <button
            type="button"
            onClick={onSkipCutscene}
            className="pointer-events-auto px-3.5 py-1.5 text-xs font-medium text-stone-300 hover:text-white bg-stone-900 border border-stone-700 rounded-md cursor-pointer"
          >
            Skip Cutscene (Space)
          </button>
        </div>
        <div className="bg-stone-950 w-full px-6 py-5 sm:py-6 flex flex-col items-center text-center">
          <p className="text-xs font-semibold tracking-[0.18em] text-amber-400 uppercase mb-1">
            {hud.cutscene.speaker}
          </p>
          <p className="text-base sm:text-lg text-stone-100 max-w-2xl leading-relaxed">
            “{hud.cutscene.line}”
          </p>
        </div>
      </div>
    );
  }

  const hpPct = Math.max(0, Math.min(100, (hud.stats.hp / hud.stats.maxHp) * 100));
  const stamPct = Math.max(0, Math.min(100, (hud.stats.stamina / hud.stats.maxStamina) * 100));
  const xpPct = Math.max(0, Math.min(100, (hud.stats.xp / hud.stats.xpToNext) * 100));

  return (
    <div className="fixed inset-0 z-10 pointer-events-none">
      {/* Projected Remote Player Nameplates */}
      {hud.multiplayer?.remoteNameplates.map((np) => (
        <div
          key={np.id}
          className="absolute -translate-x-1/2 -translate-y-full pointer-events-none flex flex-col items-center"
          style={{ left: np.x, top: np.y }}
        >
          <span
            className={`text-[11px] font-semibold px-1.5 py-0.5 rounded bg-stone-950/85 border ${
              np.team === 'solar' ? 'text-amber-300 border-amber-500/40' : 'text-rose-300 border-rose-500/40'
            }`}
          >
            {np.username}
          </span>
          <div className="w-16 h-1 bg-stone-900 rounded-full overflow-hidden mt-0.5 border border-stone-700/60">
            <div
              className={np.team === 'solar' ? 'h-full bg-amber-400' : 'h-full bg-rose-500'}
              style={{ width: `${Math.max(0, Math.min(100, (np.hp / np.maxHp) * 100))}%` }}
            />
          </div>
        </div>
      ))}

      {/* Respawn Overlay when Eliminated in Multiplayer */}
      {hud.multiplayer && hud.multiplayer.respawnIn > 0 && (
        <div className="fixed top-1/3 left-1/2 -translate-x-1/2 bg-stone-950/92 border border-rose-500/60 rounded-2xl px-6 py-4 text-center shadow-2xl">
          <p className="text-xs uppercase tracking-[0.18em] text-rose-400 font-semibold">Defeated</p>
          <p className="font-display text-2xl font-bold text-stone-100 mt-1">
            Respawning in <span className="font-mono-num text-amber-300">{hud.multiplayer.respawnIn.toFixed(1)}s</span>
          </p>
        </div>
      )}

      {/* Floating Projected Damage Numbers */}
      {hud.floatingDamages.map((fd) => (
        <div
          key={fd.id}
          className={`absolute font-mono-num font-bold text-sm sm:text-base transition-transform duration-500 -translate-x-1/2 -translate-y-1/2 ${
            fd.isHeal
              ? 'text-emerald-400'
              : fd.isPlayerHit
                ? 'text-rose-400'
                : fd.isCrit
                  ? 'text-amber-300 text-lg'
                  : 'text-stone-100'
          }`}
          style={{ left: fd.x, top: fd.y - 18, textShadow: '0 2px 4px rgba(0,0,0,0.9)' }}
        >
          {fd.isHeal ? `+${fd.amount}` : fd.amount}
        </div>
      ))}

      {/* Top Row Perimeter Clusters */}
      <div className="flex items-start justify-between p-4 sm:p-5 gap-4">
        {/* Top-Left: Vitals & Level */}
        <div className="bg-stone-950/88 border border-stone-700/60 rounded-xl px-4 py-3 w-64 sm:w-72 shadow-lg">
          <div className="flex items-center justify-between text-xs mb-2">
            <span className="font-semibold text-stone-100 flex items-center gap-1.5">
              Lv. <span className="font-mono-num text-amber-400">{hud.stats.level}</span> Warden
              {hud.isGuarding && <Shield className="w-3.5 h-3.5 text-sky-400" />}
            </span>
            <span className="font-mono-num text-amber-300 font-medium">
              {hud.stats.essence} Essence
            </span>
          </div>

          {/* Health Bar with trailing hit ghost */}
          <div className="mb-1.5">
            <div className="flex justify-between text-[11px] text-stone-300 mb-0.5">
              <span>Health</span>
              <span className="font-mono-num">
                {Math.ceil(hud.stats.hp)} / {hud.stats.maxHp}
              </span>
            </div>
            <div className="relative h-2 bg-stone-800 rounded-full overflow-hidden">
              <div
                className="absolute inset-y-0 left-0 bg-amber-200/75 transition-[width] duration-500 ease-out"
                style={{ width: `${Math.max(hpPct, trailHpPct)}%` }}
              />
              <div
                className="relative h-full bg-rose-500 transition-[width] duration-150"
                style={{ width: `${hpPct}%` }}
              />
            </div>
          </div>

          {/* Stamina Bar */}
          <div className="mb-1.5">
            <div className="flex justify-between text-[11px] text-stone-300 mb-0.5">
              <span>Stamina</span>
              <span className="font-mono-num">
                {Math.floor(hud.stats.stamina)} / {hud.stats.maxStamina}
              </span>
            </div>
            <div className="h-1.5 bg-stone-800 rounded-full overflow-hidden">
              <div
                className="h-full bg-amber-400 transition-[width] duration-100"
                style={{ width: `${stamPct}%` }}
              />
            </div>
          </div>

          {/* XP Thin Strip */}
          <div className="h-1 bg-stone-800 rounded-full overflow-hidden mt-2">
            <div className="h-full bg-sky-400 transition-[width] duration-200" style={{ width: `${xpPct}%` }} />
          </div>

          {/* Active Weapon / Rune Ammo / Stance Readout */}
          <div className="mt-2 pt-1.5 border-t border-stone-800/80 flex items-center justify-between text-[11px]">
            <span className="text-stone-300 font-medium">
              {hud.isSwitchingWeapon ? 'Equipping...' : hud.weaponMode === 'bow' ? 'Eclipse Bow' : 'Runeblade'}
              {hud.isSwimming && <span className="text-sky-300 ml-1.5">· Swim</span>}
              {hud.isClimbing && <span className="text-amber-300 ml-1.5">· Vault</span>}
              {hud.isProne && <span className="text-emerald-400 ml-1.5">· Prone</span>}
              {!hud.isProne && hud.isCrouching && <span className="text-emerald-400 ml-1.5">· Stealth</span>}
              {hud.isSprinting && !hud.isProne && !hud.isCrouching && <span className="text-amber-300 ml-1.5">· Sprint</span>}
              {hud.isAiming && <span className="text-sky-400 ml-1.5">· Focus</span>}
            </span>
            <span className="font-mono-num text-sky-300">
              {hud.isReloading ? 'Charging...' : `Runes ${hud.ammo}/${hud.maxAmmo}`}
            </span>
          </div>

          {hud.comboCount > 1 && (
            <div
              key={hud.comboCount}
              className="mt-2 px-2.5 py-1 rounded-md bg-amber-500/20 border border-amber-400/50 text-xs font-mono-num font-bold text-amber-300 flex items-center justify-between animate-combo-pop"
            >
              <span>COMBO CHAIN</span>
              <span>{hud.comboCount}×</span>
            </div>
          )}
        </div>

        {/* Top-Center: Active Mission OR Multiplayer Match Header */}
        {hud.multiplayer ? (
          <div className="flex flex-col items-center gap-2 flex-1 max-w-md">
            <div className="bg-stone-950/90 border border-stone-700/70 rounded-xl px-4 py-2 flex items-center gap-4 shadow-lg pointer-events-auto">
              <div className="text-center">
                <p className="text-[10px] uppercase tracking-wider text-amber-400 font-semibold">Solar</p>
                <p className="font-mono-num text-lg font-bold text-amber-300 leading-none">{hud.multiplayer.scores.solar}</p>
              </div>
              <div className="px-3 py-1 rounded-lg bg-stone-900 border border-stone-700 text-center">
                <p className="font-mono-num text-sm font-bold text-stone-100 leading-none">
                  {formatMatchClock(hud.multiplayer.timeRemaining)}
                </p>
                <p className="text-[10px] text-stone-400 mt-0.5 font-mono-num">
                  Goal {hud.multiplayer.scoreLimit}
                </p>
              </div>
              <div className="text-center">
                <p className="text-[10px] uppercase tracking-wider text-rose-400 font-semibold">Eclipse</p>
                <p className="font-mono-num text-lg font-bold text-rose-300 leading-none">{hud.multiplayer.scores.eclipse}</p>
              </div>
              <button
                type="button"
                onClick={onOpenScoreboard}
                title="Scoreboard"
                className="p-1.5 rounded-lg bg-stone-900 hover:bg-stone-800 border border-stone-700 text-amber-300 cursor-pointer"
              >
                <Trophy className="w-4 h-4" />
              </button>
            </div>

            {/* Capture Beacon Indicators */}
            <div className="flex items-center gap-2">
              {hud.multiplayer.beacons.map((b) => (
                <div
                  key={b.id}
                  className={`px-2 py-0.5 rounded text-[10px] font-semibold border bg-stone-950/85 ${
                    b.owner === 'solar'
                      ? 'border-amber-400/70 text-amber-300'
                      : b.owner === 'eclipse'
                        ? 'border-rose-400/70 text-rose-300'
                        : 'border-stone-700 text-stone-400'
                  }`}
                >
                  {b.name.split(' ')[0]}
                </div>
              ))}
            </div>

            {hud.multiplayer.mountedVehicleName && (
              <div className="px-3 py-1 rounded-md bg-sky-950/85 border border-sky-400/50 text-[11px] font-medium text-sky-200">
                Piloting {hud.multiplayer.mountedVehicleName}
              </div>
            )}

            {hud.multiplayer.anticheatNotice && (
              <div className="px-3 py-1 rounded-md bg-rose-950/90 border border-rose-500/60 text-[11px] text-rose-200">
                Anti-Cheat: {hud.multiplayer.anticheatNotice}
              </div>
            )}
          </div>
        ) : (
          <div className="hidden md:flex flex-col items-center gap-3 max-w-md flex-1">
            <div className="bg-stone-950/85 border border-stone-700/60 rounded-xl px-4 py-2 text-center">
              <div className="text-[11px] text-amber-400 font-medium flex items-center justify-center gap-2">
                <span>Mission {hud.missionIndex + 1} of {hud.totalMissions}</span>
                <span aria-hidden="true">·</span>
                <span>{hud.mission.locationName}</span>
              </div>
              <p className="text-xs sm:text-sm font-semibold text-stone-100 mt-0.5">
                {hud.mission.title}{' '}
                <span className="font-mono-num text-amber-300 ml-1">
                  ({hud.mission.progress}/{hud.mission.goal})
                </span>
              </p>
              <p className="text-[11px] text-stone-400 mt-0.5">{hud.mission.description}</p>
            </div>

            {hud.boss.active && (
              <div className="w-full bg-stone-950/92 border border-rose-500/50 rounded-xl px-4 py-2.5 animate-fade-slide-up">
                <div className="flex items-center justify-between text-xs mb-1">
                  <span className="font-display font-bold text-rose-300 tracking-wide">
                    {hud.boss.name} · {hud.boss.title}
                  </span>
                  <span className="font-mono-num text-rose-200">
                    Phase {hud.boss.phase === 2 ? 'II' : 'I'} · {Math.ceil(hud.boss.hp)}/{hud.boss.maxHp}
                  </span>
                </div>
                <div className="h-2.5 bg-stone-800 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-rose-600 to-amber-500 transition-[width] duration-150"
                    style={{ width: `${(hud.boss.hp / hud.boss.maxHp) * 100}%` }}
                  />
                </div>
              </div>
            )}
          </div>
        )}

        {/* Top-Right: Minimap & Environment / Connection Readout */}
        <div className="flex flex-col items-end gap-2">
          <canvas ref={minimapRef} width={128} height={128} className="w-24 h-24 sm:w-32 sm:h-32 rounded-full shadow-lg" />
          <div className="bg-stone-950/85 border border-stone-700/60 rounded-lg px-3 py-1.5 text-right text-[11px] text-stone-300">
            <div className="font-semibold text-stone-100 flex items-center justify-end gap-1.5">
              {hud.multiplayer ? (
                <>
                  <span className="text-amber-300 truncate max-w-[140px]">{hud.multiplayer.mapName}</span>
                  <span className="text-stone-600">·</span>
                  {connectionStatus === 'connected' ? (
                    <Wifi className="w-3 h-3 text-emerald-400" />
                  ) : (
                    <WifiOff className="w-3 h-3 text-rose-400" />
                  )}
                  <span className="font-mono-num">
                    {connectionStatus === 'connected' ? `${pingMs}ms` : connectionStatus}
                  </span>
                </>
              ) : (
                <>
                  <Compass className="w-3 h-3 text-amber-400" />
                  {hud.biomeLabel}
                </>
              )}
            </div>
            <div className="text-stone-400 mt-0.5 font-mono-num">
              {formatTimeLabel(hud.timeOfDay)} · {hud.weather.charAt(0).toUpperCase() + hud.weather.slice(1)}
            </div>
          </div>

          {/* Kill Feed in Multiplayer */}
          {hud.multiplayer && hud.multiplayer.killFeed.length > 0 && (
            <div className="flex flex-col items-end gap-1">
              {hud.multiplayer.killFeed.slice(0, 4).map((kf) => (
                <div
                  key={kf.id}
                  className="bg-stone-950/85 border border-stone-800 rounded px-2 py-0.5 text-[10px] flex items-center gap-1.5"
                >
                  <span className={kf.killerTeam === 'solar' ? 'text-amber-300 font-semibold' : 'text-rose-300 font-semibold'}>
                    {kf.killerName}
                  </span>
                  <span className="text-stone-500">[{kf.weapon}]</span>
                  <span className={kf.victimTeam === 'solar' ? 'text-amber-200' : 'text-rose-200'}>
                    {kf.victimName}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Level-Up Celebration Banner */}
      {levelBanner !== null && (
        <div className="fixed top-20 left-1/2 -translate-x-1/2 z-20 bg-stone-950/95 border border-amber-400/80 px-6 py-2.5 rounded-xl shadow-2xl flex items-center gap-3 animate-banner-burst">
          <Sparkles className="w-5 h-5 text-amber-400 shrink-0" />
          <div>
            <p className="text-[10px] uppercase tracking-[0.2em] text-amber-400 font-bold">Power Ascended</p>
            <p className="font-display text-base font-bold text-stone-100 leading-tight">
              Level {levelBanner} Warden
            </p>
          </div>
        </div>
      )}

      {/* Center Toast Notification */}
      {hud.toastMessage && (
        <div className="fixed top-36 left-1/2 bg-stone-950/95 border border-amber-500/60 text-amber-200 px-5 py-2 rounded-lg text-xs sm:text-sm font-medium shadow-xl animate-toast-slide">
          {hud.toastMessage}
        </div>
      )}

      {/* Dialogue & Interact Prompt */}
      <div className="fixed bottom-24 left-1/2 -translate-x-1/2 flex flex-col items-center gap-3 w-full max-w-lg px-4">
        {hud.dialogue && (
          <div className="w-full bg-stone-950/94 border border-amber-500/40 rounded-xl px-5 py-3.5 shadow-2xl animate-fade-slide-up">
            <p className="text-xs font-semibold text-amber-400 mb-1">{hud.dialogue.speaker}</p>
            <p className="text-sm text-stone-100 leading-relaxed">{hud.dialogue.text}</p>
          </div>
        )}

        {hud.interactPrompt && (
          <div className="bg-stone-950/94 border border-stone-600/80 rounded-lg px-4 py-2 flex items-center gap-2.5 text-xs sm:text-sm text-stone-100 shadow-lg">
            <span className="px-2 py-0.5 bg-amber-500 text-stone-950 font-mono-num font-bold rounded text-xs">
              {hud.interactPrompt.actionKey}
            </span>
            <span>{hud.interactPrompt.label}</span>
          </div>
        )}
      </div>

      {/* Collapsible Bottom Action Dock */}
      <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-20 flex flex-col items-center pointer-events-auto">
        {!dockCollapsed && (
          <div className="mb-1.5 flex items-center gap-1 bg-stone-950/88 border border-stone-800/80 rounded-lg px-2 py-1 text-[10px]">
            <button
              type="button"
              onClick={onToggleProne}
              title="Toggle Prone [Z]"
              className={`px-2 py-0.5 rounded cursor-pointer transition-transform duration-150 active:scale-95 ${
                hud.isProne ? 'bg-emerald-500 text-stone-950 font-bold' : 'text-stone-300 hover:bg-stone-800'
              }`}
            >
              Prone [Z]
            </button>
            <span className="text-stone-700">|</span>
            {(
              [
                { id: 'cheer', label: 'Cheer', key: '3' },
                { id: 'salute', label: 'Salute', key: '4' },
                { id: 'taunt', label: 'Taunt', key: '5' },
                { id: 'victory', label: 'Victory', key: '6' },
              ] as { id: EmoteId; label: string; key: string }[]
            ).map((em) => (
              <button
                key={em.id}
                type="button"
                onClick={() => onTriggerEmote(em.id)}
                title={`${em.label} [${em.key}]`}
                className={`px-2 py-0.5 rounded cursor-pointer transition-transform duration-150 active:scale-95 ${
                  hud.activeEmote === em.id
                    ? 'bg-amber-500 text-stone-950 font-bold'
                    : 'text-stone-300 hover:bg-stone-800'
                }`}
              >
                {em.label}
              </button>
            ))}
          </div>
        )}

        <button
          type="button"
          onClick={() => setDockCollapsed((v) => !v)}
          className="mb-1.5 px-3 py-1 bg-stone-950/90 border border-stone-700/70 rounded-md text-[11px] text-stone-300 hover:text-white cursor-pointer"
        >
          {dockCollapsed ? 'Show Dock (H)' : 'Hide Dock (H)'}
        </button>

        {!dockCollapsed && (
          <div className="bg-stone-950/92 border border-stone-700/70 rounded-xl px-2.5 sm:px-3 py-1.5 sm:py-2 flex items-center gap-1.5 sm:gap-2 shadow-xl animate-card-rise">
            <button
              type="button"
              onClick={onUsePotion}
              disabled={hud.inventory.potions <= 0}
              className="px-2.5 sm:px-3 py-1.5 rounded-lg bg-stone-900 hover:bg-stone-800 disabled:opacity-45 border border-stone-700 text-xs text-stone-100 flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <span className="font-mono-num text-rose-400 font-bold">1</span>
              <span className="hidden sm:inline">Potion</span>
              <span className="font-mono-num text-stone-400">×{hud.inventory.potions}</span>
            </button>

            <button
              type="button"
              onClick={onUseTonic}
              disabled={hud.inventory.tonics <= 0}
              className="px-2.5 sm:px-3 py-1.5 rounded-lg bg-stone-900 hover:bg-stone-800 disabled:opacity-45 border border-stone-700 text-xs text-stone-100 flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <span className="font-mono-num text-sky-400 font-bold">2</span>
              <span className="hidden sm:inline">Tonic</span>
              <span className="font-mono-num text-stone-400">×{hud.inventory.tonics}</span>
            </button>

            <div className="h-5 w-px bg-stone-700 mx-0.5 hidden sm:block" />

            <button
              type="button"
              onClick={onOpenForge}
              title="Gear & Upgrades [I]"
              className="px-2.5 sm:px-3 py-1.5 rounded-lg bg-stone-900 hover:bg-stone-800 border border-stone-700 text-xs text-stone-100 flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <Hammer className="w-3.5 h-3.5 text-amber-400" />
              <span className="hidden md:inline">Gear [I]</span>
            </button>

            <button
              type="button"
              onClick={onOpenMap}
              title="Valley Map [M]"
              className="px-2.5 sm:px-3 py-1.5 rounded-lg bg-stone-900 hover:bg-stone-800 border border-stone-700 text-xs text-stone-100 flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <MapIcon className="w-3.5 h-3.5 text-emerald-400" />
              <span className="hidden md:inline">Map [M]</span>
            </button>

            <div className="hidden lg:flex items-center gap-1.5 px-2 text-xs text-stone-300 font-mono-num">
              <Flame className="w-3.5 h-3.5 text-amber-400" />
              <span>{hud.checkpointsLit}/{hud.totalCheckpoints}</span>
              <span className="text-stone-600 mx-1">·</span>
              <span className="text-sky-300">{hud.inventory.shards}/3 Shards</span>
            </div>

            <div className="h-5 w-px bg-stone-700 mx-0.5" />

            <button
              type="button"
              onClick={onToggleTouchControls}
              title={touchControlsEnabled ? 'Hide Touch Controls' : 'Show Touch Controls'}
              className={`p-1.5 rounded-lg border cursor-pointer ${
                touchControlsEnabled
                  ? 'bg-amber-500/20 border-amber-500/60 text-amber-300'
                  : 'bg-stone-900 hover:bg-stone-800 border-stone-700 text-stone-400'
              }`}
            >
              <Gamepad2 className="w-4 h-4" />
            </button>

            {touchControlsEnabled && (
              <button
                type="button"
                onClick={onCustomizeTouchLayout}
                title="Customize Touch Controls Layout"
                className="p-1.5 rounded-lg bg-stone-900 hover:bg-stone-800 border border-stone-700 text-sky-300 cursor-pointer"
              >
                <SlidersHorizontal className="w-4 h-4" />
              </button>
            )}

            {gyroEnabled && (
              <button
                type="button"
                onClick={onCalibrateGyro}
                title="Recalibrate Gyroscope Center"
                className="p-1.5 rounded-lg bg-sky-500/20 hover:bg-sky-500/30 border border-sky-400/50 text-sky-300 cursor-pointer"
              >
                <Crosshair className="w-4 h-4" />
              </button>
            )}

            <button
              type="button"
              onClick={onToggleMute}
              title={muted ? 'Unmute Audio' : 'Mute Audio'}
              className="p-1.5 rounded-lg bg-stone-900 hover:bg-stone-800 border border-stone-700 text-stone-200 cursor-pointer"
            >
              {muted ? <VolumeX className="w-4 h-4 text-rose-400" /> : <Volume2 className="w-4 h-4 text-stone-200" />}
            </button>

            <button
              type="button"
              onClick={onPause}
              title="Pause & Settings (Esc)"
              className="p-1.5 rounded-lg bg-stone-900 hover:bg-stone-800 border border-stone-700 text-stone-200 cursor-pointer"
            >
              <Pause className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
