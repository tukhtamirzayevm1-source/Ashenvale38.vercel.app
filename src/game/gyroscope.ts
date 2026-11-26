import type { GyroPreset, GyroSettings } from '../types/game';

export const GYRO_PRESETS: Record<Exclude<GyroPreset, 'custom'>, { sensitivityX: number; sensitivityY: number; smoothing: number }> = {
  precision: { sensitivityX: 0.65, sensitivityY: 0.5, smoothing: 0.72 },
  balanced: { sensitivityX: 1.15, sensitivityY: 0.9, smoothing: 0.55 },
  swift: { sensitivityX: 1.85, sensitivityY: 1.45, smoothing: 0.35 },
};

export const DEFAULT_GYRO_SETTINGS: GyroSettings = {
  enabled: false,
  mode: 'hybrid',
  preset: 'balanced',
  sensitivityX: GYRO_PRESETS.balanced.sensitivityX,
  sensitivityY: GYRO_PRESETS.balanced.sensitivityY,
  smoothing: GYRO_PRESETS.balanced.smoothing,
  invertY: false,
};

export type GyroSensorState = 'idle' | 'active' | 'unsupported' | 'permission-required' | 'denied';

function wrapAngleDeg(delta: number): number {
  let d = delta;
  while (d > 180) d -= 360;
  while (d < -180) d += 360;
  return d;
}

export class GyroscopeController {
  private settings: GyroSettings = { ...DEFAULT_GYRO_SETTINGS };
  private sensorState: GyroSensorState = 'idle';
  private isAiming = false;
  private listening = false;
  private usingMotionRate = false;

  // Filtered angular velocities (rad/s)
  private smoothYawRate = 0;
  private smoothPitchRate = 0;

  // Calibration bias (deg/s for rotationRate, or reference angles for orientation)
  private biasBeta = 0;
  private biasGamma = 0;
  private lastRawRateBeta = 0;
  private lastRawRateGamma = 0;

  private lastAlpha: number | null = null;
  private lastBeta: number | null = null;
  private lastEventTs = 0;
  private onDelta: (dyaw: number, dpitch: number) => void;
  private onStateChange?: (state: GyroSensorState) => void;

  constructor(
    onDelta: (dyaw: number, dpitch: number) => void,
    onStateChange?: (state: GyroSensorState) => void,
  ) {
    this.onDelta = onDelta;
    this.onStateChange = onStateChange;
  }

  public getSensorState(): GyroSensorState {
    return this.sensorState;
  }

  public setAiming(aiming: boolean): void {
    this.isAiming = aiming;
    if (!aiming && this.settings.mode === 'aimOnly') {
      this.smoothYawRate = 0;
      this.smoothPitchRate = 0;
    }
  }

  public updateSettings(next: GyroSettings): void {
    const wasEnabled = this.settings.enabled;
    this.settings = { ...next };
    if (next.enabled && !wasEnabled) {
      void this.enable();
    } else if (!next.enabled && wasEnabled) {
      this.stopListening();
      this.setState('idle');
    }
  }

  public async enable(): Promise<GyroSensorState> {
    if (typeof window === 'undefined') return 'unsupported';

    const hasMotion = 'DeviceMotionEvent' in window;
    const hasOrient = 'DeviceOrientationEvent' in window;
    if (!hasMotion && !hasOrient) {
      this.setState('unsupported');
      return this.sensorState;
    }

    try {
      const dm = window.DeviceMotionEvent as unknown as {
        requestPermission?: () => Promise<'granted' | 'denied'>;
      };
      if (dm && typeof dm.requestPermission === 'function') {
        const res = await dm.requestPermission();
        if (res !== 'granted') {
          this.setState('denied');
          return this.sensorState;
        }
      }

      const dO = window.DeviceOrientationEvent as unknown as {
        requestPermission?: () => Promise<'granted' | 'denied'>;
      };
      if (dO && typeof dO.requestPermission === 'function') {
        const res = await dO.requestPermission();
        if (res !== 'granted') {
          this.setState('denied');
          return this.sensorState;
        }
      }
    } catch {
      this.setState('permission-required');
      return this.sensorState;
    }

    this.startListening();
    this.calibrate();
    this.setState('active');
    return this.sensorState;
  }

  public calibrate(): void {
    this.biasBeta = this.lastRawRateBeta;
    this.biasGamma = this.lastRawRateGamma;
    this.smoothYawRate = 0;
    this.smoothPitchRate = 0;
    this.lastAlpha = null;
    this.lastBeta = null;
    this.lastEventTs = performance.now();
  }

  private setState(s: GyroSensorState): void {
    this.sensorState = s;
    this.onStateChange?.(s);
  }

  private startListening(): void {
    if (this.listening) return;
    this.listening = true;
    this.lastEventTs = performance.now();
    this.lastAlpha = null;
    this.lastBeta = null;
    window.addEventListener('devicemotion', this.handleMotion, { passive: true });
    window.addEventListener('deviceorientation', this.handleOrientation, { passive: true });
  }

  private stopListening(): void {
    if (!this.listening) return;
    this.listening = false;
    window.removeEventListener('devicemotion', this.handleMotion);
    window.removeEventListener('deviceorientation', this.handleOrientation);
    this.smoothYawRate = 0;
    this.smoothPitchRate = 0;
  }

  private isModeActive(): boolean {
    if (!this.settings.enabled) return false;
    if (this.settings.mode === 'aimOnly') return this.isAiming;
    return true;
  }

  private handleMotion = (e: DeviceMotionEvent): void => {
    const rot = e.rotationRate;
    if (!rot || (rot.beta === null && rot.gamma === null && rot.alpha === null)) return;

    this.usingMotionRate = true;
    const now = performance.now();
    const dt = Math.min(0.06, Math.max(0.004, (now - this.lastEventTs) / 1000));
    this.lastEventTs = now;

    // Landscape vs Portrait axis awareness
    const isLandscape = window.innerWidth > window.innerHeight;
    const rawYawRate = isLandscape ? (rot.alpha ?? 0) : (rot.gamma ?? 0);
    const rawPitchRate = isLandscape ? (rot.gamma ?? 0) : (rot.beta ?? 0);

    this.lastRawRateGamma = rawYawRate;
    this.lastRawRateBeta = rawPitchRate;

    if (!this.isModeActive()) {
      this.smoothYawRate = 0;
      this.smoothPitchRate = 0;
      return;
    }

    // Apply calibration bias + micro-jitter deadzone (deg/s)
    let yawDegSec = rawYawRate - this.biasGamma;
    let pitchDegSec = rawPitchRate - this.biasBeta;

    if (Math.abs(yawDegSec) < 0.45) yawDegSec = 0;
    if (Math.abs(pitchDegSec) < 0.45) pitchDegSec = 0;

    // Spike guard (reject sudden sensor glitches > 420 deg/s)
    yawDegSec = Math.max(-420, Math.min(420, yawDegSec));
    pitchDegSec = Math.max(-420, Math.min(420, pitchDegSec));

    const degToRad = Math.PI / 180;
    const targetYawVel = -yawDegSec * degToRad * this.settings.sensitivityX;
    const targetPitchVel = (this.settings.invertY ? 1 : -1) * pitchDegSec * degToRad * this.settings.sensitivityY;

    // Smooth EMA filter (higher smoothing = silkier camera, no hand tremor)
    const alpha = Math.max(0.08, 1 - this.settings.smoothing * 0.85);
    this.smoothYawRate = this.smoothYawRate + (targetYawVel - this.smoothYawRate) * alpha;
    this.smoothPitchRate = this.smoothPitchRate + (targetPitchVel - this.smoothPitchRate) * alpha;

    const dyaw = this.smoothYawRate * dt;
    const dpitch = this.smoothPitchRate * dt;

    if (Math.abs(dyaw) > 0.00005 || Math.abs(dpitch) > 0.00005) {
      this.onDelta(dyaw, dpitch);
    }
  };

  private handleOrientation = (e: DeviceOrientationEvent): void => {
    // Only use orientation fallback if rotationRate isn't streaming
    if (this.usingMotionRate) return;
    if (e.alpha === null || e.beta === null) return;

    if (this.lastAlpha === null || this.lastBeta === null) {
      this.lastAlpha = e.alpha;
      this.lastBeta = e.beta;
      return;
    }

    const dAlpha = wrapAngleDeg(e.alpha - this.lastAlpha);
    const dBeta = wrapAngleDeg(e.beta - this.lastBeta);
    this.lastAlpha = e.alpha;
    this.lastBeta = e.beta;

    if (!this.isModeActive()) return;

    // Deadzone + spike rejection
    const cleanYaw = Math.abs(dAlpha) < 0.08 || Math.abs(dAlpha) > 18 ? 0 : dAlpha;
    const cleanPitch = Math.abs(dBeta) < 0.08 || Math.abs(dBeta) > 18 ? 0 : dBeta;

    const degToRad = Math.PI / 180;
    const rawDyaw = cleanYaw * degToRad * this.settings.sensitivityX;
    const rawDpitch = (this.settings.invertY ? 1 : -1) * cleanPitch * degToRad * this.settings.sensitivityY;

    const alpha = Math.max(0.12, 1 - this.settings.smoothing * 0.82);
    this.smoothYawRate = this.smoothYawRate + (rawDyaw - this.smoothYawRate) * alpha;
    this.smoothPitchRate = this.smoothPitchRate + (rawDpitch - this.smoothPitchRate) * alpha;

    if (Math.abs(this.smoothYawRate) > 0.00005 || Math.abs(this.smoothPitchRate) > 0.00005) {
      this.onDelta(this.smoothYawRate, this.smoothPitchRate);
    }
  };

  public dispose(): void {
    this.stopListening();
  }
}
