import React, { useId } from 'react';
import type { MapDefinition } from '../types/game';

function hex(n: number): string {
  return `#${(n & 0xffffff).toString(16).padStart(6, '0')}`;
}

interface MapPreviewArtProps {
  map: MapDefinition;
  className?: string;
}

export const MapPreviewArt: React.FC<MapPreviewArtProps> = ({ map, className = '' }) => {
  const uid = useId().replace(/:/g, '');
  const zenith = hex(map.skyZenith);
  const horizon = hex(map.skyHorizon);
  const ground1 = hex(map.groundPrimary);
  const ground2 = hex(map.groundSecondary);
  const road = hex(map.roadColor);
  const water = hex(map.waterColor);
  const accent = hex(map.accentColor);

  const isNight = map.lightingLabel === 'Night';
  const isSunset = map.lightingLabel === 'Sunset';
  const isSunrise = map.lightingLabel === 'Sunrise';

  const renderLandmarks = () => {
    switch (map.archetype) {
      case 'urban_city':
      case 'modern_downtown':
      case 'night_city':
        return (
          <g>
            <rect x="26" y="48" width="24" height="72" fill={ground2} opacity="0.92" />
            <rect x="54" y="32" width="28" height="88" fill="#181c26" />
            <rect x="86" y="42" width="22" height="78" fill={ground2} />
            <rect x="122" y="20" width="32" height="100" fill="#141822" />
            <rect x="136" y="10" width="3" height="12" fill={accent} />
            <rect x="160" y="38" width="26" height="82" fill="#1b202b" />
            <rect x="194" y="28" width="28" height="92" fill={ground2} />
            <rect x="228" y="46" width="32" height="74" fill="#151923" />
            {/* Glowing city windows & neon */}
            <g fill={accent} opacity={isNight ? 0.9 : 0.6}>
              <rect x="60" y="40" width="5" height="3" />
              <rect x="70" y="40" width="5" height="3" />
              <rect x="60" y="50" width="5" height="3" />
              <rect x="128" y="30" width="6" height="3" />
              <rect x="142" y="30" width="6" height="3" />
              <rect x="128" y="42" width="6" height="3" />
              <rect x="142" y="54" width="6" height="3" />
              <rect x="200" y="36" width="16" height="3" />
              <rect x="166" y="48" width="14" height="3" />
            </g>
            {/* Avenue perspective */}
            <polygon points="116,160 164,160 148,116 132,116" fill={road} />
            <line x1="140" y1="118" x2="140" y2="158" stroke={accent} strokeWidth="2" strokeDasharray="5 4" />
          </g>
        );

      case 'desert_dunes':
        return (
          <g>
            <path d="M0,118 Q68,86 132,112 T280,104 L280,160 L0,160 Z" fill={ground2} />
            <path d="M0,130 Q84,104 168,128 T280,120 L280,160 L0,160 Z" fill={ground1} />
            {/* Sandstone obelisk & ruins */}
            <polygon points="134,54 146,54 150,118 130,118" fill="#8b6944" />
            <polygon points="134,54 140,42 146,54" fill={accent} />
            <rect x="58" y="92" width="20" height="26" fill="#7c5d3c" />
            <rect x="206" y="88" width="18" height="30" fill="#7c5d3c" />
          </g>
        );

      case 'snowy_mountain':
        return (
          <g>
            <polygon points="0,124 62,48 124,124" fill="#64748b" />
            <polygon points="88,126 154,32 222,126" fill="#73849c" />
            <polygon points="178,126 238,54 280,126" fill="#5c6c82" />
            {/* Snow caps */}
            <polygon points="154,32 132,64 146,58 158,68 176,64" fill="#f1f5f9" />
            <polygon points="62,48 44,72 58,68 78,70" fill="#f1f5f9" />
            <polygon points="238,54 222,74 238,70 254,74" fill="#e2e8f0" />
            {/* Lodge & pines */}
            <polygon points="120,106 140,94 160,106 160,122 120,122" fill="#4b3629" />
            <rect x="135" y="110" width="10" height="8" fill={accent} />
            <polygon points="40,124 48,100 56,124" fill="#2b4538" />
            <polygon points="228,124 236,98 244,124" fill="#2b4538" />
          </g>
        );

      case 'tropical_island':
      case 'beach_cove':
        return (
          <g>
            {/* Ocean horizon */}
            <rect x="0" y="98" width="280" height="62" fill={water} />
            {/* Sandy crescent */}
            <path d="M18,160 Q140,96 262,160 Z" fill={ground1} />
            {/* Palm trees */}
            <path d="M74,126 Q68,94 62,74" stroke="#5c422c" strokeWidth="4" fill="none" />
            <path d="M62,74 Q42,68 38,80 M62,74 Q58,56 76,62 M62,74 Q82,70 84,84" stroke="#2f7d47" strokeWidth="3.5" fill="none" />
            <path d="M210,128 Q216,96 222,76" stroke="#5c422c" strokeWidth="4" fill="none" />
            <path d="M222,76 Q202,68 198,82 M222,76 Q226,56 240,64 M222,76 Q244,72 246,86" stroke="#2f7d47" strokeWidth="3.5" fill="none" />
            {/* Pier / Lighthouse */}
            <rect x="132" y="76" width="12" height="36" fill="#e7e5e4" />
            <rect x="130" y="70" width="16" height="6" fill={accent} />
          </g>
        );

      case 'coastal_city':
      case 'harbor_dock':
        return (
          <g>
            <rect x="0" y="106" width="280" height="54" fill={water} />
            <rect x="0" y="100" width="165" height="20" fill={road} />
            {/* Gantry Cranes & Freighter */}
            <path d="M168,124 L250,124 L240,136 L178,136 Z" fill="#334155" />
            <rect x="190" y="112" width="18" height="12" fill={accent} />
            <rect x="212" y="112" width="18" height="12" fill="#0284c7" />
            <path d="M46,102 L46,44 L86,44 M62,44 L62,102" stroke={accent} strokeWidth="4" fill="none" />
            <rect x="100" y="58" width="26" height="44" fill="#334155" />
            <rect x="14" y="68" width="22" height="34" fill="#475569" />
          </g>
        );

      case 'industrial_factory':
        return (
          <g>
            <rect x="0" y="112" width="280" height="48" fill={ground1} />
            <rect x="34" y="64" width="66" height="52" fill="#333842" />
            <polygon points="34,64 50,52 50,64 66,52 66,64 82,52 82,64 100,52 100,64" fill="#272b33" />
            {/* Smokestacks */}
            <rect x="116" y="28" width="10" height="86" fill="#3f3f46" />
            <rect x="136" y="34" width="10" height="80" fill="#3f3f46" />
            <rect x="116" y="34" width="10" height="5" fill={accent} />
            <rect x="136" y="40" width="10" height="5" fill={accent} />
            {/* Silos */}
            <rect x="174" y="64" width="26" height="50" rx="6" fill="#52525b" />
            <rect x="208" y="72" width="26" height="42" rx="6" fill="#3f3f46" />
          </g>
        );

      case 'military_base':
      case 'airport_runway':
        return (
          <g>
            <rect x="0" y="112" width="280" height="48" fill={ground1} />
            <polygon points="94,160 186,160 156,112 124,112" fill={road} />
            <line x1="140" y1="116" x2="140" y2="158" stroke="#f8fafc" strokeWidth="2.5" strokeDasharray="8 6" />
            {/* Control Tower / Hangar */}
            <rect x="44" y="76" width="52" height="38" rx="14" fill="#3f464e" />
            <rect x="196" y="38" width="14" height="76" fill="#475569" />
            <polygon points="186,38 220,38 214,26 192,26" fill={accent} />
            {/* Radar dish */}
            <circle cx="70" cy="54" r="10" fill="none" stroke={accent} strokeWidth="2.5" />
          </g>
        );

      case 'scifi_orbital':
      case 'underground_vault':
        return (
          <g>
            <rect x="0" y="114" width="280" height="46" fill={ground1} />
            {/* Reactor Core & Orbital Rings */}
            <circle cx="140" cy="74" r="32" fill="none" stroke={accent} strokeWidth="2" strokeDasharray="8 4" />
            <ellipse cx="140" cy="74" rx="54" ry="14" fill="none" stroke={accent} strokeWidth="1.8" opacity="0.7" />
            <circle cx="140" cy="74" r="13" fill={accent} opacity="0.85" />
            <polygon points="36,116 68,54 88,116" fill="#1e293b" />
            <polygon points="192,116 212,54 244,116" fill="#1e293b" />
            <line x1="88" y1="116" x2="192" y2="116" stroke={accent} strokeWidth="2" />
          </g>
        );

      case 'stadium_arena':
      case 'small_arena':
        return (
          <g>
            <rect x="0" y="114" width="280" height="46" fill={ground1} />
            {/* Bowl Stands */}
            <path d="M22,116 L46,72 L234,72 L258,116 Z" fill={ground2} />
            <path d="M38,116 L58,82 L222,82 L242,116 Z" fill={road} opacity="0.65" />
            {/* Floodlight Pylons */}
            <rect x="52" y="34" width="5" height="42" fill="#64748b" />
            <rect x="44" y="28" width="22" height="8" fill={accent} />
            <rect x="223" y="34" width="5" height="42" fill="#64748b" />
            <rect x="214" y="28" width="22" height="8" fill={accent} />
            <ellipse cx="140" cy="134" rx="68" ry="14" fill="none" stroke={accent} strokeWidth="2" />
          </g>
        );

      case 'canyon_gorge':
        return (
          <g>
            <polygon points="0,130 0,46 68,52 94,124" fill="#8d4930" />
            <polygon points="280,130 280,42 208,48 184,124" fill="#7c3e28" />
            <path d="M90,112 Q140,78 190,112" fill="none" stroke="#9e5336" strokeWidth="14" />
            <rect x="0" y="122" width="280" height="38" fill={ground1} />
            <polygon points="118,160 162,160 150,122 130,122" fill={water} />
          </g>
        );

      case 'village_hamlet':
      case 'countryside_pasture':
      case 'abandoned_town':
        return (
          <g>
            <path d="M0,116 Q72,98 148,114 T280,108 L280,160 L0,160 Z" fill={ground1} />
            {/* Cottages / Windmill */}
            <rect x="48" y="88" width="32" height="28" fill="#a89f91" />
            <polygon points="44,88 64,70 84,88" fill="#7c3f2e" />
            <rect x="196" y="70" width="22" height="44" fill="#b7aa97" />
            <polygon points="194,70 207,54 220,70" fill="#5c392b" />
            <line x1="186" y1="54" x2="228" y2="92" stroke="#e7e5e4" strokeWidth="2.5" />
            <line x1="226" y1="54" x2="188" y2="92" stroke="#e7e5e4" strokeWidth="2.5" />
            <rect x="128" y="96" width="12" height="20" fill={accent} opacity="0.85" />
          </g>
        );

      case 'dense_forest':
      case 'jungle_canopy':
        return (
          <g>
            <rect x="0" y="114" width="280" height="46" fill={ground1} />
            {/* Layered Trees & Ancient Ziggurat */}
            <polygon points="110,116 140,70 170,116" fill={ground2} />
            <rect x="132" y="60" width="16" height="12" fill={accent} opacity="0.8" />
            {[24, 52, 82, 198, 226, 254].map((cx, i) => (
              <g key={cx}>
                <rect x={cx - 3} y="88" width="6" height="32" fill="#443022" />
                <circle cx={cx} cy={i % 2 === 0 ? 74 : 80} r="18" fill={i % 2 === 0 ? '#244e2b' : '#2e6336'} />
              </g>
            ))}
          </g>
        );

      case 'tactical_bridge':
      case 'open_world':
      default:
        return (
          <g>
            <path d="M0,112 Q80,92 160,110 T280,104 L280,160 L0,160 Z" fill={ground1} />
            {map.hasWater && <rect x="0" y="122" width="280" height="20" fill={water} opacity="0.8" />}
            {/* Arch Bridge & Bastion */}
            <path d="M56,120 Q140,86 224,120" fill="none" stroke={road} strokeWidth="10" />
            <rect x="120" y="54" width="40" height="46" fill={ground2} />
            <polygon points="116,54 140,34 164,54" fill={accent} />
          </g>
        );
    }
  };

  const renderWeatherOverlay = () => {
    switch (map.weatherLabel) {
      case 'Rainy':
        return (
          <g stroke="#bae6fd" strokeWidth="1.2" opacity="0.55">
            {[20, 52, 84, 118, 152, 184, 218, 250].map((x, idx) => (
              <line key={x} x1={x} y1={10 + (idx % 3) * 16} x2={x - 8} y2={44 + (idx % 3) * 16} />
            ))}
          </g>
        );
      case 'Stormy':
        return (
          <g>
            <g stroke="#93c5fd" strokeWidth="1.5" opacity="0.65">
              {[18, 46, 74, 102, 134, 166, 198, 228, 258].map((x, idx) => (
                <line key={x} x1={x} y1={8 + (idx % 2) * 20} x2={x - 14} y2={48 + (idx % 2) * 20} />
              ))}
            </g>
            <polygon points="208,14 196,42 206,42 194,70 218,36 206,36" fill="#fef08a" opacity="0.9" />
          </g>
        );
      case 'Snowy':
        return (
          <g fill="#f8fafc" opacity="0.85">
            {[
              [34, 26], [76, 48], [112, 22], [164, 54], [202, 30], [244, 46],
              [54, 82], [138, 72], [224, 84], [92, 102], [186, 98],
            ].map(([cx, cy], idx) => (
              <circle key={idx} cx={cx} cy={cy} r={idx % 2 === 0 ? 2 : 1.4} />
            ))}
          </g>
        );
      case 'Foggy':
        return (
          <g>
            <rect x="0" y="74" width="280" height="28" fill="#e2e8f0" opacity="0.22" />
            <rect x="0" y="102" width="280" height="32" fill="#cbd5e1" opacity="0.28" />
          </g>
        );
      case 'Dust storm':
        return (
          <g>
            <rect x="0" y="54" width="280" height="106" fill="#d97706" opacity="0.22" />
            <line x1="16" y1="68" x2="112" y2="64" stroke="#fde68a" strokeWidth="2" opacity="0.45" />
            <line x1="142" y1="88" x2="254" y2="82" stroke="#fde68a" strokeWidth="2" opacity="0.4" />
          </g>
        );
      default:
        return null;
    }
  };

  return (
    <svg
      viewBox="0 0 280 160"
      className={`w-full h-full object-cover select-none ${className}`}
      aria-label={`${map.name} preview`}
    >
      <defs>
        <linearGradient id={`sky-${uid}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={zenith} />
          <stop offset="100%" stopColor={horizon} />
        </linearGradient>
      </defs>

      {/* Sky Backdrop */}
      <rect width="280" height="160" fill={`url(#sky-${uid})`} />

      {/* Celestial Sun / Moon / Stars */}
      {isNight ? (
        <g>
          <circle cx="232" cy="30" r="11" fill="#e2e8f0" opacity="0.92" />
          <circle cx="228" cy="28" r="10" fill={zenith} />
          {[32, 68, 108, 146, 184, 258].map((sx, idx) => (
            <circle key={sx} cx={sx} cy={14 + (idx % 3) * 11} r="1.1" fill="#f8fafc" opacity="0.75" />
          ))}
        </g>
      ) : (
        <circle
          cx={isSunrise ? 56 : isSunset ? 222 : 196}
          cy={isSunrise || isSunset ? 56 : 32}
          r={isSunset ? 18 : 14}
          fill={isSunset ? '#fb923c' : '#fef08a'}
          opacity="0.88"
        />
      )}

      {/* Horizon & Map Architecture */}
      {renderLandmarks()}

      {/* Atmospheric Weather Particles */}
      {renderWeatherOverlay()}

      {/* Subtle Bottom Vignette */}
      <rect x="0" y="130" width="280" height="30" fill="#0c0a09" opacity="0.28" />
    </svg>
  );
};
