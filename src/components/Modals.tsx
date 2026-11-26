import React from 'react';
import { X } from 'lucide-react';
import type {
  AudioSettings,
  GamePhase,
  GraphicsQuality,
  GyroMode,
  GyroPreset,
  GyroSettings,
  HUDState,
  MobileControlConfig,
  UpgradeLevels,
  WeatherType,
} from '../types/game';
import { GYRO_PRESETS, type GyroSensorState } from '../game/gyroscope';

interface ForgeModalProps {
  open: boolean;
  hud: HUDState;
  onClose: () => void;
  onUpgrade: (kind: keyof UpgradeLevels) => void;
  onBuyConsumable: (kind: 'potion' | 'tonic') => void;
}

export const ForgeModal: React.FC<ForgeModalProps> = ({
  open,
  hud,
  onClose,
  onUpgrade,
  onBuyConsumable,
}) => {
  if (!open) return null;

  const upgradeDefs: { key: keyof UpgradeLevels; title: string; bonus: string }[] = [
    { key: 'blade', title: 'Runeblade Temper', bonus: '+8 Attack Power & Rune Aura' },
    { key: 'armor', title: 'Aegis Plating', bonus: '+4 Defense Rating' },
    { key: 'vitality', title: 'Heartwood Vitality', bonus: '+30 Max Health' },
    { key: 'endurance', title: 'Windstep Endurance', bonus: '+25 Max Stamina' },
  ];

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center bg-black/75 p-4">
      <div className="bg-stone-900 border border-stone-700 rounded-2xl w-full max-w-2xl max-h-[88vh] overflow-y-auto p-6 shadow-2xl animate-modal-spring">
        <div className="flex items-center justify-between border-b border-stone-800 pb-4 mb-5">
          <div>
            <h2 className="font-display text-2xl font-bold text-stone-100">Forge & Arsenal</h2>
            <p className="text-xs text-stone-400 mt-1">
              Available Essence:{' '}
              <span className="font-mono-num text-amber-400 font-semibold">{hud.stats.essence}</span>
              <span className="mx-2">·</span>
              Attack <span className="font-mono-num text-stone-200">{hud.stats.attackPower}</span>
              <span className="mx-2">·</span>
              Defense <span className="font-mono-num text-stone-200">{hud.stats.defense}</span>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg bg-stone-800 hover:bg-stone-700 text-stone-300 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-6">
          {upgradeDefs.map((u) => {
            const lvl = hud.upgrades[u.key];
            const maxed = lvl >= 5;
            const cost = lvl * 60;
            const canAfford = !maxed && hud.stats.essence >= cost;
            return (
              <div key={u.key} className="bg-stone-950/80 border border-stone-800 rounded-xl p-4 flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-sm font-semibold text-stone-100">{u.title}</span>
                    <span className="font-mono-num text-xs text-amber-400">Tier {lvl}/5</span>
                  </div>
                  <p className="text-xs text-stone-400 mb-3">{u.bonus}</p>
                </div>
                <button
                  type="button"
                  disabled={!canAfford}
                  onClick={() => onUpgrade(u.key)}
                  className="w-full py-2 px-3 rounded-lg text-xs font-semibold bg-amber-500 hover:bg-amber-400 disabled:bg-stone-800 disabled:text-stone-500 text-stone-950 transition-colors cursor-pointer"
                >
                  {maxed ? 'Max Tier Reached' : `Upgrade (${cost} Essence)`}
                </button>
              </div>
            );
          })}
        </div>

        <div className="border-t border-stone-800 pt-4 mb-5">
          <h3 className="text-sm font-semibold text-stone-200 mb-3">Supplies & Provisions</h3>
          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              disabled={hud.stats.essence < 35}
              onClick={() => onBuyConsumable('potion')}
              className="px-4 py-2 rounded-lg bg-stone-800 hover:bg-stone-700 disabled:opacity-45 border border-stone-700 text-xs text-stone-100 cursor-pointer"
            >
              Craft Health Potion (35 Essence) · Owned: <span className="font-mono-num text-rose-400">{hud.inventory.potions}</span>
            </button>
            <button
              type="button"
              disabled={hud.stats.essence < 35}
              onClick={() => onBuyConsumable('tonic')}
              className="px-4 py-2 rounded-lg bg-stone-800 hover:bg-stone-700 disabled:opacity-45 border border-stone-700 text-xs text-stone-100 cursor-pointer"
            >
              Craft Stamina Tonic (35 Essence) · Owned: <span className="font-mono-num text-sky-400">{hud.inventory.tonics}</span>
            </button>
          </div>
        </div>

        <div className="border-t border-stone-800 pt-4">
          <h3 className="text-sm font-semibold text-stone-200 mb-2">
            Relic Archive ({hud.inventory.secretsFound}/2 Secrets Found)
          </h3>
          {hud.inventory.loreScrolls.length === 0 ? (
            <p className="text-xs text-stone-500">
              Explore the far shore of Lake Veridian and the hidden alcoves of the Sunken Aqueducts to uncover ancient relics.
            </p>
          ) : (
            <div className="space-y-2">
              {hud.inventory.loreScrolls.map((s, idx) => (
                <p key={idx} className="text-xs text-stone-300 bg-stone-950/70 border border-stone-800 rounded-lg p-3 leading-relaxed">
                  {s}
                </p>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

interface MapModalProps {
  open: boolean;
  hud: HUDState;
  onClose: () => void;
}

export const MapModal: React.FC<MapModalProps> = ({ open, hud, onClose }) => {
  if (!open) return null;

  const mapSize = 420;
  const toSvg = (wx: number, wz: number) => ({
    x: mapSize / 2 + (wx / 100) * (mapSize / 2),
    y: mapSize / 2 + (wz / 100) * (mapSize / 2),
  });
  const p = toSvg(hud.playerPos.x, hud.playerPos.z);

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center bg-black/75 p-4">
      <div className="bg-stone-900 border border-stone-700 rounded-2xl w-full max-w-xl p-6 shadow-2xl animate-modal-spring">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h2 className="font-display text-2xl font-bold text-stone-100">Valley of Ashenvale</h2>
            <p className="text-xs text-stone-400">
              Current Region: {hud.biomeLabel} · Shards {hud.inventory.shards}/3 · Secrets {hud.inventory.secretsFound}/2
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg bg-stone-800 hover:bg-stone-700 text-stone-300 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex justify-center">
          <svg viewBox={`0 0 ${mapSize} ${mapSize}`} className="w-full max-w-[400px] aspect-square rounded-xl bg-stone-950 border border-stone-800">
            {/* Outer Alpine Ridge */}
            <circle cx={mapSize / 2} cy={mapSize / 2} r={190} fill="#1b2119" stroke="#3f3f46" strokeWidth="2" />
            {/* Roads */}
            <line x1={toSvg(0, 8).x} y1={toSvg(0, 8).y} x2={toSvg(0, -64).x} y2={toSvg(0, -64).y} stroke="#57534e" strokeWidth="6" strokeLinecap="round" />
            <line x1={toSvg(0, 8).x} y1={toSvg(0, 8).y} x2={toSvg(-24, 16).x} y2={toSvg(-24, 16).y} stroke="#57534e" strokeWidth="5" strokeLinecap="round" />
            <line x1={toSvg(0, 4).x} y1={toSvg(0, 4).y} x2={toSvg(38, -15).x} y2={toSvg(38, -15).y} stroke="#57534e" strokeWidth="5" strokeLinecap="round" />

            {/* Lake Veridian */}
            <circle cx={toSvg(-36, 16).x} cy={toSvg(-36, 16).y} r={46} fill="#164e63" fillOpacity="0.8" />
            {/* Eclipse Citadel */}
            <circle cx={toSvg(0, -64).x} cy={toSvg(0, -64).y} r={38} fill="#4c0519" fillOpacity="0.7" stroke="#be123c" strokeWidth="1.5" />
            {/* Sunken Aqueducts */}
            <rect x={toSvg(30, -28).x} y={toSvg(30, -28).y} width={50} height={46} rx={8} fill="#44403c" fillOpacity="0.65" />
            {/* Sanctuary */}
            <circle cx={toSvg(0, 8).x} cy={toSvg(0, 8).y} r={24} fill="#78350f" fillOpacity="0.55" stroke="#d97706" strokeWidth="1.5" />

            {/* Labels */}
            <text x={toSvg(0, 22).x} y={toSvg(0, 22).y} textAnchor="middle" fill="#fcd34d" fontSize="10" fontWeight="600">Sunwatch Sanctuary</text>
            <text x={toSvg(-36, 16).x} y={toSvg(-36, 16).y} textAnchor="middle" fill="#7dd3fc" fontSize="10" fontWeight="600">Lake Veridian</text>
            <text x={toSvg(42, -31).x} y={toSvg(42, -31).y} textAnchor="middle" fill="#d6d3d1" fontSize="10" fontWeight="600">Sunken Aqueducts</text>
            <text x={toSvg(0, -84).x} y={toSvg(0, -84).y} textAnchor="middle" fill="#fda4af" fontSize="11" fontWeight="700">Eclipse Citadel</text>

            {/* Entities */}
            {hud.minimapEntities.map((ent, idx) => {
              const pos = toSvg(ent.x, ent.z);
              if (ent.kind === 'objective') {
                return <circle key={idx} cx={pos.x} cy={pos.y} r={8} fill="none" stroke="#fbbf24" strokeWidth="2" />;
              }
              const col =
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
              return <circle key={idx} cx={pos.x} cy={pos.y} r={ent.kind === 'boss' ? 5.5 : 3.5} fill={col} />;
            })}

            {/* Player */}
            <circle cx={p.x} cy={p.y} r={6} fill="#fef3c7" stroke="#0c0a09" strokeWidth="2" />
          </svg>
        </div>

        <div className="mt-4 flex flex-wrap justify-center gap-x-4 gap-y-1 text-[11px] text-stone-400">
          <span>Yellow Ring: Objective</span>
          <span className="text-sky-400">Blue: Eclipse Shard</span>
          <span className="text-emerald-400">Green: Secret Chest</span>
          <span className="text-amber-400">Orange: Checkpoint</span>
          <span className="text-rose-400">Red: Hostiles</span>
        </div>
      </div>
    </div>
  );
};

interface PauseModalProps {
  phase: GamePhase;
  hud: HUDState;
  audio: AudioSettings;
  graphics: GraphicsQuality;
  mobileConfig: MobileControlConfig;
  gyroSettings: GyroSettings;
  gyroSensorState: GyroSensorState;
  onResume: () => void;
  onSave: () => void;
  onLoad: () => void;
  onRespawn: () => void;
  onReturnTitle: () => void;
  onSetTime: (t: number, auto: boolean) => void;
  onSetWeather: (w: WeatherType, auto: boolean) => void;
  onSetAudio: (partial: Partial<AudioSettings>) => void;
  onSetGraphics: (g: GraphicsQuality) => void;
  onUpdateMobileConfig: (cfg: MobileControlConfig) => void;
  onEnterEditMobileLayout: () => void;
  onResetMobileLayout: () => void;
  onUpdateGyroSettings: (next: GyroSettings) => void;
  onCalibrateGyro: () => void;
}

export const PauseModal: React.FC<PauseModalProps> = ({
  phase,
  hud,
  audio,
  graphics,
  mobileConfig,
  gyroSettings,
  gyroSensorState,
  onResume,
  onSave,
  onLoad,
  onRespawn,
  onReturnTitle,
  onSetTime,
  onSetWeather,
  onSetAudio,
  onSetGraphics,
  onUpdateMobileConfig,
  onEnterEditMobileLayout,
  onResetMobileLayout,
  onUpdateGyroSettings,
  onCalibrateGyro,
}) => {
  if (phase === 'victory') {
    return (
      <div className="fixed inset-0 z-30 flex items-center justify-center bg-black/80 p-4">
        <div className="bg-stone-900 border border-amber-500/50 rounded-2xl max-w-md w-full p-7 text-center shadow-2xl animate-modal-spring">
          <div className="animate-banner-burst">
            <p className="text-xs font-semibold tracking-[0.2em] text-amber-400 uppercase mb-2">
              Victory
            </p>
            <h2 className="font-display text-3xl font-bold text-stone-50 mb-3">
              Eclipse Shattered
            </h2>
          </div>
          <p className="text-sm text-stone-300 leading-relaxed mb-6">
            Malakor has fallen and the Sun-Crown shines once more over Ashenvale.
          </p>
          <div className="grid grid-cols-3 gap-2 bg-stone-950 border border-stone-800 rounded-xl p-3 mb-6 text-xs">
            <div>
              <p className="text-stone-400">Level</p>
              <p className="font-mono-num text-base font-bold text-amber-400">{hud.stats.level}</p>
            </div>
            <div>
              <p className="text-stone-400">Foes Slain</p>
              <p className="font-mono-num text-base font-bold text-stone-100">{hud.enemiesDefeated}</p>
            </div>
            <div>
              <p className="text-stone-400">Secrets</p>
              <p className="font-mono-num text-base font-bold text-emerald-400">{hud.inventory.secretsFound}/2</p>
            </div>
          </div>
          <div className="flex flex-col gap-2.5">
            <button
              type="button"
              onClick={onResume}
              className="w-full py-2.5 bg-amber-500 hover:bg-amber-400 text-stone-950 font-semibold text-sm rounded-lg cursor-pointer"
            >
              Continue Exploring Valley
            </button>
            <button
              type="button"
              onClick={onReturnTitle}
              className="w-full py-2.5 bg-stone-800 hover:bg-stone-700 text-stone-200 font-medium text-sm rounded-lg cursor-pointer"
            >
              Return to Title
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (phase === 'gameover') {
    return (
      <div className="fixed inset-0 z-30 flex items-center justify-center bg-black/82 p-4">
        <div className="bg-stone-900 border border-rose-500/50 rounded-2xl max-w-md w-full p-7 text-center shadow-2xl animate-modal-spring">
          <h2 className="font-display text-3xl font-bold text-rose-400 mb-2 animate-banner-burst">Fallen in Battle</h2>
          <p className="text-sm text-stone-300 mb-6">
            The shadow tide overwhelmed you. Rekindle your spirit at the last lit brazier.
          </p>
          <div className="flex flex-col gap-2.5">
            <button
              type="button"
              onClick={onRespawn}
              className="w-full py-2.5 bg-amber-500 hover:bg-amber-400 text-stone-950 font-semibold text-sm rounded-lg cursor-pointer"
            >
              Revive at Checkpoint
            </button>
            <button
              type="button"
              onClick={onReturnTitle}
              className="w-full py-2.5 bg-stone-800 hover:bg-stone-700 text-stone-200 font-medium text-sm rounded-lg cursor-pointer"
            >
              Return to Title
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (phase !== 'paused') return null;

  const timePresets = [
    { label: 'Sunrise', val: 0.25 },
    { label: 'Noon', val: 0.5 },
    { label: 'Sunset', val: 0.75 },
    { label: 'Night', val: 0.02 },
  ];

  const weathers: { id: WeatherType; label: string }[] = [
    { id: 'clear', label: 'Clear' },
    { id: 'mist', label: 'Mist' },
    { id: 'rain', label: 'Storm' },
    { id: 'ashfall', label: 'Ashfall' },
  ];

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center bg-black/78 p-4">
      <div className="bg-stone-900 border border-stone-700 rounded-2xl w-full max-w-xl max-h-[88vh] overflow-y-auto p-6 shadow-2xl animate-modal-spring">
        <div className="flex items-center justify-between border-b border-stone-800 pb-4 mb-5">
          <div>
            <h2 className="font-display text-2xl font-bold text-stone-100">Pause & World Controls</h2>
            <p className="text-xs text-stone-400 font-mono-num">
              Performance: {hud.fps} FPS · {hud.biomeLabel}
            </p>
          </div>
          <button
            type="button"
            onClick={onResume}
            className="px-4 py-2 bg-amber-500 hover:bg-amber-400 text-stone-950 font-semibold text-xs rounded-lg cursor-pointer"
          >
            Resume (Esc)
          </button>
        </div>

        {/* Time & Weather Controls */}
        <div className="space-y-4 mb-6">
          <div>
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-semibold text-stone-300">Time of Day</span>
              <button
                type="button"
                onClick={() => onSetTime(hud.timeOfDay, !hud.autoTimeCycle)}
                className="text-xs text-amber-400 hover:underline cursor-pointer"
              >
                Auto Cycle: {hud.autoTimeCycle ? 'On' : 'Off'}
              </button>
            </div>
            <div className="grid grid-cols-4 gap-2">
              {timePresets.map((tp) => (
                <button
                  key={tp.label}
                  type="button"
                  onClick={() => onSetTime(tp.val, false)}
                  className="py-1.5 px-2 rounded-lg bg-stone-800 hover:bg-stone-700 border border-stone-700 text-xs text-stone-200 cursor-pointer"
                >
                  {tp.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-semibold text-stone-300">Weather System</span>
              <button
                type="button"
                onClick={() => onSetWeather(hud.weather, !hud.autoWeather)}
                className="text-xs text-amber-400 hover:underline cursor-pointer"
              >
                Auto Weather: {hud.autoWeather ? 'On' : 'Off'}
              </button>
            </div>
            <div className="grid grid-cols-4 gap-2">
              {weathers.map((w) => (
                <button
                  key={w.id}
                  type="button"
                  onClick={() => onSetWeather(w.id, false)}
                  className={`py-1.5 px-2 rounded-lg border text-xs cursor-pointer ${
                    hud.weather === w.id
                      ? 'bg-amber-500 text-stone-950 border-amber-400 font-semibold'
                      : 'bg-stone-800 hover:bg-stone-700 border-stone-700 text-stone-200'
                  }`}
                >
                  {w.label}
                </button>
              ))}
            </div>
          </div>

          {/* Audio & Graphics */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-stone-800">
            <div className="space-y-2.5">
              <span className="text-xs font-semibold text-stone-300 block">Audio & Voice-Over</span>
              <label className="flex items-center justify-between text-xs text-stone-300">
                <span>Music Volume</span>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={audio.musicVolume}
                  onChange={(e) => onSetAudio({ musicVolume: parseFloat(e.target.value) })}
                  className="w-28 accent-amber-500"
                />
              </label>
              <label className="flex items-center justify-between text-xs text-stone-300">
                <span>SFX Volume</span>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={audio.sfxVolume}
                  onChange={(e) => onSetAudio({ sfxVolume: parseFloat(e.target.value) })}
                  className="w-28 accent-amber-500"
                />
              </label>
              <div className="flex items-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => onSetAudio({ muted: !audio.muted })}
                  className="px-3 py-1.5 rounded-lg bg-stone-800 border border-stone-700 text-xs text-stone-200 cursor-pointer"
                >
                  {audio.muted ? 'Unmute All' : 'Mute All'}
                </button>
                <button
                  type="button"
                  onClick={() => onSetAudio({ voiceOver: !audio.voiceOver })}
                  className="px-3 py-1.5 rounded-lg bg-stone-800 border border-stone-700 text-xs text-stone-200 cursor-pointer"
                >
                  Voice-Over: {audio.voiceOver ? 'On' : 'Off'}
                </button>
              </div>
            </div>

            <div className="space-y-2.5">
              <span className="text-xs font-semibold text-stone-300 block">Graphics Preset</span>
              <div className="flex gap-2">
                {(['high', 'balanced'] as GraphicsQuality[]).map((g) => (
                  <button
                    key={g}
                    type="button"
                    onClick={() => onSetGraphics(g)}
                    className={`flex-1 py-2 px-3 rounded-lg border text-xs capitalize cursor-pointer ${
                      graphics === g
                        ? 'bg-amber-500 text-stone-950 border-amber-400 font-semibold'
                        : 'bg-stone-800 hover:bg-stone-700 border-stone-700 text-stone-200'
                    }`}
                  >
                    {g}
                  </button>
                ))}
              </div>
              <p className="text-[11px] text-stone-400">
                High enables Bloom, Motion Blur & Retina DPR. Balanced prioritizes locked 60 FPS.
              </p>
            </div>
          </div>

          {/* Touch & Mobile Controls Customization */}
          <div className="pt-3 border-t border-stone-800 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-stone-200">Touch & Mobile Controls</span>
              <button
                type="button"
                onClick={() => onUpdateMobileConfig({ ...mobileConfig, enabled: !mobileConfig.enabled })}
                className={`px-3 py-1 rounded-md border text-xs font-medium cursor-pointer ${
                  mobileConfig.enabled
                    ? 'bg-amber-500 text-stone-950 border-amber-400 font-semibold'
                    : 'bg-stone-800 text-stone-300 border-stone-700'
                }`}
              >
                {mobileConfig.enabled ? 'Enabled' : 'Disabled'}
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <span className="text-[11px] text-stone-400 block mb-1.5">Handedness Layout</span>
                <div className="grid grid-cols-2 gap-2">
                  {(['right', 'left'] as const).map((hand) => (
                    <button
                      key={hand}
                      type="button"
                      onClick={() => onUpdateMobileConfig({ ...mobileConfig, handedness: hand })}
                      className={`py-1.5 px-2.5 rounded-lg border text-xs capitalize cursor-pointer ${
                        mobileConfig.handedness === hand
                          ? 'bg-sky-500/25 border-sky-400 text-sky-200 font-semibold'
                          : 'bg-stone-800 hover:bg-stone-700 border-stone-700 text-stone-300'
                      }`}
                    >
                      {hand}-Handed
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <label className="flex items-center justify-between text-xs text-stone-300">
                  <span>Button Size ({Math.round(mobileConfig.scale * 100)}%)</span>
                  <input
                    type="range"
                    min={0.75}
                    max={1.35}
                    step={0.05}
                    value={mobileConfig.scale}
                    onChange={(e) =>
                      onUpdateMobileConfig({ ...mobileConfig, scale: parseFloat(e.target.value) })
                    }
                    className="w-28 accent-amber-500"
                  />
                </label>

                <label className="flex items-center justify-between text-xs text-stone-300">
                  <span>Joystick Size ({mobileConfig.joystickSize}px)</span>
                  <input
                    type="range"
                    min={112}
                    max={172}
                    step={4}
                    value={mobileConfig.joystickSize}
                    onChange={(e) =>
                      onUpdateMobileConfig({ ...mobileConfig, joystickSize: parseInt(e.target.value, 10) })
                    }
                    className="w-28 accent-amber-500"
                  />
                </label>

                <label className="flex items-center justify-between text-xs text-stone-300">
                  <span>Opacity ({Math.round(mobileConfig.opacity * 100)}%)</span>
                  <input
                    type="range"
                    min={0.35}
                    max={1}
                    step={0.05}
                    value={mobileConfig.opacity}
                    onChange={(e) =>
                      onUpdateMobileConfig({ ...mobileConfig, opacity: parseFloat(e.target.value) })
                    }
                    className="w-28 accent-amber-500"
                  />
                </label>
              </div>
            </div>

            <div className="flex flex-wrap gap-2 pt-1">
              <button
                type="button"
                onClick={onEnterEditMobileLayout}
                className="px-3.5 py-1.5 rounded-lg bg-sky-500/20 hover:bg-sky-500/30 border border-sky-400/50 text-xs font-medium text-sky-200 cursor-pointer"
              >
                Customize Positions (Drag)
              </button>
              <button
                type="button"
                onClick={onResetMobileLayout}
                className="px-3.5 py-1.5 rounded-lg bg-stone-800 hover:bg-stone-700 border border-stone-700 text-xs text-stone-300 cursor-pointer"
              >
                Reset Default Layout
              </button>
            </div>
          </div>

          {/* Gyroscope Camera & Aiming Settings */}
          <div className="pt-3 border-t border-stone-800 space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <span className="text-xs font-semibold text-stone-200">Gyroscope Camera &amp; Aiming</span>
                <p className="text-[11px] text-stone-400">
                  Sensor: <span className="font-mono-num text-sky-300">{gyroSensorState}</span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => onUpdateGyroSettings({ ...gyroSettings, enabled: !gyroSettings.enabled })}
                className={`px-3 py-1 rounded-md border text-xs font-medium cursor-pointer ${
                  gyroSettings.enabled
                    ? 'bg-sky-500 text-stone-950 border-sky-400 font-semibold'
                    : 'bg-stone-800 text-stone-300 border-stone-700'
                }`}
              >
                {gyroSettings.enabled ? 'Gyro On' : 'Gyro Off'}
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-2.5">
                <div>
                  <span className="text-[11px] text-stone-400 block mb-1">Control Mode</span>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(
                      [
                        { id: 'hybrid', label: 'Hybrid' },
                        { id: 'gyroOnly', label: 'Gyro Only' },
                        { id: 'aimOnly', label: 'Aim Only' },
                      ] as { id: GyroMode; label: string }[]
                    ).map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => onUpdateGyroSettings({ ...gyroSettings, mode: m.id })}
                        className={`py-1.5 px-2 rounded-lg border text-[11px] cursor-pointer ${
                          gyroSettings.mode === m.id
                            ? 'bg-sky-500/25 border-sky-400 text-sky-200 font-semibold'
                            : 'bg-stone-800 border-stone-700 text-stone-300'
                        }`}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <span className="text-[11px] text-stone-400 block mb-1">Sensitivity Preset</span>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(['precision', 'balanced', 'swift'] as Exclude<GyroPreset, 'custom'>[]).map((p) => (
                      <button
                        key={p}
                        type="button"
                        onClick={() =>
                          onUpdateGyroSettings({
                            ...gyroSettings,
                            preset: p,
                            ...GYRO_PRESETS[p],
                          })
                        }
                        className={`py-1.5 px-2 rounded-lg border text-[11px] capitalize cursor-pointer ${
                          gyroSettings.preset === p
                            ? 'bg-amber-500/25 border-amber-400 text-amber-200 font-semibold'
                            : 'bg-stone-800 border-stone-700 text-stone-300'
                        }`}
                      >
                        {p}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="space-y-2">
                <label className="flex items-center justify-between text-xs text-stone-300">
                  <span>Horizontal Sens ({gyroSettings.sensitivityX.toFixed(2)}x)</span>
                  <input
                    type="range"
                    min={0.2}
                    max={3.0}
                    step={0.05}
                    value={gyroSettings.sensitivityX}
                    onChange={(e) =>
                      onUpdateGyroSettings({
                        ...gyroSettings,
                        preset: 'custom',
                        sensitivityX: parseFloat(e.target.value),
                      })
                    }
                    className="w-28 accent-sky-400"
                  />
                </label>

                <label className="flex items-center justify-between text-xs text-stone-300">
                  <span>Vertical Sens ({gyroSettings.sensitivityY.toFixed(2)}x)</span>
                  <input
                    type="range"
                    min={0.2}
                    max={3.0}
                    step={0.05}
                    value={gyroSettings.sensitivityY}
                    onChange={(e) =>
                      onUpdateGyroSettings({
                        ...gyroSettings,
                        preset: 'custom',
                        sensitivityY: parseFloat(e.target.value),
                      })
                    }
                    className="w-28 accent-sky-400"
                  />
                </label>

                <label className="flex items-center justify-between text-xs text-stone-300">
                  <span>Anti-Shake Filter ({Math.round(gyroSettings.smoothing * 100)}%)</span>
                  <input
                    type="range"
                    min={0.1}
                    max={0.9}
                    step={0.05}
                    value={gyroSettings.smoothing}
                    onChange={(e) =>
                      onUpdateGyroSettings({
                        ...gyroSettings,
                        preset: 'custom',
                        smoothing: parseFloat(e.target.value),
                      })
                    }
                    className="w-28 accent-sky-400"
                  />
                </label>
              </div>
            </div>

            <div className="flex flex-wrap gap-2 pt-1">
              <button
                type="button"
                onClick={onCalibrateGyro}
                className="px-3.5 py-1.5 rounded-lg bg-sky-500/20 hover:bg-sky-500/30 border border-sky-400/50 text-xs font-medium text-sky-200 cursor-pointer"
              >
                Calibrate Center
              </button>
              <button
                type="button"
                onClick={() => onUpdateGyroSettings({ ...gyroSettings, invertY: !gyroSettings.invertY })}
                className={`px-3.5 py-1.5 rounded-lg border text-xs cursor-pointer ${
                  gyroSettings.invertY
                    ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                    : 'bg-stone-800 border-stone-700 text-stone-300'
                }`}
              >
                Invert Y: {gyroSettings.invertY ? 'On' : 'Off'}
              </button>
            </div>
          </div>
        </div>

        {/* Save / Load / Quit */}
        <div className="border-t border-stone-800 pt-4 flex flex-wrap gap-2.5 justify-between">
          <div className="flex gap-2">
            <button
              type="button"
              onClick={onSave}
              className="px-4 py-2 rounded-lg bg-stone-800 hover:bg-stone-700 border border-stone-700 text-xs font-medium text-stone-100 cursor-pointer"
            >
              Save Progress
            </button>
            <button
              type="button"
              onClick={onLoad}
              className="px-4 py-2 rounded-lg bg-stone-800 hover:bg-stone-700 border border-stone-700 text-xs font-medium text-stone-100 cursor-pointer"
            >
              Load Saved
            </button>
          </div>
          <button
            type="button"
            onClick={onReturnTitle}
            className="px-4 py-2 rounded-lg bg-rose-950/70 hover:bg-rose-900/80 border border-rose-800/60 text-xs font-medium text-rose-200 cursor-pointer"
          >
            Quit to Title
          </button>
        </div>
      </div>
    </div>
  );
};
