import React, { useCallback, useEffect, useRef, useState } from 'react';
import type {
  HUDState,
  MobileActionId,
  MobileControlConfig,
  MobileControlOffset,
} from '../types/game';

export const DEFAULT_MOBILE_CONFIG: MobileControlConfig = {
  enabled: true,
  handedness: 'right',
  scale: 1.0,
  opacity: 0.9,
  joystickSize: 138,
  joystickOffset: { x: 0, y: 0 },
  buttonOffsets: {
    attack: { x: 0, y: 0 },
    aim: { x: 0, y: 0 },
    jump: { x: 0, y: 0 },
    crouch: { x: 0, y: 0 },
    sprint: { x: 0, y: 0 },
    reload: { x: 0, y: 0 },
    interact: { x: 0, y: 0 },
    weaponSwitch: { x: 0, y: 0 },
    cameraReset: { x: 0, y: 0 },
  },
};

interface MobileControlsProps {
  hud: HUDState;
  config: MobileControlConfig;
  editMode: boolean;
  gyroOnlyCamera?: boolean;
  onUpdateConfig: (next: MobileControlConfig) => void;
  onJoystickMove: (x: number, y: number) => void;
  onCameraRotate: (dyaw: number, dpitch: number) => void;
  onCameraReset: () => void;
  onAttack: (heavy?: boolean) => void;
  onAimChange: (active: boolean) => void;
  onJump: () => void;
  onCrouch: () => void;
  onProne?: () => void;
  onSprint: () => void;
  onReload: () => void;
  onWeaponSwitch: () => void;
  onInteract: () => void;
  onDoneEdit: () => void;
}

// Bespoke minimalist vector icons (no text clutter)
const ActionIcon: React.FC<{ id: MobileActionId; weaponMode: 'blade' | 'bow'; className?: string }> = ({
  id,
  weaponMode,
  className = 'w-6 h-6',
}) => {
  switch (id) {
    case 'attack':
      return weaponMode === 'bow' ? (
        <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
          <path d="M5 19c4-1 9-6 10-10" />
          <path d="M5 5c4 1 9 6 10 10" />
          <line x1="4" y1="12" x2="20" y2="12" />
          <polyline points="16 8 20 12 16 16" />
        </svg>
      ) : (
        <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
          <path d="M14.5 17.5L3 6V3h3l11.5 11.5" />
          <path d="M13 19l6-6" />
          <path d="M16 16l4 4" />
          <path d="M19 21l2-2" />
          <path d="M9.5 6.5L13 3h3v3l-3.5 3.5" />
        </svg>
      );
    case 'aim':
      return (
        <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
          <circle cx="12" cy="12" r="6.5" />
          <circle cx="12" cy="12" r="1.5" fill="currentColor" />
          <line x1="12" y1="2" x2="12" y2="5.5" />
          <line x1="12" y1="18.5" x2="12" y2="22" />
          <line x1="2" y1="12" x2="5.5" y2="12" />
          <line x1="18.5" y1="12" x2="22" y2="12" />
        </svg>
      );
    case 'jump':
      return (
        <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
          <polyline points="7 11 12 5 17 11" />
          <line x1="12" y1="5" x2="12" y2="17" />
          <path d="M6 20h12" strokeOpacity="0.65" />
        </svg>
      );
    case 'crouch':
      return (
        <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
          <polyline points="7 8 12 13 17 8" />
          <polyline points="7 14 12 19 17 14" />
        </svg>
      );
    case 'sprint':
      return (
        <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
          <path d="M13 4l-7 9h6l-1 7 7-9h-6l1-7z" />
        </svg>
      );
    case 'reload':
      return (
        <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.85" strokeLinecap="round" strokeLinejoin="round">
          <path d="M21 12a9 9 0 1 1-2.64-6.36" />
          <polyline points="21 3 21 9 15 9" />
        </svg>
      );
    case 'interact':
      return (
        <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.85" strokeLinecap="round" strokeLinejoin="round">
          <path d="M12 3v9" />
          <path d="M8 9l4 4 4-4" />
          <rect x="5" y="16" width="14" height="4" rx="1.5" />
        </svg>
      );
    case 'weaponSwitch':
      return (
        <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.85" strokeLinecap="round" strokeLinejoin="round">
          <polyline points="16 3 21 3 21 8" />
          <line x1="4" y1="20" x2="21" y2="3" />
          <polyline points="21 16 21 21 16 21" />
          <line x1="15" y1="15" x2="21" y2="21" />
          <line x1="4" y1="4" x2="9" y2="9" />
        </svg>
      );
    case 'cameraReset':
      return (
        <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" />
          <circle cx="12" cy="13" r="3.5" />
        </svg>
      );
  }
};

interface GlassActionButtonProps {
  id: MobileActionId;
  label: string;
  size: number;
  baseX: number;
  baseY: number;
  offset: MobileControlOffset;
  accentColor: 'amber' | 'cyan' | 'emerald' | 'neutral';
  active?: boolean;
  disabled?: boolean;
  badgeText?: string;
  progressRing?: number;
  weaponMode: 'blade' | 'bow';
  editMode: boolean;
  onDragOffset: (id: MobileActionId, next: MobileControlOffset) => void;
  onPressStart?: () => void;
  onPressEnd?: () => void;
}

const GlassActionButton: React.FC<GlassActionButtonProps> = ({
  id,
  label,
  size,
  baseX,
  baseY,
  offset,
  accentColor,
  active = false,
  disabled = false,
  badgeText,
  progressRing,
  weaponMode,
  editMode,
  onDragOffset,
  onPressStart,
  onPressEnd,
}) => {
  const [pressed, setPressed] = useState(false);
  const pointerRef = useRef<number | null>(null);
  const dragStartRef = useRef<{ px: number; py: number; ox: number; oy: number } | null>(null);

  const glowColors = {
    amber: {
      border: active || pressed ? 'rgba(251, 191, 36, 0.92)' : 'rgba(251, 191, 36, 0.48)',
      glow: active || pressed ? '0 0 26px rgba(245, 158, 11, 0.55), inset 0 1px 1px rgba(255,255,255,0.35)' : '0 8px 20px rgba(0,0,0,0.52), 0 0 14px rgba(245, 158, 11, 0.2), inset 0 1px 1px rgba(255,255,255,0.22)',
      bg: active
        ? 'radial-gradient(circle at 32% 28%, rgba(245, 158, 11, 0.48), rgba(28, 25, 23, 0.86) 72%)'
        : 'radial-gradient(circle at 32% 28%, rgba(245, 158, 11, 0.24), rgba(18, 16, 15, 0.76) 74%)',
      text: active || pressed ? '#fef3c7' : '#fcd34d',
    },
    cyan: {
      border: active || pressed ? 'rgba(56, 189, 248, 0.92)' : 'rgba(148, 163, 184, 0.36)',
      glow: active || pressed ? '0 0 24px rgba(56, 189, 248, 0.52), inset 0 1px 1px rgba(255,255,255,0.35)' : '0 8px 18px rgba(0,0,0,0.48), inset 0 1px 1px rgba(255,255,255,0.2)',
      bg: active
        ? 'radial-gradient(circle at 32% 28%, rgba(56, 189, 248, 0.42), rgba(20, 24, 31, 0.85) 74%)'
        : 'radial-gradient(circle at 32% 28%, rgba(148, 163, 184, 0.16), rgba(17, 19, 24, 0.74) 76%)',
      text: active || pressed ? '#e0f2fe' : '#bae6fd',
    },
    emerald: {
      border: active || pressed ? 'rgba(52, 211, 153, 0.9)' : 'rgba(148, 163, 184, 0.34)',
      glow: active || pressed ? '0 0 22px rgba(16, 185, 129, 0.48), inset 0 1px 1px rgba(255,255,255,0.3)' : '0 8px 18px rgba(0,0,0,0.48), inset 0 1px 1px rgba(255,255,255,0.18)',
      bg: active
        ? 'radial-gradient(circle at 32% 28%, rgba(16, 185, 129, 0.4), rgba(18, 25, 22, 0.85) 74%)'
        : 'radial-gradient(circle at 32% 28%, rgba(148, 163, 184, 0.16), rgba(17, 19, 22, 0.74) 76%)',
      text: active || pressed ? '#d1fae5' : '#a7f3d0',
    },
    neutral: {
      border: active || pressed ? 'rgba(245, 245, 244, 0.78)' : 'rgba(214, 211, 209, 0.28)',
      glow: active || pressed ? '0 0 20px rgba(255, 255, 255, 0.3), inset 0 1px 1px rgba(255,255,255,0.35)' : '0 8px 18px rgba(0,0,0,0.48), inset 0 1px 1px rgba(255,255,255,0.18)',
      bg: active
        ? 'radial-gradient(circle at 32% 28%, rgba(255, 255, 255, 0.28), rgba(28, 25, 23, 0.85) 74%)'
        : 'radial-gradient(circle at 32% 28%, rgba(255, 255, 255, 0.14), rgba(17, 16, 15, 0.72) 76%)',
      text: active || pressed ? '#ffffff' : '#e7e5e4',
    },
  }[accentColor];

  const handlePointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    pointerRef.current = e.pointerId;
    if (editMode) {
      dragStartRef.current = {
        px: e.clientX,
        py: e.clientY,
        ox: offset.x,
        oy: offset.y,
      };
      return;
    }
    if (disabled) return;
    setPressed(true);
    onPressStart?.();
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (!editMode || !dragStartRef.current || pointerRef.current !== e.pointerId) return;
    e.stopPropagation();
    const dx = e.clientX - dragStartRef.current.px;
    const dy = e.clientY - dragStartRef.current.py;
    onDragOffset(id, {
      x: Math.round(dragStartRef.current.ox + dx),
      y: Math.round(dragStartRef.current.oy + dy),
    });
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    if (pointerRef.current === e.pointerId) {
      pointerRef.current = null;
      dragStartRef.current = null;
      if (pressed) {
        setPressed(false);
        onPressEnd?.();
      }
    }
  };

  const scaleFactor = pressed ? 0.89 : active ? 1.04 : 1.0;

  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      style={{
        position: 'absolute',
        left: baseX + offset.x,
        top: baseY + offset.y,
        width: size,
        height: size,
        marginLeft: -size / 2,
        marginTop: -size / 2,
        background: glowColors.bg,
        border: `1.5px solid ${editMode ? '#fbbf24' : glowColors.border}`,
        boxShadow: glowColors.glow,
        color: glowColors.text,
        opacity: disabled && !editMode ? 0.42 : 1,
        transform: `scale(${scaleFactor})`,
        transition: 'transform 110ms cubic-bezier(0.16, 1, 0.3, 1), opacity 160ms ease, box-shadow 140ms ease',
        touchAction: 'none',
      }}
      className="rounded-full flex items-center justify-center select-none cursor-pointer focus-visible:outline-2 focus-visible:outline-amber-400"
    >
      {/* Inner specular glass arc */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-[3px] rounded-full border border-white/10"
      />

      {/* Optional reload / charge radial SVG ring */}
      {progressRing !== undefined && progressRing < 1 && (
        <svg viewBox="0 0 40 40" className="absolute inset-0 w-full h-full -rotate-90 pointer-events-none">
          <circle
            cx="20"
            cy="20"
            r="18"
            fill="none"
            stroke="rgba(56, 189, 248, 0.9)"
            strokeWidth="2.5"
            strokeDasharray={113.1}
            strokeDashoffset={113.1 * (1 - progressRing)}
            strokeLinecap="round"
          />
        </svg>
      )}

      <ActionIcon
        id={id}
        weaponMode={weaponMode}
        className={size >= 68 ? 'w-7 h-7' : 'w-5 h-5'}
      />

      {badgeText && (
        <span className="pointer-events-none absolute -bottom-1.5 px-1.5 py-0.2 bg-stone-950/95 border border-stone-600/80 rounded-full text-[9px] font-mono-num font-bold text-stone-100">
          {badgeText}
        </span>
      )}

      {editMode && (
        <span className="pointer-events-none absolute -top-4 text-[9px] font-medium text-amber-300 whitespace-nowrap bg-stone-950/90 px-1 rounded">
          {label}
        </span>
      )}
    </button>
  );
};

export const MobileControls: React.FC<MobileControlsProps> = ({
  hud,
  config,
  editMode,
  gyroOnlyCamera = false,
  onUpdateConfig,
  onJoystickMove,
  onCameraRotate,
  onCameraReset,
  onAttack,
  onAimChange,
  onJump,
  onCrouch,
  onProne,
  onSprint,
  onReload,
  onWeaponSwitch,
  onInteract,
  onDoneEdit,
}) => {
  const crouchHoldTimerRef = useRef<number | null>(null);
  const crouchDidHoldRef = useRef(false);
  const [viewport, setViewport] = useState({ w: window.innerWidth, h: window.innerHeight });
  const [joyKnob, setJoyKnob] = useState({ x: 0, y: 0, active: false, angle: 0, mag: 0 });
  const joyPointerId = useRef<number | null>(null);
  const joyEditDragRef = useRef<{ px: number; py: number; ox: number; oy: number } | null>(null);
  const joyBaseRef = useRef<HTMLDivElement | null>(null);

  // Camera touch-swipe state (for open upper/side area)
  const camPointerId = useRef<number | null>(null);
  const camLastPos = useRef<{ x: number; y: number }>({ x: 0, y: 0 });

  useEffect(() => {
    const onResize = () => setViewport({ w: window.innerWidth, h: window.innerHeight });
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const isLeftHanded = config.handedness === 'left';
  const narrowRatio = viewport.w < 680 ? Math.max(0.68, (viewport.w - 32) / 648) : 1;
  const joySize = Math.round(config.joystickSize * narrowRatio);
  const maxTravel = joySize * 0.36;

  // Safe corner anchoring keeping center gameplay area 100% clear
  const marginX = viewport.w < 680 ? 18 : Math.max(28, Math.min(54, viewport.w * 0.04));
  const marginY = viewport.h < 520 ? 18 : Math.max(30, Math.min(52, viewport.h * 0.055));

  const joyCenterX = isLeftHanded
    ? viewport.w - marginX - joySize / 2 + config.joystickOffset.x
    : marginX + joySize / 2 + config.joystickOffset.x;
  const joyCenterY = viewport.h - marginY - joySize / 2 + config.joystickOffset.y;

  // Action cluster anchor on opposite corner
  const sc = config.scale * narrowRatio;
  const clusterAnchorX = isLeftHanded
    ? marginX + 108 * sc
    : viewport.w - marginX - 108 * sc;
  const clusterAnchorY = viewport.h - marginY - 96 * sc;
  const dirSign = isLeftHanded ? -1 : 1; // Mirrors radial arc cleanly for left-handed play!

  const updateJoystickFromPointer = useCallback(
    (clientX: number, clientY: number) => {
      const dx = clientX - joyCenterX;
      const dy = clientY - joyCenterY;
      const dist = Math.hypot(dx, dy);
      const clamped = Math.min(maxTravel, dist);
      const ang = Math.atan2(dy, dx);
      const kx = Math.cos(ang) * clamped;
      const ky = Math.sin(ang) * clamped;
      const mag = clamped / maxTravel;

      setJoyKnob({ x: kx, y: ky, active: true, angle: ang, mag });
      onJoystickMove(kx / maxTravel, ky / maxTravel);
    },
    [joyCenterX, joyCenterY, maxTravel, onJoystickMove],
  );

  const handleJoyPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    joyPointerId.current = e.pointerId;
    if (editMode) {
      joyEditDragRef.current = {
        px: e.clientX,
        py: e.clientY,
        ox: config.joystickOffset.x,
        oy: config.joystickOffset.y,
      };
      return;
    }
    updateJoystickFromPointer(e.clientX, e.clientY);
  };

  const handleJoyPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (joyPointerId.current !== e.pointerId) return;
    e.stopPropagation();
    if (editMode && joyEditDragRef.current) {
      const dx = e.clientX - joyEditDragRef.current.px;
      const dy = e.clientY - joyEditDragRef.current.py;
      onUpdateConfig({
        ...config,
        joystickOffset: {
          x: Math.round(joyEditDragRef.current.ox + dx),
          y: Math.round(joyEditDragRef.current.oy + dy),
        },
      });
      return;
    }
    updateJoystickFromPointer(e.clientX, e.clientY);
  };

  const handleJoyPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (joyPointerId.current !== e.pointerId) return;
    e.stopPropagation();
    joyPointerId.current = null;
    joyEditDragRef.current = null;
    setJoyKnob({ x: 0, y: 0, active: false, angle: 0, mag: 0 });
    onJoystickMove(0, 0);
  };

  // Dedicated Touch Camera Drag Zone (upper-right / upper-left corner away from center character)
  const handleCamZoneDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (editMode) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    camPointerId.current = e.pointerId;
    camLastPos.current = { x: e.clientX, y: e.clientY };
  };

  const handleCamZoneMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (camPointerId.current !== e.pointerId) return;
    const dx = e.clientX - camLastPos.current.x;
    const dy = e.clientY - camLastPos.current.y;
    camLastPos.current = { x: e.clientX, y: e.clientY };
    onCameraRotate(dx * 0.0065, dy * 0.0045);
  };

  const handleCamZoneUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (camPointerId.current === e.pointerId) {
      camPointerId.current = null;
    }
  };

  const handleButtonDragOffset = useCallback(
    (id: MobileActionId, next: MobileControlOffset) => {
      onUpdateConfig({
        ...config,
        buttonOffsets: {
          ...config.buttonOffsets,
          [id]: next,
        },
      });
    },
    [config, onUpdateConfig],
  );

  if (!config.enabled || hud.cutscene?.active) return null;

  // Ergonomic curved thumb-arc layout around the primary Attack button
  const buttons: {
    id: MobileActionId;
    label: string;
    size: number;
    dx: number;
    dy: number;
    accent: 'amber' | 'cyan' | 'emerald' | 'neutral';
    active?: boolean;
    disabled?: boolean;
    badgeText?: string;
    progressRing?: number;
    onStart: () => void;
    onEnd?: () => void;
  }[] = [
    {
      id: 'attack',
      label: hud.weaponMode === 'bow' ? 'Fire Bolt' : 'Attack',
      size: Math.round(78 * sc),
      dx: 32 * dirSign * sc,
      dy: 22 * sc,
      accent: 'amber',
      onStart: () => onAttack(false),
    },
    {
      id: 'aim',
      label: 'Aim / Focus',
      size: Math.round(54 * sc),
      dx: -54 * dirSign * sc,
      dy: 32 * sc,
      accent: 'cyan',
      active: hud.isAiming,
      onStart: () => onAimChange(true),
      onEnd: () => onAimChange(false),
    },
    {
      id: 'jump',
      label: 'Jump',
      size: Math.round(52 * sc),
      dx: 42 * dirSign * sc,
      dy: -62 * sc,
      accent: 'neutral',
      onStart: onJump,
    },
    {
      id: 'crouch',
      label: 'Crouch / Hold Prone',
      size: Math.round(48 * sc),
      dx: -42 * dirSign * sc,
      dy: 92 * sc,
      accent: 'emerald',
      active: hud.isCrouching || hud.isProne,
      badgeText: hud.isProne ? 'PRN' : undefined,
      onStart: () => {
        crouchDidHoldRef.current = false;
        if (onProne) {
          crouchHoldTimerRef.current = window.setTimeout(() => {
            crouchDidHoldRef.current = true;
            onProne();
          }, 380);
        }
      },
      onEnd: () => {
        if (crouchHoldTimerRef.current !== null) {
          window.clearTimeout(crouchHoldTimerRef.current);
          crouchHoldTimerRef.current = null;
        }
        if (!crouchDidHoldRef.current) {
          onCrouch();
        }
      },
    },
    {
      id: 'sprint',
      label: 'Sprint',
      size: Math.round(48 * sc),
      dx: -96 * dirSign * sc,
      dy: -24 * sc,
      accent: 'amber',
      active: hud.isSprinting,
      onStart: onSprint,
    },
    {
      id: 'reload',
      label: 'Reload Runes',
      size: Math.round(48 * sc),
      dx: -36 * dirSign * sc,
      dy: -48 * sc,
      accent: 'cyan',
      active: hud.isReloading,
      badgeText: `${hud.ammo}/${hud.maxAmmo}`,
      progressRing: hud.isReloading ? hud.reloadProgress : 1,
      onStart: onReload,
    },
    {
      id: 'weaponSwitch',
      label: 'Switch Weapon',
      size: Math.round(50 * sc),
      dx: -16 * dirSign * sc,
      dy: -112 * sc,
      accent: 'cyan',
      active: hud.weaponMode === 'bow',
      badgeText: hud.weaponMode === 'bow' ? 'BOW' : 'BLD',
      onStart: onWeaponSwitch,
    },
    {
      id: 'interact',
      label: 'Interact',
      size: Math.round(52 * sc),
      dx: 44 * dirSign * sc,
      dy: -124 * sc,
      accent: 'amber',
      active: Boolean(hud.interactPrompt),
      disabled: !hud.interactPrompt,
      onStart: onInteract,
    },
    {
      id: 'cameraReset',
      label: 'Reset Camera',
      size: Math.round(44 * sc),
      dx: -98 * dirSign * sc,
      dy: -84 * sc,
      accent: 'neutral',
      onStart: onCameraReset,
    },
  ];

  const knobSize = Math.round(joySize * 0.42);
  const ringDeg = (joyKnob.angle * 180) / Math.PI + 90;

  return (
    <div
      className="fixed inset-0 z-15 pointer-events-none"
      style={{ opacity: editMode ? 1 : config.opacity }}
    >
      {/* Aim Lock-On Reticle over nearest target */}
      {hud.lockedTargetScreen && (
        <div
          className="fixed pointer-events-none -translate-x-1/2 -translate-y-1/2 transition-transform duration-75"
          style={{ left: hud.lockedTargetScreen.x, top: hud.lockedTargetScreen.y }}
        >
          <svg viewBox="0 0 48 48" className="w-12 h-12 text-sky-400">
            <circle cx="24" cy="24" r="16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeDasharray="6 4" />
            <circle cx="24" cy="24" r="3" fill="#fbbf24" />
          </svg>
        </div>
      )}

      {/* Touch Camera Swipe Pad (disabled when gyro-only mode is active so gyro stays pure) */}
      {!editMode && !gyroOnlyCamera && (
        <div
          onPointerDown={handleCamZoneDown}
          onPointerMove={handleCamZoneMove}
          onPointerUp={handleCamZoneUp}
          onPointerCancel={handleCamZoneUp}
          style={{
            position: 'absolute',
            top: '22%',
            bottom: '44%',
            width: '28%',
            [isLeftHanded ? 'left' : 'right']: 0,
            pointerEvents: 'auto',
            touchAction: 'none',
          }}
          aria-label="Camera Look Area"
        />
      )}

      {/* Edit Layout Banner */}
      {editMode && (
        <div className="fixed top-20 left-1/2 -translate-x-1/2 z-30 pointer-events-auto bg-stone-950/95 border border-amber-500/70 rounded-xl px-5 py-2.5 flex items-center gap-4 shadow-2xl">
          <span className="text-xs font-medium text-amber-200">
            Drag joystick or any button to customize layout
          </span>
          <button
            type="button"
            onClick={onDoneEdit}
            className="px-3.5 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-stone-950 text-xs font-semibold cursor-pointer"
          >
            Save Layout
          </button>
        </div>
      )}

      {/* Futuristic Circular Virtual Joystick */}
      <div
        ref={joyBaseRef}
        onPointerDown={handleJoyPointerDown}
        onPointerMove={handleJoyPointerMove}
        onPointerUp={handleJoyPointerUp}
        onPointerCancel={handleJoyPointerUp}
        style={{
          position: 'absolute',
          left: joyCenterX - joySize / 2,
          top: joyCenterY - joySize / 2,
          width: joySize,
          height: joySize,
          pointerEvents: 'auto',
          touchAction: 'none',
          background: joyKnob.active
            ? 'radial-gradient(circle at 50% 50%, rgba(56, 189, 248, 0.14), rgba(17, 16, 15, 0.72) 72%)'
            : 'radial-gradient(circle at 50% 50%, rgba(255, 255, 255, 0.08), rgba(15, 14, 13, 0.62) 74%)',
          border: `1.5px solid ${
            editMode
              ? '#fbbf24'
              : joyKnob.active
                ? 'rgba(251, 191, 36, 0.72)'
                : 'rgba(214, 211, 209, 0.25)'
          }`,
          boxShadow: joyKnob.active
            ? '0 0 30px rgba(245, 158, 11, 0.34), 0 10px 26px rgba(0, 0, 0, 0.55), inset 0 1px 2px rgba(255, 255, 255, 0.22)'
            : '0 10px 24px rgba(0, 0, 0, 0.48), inset 0 1px 1px rgba(255, 255, 255, 0.16)',
          transition: 'border-color 150ms ease, box-shadow 150ms ease',
        }}
        className="rounded-full flex items-center justify-center select-none"
      >
        {/* Subtle inner technical rings */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-[14%] rounded-full border border-white/10"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-[32%] rounded-full border border-amber-400/15"
        />

        {/* Directional Indicator Arc Ring around Joystick */}
        <svg
          viewBox="0 0 100 100"
          className="pointer-events-none absolute inset-[-4px] w-[calc(100%+8px)] h-[calc(100%+8px)]"
          style={{
            transform: `rotate(${ringDeg}deg)`,
            opacity: joyKnob.active && joyKnob.mag > 0.1 ? 0.4 + joyKnob.mag * 0.6 : 0.18,
            transition: joyKnob.active ? 'opacity 80ms ease' : 'opacity 200ms ease',
          }}
        >
          <path
            d="M 28 11 A 44 44 0 0 1 72 11"
            fill="none"
            stroke="#fbbf24"
            strokeWidth="2.8"
            strokeLinecap="round"
          />
          <polygon points="50,2 53.5,8 46.5,8" fill="#fef3c7" />
        </svg>

        {/* High-Quality Glass & Metal Center Thumb Knob */}
        <div
          style={{
            width: knobSize,
            height: knobSize,
            transform: `translate3d(${joyKnob.x}px, ${joyKnob.y}px, 0) scale(${joyKnob.active ? 1.06 : 1})`,
            transition: joyKnob.active ? 'none' : 'transform 180ms cubic-bezier(0.16, 1, 0.3, 1)',
            background: joyKnob.active
              ? 'radial-gradient(circle at 34% 28%, rgba(254, 243, 199, 0.92), rgba(245, 158, 11, 0.78) 55%, rgba(68, 64, 60, 0.95) 100%)'
              : 'radial-gradient(circle at 34% 28%, rgba(245, 245, 244, 0.72), rgba(120, 113, 108, 0.75) 58%, rgba(28, 25, 23, 0.95) 100%)',
            border: '1.5px solid rgba(255, 255, 255, 0.55)',
            boxShadow: joyKnob.active
              ? '0 0 22px rgba(251, 191, 36, 0.65), 0 6px 14px rgba(0, 0, 0, 0.6)'
              : '0 6px 14px rgba(0, 0, 0, 0.55), inset 0 1px 2px rgba(255, 255, 255, 0.5)',
          }}
          className="rounded-full pointer-events-none flex items-center justify-center"
        >
          <span className="w-2.5 h-2.5 rounded-full bg-stone-950/45 border border-white/40" />
        </div>

        {editMode && (
          <span className="pointer-events-none absolute -top-5 text-[10px] font-medium text-amber-300 bg-stone-950/90 px-1.5 rounded">
            Move Stick
          </span>
        )}
      </div>

      {/* Right-side (or Left-handed mirrored) Action Buttons */}
      <div className="pointer-events-auto">
        {buttons.map((b) => (
          <GlassActionButton
            key={b.id}
            id={b.id}
            label={b.label}
            size={b.size}
            baseX={clusterAnchorX + b.dx}
            baseY={clusterAnchorY + b.dy}
            offset={config.buttonOffsets[b.id]}
            accentColor={b.accent}
            active={b.active}
            disabled={b.disabled}
            badgeText={b.badgeText}
            progressRing={b.progressRing}
            weaponMode={hud.weaponMode}
            editMode={editMode}
            onDragOffset={handleButtonDragOffset}
            onPressStart={b.onStart}
            onPressEnd={b.onEnd}
          />
        ))}
      </div>
    </div>
  );
};
