import * as THREE from 'three';
import type { CharacterStance, EmoteId, WeaponMode } from '../types/game';
import type { CharacterRig } from './models';

export interface CharacterAnimState {
  locomotionBlend: number;
  sprintBlend: number;
  crouchBlend: number;
  proneBlend: number;
  swimBlend: number;
  climbBlend: number;
  airBlend: number;
  guardBlend: number;
  aimBlend: number;
  landCompress: number;
  recoilImpulse: number;
  hitStagger: number;
  turnRate: number;
  prevYaw: number;
  stridePhase: number;
  idleTimer: number;
  blinkTimer: number;
  blinkAmount: number;
  getUpTimer: number;
  switchTimer: number;
  reloadTimer: number;
  emoteTimer: number;
  emoteKind: EmoteId | null;
  lastEmoteSeq: number;
  defeatBlend: number;
  victoryBlend: number;
  wasGrounded: boolean;
  prevWeaponMode: WeaponMode;
  respawnAura: number;
}

export interface CharacterAnimInput {
  vx: number;
  vy: number;
  vz: number;
  yaw: number;
  grounded: boolean;
  stance: CharacterStance;
  weaponMode: WeaponMode;
  isAiming: boolean;
  isGuarding: boolean;
  isCrouching: boolean;
  isProne: boolean;
  isSprinting: boolean;
  isSwimming: boolean;
  isClimbing: boolean;
  isReloading: boolean;
  isSwitching: boolean;
  dodgeProgress: number; // 0 if not dodging, 0..1 during dodge
  attackProgress: number; // 0 if not attacking, 0..1 during swing/shot
  comboStep: number;
  isHeavyAttack: boolean;
  emote: EmoteId | null;
  matchResult?: 'victory' | 'defeat' | null;
  windStrength?: number;
  alive?: boolean;
}

export function createCharacterAnimState(initialYaw = 0, weaponMode: WeaponMode = 'blade'): CharacterAnimState {
  return {
    locomotionBlend: 0,
    sprintBlend: 0,
    crouchBlend: 0,
    proneBlend: 0,
    swimBlend: 0,
    climbBlend: 0,
    airBlend: 0,
    guardBlend: 0,
    aimBlend: 0,
    landCompress: 0,
    recoilImpulse: 0,
    hitStagger: 0,
    turnRate: 0,
    prevYaw: initialYaw,
    stridePhase: 0,
    idleTimer: Math.random() * 6,
    blinkTimer: 1.5 + Math.random() * 3.0,
    blinkAmount: 0,
    getUpTimer: 0,
    switchTimer: 0,
    reloadTimer: 0,
    emoteTimer: 0,
    emoteKind: null,
    lastEmoteSeq: 0,
    defeatBlend: 0,
    victoryBlend: 0,
    wasGrounded: true,
    prevWeaponMode: weaponMode,
    respawnAura: 0,
  };
}

function wrapAngleDelta(delta: number): number {
  let d = delta;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

export function updateCharacterAnimation(
  rig: CharacterRig,
  state: CharacterAnimState,
  input: CharacterAnimInput,
  dt: number,
  elapsed: number,
): void {
  const safeDt = Math.min(0.05, Math.max(0.001, dt));
  const horizSpeed = Math.hypot(input.vx, input.vz);
  const alive = input.alive !== false;

  // Detect weapon switch transition
  if (input.weaponMode !== state.prevWeaponMode) {
    state.prevWeaponMode = input.weaponMode;
    state.switchTimer = 0.38;
  } else if (input.isSwitching && state.switchTimer <= 0.01) {
    state.switchTimer = 0.34;
  }
  if (state.switchTimer > 0) {
    state.switchTimer = Math.max(0, state.switchTimer - safeDt);
  }

  // Detect landing impact compression
  if (input.grounded && !state.wasGrounded && input.vy < -2.2) {
    state.landCompress = Math.min(1, Math.abs(input.vy) * 0.085);
  }
  state.wasGrounded = input.grounded;
  state.landCompress = THREE.MathUtils.damp(state.landCompress, 0, 12, safeDt);
  state.recoilImpulse = THREE.MathUtils.damp(state.recoilImpulse, 0, 14, safeDt);
  state.hitStagger = THREE.MathUtils.damp(state.hitStagger, 0, 11, safeDt);
  if (state.getUpTimer > 0) state.getUpTimer = Math.max(0, state.getUpTimer - safeDt);
  if (state.respawnAura > 0) state.respawnAura = Math.max(0, state.respawnAura - safeDt);

  // Turn rate banking
  const yawDelta = wrapAngleDelta(input.yaw - state.prevYaw);
  state.prevYaw = input.yaw;
  const instantTurn = THREE.MathUtils.clamp(yawDelta / safeDt, -8, 8);
  state.turnRate = THREE.MathUtils.damp(state.turnRate, instantTurn, 10, safeDt);

  // Smooth state blend weights
  const targetLoco = THREE.MathUtils.clamp(horizSpeed / 6.5, 0, 1);
  const targetSprint = input.isSprinting && horizSpeed > 5.0 && !input.isCrouching && !input.isProne ? 1 : 0;
  state.locomotionBlend = THREE.MathUtils.damp(state.locomotionBlend, targetLoco, 12, safeDt);
  state.sprintBlend = THREE.MathUtils.damp(state.sprintBlend, targetSprint, 10, safeDt);
  state.crouchBlend = THREE.MathUtils.damp(state.crouchBlend, input.isCrouching && !input.isProne ? 1 : 0, 12, safeDt);
  state.proneBlend = THREE.MathUtils.damp(state.proneBlend, input.isProne ? 1 : 0, 10, safeDt);
  state.swimBlend = THREE.MathUtils.damp(state.swimBlend, input.isSwimming ? 1 : 0, 9, safeDt);
  state.climbBlend = THREE.MathUtils.damp(state.climbBlend, input.isClimbing ? 1 : 0, 14, safeDt);
  state.airBlend = THREE.MathUtils.damp(state.airBlend, !input.grounded && !input.isSwimming && !input.isClimbing ? 1 : 0, 12, safeDt);
  state.guardBlend = THREE.MathUtils.damp(state.guardBlend, input.isGuarding ? 1 : 0, 14, safeDt);
  state.aimBlend = THREE.MathUtils.damp(state.aimBlend, input.isAiming ? 1 : 0, 14, safeDt);
  state.victoryBlend = THREE.MathUtils.damp(state.victoryBlend, input.matchResult === 'victory' ? 1 : 0, 6, safeDt);
  state.defeatBlend = THREE.MathUtils.damp(state.defeatBlend, input.matchResult === 'defeat' ? 1 : 0, 6, safeDt);

  // Stride phase advances continuously proportional to movement speed (prevents phase jumps!)
  const strideRate =
    state.climbBlend > 0.3
      ? 9.0
      : state.swimBlend > 0.3
        ? 4.6 + horizSpeed * 0.45
        : state.proneBlend > 0.3
          ? 2.2 + horizSpeed * 1.4
          : 2.0 + horizSpeed * 1.38;
  state.stridePhase += strideRate * safeDt;
  state.idleTimer += safeDt;

  // Blink controller
  state.blinkTimer -= safeDt;
  if (state.blinkTimer <= 0) {
    state.blinkAmount = 1;
    state.blinkTimer = 2.4 + Math.random() * 3.4;
  } else {
    state.blinkAmount = THREE.MathUtils.damp(state.blinkAmount, 0, 22, safeDt);
  }

  // Directional Strafe vs Forward decomposition relative to character facing yaw
  const moveHeading = horizSpeed > 0.2 ? Math.atan2(input.vx, input.vz) : input.yaw;
  const relMoveAngle = wrapAngleDelta(moveHeading - input.yaw);
  const forwardFactor = horizSpeed > 0.2 ? Math.cos(relMoveAngle) : 1;
  const strafeFactor = horizSpeed > 0.2 ? Math.sin(relMoveAngle) : 0;

  const pelvis = rig.pelvisPivot ?? rig.bodyPivot;
  const spine = rig.spineUpperPivot ?? rig.bodyPivot;
  const hasFullJoints = Boolean(rig.pelvisPivot && rig.spineUpperPivot && rig.leftKneePivot && rig.leftElbowPivot);

  // Reset root death tilt if alive
  if (!alive) {
    rig.bodyPivot.rotation.x = THREE.MathUtils.damp(rig.bodyPivot.rotation.x, -Math.PI / 2, 10, safeDt);
    rig.bodyPivot.position.y = THREE.MathUtils.damp(rig.bodyPivot.position.y, 0.22, 10, safeDt);
    return;
  }

  // Weapon visibility (hide/swap during mid weapon switch)
  const isBow = input.weaponMode === 'bow';
  const showBow = state.switchTimer > 0.19 ? !isBow : isBow;
  if (rig.swordGroup) rig.swordGroup.visible = !showBow;
  if (rig.shieldMesh) rig.shieldMesh.visible = !showBow;
  if (rig.bowGroup) rig.bowGroup.visible = showBow;

  // Dodge Roll (takes priority over bodyPivot orientation)
  if (input.dodgeProgress > 0 && input.dodgeProgress < 1) {
    const dp = input.dodgeProgress;
    rig.bodyPivot.rotation.x = dp * Math.PI * 2;
    rig.bodyPivot.position.y = Math.sin(dp * Math.PI) * 0.42;
    rig.bodyPivot.rotation.z = 0;
  } else {
    rig.bodyPivot.rotation.x = THREE.MathUtils.damp(rig.bodyPivot.rotation.x, 0, 16, safeDt);
    rig.bodyPivot.rotation.z = THREE.MathUtils.damp(rig.bodyPivot.rotation.z, 0, 16, safeDt);
    rig.bodyPivot.position.y = THREE.MathUtils.damp(rig.bodyPivot.position.y, 0, 16, safeDt);
  }

  // Base stance offsets
  const sp = state.stridePhase;
  const walkSin = Math.sin(sp);
  const walkCos = Math.cos(sp);
  const breath = Math.sin(elapsed * 2.2);
  const idleVariant = Math.floor(state.idleTimer / 5.5) % 3;

  // Pelvis height, pitch & roll
  let targetPelvisY = 0.88;
  let targetPelvisPitch = 0;
  let targetPelvisRoll = 0;
  let targetPelvisYaw = 0;

  if (state.locomotionBlend > 0.05) {
    const bobAmp = THREE.MathUtils.lerp(0.032, 0.068, state.sprintBlend);
    targetPelvisY += Math.abs(walkSin) * bobAmp * state.locomotionBlend;
    targetPelvisPitch += (0.08 + state.sprintBlend * 0.16) * forwardFactor * state.locomotionBlend;
    targetPelvisRoll += -state.turnRate * 0.045 + strafeFactor * 0.09 * state.locomotionBlend;
    targetPelvisYaw += walkSin * 0.07 * state.locomotionBlend;
  } else {
    // Multi-pose idle weight shift
    targetPelvisY += breath * 0.012;
    targetPelvisRoll = Math.sin(elapsed * 0.8) * 0.025 * (idleVariant === 1 ? 1.8 : 1.0);
  }

  // Crouch, Prone, Swim, Landing compression, Get-up, Defeat
  targetPelvisY -= state.crouchBlend * 0.25;
  targetPelvisPitch += state.crouchBlend * 0.22;

  if (state.proneBlend > 0.02) {
    targetPelvisY = THREE.MathUtils.lerp(targetPelvisY, 0.2, state.proneBlend);
    targetPelvisPitch = THREE.MathUtils.lerp(targetPelvisPitch, 1.38, state.proneBlend);
    targetPelvisRoll += Math.sin(sp * 0.7) * 0.06 * state.locomotionBlend * state.proneBlend;
  }

  if (state.swimBlend > 0.02) {
    targetPelvisY = THREE.MathUtils.lerp(targetPelvisY, 0.78 + Math.sin(elapsed * 3.1) * 0.05, state.swimBlend);
    targetPelvisPitch = THREE.MathUtils.lerp(targetPelvisPitch, 0.45 + state.locomotionBlend * 0.65, state.swimBlend);
  }

  if (state.climbBlend > 0.02) {
    targetPelvisY = THREE.MathUtils.lerp(targetPelvisY, 0.94 + Math.abs(walkSin) * 0.06, state.climbBlend);
    targetPelvisPitch = THREE.MathUtils.lerp(targetPelvisPitch, -0.08, state.climbBlend);
  }

  targetPelvisY -= state.landCompress * 0.22;
  targetPelvisPitch += state.landCompress * 0.28;

  if (state.getUpTimer > 0) {
    const gt = state.getUpTimer / 0.65;
    targetPelvisY -= gt * 0.45;
    targetPelvisPitch += gt * 0.85;
  }

  if (state.defeatBlend > 0.02) {
    targetPelvisY = THREE.MathUtils.lerp(targetPelvisY, 0.56, state.defeatBlend);
    targetPelvisPitch = THREE.MathUtils.lerp(targetPelvisPitch, 0.36, state.defeatBlend);
  }

  // Hit stagger recoil
  targetPelvisPitch -= state.hitStagger * 0.32;
  targetPelvisRoll += state.hitStagger * 0.16;

  if (hasFullJoints) {
    pelvis.position.y = THREE.MathUtils.damp(pelvis.position.y, targetPelvisY, 16, safeDt);
    pelvis.rotation.x = THREE.MathUtils.damp(pelvis.rotation.x, targetPelvisPitch, 14, safeDt);
    pelvis.rotation.z = THREE.MathUtils.damp(pelvis.rotation.z, targetPelvisRoll, 14, safeDt);
    pelvis.rotation.y = THREE.MathUtils.damp(pelvis.rotation.y, targetPelvisYaw, 12, safeDt);
  }

  // Upper Spine counter-twist, recoil, idle breathing, aim twist
  let spinePitch = breath * 0.02 - state.hitStagger * 0.25 - state.recoilImpulse * 0.18;
  let spineYaw = -targetPelvisYaw * 0.75;
  let spineRoll = -state.turnRate * 0.03;

  if (state.aimBlend > 0.05) {
    spineYaw += (isBow ? 0.42 : 0.18) * state.aimBlend;
  }
  if (state.defeatBlend > 0.02) {
    spinePitch += 0.34 * state.defeatBlend;
  } else if (state.victoryBlend > 0.02) {
    spinePitch -= 0.14 * state.victoryBlend;
  }

  // Melee 3-Hit Combo + Heavy Overhead Slam upper torso twist
  let swingArmX = 0;
  let swingArmY = 0;
  let swingArmZ = 0;
  let swingElbowX = 0;
  if (input.attackProgress > 0 && !isBow) {
    const ap = input.attackProgress;
    const bell = Math.sin(ap * Math.PI);
    if (input.isHeavyAttack) {
      // Heavy overhead cleave
      swingArmX = -2.35 * Math.sin(ap * Math.PI * 0.9) + ap * 1.45;
      swingArmZ = -0.18 * bell;
      swingElbowX = -0.35 * (1 - ap);
      spinePitch += (ap < 0.35 ? -0.24 : 0.48) * bell;
      spineYaw += (ap < 0.35 ? -0.25 : 0.35) * bell;
    } else if (input.comboStep === 1) {
      // Backhand diagonal slash (left-to-right)
      swingArmX = -1.25 * bell;
      swingArmY = -1.45 * (ap - 0.35);
      swingArmZ = 0.65 * bell;
      swingElbowX = -0.45 * bell;
      spineYaw += 0.58 * (ap - 0.35);
      spinePitch += 0.16 * bell;
    } else if (input.comboStep === 2) {
      // Spinning thrust finisher
      swingArmX = -1.65 * bell;
      swingArmY = 0.45 * bell;
      swingElbowX = -0.15;
      spineYaw -= 0.75 * bell;
      spinePitch += 0.25 * bell;
    } else {
      // Forehand horizontal slash (right-to-left)
      swingArmX = -1.35 * bell;
      swingArmY = 1.55 * (ap - 0.35);
      swingArmZ = -0.55 * bell;
      swingElbowX = -0.42 * bell;
      spineYaw -= 0.52 * (ap - 0.35);
      spinePitch += 0.15 * bell;
    }
  }

  if (hasFullJoints) {
    spine.rotation.x = THREE.MathUtils.damp(spine.rotation.x, spinePitch, 16, safeDt);
    spine.rotation.y = THREE.MathUtils.damp(spine.rotation.y, spineYaw, 16, safeDt);
    spine.rotation.z = THREE.MathUtils.damp(spine.rotation.z, spineRoll, 14, safeDt);
  }

  // Head look & counter-stabilization (stays level when prone/crouching/swimming!)
  let headPitch = -spinePitch * 0.45 + state.hitStagger * 0.35;
  let headYaw = -spineYaw * 0.65;
  if (state.proneBlend > 0.1) headPitch -= 1.08 * state.proneBlend;
  if (state.swimBlend > 0.1) headPitch -= 0.62 * state.swimBlend;
  if (state.locomotionBlend < 0.15 && idleVariant === 2) {
    headYaw += Math.sin(elapsed * 0.9) * 0.32;
  } else {
    headYaw += THREE.MathUtils.clamp(-state.turnRate * 0.08, -0.35, 0.35);
  }
  if (state.defeatBlend > 0.05) headPitch += 0.42 * state.defeatBlend;
  if (state.victoryBlend > 0.05) headPitch -= 0.22 * state.victoryBlend;

  rig.headPivot.rotation.x = THREE.MathUtils.damp(rig.headPivot.rotation.x, headPitch, 14, safeDt);
  rig.headPivot.rotation.y = THREE.MathUtils.damp(rig.headPivot.rotation.y, headYaw, 14, safeDt);

  // Legs: Hip, Knee, Ankle articulation (prevents ground clipping & foot sliding!)
  const strideAmp = THREE.MathUtils.lerp(0.55, 0.96, state.sprintBlend) * state.locomotionBlend;
  let lHipX = walkSin * strideAmp * forwardFactor;
  let rHipX = -walkSin * strideAmp * forwardFactor;
  let lHipZ = walkSin * 0.28 * strafeFactor * state.locomotionBlend;
  let rHipZ = -walkSin * 0.28 * strafeFactor * state.locomotionBlend;

  // Knee bends sharply during swing phase (never bends forward!)
  let lKneeX = Math.max(0.06, -walkCos * 0.85 * state.locomotionBlend + (lHipX < 0 ? -lHipX * 0.65 : 0));
  let rKneeX = Math.max(0.06, walkCos * 0.85 * state.locomotionBlend + (rHipX < 0 ? -rHipX * 0.65 : 0));

  // Crouch knee flexion + landing compression
  const crouchFlex = state.crouchBlend * 1.05 + state.landCompress * 0.85;
  lHipX -= crouchFlex * 0.52;
  rHipX -= crouchFlex * 0.52;
  lKneeX += crouchFlex;
  rKneeX += crouchFlex;

  // Airborne jump/fall leg tuck
  if (state.airBlend > 0.05) {
    const rising = input.vy > 0.5;
    lHipX = THREE.MathUtils.lerp(lHipX, rising ? -0.58 : -0.22, state.airBlend);
    rHipX = THREE.MathUtils.lerp(rHipX, rising ? -0.18 : -0.35, state.airBlend);
    lKneeX = THREE.MathUtils.lerp(lKneeX, rising ? 1.05 : 0.48, state.airBlend);
    rKneeX = THREE.MathUtils.lerp(rKneeX, rising ? 0.42 : 0.62, state.airBlend);
  }

  // Prone crawl legs
  if (state.proneBlend > 0.05) {
    lHipX = THREE.MathUtils.lerp(lHipX, 0.1 + Math.sin(sp) * 0.24 * state.locomotionBlend, state.proneBlend);
    rHipX = THREE.MathUtils.lerp(rHipX, 0.1 - Math.sin(sp) * 0.24 * state.locomotionBlend, state.proneBlend);
    lKneeX = THREE.MathUtils.lerp(lKneeX, 0.35 + Math.max(0, Math.cos(sp)) * 0.55 * state.locomotionBlend, state.proneBlend);
    rKneeX = THREE.MathUtils.lerp(rKneeX, 0.35 + Math.max(0, -Math.cos(sp)) * 0.55 * state.locomotionBlend, state.proneBlend);
  }

  // Swimming flutter kick
  if (state.swimBlend > 0.05) {
    lHipX = THREE.MathUtils.lerp(lHipX, Math.sin(sp * 1.4) * 0.42, state.swimBlend);
    rHipX = THREE.MathUtils.lerp(rHipX, -Math.sin(sp * 1.4) * 0.42, state.swimBlend);
    lKneeX = THREE.MathUtils.lerp(lKneeX, 0.25 + Math.max(0, Math.cos(sp * 1.4)) * 0.35, state.swimBlend);
    rKneeX = THREE.MathUtils.lerp(rKneeX, 0.25 + Math.max(0, -Math.cos(sp * 1.4)) * 0.35, state.swimBlend);
  }

  // Climb legs alternating knee drive
  if (state.climbBlend > 0.05) {
    lHipX = THREE.MathUtils.lerp(lHipX, -0.55 - Math.sin(sp) * 0.35, state.climbBlend);
    rHipX = THREE.MathUtils.lerp(rHipX, -0.55 + Math.sin(sp) * 0.35, state.climbBlend);
    lKneeX = THREE.MathUtils.lerp(lKneeX, 0.85 + Math.sin(sp) * 0.4, state.climbBlend);
    rKneeX = THREE.MathUtils.lerp(rKneeX, 0.85 - Math.sin(sp) * 0.4, state.climbBlend);
  }

  rig.leftLegPivot.rotation.x = THREE.MathUtils.damp(rig.leftLegPivot.rotation.x, lHipX, 15, safeDt);
  rig.rightLegPivot.rotation.x = THREE.MathUtils.damp(rig.rightLegPivot.rotation.x, rHipX, 15, safeDt);
  rig.leftLegPivot.rotation.z = THREE.MathUtils.damp(rig.leftLegPivot.rotation.z, lHipZ, 15, safeDt);
  rig.rightLegPivot.rotation.z = THREE.MathUtils.damp(rig.rightLegPivot.rotation.z, rHipZ, 15, safeDt);

  if (rig.leftKneePivot && rig.rightKneePivot) {
    rig.leftKneePivot.rotation.x = THREE.MathUtils.damp(rig.leftKneePivot.rotation.x, lKneeX, 16, safeDt);
    rig.rightKneePivot.rotation.x = THREE.MathUtils.damp(rig.rightKneePivot.rotation.x, rKneeX, 16, safeDt);
  }
  if (rig.leftAnklePivot && rig.rightAnklePivot) {
    // Keep boots flat during stance/crouch/walk
    const lAnk = -(lHipX + lKneeX) * 0.52 + state.swimBlend * 0.45;
    const rAnk = -(rHipX + rKneeX) * 0.52 + state.swimBlend * 0.45;
    rig.leftAnklePivot.rotation.x = THREE.MathUtils.damp(rig.leftAnklePivot.rotation.x, lAnk, 16, safeDt);
    rig.rightAnklePivot.rotation.x = THREE.MathUtils.damp(rig.rightAnklePivot.rotation.x, rAnk, 16, safeDt);
  }

  // Arms & Elbows: Locomotion -> Combat -> Bow Aim -> Reload -> Switch -> Swim -> Climb -> Emotes
  const armSwing = walkSin * THREE.MathUtils.lerp(0.45, 0.85, state.sprintBlend) * state.locomotionBlend;
  let lArmX = armSwing;
  let rArmX = -armSwing;
  let lArmY = 0;
  let rArmY = 0;
  let lArmZ = 0.08 + state.airBlend * 0.45;
  let rArmZ = -0.08 - state.airBlend * 0.45;
  let lElbowX = -0.28 - Math.max(0, -armSwing) * 0.55;
  let rElbowX = -0.32 - Math.max(0, armSwing) * 0.55;

  // Idle weapon inspect / shield adjust
  if (state.locomotionBlend < 0.15 && idleVariant === 1) {
    rArmX = -0.45 + Math.sin(elapsed * 1.4) * 0.08;
    rElbowX = -0.65;
    lElbowX = -0.48;
  }

  // Guard shield raise
  if (state.guardBlend > 0.05) {
    lArmX = THREE.MathUtils.lerp(lArmX, -1.18, state.guardBlend);
    lArmY = THREE.MathUtils.lerp(lArmY, 0.65, state.guardBlend);
    lElbowX = THREE.MathUtils.lerp(lElbowX, -0.78, state.guardBlend);
    rArmX = THREE.MathUtils.lerp(rArmX, -0.55, state.guardBlend);
    rElbowX = THREE.MathUtils.lerp(rElbowX, -0.68, state.guardBlend);
  }

  // Bow Aiming & Draw String
  let drawAmount = 0;
  if (isBow && (state.aimBlend > 0.05 || input.attackProgress > 0)) {
    const aimW = Math.max(state.aimBlend, input.attackProgress > 0 ? 1 : 0);
    drawAmount = state.aimBlend * 0.85;
    if (input.attackProgress > 0) {
      drawAmount = input.attackProgress < 0.35 ? 1.0 : 1.0 - (input.attackProgress - 0.35) / 0.65;
    }
    lArmX = THREE.MathUtils.lerp(lArmX, -1.52 - state.recoilImpulse * 0.25, aimW);
    lArmY = THREE.MathUtils.lerp(lArmY, 0.24, aimW);
    lElbowX = THREE.MathUtils.lerp(lElbowX, -0.14, aimW);
    rArmX = THREE.MathUtils.lerp(rArmX, -1.35 - drawAmount * 0.2, aimW);
    rArmY = THREE.MathUtils.lerp(rArmY, -0.32, aimW);
    rElbowX = THREE.MathUtils.lerp(rElbowX, -0.35 - drawAmount * 1.05, aimW);
  } else if (input.attackProgress > 0 && !isBow) {
    // Melee swing overrides right arm + braces left shield arm
    rArmX = swingArmX;
    rArmY = swingArmY;
    rArmZ = swingArmZ;
    rElbowX = swingElbowX;
    lArmX = -0.65;
    lElbowX = -0.72;
  }

  // Reloading pose (reach to quiver / belt and snap energy bolt)
  if (input.isReloading) {
    const relWave = Math.sin(elapsed * 14) * 0.22;
    rArmX = -0.95 + relWave;
    rArmY = -0.55;
    rElbowX = -1.25;
    lArmX = -1.05;
    lArmY = 0.45;
    lElbowX = -0.82;
  }

  // Weapon Switch reach behind back / hip
  if (state.switchTimer > 0) {
    const sw = Math.sin((state.switchTimer / 0.38) * Math.PI);
    rArmX = THREE.MathUtils.lerp(rArmX, -2.25, sw);
    rArmZ = THREE.MathUtils.lerp(rArmZ, -0.45, sw);
    rElbowX = THREE.MathUtils.lerp(rElbowX, -1.15, sw);
  }

  // Prone crawling arms
  if (state.proneBlend > 0.05) {
    const crawl = Math.sin(sp) * 0.45 * state.locomotionBlend;
    lArmX = THREE.MathUtils.lerp(lArmX, -1.35 + crawl, state.proneBlend);
    rArmX = THREE.MathUtils.lerp(rArmX, -1.35 - crawl, state.proneBlend);
    lElbowX = THREE.MathUtils.lerp(lElbowX, -1.1, state.proneBlend);
    rElbowX = THREE.MathUtils.lerp(rElbowX, -1.1, state.proneBlend);
  }

  // Swimming strokes
  if (state.swimBlend > 0.05) {
    const strokeL = -1.25 + Math.sin(sp) * 0.85;
    const strokeR = -1.25 - Math.sin(sp) * 0.85;
    lArmX = THREE.MathUtils.lerp(lArmX, strokeL, state.swimBlend);
    rArmX = THREE.MathUtils.lerp(rArmX, strokeR, state.swimBlend);
    lArmZ = THREE.MathUtils.lerp(lArmZ, 0.48 + Math.cos(sp) * 0.25, state.swimBlend);
    rArmZ = THREE.MathUtils.lerp(rArmZ, -0.48 - Math.cos(sp) * 0.25, state.swimBlend);
  }

  // Climbing arms
  if (state.climbBlend > 0.05) {
    lArmX = THREE.MathUtils.lerp(lArmX, -2.0 + Math.sin(sp) * 0.65, state.climbBlend);
    rArmX = THREE.MathUtils.lerp(rArmX, -2.0 - Math.sin(sp) * 0.65, state.climbBlend);
    lElbowX = THREE.MathUtils.lerp(lElbowX, -0.75 - Math.cos(sp) * 0.4, state.climbBlend);
    rElbowX = THREE.MathUtils.lerp(rElbowX, -0.75 + Math.cos(sp) * 0.4, state.climbBlend);
  }

  // Team Emotes & End-of-Match Victory/Defeat poses
  const activeEmote = input.matchResult === 'victory' ? 'victory' : input.emote;
  if (activeEmote && state.locomotionBlend < 0.25) {
    if (activeEmote === 'cheer' || activeEmote === 'victory') {
      const pump = Math.sin(elapsed * 8.5) * 0.25;
      rArmX = -2.45 + pump;
      rArmZ = -0.32;
      rElbowX = -0.25;
      lArmX = activeEmote === 'victory' ? -2.2 - pump * 0.6 : -1.85 + pump;
      lArmZ = 0.42;
      lElbowX = -0.35;
    } else if (activeEmote === 'salute') {
      rArmX = -1.35;
      rArmY = -0.65;
      rElbowX = -1.42;
      lArmX = 0.12;
      lElbowX = -0.2;
    } else if (activeEmote === 'taunt') {
      lArmX = -1.4 + Math.sin(elapsed * 7) * 0.35;
      lElbowX = -1.1 + Math.cos(elapsed * 7) * 0.35;
      rArmX = -0.35;
      rArmZ = -0.4;
      rElbowX = -0.9;
    }
  } else if (state.defeatBlend > 0.05) {
    lArmX = THREE.MathUtils.lerp(lArmX, 0.22, state.defeatBlend);
    rArmX = THREE.MathUtils.lerp(rArmX, 0.22, state.defeatBlend);
    lElbowX = THREE.MathUtils.lerp(lElbowX, -0.25, state.defeatBlend);
    rElbowX = THREE.MathUtils.lerp(rElbowX, -0.25, state.defeatBlend);
  }

  rig.leftArmPivot.rotation.x = THREE.MathUtils.damp(rig.leftArmPivot.rotation.x, lArmX, 16, safeDt);
  rig.leftArmPivot.rotation.y = THREE.MathUtils.damp(rig.leftArmPivot.rotation.y, lArmY, 16, safeDt);
  rig.leftArmPivot.rotation.z = THREE.MathUtils.damp(rig.leftArmPivot.rotation.z, lArmZ, 16, safeDt);

  rig.rightArmPivot.rotation.x = THREE.MathUtils.damp(rig.rightArmPivot.rotation.x, rArmX, 16, safeDt);
  rig.rightArmPivot.rotation.y = THREE.MathUtils.damp(rig.rightArmPivot.rotation.y, rArmY, 16, safeDt);
  rig.rightArmPivot.rotation.z = THREE.MathUtils.damp(rig.rightArmPivot.rotation.z, rArmZ, 16, safeDt);

  if (rig.leftElbowPivot && rig.rightElbowPivot) {
    rig.leftElbowPivot.rotation.x = THREE.MathUtils.damp(rig.leftElbowPivot.rotation.x, lElbowX, 18, safeDt);
    rig.rightElbowPivot.rotation.x = THREE.MathUtils.damp(rig.rightElbowPivot.rotation.x, rElbowX, 18, safeDt);
  }

  // Hand wrist & 5-finger curl articulation
  if (rig.leftFingersPivot && rig.rightFingersPivot) {
    const rightGrip = !isBow || input.isAiming ? 1.15 : 0.45;
    const leftGrip = isBow ? 1.15 : activeEmote === 'taunt' || activeEmote === 'cheer' ? 0.15 : 0.72;
    rig.rightFingersPivot.rotation.x = THREE.MathUtils.damp(rig.rightFingersPivot.rotation.x, -rightGrip, 16, safeDt);
    rig.leftFingersPivot.rotation.x = THREE.MathUtils.damp(rig.leftFingersPivot.rotation.x, -leftGrip, 16, safeDt);
    if (rig.rightThumbPivot && rig.leftThumbPivot) {
      rig.rightThumbPivot.rotation.z = THREE.MathUtils.damp(rig.rightThumbPivot.rotation.z, 0.55, 16, safeDt);
      rig.leftThumbPivot.rotation.z = THREE.MathUtils.damp(rig.leftThumbPivot.rotation.z, -0.55, 16, safeDt);
    }
  }

  // Bowstring draw & arrow pullback
  if (rig.bowGroup && rig.bowGroup.visible && rig.nockedArrow && rig.bowStringTop && rig.bowStringBottom) {
    rig.nockedArrow.visible = !input.isReloading;
    rig.nockedArrow.position.z = 0.12 - drawAmount * 0.24;
    const strZ = -0.02 - drawAmount * 0.22;
    rig.bowStringTop.position.z = strZ * 0.5 - 0.01;
    rig.bowStringTop.rotation.x = drawAmount * 0.45;
    rig.bowStringBottom.position.z = strZ * 0.5 - 0.01;
    rig.bowStringBottom.rotation.x = -drawAmount * 0.45;
  }

  // Facial Expressions: Eyelids (blink/squint), Pupils (gaze), Brows, Mouth/Jaw
  if (rig.eyelidLeft && rig.eyelidRight) {
    const squint = state.hitStagger > 0.1 ? 0.7 : state.aimBlend * 0.32;
    const lidScale = THREE.MathUtils.clamp(0.18 + state.blinkAmount * 0.95 + squint, 0.15, 1.15);
    rig.eyelidLeft.scale.y = lidScale;
    rig.eyelidRight.scale.y = lidScale;
  }
  if (rig.pupilLeft && rig.pupilRight) {
    const gazeX = THREE.MathUtils.clamp(-state.turnRate * 0.004, -0.01, 0.01);
    rig.pupilLeft.position.x = -0.06 + gazeX;
    rig.pupilRight.position.x = 0.06 + gazeX;
  }
  if (rig.browLeft && rig.browRight) {
    const fierce = input.attackProgress > 0 || input.isAiming || input.isGuarding ? 0.26 : 0;
    const happy = activeEmote === 'cheer' || activeEmote === 'victory' ? -0.18 : 0;
    const browTilt = fierce + happy;
    rig.browLeft.rotation.z = THREE.MathUtils.damp(rig.browLeft.rotation.z, -browTilt, 14, safeDt);
    rig.browRight.rotation.z = THREE.MathUtils.damp(rig.browRight.rotation.z, browTilt, 14, safeDt);
  }
  if (rig.mouthMesh && rig.jawPivot) {
    const battleCry = input.attackProgress > 0.1 && input.isHeavyAttack ? 0.22 : activeEmote === 'cheer' || activeEmote === 'victory' ? 0.16 : 0;
    rig.jawPivot.rotation.x = THREE.MathUtils.damp(rig.jawPivot.rotation.x, battleCry, 16, safeDt);
    rig.mouthMesh.scale.y = THREE.MathUtils.damp(rig.mouthMesh.scale.y, 1 + battleCry * 7.5, 16, safeDt);
  }

  // Dual-Segment Cape Cloth Wave synced with velocity & weather wind
  const wind = input.windStrength ?? 1.0;
  if (rig.capePivot) {
    const speedLift = THREE.MathUtils.clamp(horizSpeed * 0.055, 0, 0.58) + state.airBlend * 0.35;
    const topWave = 0.14 + speedLift + Math.sin(elapsed * (3.8 + wind * 2.0)) * (0.06 * wind + state.locomotionBlend * 0.08);
    rig.capePivot.rotation.x = THREE.MathUtils.damp(rig.capePivot.rotation.x, topWave, 10, safeDt);
    rig.capePivot.rotation.z = THREE.MathUtils.damp(rig.capePivot.rotation.z, -state.turnRate * 0.07, 10, safeDt);
    if (rig.capeLowerPivot) {
      const botWave = Math.sin(elapsed * (5.2 + wind * 2.4) - 1.1) * (0.14 * wind + state.locomotionBlend * 0.16);
      rig.capeLowerPivot.rotation.x = THREE.MathUtils.damp(rig.capeLowerPivot.rotation.x, botWave + speedLift * 0.35, 10, safeDt);
    }
  }

  // Respawn / Level-up Aura Ring
  if (rig.auraRing && rig.auraRingMat) {
    if (state.respawnAura > 0) {
      const p = state.respawnAura / 1.4;
      rig.auraRing.visible = true;
      rig.auraRing.scale.setScalar(1 + (1 - p) * 1.15);
      rig.auraRing.rotation.z += safeDt * 3.5;
      rig.auraRingMat.opacity = p * 0.78;
    } else {
      rig.auraRing.visible = false;
    }
  }
}
