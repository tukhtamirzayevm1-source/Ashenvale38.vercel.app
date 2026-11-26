import React, { useEffect } from 'react';
import { Globe } from 'lucide-react';
import type { Difficulty, GamePhase } from '../types/game';

interface TitleScreenProps {
  phase: GamePhase;
  difficulty: Difficulty;
  hasSave: boolean;
  onlineCount: number;
  onSelectDifficulty: (d: Difficulty) => void;
  onStartNew: () => void;
  onContinue: () => void;
  onOpenMultiplayer: () => void;
}

const DIFFICULTIES: { id: Difficulty; label: string; desc: string }[] = [
  { id: 'adventurer', label: 'Adventurer', desc: 'Story-focused combat' },
  { id: 'warden', label: 'Warden', desc: 'Balanced challenge' },
  { id: 'eclipse', label: 'Eclipse', desc: 'Relentless foes' },
];

export const TitleScreen: React.FC<TitleScreenProps> = ({
  phase,
  difficulty,
  hasSave,
  onlineCount,
  onSelectDifficulty,
  onStartNew,
  onContinue,
  onOpenMultiplayer,
}) => {
  useEffect(() => {
    if (phase !== 'title') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Enter' || e.code === 'Space') {
        if ((e.target as HTMLElement)?.tagName === 'INPUT') return;
        e.preventDefault();
        if (hasSave) onContinue();
        else onStartNew();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [phase, hasSave, onContinue, onStartNew]);

  if (phase === 'loading') {
    return (
      <div className="fixed inset-0 z-30 flex flex-col items-center justify-center bg-stone-950 text-stone-100">
        <svg viewBox="0 0 80 80" className="w-16 h-16 mb-5 text-amber-400 animate-title-drift" fill="none">
          <circle cx="40" cy="40" r="28" stroke="currentColor" strokeWidth="2.5" strokeOpacity="0.35" />
          <path d="M40 8 A32 32 0 0 1 72 40" stroke="currentColor" strokeWidth="3" strokeLinecap="round">
            <animateTransform attributeName="transform" type="rotate" from="0 40 40" to="360 40 40" dur="1.1s" repeatCount="indefinite" />
          </path>
          <polygon points="40,22 46,40 40,58 34,40" fill="currentColor" fillOpacity="0.85" />
        </svg>
        <p className="font-display text-xl tracking-[0.22em] text-stone-200">ASHENVALE</p>
        <div className="mt-4 w-48 h-1 rounded-full bg-stone-800 overflow-hidden">
          <div className="h-full w-20 rounded-full bg-amber-400 animate-load-sweep" />
        </div>
        <p className="mt-2.5 text-xs text-stone-400">Forging valley terrain & atmospheric shaders</p>
      </div>
    );
  }

  if (phase !== 'title') return null;

  return (
    <div className="fixed inset-0 z-20 flex flex-col justify-between pointer-events-none">
      {/* Measured gradient scrim on left side only so center/right 3D world shines */}
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          background:
            'linear-gradient(90deg, rgba(12,10,9,0.88) 0%, rgba(12,10,9,0.52) 42%, rgba(12,10,9,0.08) 100%)',
        }}
      />

      <div className="relative z-10 flex flex-col justify-center flex-1 max-w-xl px-8 sm:px-14 pointer-events-auto animate-modal-spring">
        {/* Bespoke inline SVG crest & title lockup */}
        <div className="flex items-center gap-4 mb-5">
          <svg viewBox="0 0 64 64" className="w-12 h-12 text-amber-400 shrink-0 animate-title-drift" fill="none">
            <circle cx="32" cy="32" r="24" stroke="currentColor" strokeWidth="2" />
            <circle cx="36" cy="28" r="14" stroke="#f59e0b" strokeWidth="1.5" strokeOpacity="0.6" />
            <path d="M32 6 L35 28 L32 58 L29 28 Z" fill="currentColor" />
            <path d="M18 32 L32 29 L46 32 L32 35 Z" fill="#fef3c7" />
          </svg>
          <div>
            <p className="text-xs font-medium tracking-[0.24em] text-amber-400/90 uppercase">
              Warden of the Eclipse
            </p>
            <h1 className="font-display text-4xl sm:text-5xl font-bold tracking-wider text-stone-50 leading-none mt-1">
              ASHENVALE
            </h1>
          </div>
        </div>

        <p className="text-sm sm:text-base text-stone-300 leading-relaxed max-w-md mb-7">
          Battle solo through the valley or enter real-time team multiplayer with Hover-Skiffs, Relic Control beacons, touch controls, and precision gyroscope aiming.
        </p>

        {/* Difficulty Selector */}
        <div className="mb-6">
          <p className="text-xs font-medium text-stone-400 mb-2">Solo Campaign Difficulty</p>
          <div className="inline-flex p-1 bg-stone-900/95 border border-stone-700/70 rounded-lg gap-1">
            {DIFFICULTIES.map((d) => {
              const active = difficulty === d.id;
              return (
                <button
                  key={d.id}
                  type="button"
                  onClick={() => onSelectDifficulty(d.id)}
                  className={`px-3.5 py-2 text-xs font-medium rounded-md transition-transform duration-150 active:scale-95 whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'bg-amber-500 text-stone-950 font-semibold'
                      : 'text-stone-300 hover:text-white hover:bg-stone-800'
                  }`}
                >
                  {d.label}
                </button>
              );
            })}
          </div>
          <p className="text-xs text-stone-400 mt-1.5">
            {DIFFICULTIES.find((d) => d.id === difficulty)?.desc}
          </p>
        </div>

        {/* Primary Action CTAs */}
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={onOpenMultiplayer}
            className="px-6 py-3 bg-sky-500 hover:bg-sky-400 text-stone-950 font-bold text-sm rounded-lg transition-transform duration-150 hover:scale-[1.02] active:scale-95 whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-2 shadow-lg"
          >
            <Globe className="w-4 h-4" />
            <span>Multiplayer Arena</span>
            <span className="font-mono-num text-xs bg-stone-950/20 px-1.5 py-0.5 rounded">
              {onlineCount} Online
            </span>
          </button>

          {hasSave && (
            <button
              type="button"
              onClick={onContinue}
              className="px-6 py-3 bg-amber-500 hover:bg-amber-400 text-stone-950 font-semibold text-sm rounded-lg transition-transform duration-150 hover:scale-[1.02] active:scale-95 whitespace-nowrap shrink-0 cursor-pointer"
            >
              Continue Solo
            </button>
          )}
          <button
            type="button"
            onClick={onStartNew}
            className={`px-6 py-3 font-semibold text-sm rounded-lg transition-transform duration-150 hover:scale-[1.02] active:scale-95 whitespace-nowrap shrink-0 cursor-pointer ${
              hasSave
                ? 'bg-stone-800/95 hover:bg-stone-700 text-stone-100 border border-stone-600/70'
                : 'bg-amber-500 hover:bg-amber-400 text-stone-950'
            }`}
          >
            {hasSave ? 'New Solo' : 'Solo Campaign'}
          </button>
        </div>
      </div>

      {/* Single flat control-hint line */}
      <div className="relative z-10 px-8 sm:px-14 pb-6 text-xs text-stone-400 flex flex-wrap items-center gap-x-3 gap-y-1">
        <span>Touch &amp; Gyroscope Ready</span>
        <span aria-hidden="true">·</span>
        <span>WASD / Virtual Stick Move</span>
        <span aria-hidden="true">·</span>
        <span>Click / J Attack</span>
        <span aria-hidden="true">·</span>
        <span>Space Dodge</span>
        <span aria-hidden="true">·</span>
        <span>E Interact / Board Skiff</span>
      </div>
    </div>
  );
};
