import * as THREE from 'three';
import type { EnemyKind, TeamId } from '../types/game';
import type { ProceduralTextureSet } from './textures';

export interface CharacterRig {
  root: THREE.Group;
  bodyPivot: THREE.Group;
  pelvisPivot?: THREE.Group;
  spineUpperPivot?: THREE.Group;
  headPivot: THREE.Group;
  leftArmPivot: THREE.Group;
  rightArmPivot: THREE.Group;
  leftElbowPivot?: THREE.Group;
  rightElbowPivot?: THREE.Group;
  leftHandPivot?: THREE.Group;
  rightHandPivot?: THREE.Group;
  leftFingersPivot?: THREE.Group;
  rightFingersPivot?: THREE.Group;
  leftThumbPivot?: THREE.Group;
  rightThumbPivot?: THREE.Group;
  leftLegPivot: THREE.Group;
  rightLegPivot: THREE.Group;
  leftKneePivot?: THREE.Group;
  rightKneePivot?: THREE.Group;
  leftAnklePivot?: THREE.Group;
  rightAnklePivot?: THREE.Group;
  capePivot?: THREE.Group;
  capeLowerPivot?: THREE.Group;
  swordGroup?: THREE.Group;
  swordBlade?: THREE.Mesh;
  swordGlowMat?: THREE.MeshStandardMaterial;
  shieldMesh?: THREE.Group;
  bowGroup?: THREE.Group;
  bowStringTop?: THREE.Mesh;
  bowStringBottom?: THREE.Mesh;
  nockedArrow?: THREE.Group;
  eyeLeft?: THREE.Mesh;
  eyeRight?: THREE.Mesh;
  pupilLeft?: THREE.Mesh;
  pupilRight?: THREE.Mesh;
  eyelidLeft?: THREE.Mesh;
  eyelidRight?: THREE.Mesh;
  browLeft?: THREE.Mesh;
  browRight?: THREE.Mesh;
  browGroup?: THREE.Group;
  mouthMesh?: THREE.Mesh;
  jawPivot?: THREE.Group;
  auraRing?: THREE.Mesh;
  auraRingMat?: THREE.MeshBasicMaterial;
  coreMesh?: THREE.Mesh;
  haloPivot?: THREE.Group;
  orbitShards?: THREE.Group;
  hitMeshes: THREE.Mesh[];
  originalEmissives: Map<THREE.MeshStandardMaterial, THREE.Color>;
}

function makeContactShadow(textures: ProceduralTextureSet, radius: number): THREE.Mesh {
  const geo = new THREE.PlaneGeometry(radius * 2, radius * 2);
  geo.rotateX(-Math.PI / 2);
  const mat = new THREE.MeshBasicMaterial({
    map: textures.contactShadow,
    transparent: true,
    depthWrite: false,
    opacity: 0.45,
  });
  const m = new THREE.Mesh(geo, mat);
  m.position.y = 0.03;
  m.renderOrder = 1;
  return m;
}

function registerHitMesh(rig: CharacterRig, mesh: THREE.Mesh): void {
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  rig.hitMeshes.push(mesh);
  const mat = mesh.material;
  if (mat instanceof THREE.MeshStandardMaterial && !rig.originalEmissives.has(mat)) {
    rig.originalEmissives.set(mat, mat.emissive.clone());
  }
}

export function createPlayerRig(textures: ProceduralTextureSet): CharacterRig {
  const root = new THREE.Group();
  const bodyPivot = new THREE.Group();
  root.add(bodyPivot);
  root.add(makeContactShadow(textures, 0.85));

  const auraRingMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const auraRing = new THREE.Mesh(new THREE.RingGeometry(0.45, 0.72, 24), auraRingMat);
  auraRing.rotation.x = -Math.PI / 2;
  auraRing.position.y = 0.06;
  root.add(auraRing);

  const hitMeshes: THREE.Mesh[] = [];
  const originalEmissives = new Map<THREE.MeshStandardMaterial, THREE.Color>();

  const pelvisPivot = new THREE.Group();
  pelvisPivot.position.set(0, 0.88, 0);
  bodyPivot.add(pelvisPivot);

  const spineUpperPivot = new THREE.Group();
  spineUpperPivot.position.set(0, 0.28, 0);
  pelvisPivot.add(spineUpperPivot);

  const rig: CharacterRig = {
    root,
    bodyPivot,
    pelvisPivot,
    spineUpperPivot,
    headPivot: new THREE.Group(),
    leftArmPivot: new THREE.Group(),
    rightArmPivot: new THREE.Group(),
    leftElbowPivot: new THREE.Group(),
    rightElbowPivot: new THREE.Group(),
    leftHandPivot: new THREE.Group(),
    rightHandPivot: new THREE.Group(),
    leftFingersPivot: new THREE.Group(),
    rightFingersPivot: new THREE.Group(),
    leftThumbPivot: new THREE.Group(),
    rightThumbPivot: new THREE.Group(),
    leftLegPivot: new THREE.Group(),
    rightLegPivot: new THREE.Group(),
    leftKneePivot: new THREE.Group(),
    rightKneePivot: new THREE.Group(),
    leftAnklePivot: new THREE.Group(),
    rightAnklePivot: new THREE.Group(),
    capePivot: new THREE.Group(),
    capeLowerPivot: new THREE.Group(),
    auraRing,
    auraRingMat,
    hitMeshes,
    originalEmissives,
  };

  // Materials with contrasting roughness/metalness
  const steelMat = new THREE.MeshStandardMaterial({
    color: 0x8d99ae,
    roughness: 0.25,
    metalness: 0.85,
    roughnessMap: textures.metalRoughness,
  });
  const bronzeMat = new THREE.MeshStandardMaterial({
    color: 0xc9964c,
    roughness: 0.3,
    metalness: 0.88,
  });
  const tunicMat = new THREE.MeshStandardMaterial({
    color: 0x263547,
    roughness: 0.82,
    metalness: 0.08,
  });
  const cloakMat = new THREE.MeshStandardMaterial({
    color: 0x7c2d23,
    roughness: 0.88,
    metalness: 0.04,
    side: THREE.DoubleSide,
  });
  const skinMat = new THREE.MeshStandardMaterial({
    color: 0xd8b294,
    roughness: 0.68,
    metalness: 0.02,
  });
  const scleraMat = new THREE.MeshStandardMaterial({
    color: 0xf1f5f9,
    roughness: 0.3,
  });
  const eyeMat = new THREE.MeshStandardMaterial({
    color: 0x8be9fd,
    emissive: 0x38bdf8,
    emissiveIntensity: 1.4,
    roughness: 0.2,
  });

  // 1. Lower Pelvis, Belt & Upper Torso/Breastplate
  const pelvisMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.21, 0.24, 10), tunicMat.clone());
  pelvisMesh.position.y = 0.08;
  pelvisPivot.add(pelvisMesh);
  registerHitMesh(rig, pelvisMesh);

  const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.25, 0.09, 10), bronzeMat.clone());
  belt.position.y = 0.12;
  pelvisPivot.add(belt);
  registerHitMesh(rig, belt);

  const upperTorso = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.22, 0.42, 10), tunicMat.clone());
  upperTorso.position.y = 0.16;
  spineUpperPivot.add(upperTorso);
  registerHitMesh(rig, upperTorso);

  const chestPlate = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.36, 0.31), steelMat.clone());
  chestPlate.position.set(0, 0.18, 0.02);
  spineUpperPivot.add(chestPlate);
  registerHitMesh(rig, chestPlate);

  // Dual-Segment Flowing Cape attached to upper back
  rig.capePivot!.position.set(0, 0.32, -0.16);
  const capeGeoTop = new THREE.PlaneGeometry(0.54, 0.52, 4, 3);
  capeGeoTop.translate(0, -0.26, 0);
  const capeTopMat = cloakMat.clone();
  const capeMeshTop = new THREE.Mesh(capeGeoTop, capeTopMat);
  capeMeshTop.rotation.x = 0.1;
  rig.capePivot!.add(capeMeshTop);
  registerHitMesh(rig, capeMeshTop);

  rig.capeLowerPivot!.position.set(0, -0.5, -0.05);
  const capeGeoBot = new THREE.PlaneGeometry(0.58, 0.48, 4, 3);
  capeGeoBot.translate(0, -0.24, 0);
  const capeMeshBot = new THREE.Mesh(capeGeoBot, capeTopMat);
  rig.capeLowerPivot!.add(capeMeshBot);
  rig.capePivot!.add(rig.capeLowerPivot!);
  spineUpperPivot.add(rig.capePivot!);
  registerHitMesh(rig, capeMeshBot);

  // 2. Head & Articulated Facial Rig
  rig.headPivot.position.set(0, 0.41, 0);
  spineUpperPivot.add(rig.headPivot);

  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.08, 0.1, 8), skinMat.clone());
  neck.position.y = 0.02;
  rig.headPivot.add(neck);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.175, 16, 14), skinMat.clone());
  head.position.y = 0.15;
  rig.headPivot.add(head);
  registerHitMesh(rig, head);

  // Helmet / Circlet Crest
  const helmDome = new THREE.Mesh(
    new THREE.SphereGeometry(0.192, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.54),
    steelMat.clone(),
  );
  helmDome.position.y = 0.175;
  rig.headPivot.add(helmDome);
  registerHitMesh(rig, helmDome);

  const helmCrest = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.13, 0.24), bronzeMat.clone());
  helmCrest.position.set(0, 0.34, -0.02);
  rig.headPivot.add(helmCrest);
  registerHitMesh(rig, helmCrest);

  // Expressive Eyes + Pupils + Eyelids + Articulated Brows + Mouth/Jaw
  const scleraGeo = new THREE.SphereGeometry(0.028, 8, 8);
  const scleraL = new THREE.Mesh(scleraGeo, scleraMat.clone());
  scleraL.position.set(-0.06, 0.155, 0.148);
  scleraL.scale.set(1.1, 0.9, 0.6);
  const scleraR = new THREE.Mesh(scleraGeo, scleraMat.clone());
  scleraR.position.set(0.06, 0.155, 0.148);
  scleraR.scale.set(1.1, 0.9, 0.6);
  rig.headPivot.add(scleraL, scleraR);

  const pupilGeo = new THREE.SphereGeometry(0.017, 8, 8);
  const pupilL = new THREE.Mesh(pupilGeo, eyeMat.clone());
  pupilL.position.set(-0.06, 0.155, 0.163);
  const pupilR = new THREE.Mesh(pupilGeo, eyeMat.clone());
  pupilR.position.set(0.06, 0.155, 0.163);
  rig.headPivot.add(pupilL, pupilR);
  rig.eyeLeft = pupilL;
  rig.eyeRight = pupilR;
  rig.pupilLeft = pupilL;
  rig.pupilRight = pupilR;

  const lidGeo = new THREE.BoxGeometry(0.062, 0.032, 0.022);
  const lidL = new THREE.Mesh(lidGeo, skinMat.clone());
  lidL.position.set(-0.06, 0.174, 0.162);
  const lidR = new THREE.Mesh(lidGeo, skinMat.clone());
  lidR.position.set(0.06, 0.174, 0.162);
  rig.headPivot.add(lidL, lidR);
  rig.eyelidLeft = lidL;
  rig.eyelidRight = lidR;

  const browGroup = new THREE.Group();
  browGroup.position.set(0, 0.2, 0.164);
  const browMat = new THREE.MeshStandardMaterial({ color: 0x3f2e21, roughness: 0.7 });
  const browL = new THREE.Mesh(new THREE.BoxGeometry(0.058, 0.016, 0.02), browMat);
  browL.position.set(-0.06, 0, 0);
  const browR = new THREE.Mesh(new THREE.BoxGeometry(0.058, 0.016, 0.02), browMat);
  browR.position.set(0.06, 0, 0);
  browGroup.add(browL, browR);
  rig.headPivot.add(browGroup);
  rig.browGroup = browGroup;
  rig.browLeft = browL;
  rig.browRight = browR;

  const mouthMesh = new THREE.Mesh(
    new THREE.BoxGeometry(0.064, 0.014, 0.018),
    new THREE.MeshStandardMaterial({ color: 0x6b3a34, roughness: 0.65 }),
  );
  mouthMesh.position.set(0, 0.088, 0.158);
  rig.headPivot.add(mouthMesh);
  rig.mouthMesh = mouthMesh;

  const jawPivot = new THREE.Group();
  jawPivot.position.set(0, 0.072, 0.09);
  const chinGuard = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.06, 0.12), steelMat.clone());
  chinGuard.position.set(0, -0.01, 0.025);
  jawPivot.add(chinGuard);
  rig.headPivot.add(jawPivot);
  rig.jawPivot = jawPivot;

  // 3. Articulated 3-Segment Arms (Shoulder -> Elbow -> Wrist -> Palm + 5 Fingers)
  rig.leftArmPivot.position.set(-0.33, 0.31, 0);
  rig.rightArmPivot.position.set(0.33, 0.31, 0);
  spineUpperPivot.add(rig.leftArmPivot, rig.rightArmPivot);

  const pauldronGeo = new THREE.SphereGeometry(0.135, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.6);
  const pauldronL = new THREE.Mesh(pauldronGeo, bronzeMat.clone());
  pauldronL.rotation.z = 0.28;
  const pauldronR = new THREE.Mesh(pauldronGeo, bronzeMat.clone());
  pauldronR.rotation.z = -0.28;
  rig.leftArmPivot.add(pauldronL);
  rig.rightArmPivot.add(pauldronR);
  registerHitMesh(rig, pauldronL);
  registerHitMesh(rig, pauldronR);

  const upperArmGeo = new THREE.CylinderGeometry(0.072, 0.062, 0.26, 8);
  const uArmL = new THREE.Mesh(upperArmGeo, tunicMat.clone());
  uArmL.position.y = -0.13;
  const uArmR = new THREE.Mesh(upperArmGeo, tunicMat.clone());
  uArmR.position.y = -0.13;
  rig.leftArmPivot.add(uArmL);
  rig.rightArmPivot.add(uArmR);
  registerHitMesh(rig, uArmL);
  registerHitMesh(rig, uArmR);

  rig.leftElbowPivot!.position.set(0, -0.26, 0);
  rig.rightElbowPivot!.position.set(0, -0.26, 0);
  rig.leftArmPivot.add(rig.leftElbowPivot!);
  rig.rightArmPivot.add(rig.rightElbowPivot!);

  const forearmGeo = new THREE.CylinderGeometry(0.06, 0.052, 0.24, 8);
  const fArmL = new THREE.Mesh(forearmGeo, steelMat.clone());
  fArmL.position.y = -0.12;
  const fArmR = new THREE.Mesh(forearmGeo, steelMat.clone());
  fArmR.position.y = -0.12;
  rig.leftElbowPivot!.add(fArmL);
  rig.rightElbowPivot!.add(fArmR);
  registerHitMesh(rig, fArmL);
  registerHitMesh(rig, fArmR);

  // Build Articulated Hand Helper (Palm + 4 Fingers + Thumb)
  const buildHand = (
    handPivot: THREE.Group,
    fingersPivot: THREE.Group,
    thumbPivot: THREE.Group,
    sideSign: number,
  ) => {
    handPivot.position.set(0, -0.24, 0);
    const palm = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.07, 0.042), skinMat.clone());
    palm.position.y = -0.035;
    handPivot.add(palm);
    registerHitMesh(rig, palm);

    fingersPivot.position.set(0, -0.068, 0.008);
    const fLengths = [0.052, 0.06, 0.056, 0.046];
    for (let f = 0; f < 4; f++) {
      const fMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.006, fLengths[f], 5), skinMat.clone());
      fMesh.position.set((f - 1.5) * 0.015 * sideSign, -fLengths[f] * 0.5, 0);
      fingersPivot.add(fMesh);
    }
    handPivot.add(fingersPivot);

    thumbPivot.position.set(-0.036 * sideSign, -0.028, 0.02);
    const thumbMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.007, 0.042, 5), skinMat.clone());
    thumbMesh.position.y = -0.02;
    thumbPivot.add(thumbMesh);
    handPivot.add(thumbPivot);
  };

  buildHand(rig.leftHandPivot!, rig.leftFingersPivot!, rig.leftThumbPivot!, -1);
  buildHand(rig.rightHandPivot!, rig.rightFingersPivot!, rig.rightThumbPivot!, 1);
  rig.leftElbowPivot!.add(rig.leftHandPivot!);
  rig.rightElbowPivot!.add(rig.rightHandPivot!);

  // Shield on Left Forearm
  const shieldGroup = new THREE.Group();
  shieldGroup.position.set(-0.09, -0.14, 0.09);
  shieldGroup.rotation.y = -Math.PI / 2;
  const shieldPlate = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.28, 0.048, 8), steelMat.clone());
  shieldPlate.rotation.x = Math.PI / 2;
  const shieldBoss = new THREE.Mesh(new THREE.SphereGeometry(0.095, 10, 8), bronzeMat.clone());
  shieldBoss.position.z = 0.038;
  shieldGroup.add(shieldPlate, shieldBoss);
  rig.leftElbowPivot!.add(shieldGroup);
  rig.shieldMesh = shieldGroup;
  registerHitMesh(rig, shieldPlate);
  registerHitMesh(rig, shieldBoss);

  // Arcane Sunbow on Left Hand (visible when weaponMode === 'bow')
  const bowGroup = new THREE.Group();
  bowGroup.position.set(0.01, -0.04, 0.06);
  bowGroup.visible = false;
  const bowMat = new THREE.MeshStandardMaterial({
    color: 0xeab308,
    emissive: 0x0284c7,
    emissiveIntensity: 0.45,
    roughness: 0.24,
    metalness: 0.85,
  });
  const bowArc = new THREE.Mesh(new THREE.TorusGeometry(0.46, 0.024, 6, 18, Math.PI * 0.92), bowMat);
  bowArc.rotation.y = Math.PI / 2;
  bowArc.rotation.z = -Math.PI * 0.46;
  const stringMat = new THREE.MeshBasicMaterial({ color: 0xbae6fd });
  const bowStringTop = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.45, 4), stringMat);
  bowStringTop.position.set(0, 0.22, -0.02);
  const bowStringBottom = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.45, 4), stringMat);
  bowStringBottom.position.set(0, -0.22, -0.02);

  const nockedArrow = new THREE.Group();
  const arrowShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.68, 5), bronzeMat.clone());
  arrowShaft.rotation.x = Math.PI / 2;
  const arrowTip = new THREE.Mesh(
    new THREE.ConeGeometry(0.028, 0.1, 5),
    new THREE.MeshStandardMaterial({ color: 0x7dd3fc, emissive: 0x38bdf8, emissiveIntensity: 2.0 }),
  );
  arrowTip.rotation.x = Math.PI / 2;
  arrowTip.position.z = 0.36;
  nockedArrow.add(arrowShaft, arrowTip);
  nockedArrow.position.set(0, 0, 0.12);

  bowGroup.add(bowArc, bowStringTop, bowStringBottom, nockedArrow);
  rig.leftHandPivot!.add(bowGroup);
  rig.bowGroup = bowGroup;
  rig.bowStringTop = bowStringTop;
  rig.bowStringBottom = bowStringBottom;
  rig.nockedArrow = nockedArrow;

  // Runeblade on Right Hand
  const swordGroup = new THREE.Group();
  swordGroup.position.set(0, -0.04, 0.04);
  swordGroup.rotation.x = Math.PI / 2 - 0.1;
  const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.24, 8), tunicMat.clone());
  const crossguard = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.045, 0.06), bronzeMat.clone());
  crossguard.position.y = 0.12;
  const pommel = new THREE.Mesh(new THREE.OctahedronGeometry(0.045, 0), bronzeMat.clone());
  pommel.position.y = -0.13;

  const bladeShape = new THREE.Shape();
  bladeShape.moveTo(-0.045, 0);
  bladeShape.lineTo(0.045, 0);
  bladeShape.lineTo(0.032, 0.88);
  bladeShape.lineTo(0, 1.06);
  bladeShape.lineTo(-0.032, 0.88);
  bladeShape.closePath();
  const bladeGeo = new THREE.ExtrudeGeometry(bladeShape, {
    depth: 0.018,
    bevelEnabled: true,
    bevelThickness: 0.008,
    bevelSize: 0.008,
    bevelSegments: 2,
  });
  bladeGeo.translate(0, 0.14, -0.009);

  const swordGlowMat = new THREE.MeshStandardMaterial({
    color: 0xdbeafe,
    emissive: 0x38bdf8,
    emissiveIntensity: 0.45,
    roughness: 0.18,
    metalness: 0.92,
  });
  const bladeMesh = new THREE.Mesh(bladeGeo, swordGlowMat);
  swordGroup.add(grip, crossguard, pommel, bladeMesh);
  rig.rightHandPivot!.add(swordGroup);
  rig.swordGroup = swordGroup;
  rig.swordBlade = bladeMesh;
  rig.swordGlowMat = swordGlowMat;
  registerHitMesh(rig, bladeMesh);

  // 4. Articulated 3-Segment Legs (Hip -> Thigh -> Knee -> Shin -> Ankle -> Boot)
  rig.leftLegPivot.position.set(-0.13, 0, 0);
  rig.rightLegPivot.position.set(0.13, 0, 0);
  pelvisPivot.add(rig.leftLegPivot, rig.rightLegPivot);

  const thighGeo = new THREE.CylinderGeometry(0.095, 0.08, 0.42, 8);
  const thighL = new THREE.Mesh(thighGeo, tunicMat.clone());
  thighL.position.y = -0.21;
  const thighR = new THREE.Mesh(thighGeo, tunicMat.clone());
  thighR.position.y = -0.21;
  rig.leftLegPivot.add(thighL);
  rig.rightLegPivot.add(thighR);
  registerHitMesh(rig, thighL);
  registerHitMesh(rig, thighR);

  rig.leftKneePivot!.position.set(0, -0.42, 0);
  rig.rightKneePivot!.position.set(0, -0.42, 0);
  rig.leftLegPivot.add(rig.leftKneePivot!);
  rig.rightLegPivot.add(rig.rightKneePivot!);

  const shinGeo = new THREE.CylinderGeometry(0.076, 0.064, 0.38, 8);
  const shinL = new THREE.Mesh(shinGeo, steelMat.clone());
  shinL.position.y = -0.19;
  const shinR = new THREE.Mesh(shinGeo, steelMat.clone());
  shinR.position.y = -0.19;
  rig.leftKneePivot!.add(shinL);
  rig.rightKneePivot!.add(shinR);
  registerHitMesh(rig, shinL);
  registerHitMesh(rig, shinR);

  rig.leftAnklePivot!.position.set(0, -0.38, 0);
  rig.rightAnklePivot!.position.set(0, -0.38, 0);
  rig.leftKneePivot!.add(rig.leftAnklePivot!);
  rig.rightKneePivot!.add(rig.rightAnklePivot!);

  const bootGeo = new THREE.BoxGeometry(0.14, 0.1, 0.24);
  const bootL = new THREE.Mesh(bootGeo, steelMat.clone());
  bootL.position.set(0, -0.03, 0.045);
  const bootR = new THREE.Mesh(bootGeo, steelMat.clone());
  bootR.position.set(0, -0.03, 0.045);
  rig.leftAnklePivot!.add(bootL);
  rig.rightAnklePivot!.add(bootR);
  registerHitMesh(rig, bootL);
  registerHitMesh(rig, bootR);

  return rig;
}

export function createNpcRig(role: 'elder' | 'smith', textures: ProceduralTextureSet): CharacterRig {
  const root = new THREE.Group();
  const bodyPivot = new THREE.Group();
  root.add(bodyPivot);
  root.add(makeContactShadow(textures, 0.85));

  const hitMeshes: THREE.Mesh[] = [];
  const originalEmissives = new Map<THREE.MeshStandardMaterial, THREE.Color>();

  const rig: CharacterRig = {
    root,
    bodyPivot,
    headPivot: new THREE.Group(),
    leftArmPivot: new THREE.Group(),
    rightArmPivot: new THREE.Group(),
    leftLegPivot: new THREE.Group(),
    rightLegPivot: new THREE.Group(),
    hitMeshes,
    originalEmissives,
  };

  const robeColor = role === 'elder' ? 0x264653 : 0x5c3a28;
  const trimColor = role === 'elder' ? 0xe9c46a : 0x9ca3af;
  const robeMat = new THREE.MeshStandardMaterial({ color: robeColor, roughness: 0.85, metalness: 0.05 });
  const trimMat = new THREE.MeshStandardMaterial({ color: trimColor, roughness: 0.35, metalness: 0.78 });
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xd4a988, roughness: 0.68 });

  const skirt = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.42, 0.95, 12), robeMat.clone());
  skirt.position.y = 0.48;
  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.26, 0.58, 12), robeMat.clone());
  torso.position.y = 1.22;
  const mantle = new THREE.Mesh(new THREE.ConeGeometry(0.38, 0.35, 12), trimMat.clone());
  mantle.position.y = 1.4;
  bodyPivot.add(skirt, torso, mantle);
  registerHitMesh(rig, skirt);
  registerHitMesh(rig, torso);
  registerHitMesh(rig, mantle);

  rig.headPivot.position.set(0, 1.56, 0);
  bodyPivot.add(rig.headPivot);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.175, 14, 12), skinMat);
  head.position.y = 0.14;
  rig.headPivot.add(head);
  registerHitMesh(rig, head);

  if (role === 'elder') {
    const hood = new THREE.Mesh(
      new THREE.SphereGeometry(0.2, 14, 12, 0, Math.PI * 2, 0, Math.PI * 0.62),
      robeMat.clone(),
    );
    hood.position.y = 0.16;
    rig.headPivot.add(hood);
    registerHitMesh(rig, hood);
  } else {
    const beard = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.24, 8), new THREE.MeshStandardMaterial({ color: 0x4a3728, roughness: 0.9 }));
    beard.rotation.x = Math.PI;
    beard.position.set(0, 0.02, 0.11);
    rig.headPivot.add(beard);
  }

  const eyeMat = new THREE.MeshStandardMaterial({
    color: 0xfef3c7,
    emissive: role === 'elder' ? 0xf59e0b : 0x38bdf8,
    emissiveIntensity: 0.8,
  });
  const eyeL = new THREE.Mesh(new THREE.SphereGeometry(0.022, 8, 8), eyeMat);
  eyeL.position.set(-0.055, 0.15, 0.155);
  const eyeR = new THREE.Mesh(new THREE.SphereGeometry(0.022, 8, 8), eyeMat);
  eyeR.position.set(0.055, 0.15, 0.155);
  rig.headPivot.add(eyeL, eyeR);
  rig.eyeLeft = eyeL;
  rig.eyeRight = eyeR;

  const jawPivot = new THREE.Group();
  jawPivot.position.set(0, 0.06, 0.1);
  const jaw = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.04, 0.08), skinMat);
  jawPivot.add(jaw);
  rig.headPivot.add(jawPivot);
  rig.jawPivot = jawPivot;

  rig.leftArmPivot.position.set(-0.31, 1.38, 0);
  rig.rightArmPivot.position.set(0.31, 1.38, 0);
  bodyPivot.add(rig.leftArmPivot, rig.rightArmPivot);

  const armGeo = new THREE.CylinderGeometry(0.07, 0.06, 0.5, 8);
  const armL = new THREE.Mesh(armGeo, robeMat.clone());
  armL.position.y = -0.25;
  const armR = new THREE.Mesh(armGeo, robeMat.clone());
  armR.position.y = -0.25;
  rig.leftArmPivot.add(armL);
  rig.rightArmPivot.add(armR);

  if (role === 'elder') {
    const staff = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.025, 2.0, 8), new THREE.MeshStandardMaterial({ color: 0x5c4033, roughness: 0.8 }));
    staff.position.set(0.05, -0.05, 0.18);
    const orb = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.12, 0),
      new THREE.MeshStandardMaterial({ color: 0xfde68a, emissive: 0xf59e0b, emissiveIntensity: 1.8, roughness: 0.15 }),
    );
    orb.position.set(0.05, 1.0, 0.18);
    rig.rightArmPivot.add(staff, orb);
  } else {
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.75, 8), new THREE.MeshStandardMaterial({ color: 0x5c4033, roughness: 0.8 }));
    handle.position.set(0, -0.45, 0.22);
    handle.rotation.x = Math.PI / 2;
    const headHammer = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.22, 0.34), trimMat.clone());
    headHammer.position.set(0, -0.45, 0.56);
    rig.rightArmPivot.add(handle, headHammer);
  }

  return rig;
}

export function createEnemyRig(kind: EnemyKind, textures: ProceduralTextureSet): CharacterRig {
  const root = new THREE.Group();
  const bodyPivot = new THREE.Group();
  root.add(bodyPivot);

  const hitMeshes: THREE.Mesh[] = [];
  const originalEmissives = new Map<THREE.MeshStandardMaterial, THREE.Color>();

  const rig: CharacterRig = {
    root,
    bodyPivot,
    headPivot: new THREE.Group(),
    leftArmPivot: new THREE.Group(),
    rightArmPivot: new THREE.Group(),
    leftLegPivot: new THREE.Group(),
    rightLegPivot: new THREE.Group(),
    hitMeshes,
    originalEmissives,
  };

  if (kind === 'stalker') {
    root.add(makeContactShadow(textures, 0.9));
    const darkFur = new THREE.MeshStandardMaterial({ color: 0x201d26, roughness: 0.88, metalness: 0.1 });
    const boneMat = new THREE.MeshStandardMaterial({ color: 0x9e9589, roughness: 0.5, metalness: 0.2 });
    const crimsonEye = new THREE.MeshStandardMaterial({ color: 0xff4d4d, emissive: 0xef4444, emissiveIntensity: 2.2 });

    const spine = new THREE.Mesh(new THREE.CapsuleGeometry(0.26, 0.65, 6, 10), darkFur.clone());
    spine.rotation.x = Math.PI / 2;
    spine.position.y = 0.72;
    bodyPivot.add(spine);
    registerHitMesh(rig, spine);

    // Dorsal spikes
    for (let i = 0; i < 3; i++) {
      const spike = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.24, 5), boneMat.clone());
      spike.position.set(0, 1.02, -0.25 + i * 0.25);
      spike.rotation.x = -0.3;
      bodyPivot.add(spike);
      registerHitMesh(rig, spike);
    }

    rig.headPivot.position.set(0, 0.86, 0.55);
    bodyPivot.add(rig.headPivot);
    const skull = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.26, 0.42), boneMat.clone());
    skull.position.z = 0.12;
    rig.headPivot.add(skull);
    registerHitMesh(rig, skull);

    const eyeL = new THREE.Mesh(new THREE.SphereGeometry(0.036, 8, 8), crimsonEye.clone());
    eyeL.position.set(-0.09, 0.04, 0.31);
    const eyeR = new THREE.Mesh(new THREE.SphereGeometry(0.036, 8, 8), crimsonEye.clone());
    eyeR.position.set(0.09, 0.04, 0.31);
    rig.headPivot.add(eyeL, eyeR);
    rig.eyeLeft = eyeL;
    rig.eyeRight = eyeR;

    const jawPivot = new THREE.Group();
    jawPivot.position.set(0, -0.1, 0.12);
    const jaw = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.08, 0.32), boneMat.clone());
    jawPivot.add(jaw);
    rig.headPivot.add(jawPivot);
    rig.jawPivot = jawPivot;

    const legGeo = new THREE.CylinderGeometry(0.07, 0.045, 0.66, 6);
    rig.leftArmPivot.position.set(-0.24, 0.68, 0.32);
    rig.rightArmPivot.position.set(0.24, 0.68, 0.32);
    rig.leftLegPivot.position.set(-0.24, 0.68, -0.32);
    rig.rightLegPivot.position.set(0.24, 0.68, -0.32);
    [rig.leftArmPivot, rig.rightArmPivot, rig.leftLegPivot, rig.rightLegPivot].forEach((p) => {
      const m = new THREE.Mesh(legGeo, darkFur.clone());
      m.position.y = -0.33;
      p.add(m);
      bodyPivot.add(p);
      registerHitMesh(rig, m);
    });
    return rig;
  }

  if (kind === 'sentinel') {
    root.add(makeContactShadow(textures, 1.15));
    const armorMat = new THREE.MeshStandardMaterial({
      color: 0x454952,
      map: textures.stoneColor,
      bumpMap: textures.stoneBump,
      bumpScale: 0.08,
      roughness: 0.65,
      metalness: 0.45,
    });
    const brassMat = new THREE.MeshStandardMaterial({ color: 0xb8863b, roughness: 0.32, metalness: 0.85 });
    const coreMat = new THREE.MeshStandardMaterial({ color: 0xfb923c, emissive: 0xf97316, emissiveIntensity: 2.0 });

    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.92, 0.52), armorMat.clone());
    torso.position.y = 1.56;
    const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.18, 0), coreMat.clone());
    core.position.set(0, 1.58, 0.24);
    bodyPivot.add(torso, core);
    rig.coreMesh = core;
    registerHitMesh(rig, torso);
    registerHitMesh(rig, core);

    rig.headPivot.position.set(0, 2.08, 0);
    bodyPivot.add(rig.headPivot);
    const helm = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.24, 0.38, 8), brassMat.clone());
    helm.position.y = 0.18;
    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.06, 0.08), coreMat.clone());
    visor.position.set(0, 0.2, 0.21);
    rig.headPivot.add(helm, visor);
    registerHitMesh(rig, helm);

    rig.leftArmPivot.position.set(-0.56, 1.9, 0);
    rig.rightArmPivot.position.set(0.56, 1.9, 0);
    bodyPivot.add(rig.leftArmPivot, rig.rightArmPivot);

    const armGeo = new THREE.BoxGeometry(0.24, 0.82, 0.24);
    const aL = new THREE.Mesh(armGeo, armorMat.clone());
    aL.position.y = -0.4;
    const aR = new THREE.Mesh(armGeo, armorMat.clone());
    aR.position.y = -0.4;
    rig.leftArmPivot.add(aL);
    rig.rightArmPivot.add(aR);
    registerHitMesh(rig, aL);
    registerHitMesh(rig, aR);

    // Heavy Mace / Halberd
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 1.85, 8), brassMat.clone());
    pole.rotation.x = Math.PI / 2;
    pole.position.set(0, -0.78, 0.55);
    const maceHead = new THREE.Mesh(new THREE.DodecahedronGeometry(0.24, 0), brassMat.clone());
    maceHead.position.set(0, -0.78, 1.48);
    rig.rightArmPivot.add(pole, maceHead);
    registerHitMesh(rig, pole);
    registerHitMesh(rig, maceHead);

    rig.leftLegPivot.position.set(-0.22, 1.05, 0);
    rig.rightLegPivot.position.set(0.22, 1.05, 0);
    bodyPivot.add(rig.leftLegPivot, rig.rightLegPivot);
    const legGeo = new THREE.BoxGeometry(0.26, 1.05, 0.28);
    const lL = new THREE.Mesh(legGeo, armorMat.clone());
    lL.position.y = -0.52;
    const lR = new THREE.Mesh(legGeo, armorMat.clone());
    lR.position.y = -0.52;
    rig.leftLegPivot.add(lL);
    rig.rightLegPivot.add(lR);
    registerHitMesh(rig, lL);
    registerHitMesh(rig, lR);
    return rig;
  }

  if (kind === 'mage') {
    root.add(makeContactShadow(textures, 0.85));
    const robeMat = new THREE.MeshStandardMaterial({ color: 0x312e81, roughness: 0.78, metalness: 0.15 });
    const arcaneMat = new THREE.MeshStandardMaterial({ color: 0xc084fc, emissive: 0xa855f7, emissiveIntensity: 2.2, roughness: 0.2 });

    const cloak = new THREE.Mesh(new THREE.ConeGeometry(0.42, 1.45, 10), robeMat.clone());
    cloak.position.y = 1.05;
    bodyPivot.add(cloak);
    registerHitMesh(rig, cloak);

    rig.headPivot.position.set(0, 1.85, 0);
    bodyPivot.add(rig.headPivot);
    const cowl = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.42, 8), robeMat.clone());
    cowl.position.y = 0.2;
    const faceOrb = new THREE.Mesh(new THREE.OctahedronGeometry(0.12, 0), arcaneMat.clone());
    faceOrb.position.set(0, 0.1, 0.08);
    rig.headPivot.add(cowl, faceOrb);
    rig.coreMesh = faceOrb;
    registerHitMesh(rig, cowl);

    const orbitGroup = new THREE.Group();
    orbitGroup.position.y = 1.35;
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2;
      const shard = new THREE.Mesh(new THREE.OctahedronGeometry(0.11, 0), arcaneMat.clone());
      shard.position.set(Math.cos(a) * 0.68, Math.sin(i) * 0.12, Math.sin(a) * 0.68);
      orbitGroup.add(shard);
      registerHitMesh(rig, shard);
    }
    bodyPivot.add(orbitGroup);
    rig.orbitShards = orbitGroup;
    return rig;
  }

  // BOSS: Malakor, the Eclipse Colossus (scale ~ 2.3x human)
  root.add(makeContactShadow(textures, 2.2));
  const obsidianMat = new THREE.MeshStandardMaterial({
    color: 0x1e1b24,
    roughness: 0.35,
    metalness: 0.65,
    roughnessMap: textures.metalRoughness,
  });
  const gildMat = new THREE.MeshStandardMaterial({
    color: 0xd4a348,
    roughness: 0.24,
    metalness: 0.92,
  });
  const eclipseCoreMat = new THREE.MeshStandardMaterial({
    color: 0xfb7185,
    emissive: 0xe11d48,
    emissiveIntensity: 2.6,
    roughness: 0.15,
  });

  // Chest + Waist + Spiked Core
  const pelvis = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.5, 0.65, 10), obsidianMat.clone());
  pelvis.position.y = 1.85;
  const chest = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 0.62, 1.3, 10), obsidianMat.clone());
  chest.position.y = 2.8;
  const chestTrim = new THREE.Mesh(new THREE.TorusGeometry(0.68, 0.08, 8, 16), gildMat.clone());
  chestTrim.position.set(0, 2.85, 0.38);
  const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.36, 1), eclipseCoreMat.clone());
  core.position.set(0, 2.85, 0.56);
  bodyPivot.add(pelvis, chest, chestTrim, core);
  rig.coreMesh = core;
  registerHitMesh(rig, pelvis);
  registerHitMesh(rig, chest);
  registerHitMesh(rig, chestTrim);
  registerHitMesh(rig, core);

  // Dorsal Eclipse Halo
  const haloPivot = new THREE.Group();
  haloPivot.position.set(0, 3.3, -0.35);
  const haloRing = new THREE.Mesh(new THREE.TorusGeometry(1.35, 0.07, 10, 32), gildMat.clone());
  haloPivot.add(haloRing);
  for (let i = 0; i < 6; i++) {
    const ang = (i / 6) * Math.PI * 2;
    const spike = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.48, 6), eclipseCoreMat.clone());
    spike.position.set(Math.cos(ang) * 1.55, Math.sin(ang) * 1.55, 0);
    spike.rotation.z = ang - Math.PI / 2;
    haloPivot.add(spike);
  }
  bodyPivot.add(haloPivot);
  rig.haloPivot = haloPivot;

  // Boss Head with Horns & Animated Jaw
  rig.headPivot.position.set(0, 3.65, 0.12);
  bodyPivot.add(rig.headPivot);
  const bossHelm = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.58, 0.62), obsidianMat.clone());
  bossHelm.position.y = 0.28;
  const hornL = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.85, 8), gildMat.clone());
  hornL.position.set(-0.36, 0.66, 0);
  hornL.rotation.z = 0.45;
  const hornR = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.85, 8), gildMat.clone());
  hornR.position.set(0.36, 0.66, 0);
  hornR.rotation.z = -0.45;
  const eyeL = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.06, 0.08), eclipseCoreMat.clone());
  eyeL.position.set(-0.14, 0.34, 0.3);
  const eyeR = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.06, 0.08), eclipseCoreMat.clone());
  eyeR.position.set(0.14, 0.34, 0.3);
  rig.headPivot.add(bossHelm, hornL, hornR, eyeL, eyeR);
  rig.eyeLeft = eyeL;
  rig.eyeRight = eyeR;
  registerHitMesh(rig, bossHelm);
  registerHitMesh(rig, hornL);
  registerHitMesh(rig, hornR);

  const jawPivot = new THREE.Group();
  jawPivot.position.set(0, 0.08, 0.14);
  const bossJaw = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.18, 0.44), gildMat.clone());
  jawPivot.add(bossJaw);
  rig.headPivot.add(jawPivot);
  rig.jawPivot = jawPivot;
  registerHitMesh(rig, bossJaw);

  // Twin Boss Arms + Twin Colossal Blades
  rig.leftArmPivot.position.set(-1.18, 3.2, 0);
  rig.rightArmPivot.position.set(1.18, 3.2, 0);
  bodyPivot.add(rig.leftArmPivot, rig.rightArmPivot);

  [rig.leftArmPivot, rig.rightArmPivot].forEach((armP, idx) => {
    const shoulder = new THREE.Mesh(new THREE.SphereGeometry(0.38, 12, 10), gildMat.clone());
    const upper = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.2, 1.35, 8), obsidianMat.clone());
    upper.position.y = -0.68;
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.16, 2.3, 0.36), eclipseCoreMat.clone());
    blade.position.set(0, -1.35, 0.95);
    blade.rotation.x = Math.PI / 2 - 0.15;
    armP.add(shoulder, upper, blade);
    registerHitMesh(rig, shoulder);
    registerHitMesh(rig, upper);
    registerHitMesh(rig, blade);
    if (idx === 1) rig.swordBlade = blade;
  });

  // Boss Legs
  rig.leftLegPivot.position.set(-0.44, 1.65, 0);
  rig.rightLegPivot.position.set(0.44, 1.65, 0);
  bodyPivot.add(rig.leftLegPivot, rig.rightLegPivot);
  [rig.leftLegPivot, rig.rightLegPivot].forEach((legP) => {
    const thigh = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.22, 1.65, 8), obsidianMat.clone());
    thigh.position.y = -0.82;
    const greave = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.45, 0.56), gildMat.clone());
    greave.position.set(0, -1.45, 0.08);
    legP.add(thigh, greave);
    registerHitMesh(rig, thigh);
    registerHitMesh(rig, greave);
  });

  return rig;
}

// Composite Tree (Trunk + 3 tiered canopies)
export function createPineTreeGroup(textures: ProceduralTextureSet, scale = 1): THREE.Group {
  const g = new THREE.Group();
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x4b3626, map: textures.woodColor, roughness: 0.92 });
  const leafMat = new THREE.MeshStandardMaterial({ color: 0x264b2e, roughness: 0.85, metalness: 0.03 });

  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.34, 2.6, 7), trunkMat);
  trunk.position.y = 1.3;
  trunk.castShadow = true;
  trunk.receiveShadow = true;
  g.add(trunk);

  const tiers = [
    { r: 1.75, h: 2.6, y: 2.9 },
    { r: 1.35, h: 2.3, y: 4.3 },
    { r: 0.9, h: 1.9, y: 5.5 },
  ];
  tiers.forEach((t) => {
    const cone = new THREE.Mesh(new THREE.ConeGeometry(t.r, t.h, 8), leafMat);
    cone.position.y = t.y;
    cone.castShadow = true;
    cone.receiveShadow = true;
    g.add(cone);
  });

  g.scale.setScalar(scale);
  return g;
}

// Composite Stone Archway (4 parts: 2 pillars + lintel + capstone)
export function createRuinArch(textures: ProceduralTextureSet, width = 5.4, height = 5.2): THREE.Group {
  const g = new THREE.Group();
  const stoneMat = new THREE.MeshStandardMaterial({
    color: 0x7c766d,
    map: textures.stoneColor,
    bumpMap: textures.stoneBump,
    bumpScale: 0.14,
    roughness: 0.86,
    metalness: 0.06,
  });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0xb88940, roughness: 0.38, metalness: 0.78 });

  const pGeo = new THREE.BoxGeometry(0.95, height, 0.95);
  const pL = new THREE.Mesh(pGeo, stoneMat);
  pL.position.set(-width / 2, height / 2, 0);
  const pR = new THREE.Mesh(pGeo, stoneMat);
  pR.position.set(width / 2, height / 2, 0);

  const lintel = new THREE.Mesh(new THREE.BoxGeometry(width + 1.6, 0.85, 1.15), stoneMat);
  lintel.position.set(0, height + 0.35, 0);

  const runeSeal = new THREE.Mesh(new THREE.OctahedronGeometry(0.28, 0), trimMat);
  runeSeal.position.set(0, height + 0.35, 0.58);

  [pL, pR, lintel, runeSeal].forEach((m) => {
    m.castShadow = true;
    m.receiveShadow = true;
    g.add(m);
  });
  return g;
}

// Composite Campfire Brazier (stone ring, bronze bowl, logs, flame cone + point light)
export function createBrazier(textures: ProceduralTextureSet, initiallyLit: boolean): {
  group: THREE.Group;
  flameMesh: THREE.Mesh;
  light: THREE.PointLight;
} {
  const group = new THREE.Group();
  const stoneMat = new THREE.MeshStandardMaterial({ color: 0x5c5852, map: textures.stoneColor, roughness: 0.9 });
  const bronzeMat = new THREE.MeshStandardMaterial({ color: 0xb5833d, roughness: 0.35, metalness: 0.85 });

  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.95, 0.45, 8), stoneMat);
  base.position.y = 0.22;
  const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.82, 0.42, 0.45, 10), bronzeMat);
  bowl.position.y = 0.62;
  const ember = new THREE.Mesh(
    new THREE.SphereGeometry(0.45, 8, 6),
    new THREE.MeshStandardMaterial({ color: 0x3b170e, emissive: 0xff5500, emissiveIntensity: initiallyLit ? 1.8 : 0.1 }),
  );
  ember.scale.y = 0.4;
  ember.position.y = 0.78;

  const flameMat = new THREE.MeshBasicMaterial({
    color: 0xff9e2c,
    transparent: true,
    opacity: 0.85,
  });
  const flameMesh = new THREE.Mesh(new THREE.ConeGeometry(0.42, 1.15, 7), flameMat);
  flameMesh.position.y = 1.35;
  flameMesh.visible = initiallyLit;

  const light = new THREE.PointLight(0xff7b29, initiallyLit ? 7.5 : 0, 18, 1.6);
  light.position.y = 1.6;

  [base, bowl, ember].forEach((m) => {
    m.castShadow = true;
    m.receiveShadow = true;
    group.add(m);
  });
  group.add(flameMesh, light);

  return { group, flameMesh, light };
}

// Destructible Wooden Crate (3-part framed crate)
export function createCrateMesh(textures: ProceduralTextureSet): THREE.Group {
  const g = new THREE.Group();
  const woodMat = new THREE.MeshStandardMaterial({ color: 0x8b5e3c, map: textures.woodColor, roughness: 0.88 });
  const ironMat = new THREE.MeshStandardMaterial({ color: 0x4b5563, roughness: 0.4, metalness: 0.82 });

  const core = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.92, 0.92), woodMat);
  core.position.y = 0.46;
  const bandH = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.12, 0.96), ironMat);
  bandH.position.y = 0.46;
  const bandV = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.96, 0.96), ironMat);
  bandV.position.y = 0.46;

  [core, bandH, bandV].forEach((m) => {
    m.castShadow = true;
    m.receiveShadow = true;
    g.add(m);
  });
  return g;
}

// Collectible Eclipse Shard Pedestal / Floating Crystal
export function createShardPickup(): THREE.Group {
  const g = new THREE.Group();
  const base = new THREE.Mesh(
    new THREE.CylinderGeometry(0.35, 0.48, 0.3, 8),
    new THREE.MeshStandardMaterial({ color: 0x4b4945, roughness: 0.8 }),
  );
  base.position.y = 0.15;
  const crystal = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.32, 0),
    new THREE.MeshStandardMaterial({
      color: 0x67e8f9,
      emissive: 0x06b6d4,
      emissiveIntensity: 2.2,
      roughness: 0.15,
      metalness: 0.3,
    }),
  );
  crystal.position.y = 0.95;
  crystal.scale.set(0.75, 1.4, 0.75);
  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(0.45, 0.03, 6, 20),
    new THREE.MeshStandardMaterial({ color: 0xfde047, emissive: 0xf59e0b, emissiveIntensity: 1.2, metalness: 0.85, roughness: 0.2 }),
  );
  ring.position.y = 0.95;
  ring.rotation.x = Math.PI / 3;
  g.add(base, crystal, ring);
  return g;
}

// Secret Treasure Relic Chest (4-part chest)
export function createSecretChest(textures: ProceduralTextureSet): THREE.Group {
  const g = new THREE.Group();
  const woodMat = new THREE.MeshStandardMaterial({ color: 0x5b341e, map: textures.woodColor, roughness: 0.85 });
  const goldMat = new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.25, metalness: 0.9 });
  const gemMat = new THREE.MeshStandardMaterial({ color: 0x34d399, emissive: 0x10b981, emissiveIntensity: 2.0 });

  const box = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.56, 0.75), woodMat);
  box.position.y = 0.28;
  const lid = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.38, 1.15, 10, 1, false, 0, Math.PI), woodMat);
  lid.rotation.z = Math.PI / 2;
  lid.position.y = 0.56;
  const trim = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.1, 0.78), goldMat);
  trim.position.y = 0.55;
  const lockGem = new THREE.Mesh(new THREE.OctahedronGeometry(0.11, 0), gemMat);
  lockGem.position.set(0, 0.54, 0.41);

  [box, lid, trim, lockGem].forEach((m) => {
    m.castShadow = true;
    m.receiveShadow = true;
    g.add(m);
  });
  return g;
}

// Composite Ancient Stone Column (3 parts: plinth, fluted shaft, broken/intact capital)
export function createStoneColumn(textures: ProceduralTextureSet, height = 4.0): THREE.Group {
  const g = new THREE.Group();
  const stoneMat = new THREE.MeshStandardMaterial({
    color: 0x7b756c,
    map: textures.stoneColor,
    bumpMap: textures.stoneBump,
    bumpScale: 0.14,
    roughness: 0.88,
    metalness: 0.05,
  });

  const plinth = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.45, 1.18), stoneMat);
  plinth.position.y = 0.22;
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.48, height - 0.8, 10), stoneMat);
  shaft.position.y = 0.45 + (height - 0.8) / 2;
  const capital = new THREE.Mesh(new THREE.BoxGeometry(1.08, 0.38, 1.08), stoneMat);
  capital.position.y = height - 0.19;

  [plinth, shaft, capital].forEach((m) => {
    m.castShadow = true;
    m.receiveShadow = true;
    g.add(m);
  });
  return g;
}

// Soaring Wildlife Hawk (3-part composite)
export function createHawkMesh(): { group: THREE.Group; wingL: THREE.Mesh; wingR: THREE.Mesh } {
  const group = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color: 0x3e2d21, roughness: 0.85 });
  const body = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.65, 6), mat);
  body.rotation.x = Math.PI / 2;
  const wingGeo = new THREE.BoxGeometry(0.75, 0.03, 0.26);
  const wingL = new THREE.Mesh(wingGeo, mat);
  wingL.position.set(-0.38, 0, 0);
  const wingR = new THREE.Mesh(wingGeo, mat);
  wingR.position.set(0.38, 0, 0);
  group.add(body, wingL, wingR);
  return { group, wingL, wingR };
}

export function applyTeamTintToRig(rig: CharacterRig, team: TeamId): void {
  const isSolar = team === 'solar';
  const cloakHex = isSolar ? 0xb45309 : 0x881337;
  const glowHex = isSolar ? 0x38bdf8 : 0xf43f5e;
  if (rig.capePivot && rig.capePivot.children[0] instanceof THREE.Mesh) {
    const mat = rig.capePivot.children[0].material as THREE.MeshStandardMaterial;
    mat.color.setHex(cloakHex);
  }
  if (rig.swordGlowMat) {
    rig.swordGlowMat.emissive.setHex(glowHex);
  }
  if (rig.eyeLeft && rig.eyeLeft.material instanceof THREE.MeshStandardMaterial) {
    rig.eyeLeft.material.emissive.setHex(glowHex);
  }
  if (rig.eyeRight && rig.eyeRight.material instanceof THREE.MeshStandardMaterial) {
    rig.eyeRight.material.emissive.setHex(glowHex);
  }
}

export interface HoverSkiffVisual {
  group: THREE.Group;
  chassisPivot: THREE.Group;
  canopyPivot: THREE.Group;
  vaneLeft: THREE.Mesh;
  vaneRight: THREE.Mesh;
  airBrakeL: THREE.Mesh;
  airBrakeR: THREE.Mesh;
  turbineRotors: THREE.Group[];
  coreMat: THREE.MeshStandardMaterial;
  thrusterMat: THREE.MeshStandardMaterial;
  brakeLightMat: THREE.MeshStandardMaterial;
  headlightMat: THREE.MeshStandardMaterial;
  headlightSpot: THREE.SpotLight;
}

export function createHoverSkiffMesh(textures: ProceduralTextureSet): HoverSkiffVisual {
  const group = new THREE.Group();
  group.add(makeContactShadow(textures, 1.45));

  const chassisPivot = new THREE.Group();
  group.add(chassisPivot);

  const hullMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    roughness: 0.28,
    metalness: 0.86,
    roughnessMap: textures.metalRoughness,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: 0xd97706,
    roughness: 0.26,
    metalness: 0.88,
  });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    roughness: 0.12,
    metalness: 0.35,
    transparent: true,
    opacity: 0.52,
  });
  const coreMat = new THREE.MeshStandardMaterial({
    color: 0xe0f2fe,
    emissive: 0x38bdf8,
    emissiveIntensity: 1.8,
    roughness: 0.2,
  });
  const thrusterMat = new THREE.MeshStandardMaterial({
    color: 0xbae6fd,
    emissive: 0x06b6d4,
    emissiveIntensity: 2.4,
  });
  const brakeLightMat = new THREE.MeshStandardMaterial({
    color: 0xfca5a5,
    emissive: 0xef4444,
    emissiveIntensity: 0.45,
  });
  const headlightMat = new THREE.MeshStandardMaterial({
    color: 0xfef9c3,
    emissive: 0xfde047,
    emissiveIntensity: 0.7,
  });

  // Main sleek prow hull
  const hull = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.34, 2.7), hullMat);
  hull.position.y = 0.52;
  const prow = new THREE.Mesh(new THREE.ConeGeometry(0.62, 1.15, 4), trimMat);
  prow.rotation.x = Math.PI / 2;
  prow.rotation.z = Math.PI / 4;
  prow.position.set(0, 0.54, 1.78);

  // Articulated Cockpit Canopy Hatch (hinged at front of cockpit)
  const canopyPivot = new THREE.Group();
  canopyPivot.position.set(0, 0.7, 0.65);
  const canopyFrame = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.26, 1.12), glassMat);
  canopyFrame.position.set(0, 0.12, -0.56);
  const canopyTrim = new THREE.Mesh(new THREE.BoxGeometry(0.88, 0.06, 1.16), trimMat);
  canopyTrim.position.set(0, 0.02, -0.56);
  canopyPivot.add(canopyFrame, canopyTrim);
  chassisPivot.add(canopyPivot);

  // Side stabilizing & steering vanes
  const wingGeo = new THREE.BoxGeometry(0.76, 0.08, 1.45);
  const vaneLeft = new THREE.Mesh(wingGeo, hullMat);
  vaneLeft.position.set(-0.78, 0.48, -0.15);
  vaneLeft.rotation.z = 0.14;
  const vaneRight = new THREE.Mesh(wingGeo, hullMat);
  vaneRight.position.set(0.78, 0.48, -0.15);
  vaneRight.rotation.z = -0.14;

  // Air-brake Flaps + Brake Tail Lights
  const brakeGeo = new THREE.BoxGeometry(0.38, 0.06, 0.42);
  const airBrakeL = new THREE.Mesh(brakeGeo, trimMat);
  airBrakeL.position.set(-0.42, 0.68, -1.1);
  const airBrakeR = new THREE.Mesh(brakeGeo, trimMat);
  airBrakeR.position.set(0.42, 0.68, -1.1);

  const tailL = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.1, 0.08), brakeLightMat);
  tailL.position.set(-0.36, 0.56, -1.36);
  const tailR = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.1, 0.08), brakeLightMat);
  tailR.position.set(0.36, 0.56, -1.36);

  // 4 Rotating Hover/Wheel Turbine Rotors
  const turbineRotors: THREE.Group[] = [];
  const rotorCoords: [number, number][] = [
    [-0.78, 0.85],
    [0.78, 0.85],
    [-0.78, -0.95],
    [0.78, -0.95],
  ];
  for (const [rx, rz] of rotorCoords) {
    const pod = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.14, 12), trimMat);
    pod.position.set(rx, 0.38, rz);
    const rotorGroup = new THREE.Group();
    rotorGroup.position.set(rx, 0.39, rz);
    for (let b = 0; b < 3; b++) {
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.03, 0.08), coreMat);
      blade.rotation.y = (b / 3) * Math.PI;
      rotorGroup.add(blade);
    }
    chassisPivot.add(pod, rotorGroup);
    turbineRotors.push(rotorGroup);
  }

  // Headlights + Dynamic SpotLight
  const hlL = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 8), headlightMat);
  hlL.position.set(-0.34, 0.56, 1.38);
  const hlR = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 8), headlightMat);
  hlR.position.set(0.34, 0.56, 1.38);

  const headlightSpot = new THREE.SpotLight(0xfef3c7, 0, 26, Math.PI / 4.5, 0.5, 1.2);
  headlightSpot.position.set(0, 0.65, 1.5);
  const hlTarget = new THREE.Object3D();
  hlTarget.position.set(0, 0.2, 12);
  chassisPivot.add(hlTarget);
  headlightSpot.target = hlTarget;
  chassisPivot.add(headlightSpot);

  // Glowing Aether Core + Rear Thruster Rings
  const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.24, 0), coreMat);
  core.position.set(0, 0.8, 0.55);

  const thrusterL = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 0.4, 10), thrusterMat);
  thrusterL.rotation.x = Math.PI / 2;
  thrusterL.position.set(-0.34, 0.5, -1.38);
  const thrusterR = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 0.4, 10), thrusterMat);
  thrusterR.rotation.x = Math.PI / 2;
  thrusterR.position.set(0.34, 0.5, -1.38);

  [hull, prow, vaneLeft, vaneRight, airBrakeL, airBrakeR, tailL, tailR, hlL, hlR, core, thrusterL, thrusterR].forEach((m) => {
    m.castShadow = true;
    m.receiveShadow = true;
    chassisPivot.add(m);
  });

  return {
    group,
    chassisPivot,
    canopyPivot,
    vaneLeft,
    vaneRight,
    airBrakeL,
    airBrakeR,
    turbineRotors,
    coreMat,
    thrusterMat,
    brakeLightMat,
    headlightMat,
    headlightSpot,
  };
}

export interface CaptureBeaconVisual {
  group: THREE.Group;
  crystal: THREE.Mesh;
  crystalMat: THREE.MeshStandardMaterial;
  ringMat: THREE.MeshStandardMaterial;
  beamMat: THREE.MeshBasicMaterial;
}

export function createCaptureBeaconMesh(textures: ProceduralTextureSet): CaptureBeaconVisual {
  const group = new THREE.Group();
  const stoneMat = new THREE.MeshStandardMaterial({
    color: 0x57534e,
    map: textures.stoneColor,
    bumpMap: textures.stoneBump,
    bumpScale: 0.12,
    roughness: 0.85,
  });

  const dais = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 1.8, 0.4, 12), stoneMat);
  dais.position.y = 0.2;
  dais.castShadow = true;
  dais.receiveShadow = true;

  const crystalMat = new THREE.MeshStandardMaterial({
    color: 0xe7e5e4,
    emissive: 0x94a3b8,
    emissiveIntensity: 1.5,
    roughness: 0.18,
    metalness: 0.4,
  });
  const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.55, 0), crystalMat);
  crystal.position.y = 1.9;
  crystal.castShadow = true;

  const ringMat = new THREE.MeshStandardMaterial({
    color: 0x94a3b8,
    emissive: 0x94a3b8,
    emissiveIntensity: 1.1,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.65,
  });
  const ring = new THREE.Mesh(new THREE.RingGeometry(6.3, 6.75, 48), ringMat);
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.12;

  const beamMat = new THREE.MeshBasicMaterial({
    color: 0x94a3b8,
    transparent: true,
    opacity: 0.14,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.72, 22, 12, 1, true), beamMat);
  beam.position.y = 11.2;

  group.add(dais, crystal, ring, beam);
  return { group, crystal, crystalMat, ringMat, beamMat };
}

