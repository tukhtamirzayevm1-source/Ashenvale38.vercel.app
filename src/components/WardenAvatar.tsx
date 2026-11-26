import React from 'react';

interface WardenAvatarProps {
  avatarId: number;
  size?: 'sm' | 'md' | 'lg';
  team?: 'solar' | 'eclipse';
}

const AVATARS = [
  { bg: 'from-amber-500/30 to-stone-900', stroke: '#fbbf24', label: 'Suncrest' },
  { bg: 'from-sky-500/30 to-stone-900', stroke: '#38bdf8', label: 'Aether' },
  { bg: 'from-rose-500/30 to-stone-900', stroke: '#fb7185', label: 'Crimson' },
  { bg: 'from-emerald-500/30 to-stone-900', stroke: '#34d399', label: 'Sylvan' },
  { bg: 'from-violet-500/30 to-stone-900', stroke: '#c084fc', label: 'Twilight' },
  { bg: 'from-orange-500/30 to-stone-900', stroke: '#fb923c', label: 'Forge' },
];

export const WardenAvatar: React.FC<WardenAvatarProps> = ({ avatarId, size = 'md', team }) => {
  const def = AVATARS[((avatarId % AVATARS.length) + AVATARS.length) % AVATARS.length];
  const dim = size === 'sm' ? 'w-8 h-8' : size === 'lg' ? 'w-12 h-12' : 'w-10 h-10';
  const ring =
    team === 'solar'
      ? 'border-amber-400/80'
      : team === 'eclipse'
        ? 'border-rose-400/80'
        : 'border-stone-600/80';

  return (
    <div
      title={def.label}
      className={`${dim} rounded-full bg-gradient-to-br ${def.bg} border ${ring} flex items-center justify-center shrink-0 shadow-md`}
    >
      <svg viewBox="0 0 32 32" className="w-2/3 h-2/3" fill="none" stroke={def.stroke} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        {avatarId % 6 === 0 && (
          <>
            <circle cx="16" cy="16" r="7" />
            <path d="M16 4v4M16 24v4M4 16h4M24 16h4" />
          </>
        )}
        {avatarId % 6 === 1 && (
          <>
            <polygon points="16,4 25,16 16,28 7,16" />
            <circle cx="16" cy="16" r="2.5" fill={def.stroke} />
          </>
        )}
        {avatarId % 6 === 2 && (
          <>
            <path d="M16 4l9 6v7c0 6-4 9-9 11-5-2-9-5-9-11v-7l9-6z" />
            <path d="M16 11v10" />
          </>
        )}
        {avatarId % 6 === 3 && (
          <>
            <path d="M16 5c5 4 7 9 7 14a7 7 0 1 1-14 0c0-5 2-10 7-14z" />
            <path d="M16 12v11" />
          </>
        )}
        {avatarId % 6 === 4 && (
          <>
            <path d="M21 8a8 8 0 1 0 0 16 6.5 6.5 0 0 1 0-16z" />
            <circle cx="21" cy="16" r="1.5" fill={def.stroke} />
          </>
        )}
        {avatarId % 6 === 5 && (
          <>
            <polygon points="16,5 26,23 6,23" />
            <line x1="16" y1="12" x2="16" y2="19" />
          </>
        )}
      </svg>
    </div>
  );
};
