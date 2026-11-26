import * as THREE from 'three';
import type { MapDefinition } from '../types/game';
import type { ProceduralTextureSet } from './textures';
import { createWavingBanner, type StaticCollider, type WaterUniforms, type WindUniforms } from './terrain';
import { createHawkMesh, createRuinArch, createStoneColumn } from './models';

export interface MapDestructibleDef {
  id: string;
  mesh: THREE.Group;
  pos: THREE.Vector3;
  hp: number;
  broken: boolean;
}

export interface MovingElevator {
  x: number;
  z: number;
  halfW: number;
  halfD: number;
  currentY: number;
}

export interface BuiltMapScene {
  root: THREE.Group;
  waterUniforms: WaterUniforms | null;
  colliders: StaticCollider[];
  destructibles: MapDestructibleDef[];
  sampleElevatorHeight: (x: number, z: number, currentPlayerY: number) => number | null;
  update: (dt: number, elapsed: number, playerPos: THREE.Vector3, windStrength?: number) => void;
  dispose: () => void;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function dist2D(x1: number, z1: number, x2: number, z2: number): number {
  return Math.hypot(x1 - x2, z1 - z2);
}

function makeRng(seedInit: number): () => number {
  let seed = seedInit || 1337;
  return () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
}

/**
 * Deterministic heightmap shared by rendering, player physics, vehicles, and camera collision
 * for every one of the 24 multiplayer maps.
 */
export function sampleMapHeight(map: MapDefinition, x: number, z: number): number {
  const r = Math.hypot(x, z);
  const rad = map.playableRadius;
  let h = 0.2;

  switch (map.archetype) {
    case 'open_world': {
      h =
        Math.sin(x * 0.045) * Math.cos(z * 0.045) * 1.4 +
        Math.sin(x * 0.1 + 1.1) * Math.sin(z * 0.09 - 0.6) * 0.45;
      const wCenter = 1 - smoothstep(10, 22, dist2D(x, z, 0, 6));
      h = h * (1 - wCenter) + 0.35 * wCenter;
      const wLake = 1 - smoothstep(12, 26, dist2D(x, z, -30, 14));
      h = h * (1 - wLake) + -2.4 * wLake;
      const wNorth = 1 - smoothstep(14, 26, dist2D(x, z, 0, -56));
      h = h * (1 - wNorth) + 2.2 * wNorth;
      break;
    }
    case 'small_arena': {
      h = 0.25;
      if (r < 9) h += (1 - smoothstep(6, 9, r)) * 0.55;
      break;
    }
    case 'stadium_arena': {
      h = 0.15;
      if (r < 7.5) h += (1 - smoothstep(5.5, 7.5, r)) * 0.45;
      break;
    }
    case 'tactical_bridge': {
      // East-West river channel around z=0, flat bridges at x=0, -24, +24
      const riverDip = 1 - smoothstep(5, 13, Math.abs(z));
      const onCenterBridge = 1 - smoothstep(3.2, 5.2, Math.abs(x));
      const onWestFord = 1 - smoothstep(2.8, 5.0, Math.abs(x + 24));
      const onEastFord = 1 - smoothstep(2.8, 5.0, Math.abs(x - 24));
      const bridgeMask = Math.max(onCenterBridge, onWestFord * 0.85, onEastFord * 0.85);
      h = 0.6 - riverDip * 2.75 * (1 - bridgeMask) + onCenterBridge * riverDip * 0.7;
      break;
    }
    case 'desert_dunes': {
      h =
        Math.sin(x * 0.065 + Math.cos(z * 0.04) * 1.3) * 2.1 +
        Math.cos(z * 0.055 - x * 0.02) * 1.4;
      const wOasis = 1 - smoothstep(8, 20, r);
      h = h * (1 - wOasis) + -2.2 * wOasis;
      const wSpawns = Math.max(
        1 - smoothstep(8, 16, dist2D(x, z, map.teamSpawns.solar.x, map.teamSpawns.solar.z)),
        1 - smoothstep(8, 16, dist2D(x, z, map.teamSpawns.eclipse.x, map.teamSpawns.eclipse.z)),
      );
      h = h * (1 - wSpawns) + 0.5 * wSpawns;
      break;
    }
    case 'snowy_mountain': {
      // Elevated central alpine spine + flanking valleys
      h =
        Math.cos(x * 0.05) * 1.8 +
        Math.sin(z * 0.055) * 1.6 +
        (1 - smoothstep(6, 22, r)) * 2.6;
      const wTarn = 1 - smoothstep(8, 17, dist2D(x, z, -30, 12));
      h = h * (1 - wTarn) + 0.2 * wTarn;
      break;
    }
    case 'tropical_island': {
      // 3 island hubs connected by shallow sandbars
      const dC = 1 - smoothstep(10, 21, dist2D(x, z, 0, 0));
      const dW = 1 - smoothstep(11, 22, dist2D(x, z, -34, 16));
      const dE = 1 - smoothstep(11, 22, dist2D(x, z, 34, -16));
      const dBar1 = 1 - smoothstep(3.5, 9, Math.abs(z + x * 0.45));
      const island = Math.max(dC, dW, dE, dBar1 * 0.55);
      h = -1.65 + island * 2.55;
      break;
    }
    case 'dense_forest': {
      h =
        Math.sin(x * 0.055) * Math.cos(z * 0.06) * 1.2 +
        Math.cos((x - z) * 0.04) * 0.7;
      const wClearing = 1 - smoothstep(9, 17, r);
      h = h * (1 - wClearing) + 0.4 * wClearing;
      break;
    }
    case 'jungle_canopy': {
      h = Math.sin(x * 0.06) * Math.sin(z * 0.06) * 0.9;
      // Stepped ziggurat center
      if (Math.abs(x) < 11 && Math.abs(z) < 11) {
        const tier = Math.max(Math.abs(x), Math.abs(z));
        if (tier < 4.5) h = 2.1;
        else if (tier < 7.8) h = 1.25;
        else h = 0.55;
      }
      break;
    }
    case 'beach_cove': {
      // Sea north (z < -10), sandy beach slope up to cliffs at z > 20
      const slope = smoothstep(-26, 26, z);
      h = -1.7 + slope * 3.1 + Math.sin(x * 0.07) * 0.35;
      const wPoint = 1 - smoothstep(8, 16, dist2D(x, z, -24, 26));
      h += wPoint * 1.4;
      break;
    }
    case 'coastal_city': {
      const seaSlope = smoothstep(-16, 4, z);
      h = -2.2 + seaSlope * 2.75;
      if (z > 32) {
        h += smoothstep(32, 46, z) * 1.6;
      }
      break;
    }
    case 'harbor_dock': {
      // Concrete quay at z > -10, open harbor basin z < -10 with pier at |x| < 7
      if (z < -10 && Math.abs(x) > 7.5) {
        h = -2.4;
      } else {
        h = 0.35;
      }
      break;
    }
    case 'countryside_pasture': {
      h =
        Math.sin(x * 0.04) * Math.cos(z * 0.04) * 1.65 +
        (1 - smoothstep(8, 22, r)) * 2.1;
      break;
    }
    case 'canyon_gorge': {
      // Gorge floor around |x| < 18, elevated mesa shelves at |x| > 22
      const mesa = smoothstep(16, 25, Math.abs(x));
      const centerArch = 1 - smoothstep(4, 12, Math.abs(z));
      h = -0.3 + mesa * 3.4 * (1 - centerArch * 0.25) + Math.sin(z * 0.08) * 0.4;
      const spawnFlat = Math.max(
        1 - smoothstep(10, 18, dist2D(x, z, 0, 54)),
        1 - smoothstep(10, 18, dist2D(x, z, 0, -54)),
      );
      h = h * (1 - spawnFlat) + 0.4 * spawnFlat;
      break;
    }
    case 'village_hamlet': {
      h = Math.sin(x * 0.04) * Math.cos(z * 0.04) * 0.45 + 0.25;
      // Stream cut on west side
      const stream = 1 - smoothstep(3.5, 7, dist2D(x, z, -24, -8) * 0.45 + Math.abs(x + 28) * 0.6);
      h -= stream * 1.5;
      break;
    }
    default: {
      // Urban, downtown, industrial, military, airport, underground, night city, abandoned town, scifi orbital
      h = 0.25;
      break;
    }
  }

  // Natural perimeter rim wall outside playableRadius
  if (r > rad - 2) {
    const rimT = smoothstep(rad - 2, rad + 18, r);
    if (
      map.archetype === 'small_arena' ||
      map.archetype === 'stadium_arena' ||
      map.archetype === 'underground_vault' ||
      map.archetype === 'scifi_orbital'
    ) {
      h += rimT * 8.5;
    } else if (!map.hasWater || map.archetype === 'open_world' || map.archetype === 'canyon_gorge' || map.archetype === 'snowy_mountain') {
      const crag = Math.sin(x * 0.16) * Math.cos(z * 0.16) * 1.6;
      h += rimT * rimT * 16 + rimT * crag;
    }
  }

  return h;
}

function makeCrateProp(textures: ProceduralTextureSet, accentHex: number): THREE.Group {
  const g = new THREE.Group();
  const box = new THREE.Mesh(
    new THREE.BoxGeometry(1.1, 1.0, 1.1),
    new THREE.MeshStandardMaterial({
      color: 0x7c5c3e,
      map: textures.woodColor,
      roughness: 0.85,
      metalness: 0.1,
    }),
  );
  box.position.y = 0.5;
  box.castShadow = true;
  box.receiveShadow = true;
  const band = new THREE.Mesh(
    new THREE.BoxGeometry(1.14, 0.16, 1.14),
    new THREE.MeshStandardMaterial({
      color: accentHex,
      roughness: 0.35,
      metalness: 0.75,
    }),
  );
  band.position.y = 0.52;
  g.add(box, band);
  return g;
}

export function buildMultiplayerMapScene(
  map: MapDefinition,
  textures: ProceduralTextureSet,
  isSoftwareGl: boolean,
): BuiltMapScene {
  const root = new THREE.Group();
  const colliders: StaticCollider[] = [];
  const destructibles: MapDestructibleDef[] = [];
  const elevators: MovingElevator[] = [];
  const windUniformSets: WindUniforms[] = [];
  const animatedTasks: ((dt: number, elapsed: number, playerPos: THREE.Vector3) => void)[] = [];
  const createdGeos: THREE.BufferGeometry[] = [];
  const createdMats: THREE.Material[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    createdGeos.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    createdMats.push(m);
    return m;
  };

  const rand = makeRng(
    map.id.split('').reduce((acc, ch, i) => acc + ch.charCodeAt(0) * (i + 7), 101),
  );

  // 1. Procedural Vertex-Colored Terrain Mesh
  const worldSpan = (map.playableRadius + 28) * 2;
  const segs = isSoftwareGl ? 84 : 120;
  const terrainGeo = trackGeo(new THREE.PlaneGeometry(worldSpan, worldSpan, segs, segs));
  terrainGeo.rotateX(-Math.PI / 2);

  const posAttr = terrainGeo.attributes.position;
  const colors = new Float32Array(posAttr.count * 3);
  const cTmp = new THREE.Color();
  const cPrim = new THREE.Color(map.groundPrimary);
  const cSec = new THREE.Color(map.groundSecondary);
  const cRoad = new THREE.Color(map.roadColor);

  for (let i = 0; i < posAttr.count; i++) {
    const vx = posAttr.getX(i);
    const vz = posAttr.getZ(i);
    const vy = sampleMapHeight(map, vx, vz);
    posAttr.setY(i, vy);

    cTmp.copy(cPrim);
    const n = (Math.sin(vx * 0.16) * Math.cos(vz * 0.15) + 1) * 0.5;
    cTmp.lerp(cSec, n * 0.6);

    // Paint main avenues / runways / bridge roads
    const isRoadCross = Math.abs(vx) < 4.5 || Math.abs(vz) < 4.5;
    if (
      (map.archetype === 'urban_city' ||
        map.archetype === 'modern_downtown' ||
        map.archetype === 'night_city' ||
        map.archetype === 'coastal_city') &&
      (Math.abs(vx) < 5.5 || Math.abs(vz) < 5.5 || Math.abs(Math.abs(vx) - 28) < 3.5)
    ) {
      cTmp.copy(cRoad);
    } else if (map.archetype === 'airport_runway' && Math.abs(vz) < 9.5) {
      cTmp.copy(cRoad);
    } else if (
      (map.archetype === 'tactical_bridge' || map.archetype === 'open_world' || map.archetype === 'village_hamlet') &&
      isRoadCross
    ) {
      cTmp.lerp(cRoad, 0.78);
    }

    if (map.hasWater && vy < map.waterLevel + 0.45) {
      cTmp.lerp(new THREE.Color(0xc2a97a), 0.7);
    }
    if (vy > 3.2) {
      cTmp.lerp(cSec, 0.55);
    }

    colors[i * 3] = cTmp.r;
    colors[i * 3 + 1] = cTmp.g;
    colors[i * 3 + 2] = cTmp.b;
  }
  terrainGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  terrainGeo.computeVertexNormals();

  const isUrban =
    map.archetype === 'urban_city' ||
    map.archetype === 'modern_downtown' ||
    map.archetype === 'night_city' ||
    map.archetype === 'airport_runway' ||
    map.archetype === 'underground_vault' ||
    map.archetype === 'scifi_orbital';

  const terrainMat = trackMat(
    new THREE.MeshStandardMaterial({
      vertexColors: true,
      map: isUrban ? textures.stoneColor : textures.terrainColor,
      bumpMap: isUrban ? textures.stoneBump : textures.terrainBump,
      bumpScale: isUrban ? 0.08 : 0.2,
      roughness: map.weatherPreset === 'rain' || map.weatherPreset === 'storm' ? 0.35 : 0.86,
      metalness: map.archetype === 'scifi_orbital' ? 0.25 : 0.06,
    }),
  );
  const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
  terrainMesh.receiveShadow = true;
  root.add(terrainMesh);

  // 2. Water Plane if map has water
  let waterUniforms: WaterUniforms | null = null;
  if (map.hasWater) {
    waterUniforms = {
      uTime: { value: 0 },
      uSunDir: { value: new THREE.Vector3(0.4, 0.7, 0.3) },
      uSkyColor: { value: new THREE.Color(map.skyHorizon) },
    };
    const wGeo = trackGeo(new THREE.PlaneGeometry(worldSpan, worldSpan, 36, 36));
    wGeo.rotateX(-Math.PI / 2);
    const wMat = trackMat(
      new THREE.MeshPhysicalMaterial({
        color: map.waterColor,
        roughness: 0.14,
        metalness: 0.15,
        clearcoat: 0.9,
        clearcoatRoughness: 0.12,
        bumpMap: textures.waterBump,
        bumpScale: 0.08,
        transparent: true,
        opacity: 0.84,
      }),
    );
    const waterMesh = new THREE.Mesh(wGeo, wMat);
    waterMesh.position.y = map.waterLevel;
    waterMesh.receiveShadow = true;
    root.add(waterMesh);
    animatedTasks.push((_dt, elapsed) => {
      waterMesh.position.y = map.waterLevel + Math.sin(elapsed * 1.4) * 0.04;
    });
  }

  // Shared helper materials
  const metalMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.32, metalness: 0.82 }));
  const darkMetalMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.38, metalness: 0.85 }));
  const concreteMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x7a7e85, map: textures.stoneColor, roughness: 0.88 }));
  const woodMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x6e4f35, map: textures.woodColor, roughness: 0.9 }));
  const accentMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: map.accentColor,
      emissive: map.accentColor,
      emissiveIntensity: map.lightingLabel === 'Night' ? 1.8 : 0.7,
      roughness: 0.25,
      metalness: 0.6,
    }),
  );

  // Helper to place a solid box obstacle with collider
  const addBoxObstacle = (
    x: number,
    z: number,
    w: number,
    h: number,
    d: number,
    mat: THREE.Material,
    rotY = 0,
    colliderRadius?: number,
  ): THREE.Mesh => {
    const g = trackGeo(new THREE.BoxGeometry(w, h, d));
    const m = new THREE.Mesh(g, mat);
    const y = sampleMapHeight(map, x, z);
    m.position.set(x, y + h / 2, z);
    m.rotation.y = rotY;
    m.castShadow = true;
    m.receiveShadow = true;
    root.add(m);
    if (colliderRadius !== 0) {
      colliders.push({ x, z, radius: colliderRadius ?? Math.max(w, d) * 0.48 });
    }
    return m;
  };

  // Helper for instanced pine / palm trees
  const scatterFoliage = (count: number, style: 'pine' | 'palm' | 'snowpine' | 'dead', minR = 10) => {
    const trunkGeo = trackGeo(new THREE.CylinderGeometry(0.16, 0.3, style === 'palm' ? 4.4 : 2.8, 7));
    trunkGeo.translate(0, style === 'palm' ? 2.2 : 1.4, 0);
    const tMat = trackMat(new THREE.MeshStandardMaterial({ color: style === 'dead' ? 0x453b34 : 0x4b3626, map: textures.woodColor, roughness: 0.92 }));
    const trunks = new THREE.InstancedMesh(trunkGeo, tMat, count);
    trunks.castShadow = true;
    trunks.receiveShadow = true;
    root.add(trunks);

    let crowns1: THREE.InstancedMesh | null = null;
    let crowns2: THREE.InstancedMesh | null = null;
    if (style !== 'dead') {
      const leafGeo1 = trackGeo(
        style === 'palm'
          ? new THREE.ConeGeometry(2.1, 1.1, 7)
          : new THREE.ConeGeometry(1.75, 2.7, 8),
      );
      leafGeo1.translate(0, style === 'palm' ? 4.4 : 3.0, 0);
      const leafGeo2 = trackGeo(
        style === 'palm'
          ? new THREE.ConeGeometry(1.5, 0.9, 7)
          : new THREE.ConeGeometry(1.2, 2.2, 8),
      );
      leafGeo2.translate(0, style === 'palm' ? 4.9 : 4.4, 0);
      const leafMat = trackMat(
        new THREE.MeshStandardMaterial({
          color: style === 'snowpine' ? 0xdbeafe : 0xffffff,
          roughness: 0.84,
        }),
      );
      const foliageWind: WindUniforms = { uTime: { value: 0 }, uWind: { value: 1.0 } };
      windUniformSets.push(foliageWind);
      leafMat.onBeforeCompile = (shader) => {
        shader.uniforms.uTime = foliageWind.uTime;
        shader.uniforms.uWind = foliageWind.uWind;
        shader.vertexShader =
          `uniform float uTime;\nuniform float uWind;\n` +
          shader.vertexShader.replace(
            '#include <begin_vertex>',
            `#include <begin_vertex>
             vec3 instPos = vec3(0.0);
             #ifdef USE_INSTANCING
               instPos = instanceMatrix[3].xyz;
             #endif
             float hWeight = clamp((position.y - 1.5) / 3.8, 0.0, 1.0);
             transformed.x += sin(uTime * 1.9 + instPos.x * 0.25 + instPos.z * 0.2) * 0.14 * uWind * hWeight;
             transformed.z += cos(uTime * 1.5 + instPos.z * 0.25) * 0.08 * uWind * hWeight;`,
          );
      };
      crowns1 = new THREE.InstancedMesh(leafGeo1, leafMat, count);
      crowns2 = new THREE.InstancedMesh(leafGeo2, leafMat, count);
      [crowns1, crowns2].forEach((im) => {
        im.castShadow = true;
        im.receiveShadow = true;
        root.add(im);
      });
    }

    const dummy = new THREE.Object3D();
    const tint = new THREE.Color();
    let placed = 0;
    let tries = 0;
    while (placed < count && tries < count * 8) {
      tries++;
      const ang = rand() * Math.PI * 2;
      const dist = minR + rand() * (map.playableRadius - minR + 8);
      const tx = Math.cos(ang) * dist;
      const tz = Math.sin(ang) * dist;
      const ty = sampleMapHeight(map, tx, tz);
      if (map.hasWater && ty < map.waterLevel + 0.35) continue;
      if (Math.hypot(tx - map.teamSpawns.solar.x, tz - map.teamSpawns.solar.z) < 8) continue;
      if (Math.hypot(tx - map.teamSpawns.eclipse.x, tz - map.teamSpawns.eclipse.z) < 8) continue;
      if (map.beaconPositions.some((b) => Math.hypot(tx - b.x, tz - b.z) < 7.5)) continue;

      const s = 0.82 + rand() * 0.55;
      dummy.position.set(tx, ty - 0.1, tz);
      dummy.rotation.set(style === 'palm' ? (rand() - 0.5) * 0.16 : 0, rand() * Math.PI * 2, style === 'palm' ? (rand() - 0.5) * 0.16 : 0);
      dummy.scale.setScalar(s);
      dummy.updateMatrix();
      trunks.setMatrixAt(placed, dummy.matrix);
      if (crowns1 && crowns2) {
        crowns1.setMatrixAt(placed, dummy.matrix);
        crowns2.setMatrixAt(placed, dummy.matrix);
        if (style === 'snowpine') {
          tint.setHex(0xbcd4e6).lerp(new THREE.Color(0x2d5948), rand() * 0.45);
        } else if (style === 'palm') {
          tint.setHSL(0.3 + (rand() - 0.5) * 0.05, 0.55, 0.32 + rand() * 0.1);
        } else {
          tint.setHSL(0.29 + (rand() - 0.5) * 0.07, 0.44, 0.22 + rand() * 0.1);
        }
        crowns1.setColorAt(placed, tint);
        crowns2.setColorAt(placed, tint);
      }
      if (dist < map.playableRadius - 1) {
        colliders.push({ x: tx, z: tz, radius: 0.52 * s });
      }
      placed++;
    }
    trunks.count = placed;
    trunks.instanceMatrix.needsUpdate = true;
    trunks.computeBoundingSphere();
    if (crowns1 && crowns2) {
      crowns1.count = placed;
      crowns2.count = placed;
      crowns1.instanceMatrix.needsUpdate = true;
      crowns2.instanceMatrix.needsUpdate = true;
      if (crowns1.instanceColor) crowns1.instanceColor.needsUpdate = true;
      if (crowns2.instanceColor) crowns2.instanceColor.needsUpdate = true;
      crowns1.computeBoundingSphere();
      crowns2.computeBoundingSphere();
    }
  };

  // Helper for circling wildlife hawks
  const addHawks = (n: number, heightBase = 20) => {
    for (let i = 0; i < n; i++) {
      const h = createHawkMesh();
      root.add(h.group);
      const radius = 16 + i * 5;
      const speed = 0.35 + i * 0.07;
      const phase = i * 1.8;
      const cx = (i - 1) * 16;
      const cz = (i % 2 === 0 ? -1 : 1) * 14;
      animatedTasks.push((_dt, elapsed) => {
        const t = elapsed * speed + phase;
        h.group.position.set(cx + Math.cos(t) * radius, heightBase + Math.sin(t * 2) * 1.5, cz + Math.sin(t) * radius);
        h.group.rotation.y = -t;
        const flap = Math.sin(elapsed * 7 + phase) * 0.35;
        h.wingL.rotation.z = flap;
        h.wingR.rotation.z = -flap;
      });
    }
  };

  // Helper for floating sailboats / yachts
  const addBoat = (x: number, z: number, scale = 1, hullColor = 0xf8fafc, rotY = 0) => {
    const g = new THREE.Group();
    const hull = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.2 * scale, 0.8 * scale, 5.2 * scale)), trackMat(new THREE.MeshStandardMaterial({ color: hullColor, roughness: 0.45 })));
    hull.position.y = 0.25;
    const cabin = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.4 * scale, 0.9 * scale, 2.1 * scale)), concreteMat);
    cabin.position.set(0, 0.9 * scale, -0.3 * scale);
    const mast = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.06, 0.08, 4.2 * scale, 6)), metalMat);
    mast.position.set(0, 2.3 * scale, 0.6 * scale);
    g.add(hull, cabin, mast);
    g.position.set(x, map.waterLevel + 0.15, z);
    g.rotation.y = rotY;
    root.add(g);
    animatedTasks.push((_dt, elapsed) => {
      g.position.y = map.waterLevel + 0.15 + Math.sin(elapsed * 1.7 + x) * 0.14;
      g.rotation.z = Math.sin(elapsed * 1.2 + z) * 0.04;
    });
  };

  // Helper for a composite city building with glowing windows
  const addBuilding = (x: number, z: number, w: number, h: number, d: number, wallColor: number, neon = false) => {
    const g = new THREE.Group();
    const y = sampleMapHeight(map, x, z);
    const wallMat = trackMat(new THREE.MeshStandardMaterial({ color: wallColor, roughness: neon ? 0.3 : 0.72, metalness: neon ? 0.55 : 0.15 }));
    const body = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w, h, d)), wallMat);
    body.position.y = h / 2;
    body.castShadow = true;
    body.receiveShadow = true;
    g.add(body);

    const roof = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w + 0.3, 0.35, d + 0.3)), darkMetalMat);
    roof.position.y = h + 0.15;
    g.add(roof);

    if (neon || h > 9) {
      const stripCol = neon ? (rand() > 0.5 ? 0xe879f9 : 0x22d3ee) : 0xfde68a;
      const stripMat = trackMat(new THREE.MeshStandardMaterial({ color: stripCol, emissive: stripCol, emissiveIntensity: neon ? 2.2 : 0.55 }));
      const floors = Math.min(4, Math.floor(h / 3.2));
      for (let f = 1; f <= floors; f++) {
        const band = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w + 0.08, 0.28, d + 0.08)), stripMat);
        band.position.y = f * 3.0;
        g.add(band);
      }
    }
    g.position.set(x, y, z);
    root.add(g);
    colliders.push({ x, z, radius: Math.max(w, d) * 0.52 });
  };

  // 3. Archetype-Specific Landmarks, Cover, Vegetation & Animated World Props
  switch (map.archetype) {
    case 'open_world': {
      const plaza = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(11, 11.6, 0.3, 24)), concreteMat);
      plaza.position.set(0, sampleMapHeight(map, 0, 6) - 0.1, 6);
      plaza.receiveShadow = true;
      root.add(plaza);
      [
        [0, -14, 0],
        [24, -8, Math.PI / 2],
        [-24, 24, 0.4],
      ].forEach(([ax, az, ry]) => {
        const arch = createRuinArch(textures, 6, 5.2);
        arch.position.set(ax, sampleMapHeight(map, ax, az), az);
        arch.rotation.y = ry;
        root.add(arch);
      });
      [
        [-8, -22],
        [8, -22],
        [-14, 16],
        [14, 16],
      ].forEach(([cx, cz]) => {
        const col = createStoneColumn(textures, 4.2);
        col.position.set(cx, sampleMapHeight(map, cx, cz), cz);
        root.add(col);
        colliders.push({ x: cx, z: cz, radius: 0.75 });
      });
      scatterFoliage(65, 'pine', 14);
      addHawks(4, 22);
      break;
    }

    case 'small_arena': {
      // Symmetrical competitive colosseum pit with 8 rune pillars
      const wallRing = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(44, 45, 5.5, 32, 1, true)), concreteMat);
      wallRing.material.side = THREE.DoubleSide;
      wallRing.position.y = 2.6;
      root.add(wallRing);
      for (let i = 0; i < 8; i++) {
        const ang = (i / 8) * Math.PI * 2 + Math.PI / 8;
        const px = Math.cos(ang) * 16;
        const pz = Math.sin(ang) * 16;
        const col = createStoneColumn(textures, 4.4);
        col.position.set(px, sampleMapHeight(map, px, pz), pz);
        const cap = new THREE.Mesh(trackGeo(new THREE.OctahedronGeometry(0.45, 0)), accentMat);
        cap.position.y = 4.9;
        col.add(cap);
        root.add(col);
        colliders.push({ x: px, z: pz, radius: 0.85 });
      }
      addBoxObstacle(-9, 10, 2.8, 1.4, 1.2, concreteMat);
      addBoxObstacle(9, -10, 2.8, 1.4, 1.2, concreteMat);
      break;
    }

    case 'tactical_bridge': {
      // Central stone arch bridge + west/east timber walkways + fortified barricades
      const bridgeDeck = addBoxObstacle(0, 0, 7.6, 0.5, 22, concreteMat, 0, 0);
      bridgeDeck.position.y = 0.55;
      for (const sx of [-3.5, 3.5]) {
        for (const sz of [-7, 0, 7]) {
          addBoxObstacle(sx, sz, 0.55, 1.5, 2.2, concreteMat);
        }
      }
      // West & East wooden ford planks
      addBoxObstacle(-24, 0, 5.2, 0.3, 18, woodMat, 0, 0);
      addBoxObstacle(24, 0, 5.2, 0.3, 18, woodMat, 0, 0);
      // Watchposts
      [
        [-12, 22],
        [12, 22],
        [-12, -22],
        [12, -22],
      ].forEach(([bx, bz]) => {
        addBoxObstacle(bx, bz, 3.6, 3.4, 3.6, concreteMat);
      });
      scatterFoliage(34, 'pine', 16);
      addBoat(-14, 0, 0.85, 0x7c5338, Math.PI / 2);
      break;
    }

    case 'urban_city': {
      // Grid of apartment buildings, parked buses, kiosks & streetlamps
      const blockCoords: [number, number, number, number, number, number][] = [
        [-22, -22, 11, 14, 10, 0x8a5a44],
        [22, -22, 10, 18, 11, 0x6b7280],
        [-22, 22, 10, 12, 11, 0x7c6a58],
        [22, 22, 11, 16, 10, 0x576473],
        [-44, 0, 9, 15, 14, 0x645e58],
        [44, 0, 9, 17, 14, 0x4b5563],
        [0, -44, 14, 13, 9, 0x6b5b50],
        [0, 44, 14, 13, 9, 0x5c6670],
      ];
      blockCoords.forEach(([x, z, w, h, d, col]) => addBuilding(x, z, w, h, d, col, false));
      // Transit buses as tactical cover
      addBoxObstacle(-11, 4, 2.6, 2.5, 7.2, trackMat(new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.45 })), 0.12);
      addBoxObstacle(12, -8, 2.6, 2.5, 7.2, trackMat(new THREE.MeshStandardMaterial({ color: 0x2563eb, roughness: 0.45 })), -0.15);
      break;
    }

    case 'modern_downtown': {
      // Sleek glass corporate towers + central reflective fountain + skybridge
      const towerSpots: [number, number, number, number, number][] = [
        [-24, -24, 11, 24, 11],
        [24, -24, 12, 28, 10],
        [-24, 24, 10, 22, 12],
        [24, 24, 11, 26, 11],
        [-46, -6, 10, 30, 12],
        [46, 6, 10, 32, 12],
      ];
      towerSpots.forEach(([x, z, w, h, d]) => addBuilding(x, z, w, h, d, 0x3b6998, true));
      // Central glass plaza fountain ring
      const fountainRim = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(6.5, 0.45, 10, 28)), concreteMat);
      fountainRim.rotation.x = Math.PI / 2;
      fountainRim.position.y = 0.55;
      root.add(fountainRim);
      // Overhead hovering shuttle moving across downtown avenue
      const shuttle = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.4, 1.1, 5.5)), accentMat);
      root.add(shuttle);
      animatedTasks.push((_dt, elapsed) => {
        shuttle.position.set(Math.sin(elapsed * 0.45) * 48, 16 + Math.sin(elapsed * 2) * 0.4, -12);
      });
      scatterFoliage(18, 'palm', 12);
      break;
    }

    case 'desert_dunes': {
      // Sandstone obelisks + oasis palms + shaded desert market tents
      [
        [-24, -22],
        [26, 20],
        [-18, 28],
        [22, -28],
      ].forEach(([ox, oz]) => {
        const y = sampleMapHeight(map, ox, oz);
        const obelisk = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.45, 1.4, 9.5, 4)), trackMat(new THREE.MeshStandardMaterial({ color: 0xc2955a, roughness: 0.85 })));
        obelisk.position.set(ox, y + 4.5, oz);
        obelisk.rotation.y = Math.PI / 4;
        obelisk.castShadow = true;
        root.add(obelisk);
        colliders.push({ x: ox, z: oz, radius: 1.4 });
      });
      scatterFoliage(22, 'palm', 10);
      addHawks(3, 24);
      break;
    }

    case 'snowy_mountain': {
      // Timber alpine lodge + summit shrine + rotating weather radar + snow pines
      addBuilding(-30, 12, 8, 4.8, 6.5, 0x5e432d, false);
      const summitShrine = createRuinArch(textures, 5.5, 4.8);
      summitShrine.position.set(0, sampleMapHeight(map, 0, 0), 0);
      root.add(summitShrine);
      // Weather turbine tower
      const mast = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.25, 0.4, 8, 8)), metalMat);
      mast.position.set(16, sampleMapHeight(map, 16, -12) + 4, -12);
      const rotor = new THREE.Group();
      rotor.position.set(16, sampleMapHeight(map, 16, -12) + 8, -12);
      for (let i = 0; i < 3; i++) {
        const blade = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.25, 3.2, 0.08)), accentMat);
        blade.position.y = 1.6;
        const arm = new THREE.Group();
        arm.rotation.z = (i / 3) * Math.PI * 2;
        arm.add(blade);
        rotor.add(arm);
      }
      root.add(mast, rotor);
      animatedTasks.push((dt) => {
        rotor.rotation.z += dt * 3.2;
      });
      scatterFoliage(52, 'snowpine', 10);
      break;
    }

    case 'tropical_island': {
      // Timber bridges + tiki huts + bobbing sailboats + lush palms
      addBoxObstacle(-17, 8, 3.2, 0.3, 18, woodMat, -0.45, 0);
      addBoxObstacle(17, -8, 3.2, 0.3, 18, woodMat, -0.45, 0);
      [
        [-26, -16],
        [26, 16],
      ].forEach(([hx, hz]) => {
        const hy = sampleMapHeight(map, hx, hz);
        const roof = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(3.4, 2.2, 6)), woodMat);
        roof.position.set(hx, hy + 3.4, hz);
        roof.castShadow = true;
        root.add(roof);
        for (let i = 0; i < 4; i++) {
          const a = (i / 4) * Math.PI * 2 + 0.4;
          addBoxObstacle(hx + Math.cos(a) * 2.1, hz + Math.sin(a) * 2.1, 0.25, 2.4, 0.25, woodMat);
        }
      });
      scatterFoliage(46, 'palm', 8);
      addBoat(-12, -26, 1.0, 0xfef3c7, 0.6);
      addBoat(18, 28, 0.9, 0x38bdf8, -0.9);
      addHawks(3, 19);
      break;
    }

    case 'dense_forest': {
      // Heavy pine canopy + fallen mossy logs + wooden watchtower
      const towerX = 26;
      const towerZ = 8;
      addBoxObstacle(towerX, towerZ, 3.6, 6.2, 3.6, woodMat);
      for (const [lx, lz, ry] of [
        [-10, 12, 0.5],
        [12, -14, -0.8],
        [-18, -18, 1.1],
        [16, 18, -0.4],
      ]) {
        addBoxObstacle(lx, lz, 1.1, 1.0, 6.5, woodMat, ry, 1.6);
      }
      scatterFoliage(85, 'pine', 8);
      addHawks(3, 21);
      break;
    }

    case 'jungle_canopy': {
      // Central stepped stone Mayan ziggurat + jungle palms & carved pillars
      const stoneJade = trackMat(new THREE.MeshStandardMaterial({ color: 0x475e4e, map: textures.stoneColor, roughness: 0.8 }));
      addBoxObstacle(0, 0, 15, 0.7, 15, stoneJade, 0, 0);
      addBoxObstacle(0, 0, 10.5, 1.35, 10.5, stoneJade, 0, 0);
      addBoxObstacle(0, 0, 6.2, 2.0, 6.2, stoneJade, 0, 0);
      [
        [-22, -16],
        [22, 16],
        [-16, 20],
        [16, -20],
      ].forEach(([ax, az]) => {
        const arch = createRuinArch(textures, 5.2, 4.6);
        arch.position.set(ax, sampleMapHeight(map, ax, az), az);
        root.add(arch);
      });
      scatterFoliage(60, 'palm', 9);
      addHawks(3, 20);
      break;
    }

    case 'beach_cove': {
      // Striped Lighthouse on rocky point + Sunset Pier + beach cabanas + sailboats
      const lhX = -24;
      const lhZ = 26;
      const lhY = sampleMapHeight(map, lhX, lhZ);
      const lhTower = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(1.1, 1.8, 12.5, 14)), trackMat(new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.5 })));
      lhTower.position.set(lhX, lhY + 6.2, lhZ);
      lhTower.castShadow = true;
      const lhBand = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(1.36, 1.54, 3.2, 14)), trackMat(new THREE.MeshStandardMaterial({ color: 0xe11d48, roughness: 0.5 })));
      lhBand.position.set(lhX, lhY + 6.5, lhZ);
      const lhLamp = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.95, 10, 10)), accentMat);
      lhLamp.position.set(lhX, lhY + 13.0, lhZ);
      root.add(lhTower, lhBand, lhLamp);
      colliders.push({ x: lhX, z: lhZ, radius: 1.9 });

      // Timber surf pier extending into water
      addBoxObstacle(0, -10, 4.5, 0.35, 22, woodMat, 0, 0);
      // Cabanas
      [14, 24, 34].forEach((cx) => {
        addBoxObstacle(cx, 24, 3.4, 2.6, 3.4, woodMat);
      });
      scatterFoliage(30, 'palm', 10);
      addBoat(-16, -34, 1.15, 0xfef08a, 0.35);
      addBoat(22, -32, 1.0, 0xffffff, -0.45);
      break;
    }

    case 'coastal_city': {
      // Mediterranean terracotta villas + bell tower + moored marina yachts
      [
        [-28, 30, 9, 7, 8],
        [-12, 34, 8, 6.5, 8],
        [14, 34, 9, 7.5, 8],
        [30, 28, 9, 7, 9],
      ].forEach(([vx, vz, vw, vh, vd]) => {
        addBuilding(vx, vz, vw, vh, vd, 0xe7dcc8, false);
        const roof = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(Math.max(vw, vd) * 0.72, 2.5, 4)), trackMat(new THREE.MeshStandardMaterial({ color: 0xb45309, roughness: 0.75 })));
        roof.position.set(vx, sampleMapHeight(map, vx, vz) + vh + 1.25, vz);
        roof.rotation.y = Math.PI / 4;
        root.add(roof);
      });
      // Waterfront marina pier + yachts
      addBoxObstacle(0, -10, 5.0, 0.4, 24, woodMat, 0, 0);
      addBoat(-14, -18, 1.25, 0xf8fafc, 0);
      addBoat(14, -20, 1.25, 0xe2e8f0, 0.15);
      scatterFoliage(24, 'palm', 14);
      break;
    }

    case 'industrial_factory': {
      // Twin smokestacks, refinery storage silos, overhead moving crane
      [
        [-22, -20],
        [22, -20],
      ].forEach(([sx, sz]) => {
        const stack = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(1.4, 2.0, 18, 12)), darkMetalMat);
        stack.position.set(sx, 9, sz);
        stack.castShadow = true;
        root.add(stack);
        colliders.push({ x: sx, z: sz, radius: 2.1 });
      });
      [
        [-22, 22],
        [22, 22],
        [-28, 0],
        [28, 0],
      ].forEach(([tx, tz]) => {
        const silo = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(3.2, 3.2, 6.5, 16)), metalMat);
        silo.position.set(tx, 3.25, tz);
        silo.castShadow = true;
        root.add(silo);
        colliders.push({ x: tx, z: tz, radius: 3.3 });
      });
      // Moving gantry trolley beam across center smelter
      const beam = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(36, 1.1, 1.4)), accentMat);
      beam.position.set(0, 9.5, 0);
      const trolley = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(3.2, 1.6, 2.6)), darkMetalMat);
      trolley.position.set(0, 8.2, 0);
      root.add(beam, trolley);
      animatedTasks.push((_dt, elapsed) => {
        trolley.position.x = Math.sin(elapsed * 0.7) * 14;
      });
      break;
    }

    case 'military_base': {
      // Command bunkers, helipad H-ring, spinning radar dish, watchtowers
      const helipad = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(8.5, 8.8, 0.25, 24)), darkMetalMat);
      helipad.position.y = 0.2;
      const hRing = new THREE.Mesh(trackGeo(new THREE.RingGeometry(6.8, 7.4, 28)), accentMat);
      hRing.rotation.x = -Math.PI / 2;
      hRing.position.y = 0.36;
      root.add(helipad, hRing);

      [
        [-26, -24],
        [26, -24],
        [-26, 24],
        [26, 24],
      ].forEach(([bx, bz]) => {
        addBoxObstacle(bx, bz, 8.5, 4.2, 6.5, concreteMat);
      });

      // Spinning radar dish on west beacon
      const radarBase = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.9, 1.2, 7.5, 10)), metalMat);
      radarBase.position.set(-34, 3.75, -14);
      const dishPivot = new THREE.Group();
      dishPivot.position.set(-34, 8.0, -14);
      const dish = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(2.6, 0.5, 0.9, 12)), accentMat);
      dish.rotation.x = Math.PI / 2.6;
      dishPivot.add(dish);
      root.add(radarBase, dishPivot);
      colliders.push({ x: -34, z: -14, radius: 1.4 });
      animatedTasks.push((dt) => {
        dishPivot.rotation.y += dt * 1.3;
      });
      break;
    }

    case 'airport_runway': {
      // Runway centerline markings, Glass ATC Control Tower, 2 Hangars, 3 parked delta jets
      for (let rx = -66; rx <= 66; rx += 12) {
        const stripe = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(6.2, 0.08, 0.9)), trackMat(new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.6 })));
        stripe.position.set(rx, 0.28, 0);
        root.add(stripe);
      }
      // Hangars north & south
      for (const hz of [-38, 38]) {
        const hangar = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(9.5, 9.5, 18, 16, 1, false, 0, Math.PI)), metalMat);
        hangar.rotation.z = Math.PI / 2;
        hangar.position.set(hz > 0 ? -18 : 18, 0.25, hz);
        hangar.castShadow = true;
        root.add(hangar);
        colliders.push({ x: hz > 0 ? -18 : 18, z: hz, radius: 9.2 });
      }
      // ATC Control Tower
      addBuilding(22, 34, 5.5, 17, 5.5, 0x334155, true);
      // 3 Parked Jets
      [
        [-28, -22, 0.2],
        [24, -22, -0.25],
        [-10, 26, Math.PI - 0.15],
      ].forEach(([jx, jz, ry]) => {
        const jet = new THREE.Group();
        const fuselage = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.7, 0.9, 9.5, 10)), concreteMat);
        fuselage.rotation.x = Math.PI / 2;
        const wing = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(8.8, 0.18, 2.8)), metalMat);
        const tail = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.2, 2.2, 1.8)), accentMat);
        tail.position.set(0, 1.1, -3.8);
        jet.add(fuselage, wing, tail);
        jet.position.set(jx, 1.4, jz);
        jet.rotation.y = ry;
        root.add(jet);
        colliders.push({ x: jx, z: jz, radius: 3.4 });
      });
      break;
    }

    case 'harbor_dock': {
      // Shipping container stacks + towering cargo cranes + outer pier barge
      const containerColors = [0xdc2626, 0x2563eb, 0xd97706, 0x059669];
      const cSpots: [number, number, number][] = [
        [-22, 14, 0],
        [-22, 24, 1],
        [22, 14, 2],
        [22, 24, 3],
        [-14, 36, 1],
        [14, 36, 0],
        [-30, 0, 2],
        [30, 0, 3],
      ];
      cSpots.forEach(([cx, cz, ci]) => {
        const mat = trackMat(new THREE.MeshStandardMaterial({ color: containerColors[ci], roughness: 0.55, metalness: 0.35 }));
        addBoxObstacle(cx, cz, 3.2, 3.2, 7.2, mat);
        if (ci % 2 === 0) {
          const top = addBoxObstacle(cx, cz, 3.2, 3.0, 7.2, mat, 0, 0);
          top.position.y = 4.9;
        }
      });
      // Outer pier barge extending north
      addBoxObstacle(0, -18, 12, 0.6, 22, concreteMat, 0, 0);
      // 2 Harbor Gantry Cranes (rotating arms!)
      [-26, 26].forEach((kx, idx) => {
        const post = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.2, 14, 2.2)), trackMat(new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.4 })));
        post.position.set(kx, 7, -4);
        const boomPivot = new THREE.Group();
        boomPivot.position.set(kx, 14, -4);
        const boom = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.2, 1.2, 18)), accentMat);
        boom.position.z = -5;
        boomPivot.add(boom);
        root.add(post, boomPivot);
        colliders.push({ x: kx, z: -4, radius: 1.6 });
        animatedTasks.push((_dt, elapsed) => {
          boomPivot.rotation.y = Math.sin(elapsed * 0.4 + idx * 2) * 0.65;
        });
      });
      addBoat(-32, -26, 1.6, 0x334155, Math.PI / 2);
      break;
    }

    case 'village_hamlet': {
      // Stone cottages with pitched roofs + central stone well + spinning watermill wheel
      [
        [-18, -16],
        [18, -16],
        [-18, 18],
        [18, 18],
        [28, 4],
      ].forEach(([cx, cz]) => {
        const cy = sampleMapHeight(map, cx, cz);
        addBoxObstacle(cx, cz, 5.8, 3.6, 5.2, concreteMat);
        const roof = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(4.6, 2.4, 4)), woodMat);
        roof.position.set(cx, cy + 4.8, cz);
        roof.rotation.y = Math.PI / 4;
        root.add(roof);
      });
      // Watermill paddle wheel on west stream
      const wheel = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(2.4, 0.35, 8, 16)), woodMat);
      wheel.rotation.y = Math.PI / 2;
      wheel.position.set(-24, 0.8, -8);
      root.add(wheel);
      animatedTasks.push((dt) => {
        wheel.rotation.x += dt * 1.4;
      });
      scatterFoliage(34, 'pine', 14);
      break;
    }

    case 'countryside_pasture': {
      // Spinning central Windmill + red barns + grain silos + hay bales
      const wmY = sampleMapHeight(map, 0, 0);
      const wmBody = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(1.6, 2.8, 10, 8)), concreteMat);
      wmBody.position.set(0, wmY + 5, 0);
      wmBody.castShadow = true;
      const sailPivot = new THREE.Group();
      sailPivot.position.set(0, wmY + 9.2, 2.1);
      for (let i = 0; i < 4; i++) {
        const sail = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.9, 4.8, 0.12)), woodMat);
        sail.position.y = 2.6;
        const arm = new THREE.Group();
        arm.rotation.z = (i / 4) * Math.PI * 2;
        arm.add(sail);
        sailPivot.add(arm);
      }
      root.add(wmBody, sailPivot);
      colliders.push({ x: 0, z: 0, radius: 2.8 });
      animatedTasks.push((dt) => {
        sailPivot.rotation.z -= dt * 1.1;
      });

      const redBarnMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.78 }));
      [
        [-28, -18],
        [28, 18],
      ].forEach(([bx, bz]) => {
        addBoxObstacle(bx, bz, 8.2, 5.2, 10.5, redBarnMat);
      });
      scatterFoliage(28, 'pine', 14);
      addHawks(3, 24);
      break;
    }

    case 'canyon_gorge': {
      // Redrock sandstone arches & mesa boulders
      const redStoneMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xa14d32, map: textures.stoneColor, roughness: 0.9 }));
      [
        [0, -18],
        [0, 18],
      ].forEach(([ax, az]) => {
        const arch = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(11, 1.8, 8, 20, Math.PI)), redStoneMat);
        arch.position.set(ax, sampleMapHeight(map, ax, az) - 1, az);
        arch.castShadow = true;
        root.add(arch);
      });
      for (let i = 0; i < 16; i++) {
        const rx = (rand() - 0.5) * 90;
        const rz = (rand() - 0.5) * 90;
        if (Math.hypot(rx, rz) < 12) continue;
        addBoxObstacle(rx, rz, 2.2 + rand() * 2.2, 2.0 + rand() * 2.4, 2.2 + rand() * 2.0, redStoneMat, rand() * Math.PI);
      }
      addHawks(4, 26);
      break;
    }

    case 'underground_vault': {
      // Subterranean bunker enclosure + spinning Fusion Reactor Core
      const vaultWall = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(54, 54, 14, 24, 1, true)), concreteMat);
      vaultWall.material.side = THREE.DoubleSide;
      vaultWall.position.y = 7;
      const ceiling = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(55, 55, 1, 24)), darkMetalMat);
      ceiling.position.y = 14;
      root.add(vaultWall, ceiling);

      const coreSphere = new THREE.Mesh(trackGeo(new THREE.OctahedronGeometry(2.2, 1)), accentMat);
      coreSphere.position.set(0, 4.5, 0);
      const ring1 = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(3.6, 0.22, 8, 28)), accentMat);
      ring1.position.set(0, 4.5, 0);
      const ring2 = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(4.4, 0.18, 8, 28)), metalMat);
      ring2.position.set(0, 4.5, 0);
      root.add(coreSphere, ring1, ring2);
      colliders.push({ x: 0, z: 0, radius: 2.6 });
      animatedTasks.push((dt) => {
        coreSphere.rotation.y += dt * 1.4;
        ring1.rotation.x += dt * 1.8;
        ring2.rotation.y -= dt * 1.2;
      });

      // Symmetrical concrete blast pillars
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        addBoxObstacle(Math.cos(a) * 19, Math.sin(a) * 19, 2.4, 13.5, 2.4, concreteMat, a);
      }
      break;
    }

    case 'night_city': {
      // Neon-lit downtown + elevated monorail viaduct with moving train!
      const neonBlocks: [number, number, number, number, number][] = [
        [-22, -22, 11, 22, 11],
        [22, -22, 11, 26, 11],
        [-22, 22, 11, 20, 11],
        [22, 22, 11, 24, 11],
        [-44, -14, 9, 22, 12],
        [44, 14, 9, 25, 12],
      ];
      neonBlocks.forEach(([x, z, w, h, d]) => addBuilding(x, z, w, h, d, 0x161b26, true));
      // Elevated monorail beam at z = -10
      const railBeam = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(120, 0.8, 2.4)), darkMetalMat);
      railBeam.position.set(0, 8.2, -10);
      const train = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(14, 1.8, 2.2)), accentMat);
      train.position.set(0, 9.5, -10);
      root.add(railBeam, train);
      animatedTasks.push((_dt, elapsed) => {
        train.position.x = ((elapsed * 18) % 130) - 65;
      });
      break;
    }

    case 'abandoned_town': {
      // Weathered frontier storefronts + tall water tower + flickering fire pits
      [
        [-18, -18, 8, 4.5, 6],
        [18, -18, 8, 5.2, 6],
        [-18, 18, 8, 4.0, 6],
        [18, 18, 8, 4.8, 6],
      ].forEach(([x, z, w, h, d]) => addBoxObstacle(x, z, w, h, d, woodMat));
      // Tall rusted water tower
      const wtY = sampleMapHeight(map, 0, -26);
      const tank = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(2.6, 2.6, 3.8, 12)), woodMat);
      tank.position.set(0, wtY + 8.5, -26);
      root.add(tank);
      for (const [ox, oz] of [
        [-1.6, -1.6],
        [1.6, -1.6],
        [-1.6, 1.6],
        [1.6, 1.6],
      ]) {
        addBoxObstacle(ox, -26 + oz, 0.35, 7, 0.35, darkMetalMat);
      }
      scatterFoliage(22, 'dead', 14);
      addHawks(3, 21);
      break;
    }

    case 'scifi_orbital': {
      // Hard-light tactical energy barriers + 3 giant rotating orbital grav-rings
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        const bx = Math.cos(a) * 18;
        const bz = Math.sin(a) * 18;
        const shield = addBoxObstacle(bx, bz, 5.2, 2.4, 0.35, accentMat, a + Math.PI / 2, 2.4);
        shield.material = trackMat(
          new THREE.MeshStandardMaterial({
            color: 0x38bdf8,
            emissive: 0x0284c7,
            emissiveIntensity: 1.5,
            transparent: true,
            opacity: 0.68,
          }),
        );
      }
      const gravRing1 = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(22, 0.45, 8, 48)), accentMat);
      gravRing1.position.y = 18;
      const gravRing2 = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(15, 0.35, 8, 40)), metalMat);
      gravRing2.position.y = 18;
      root.add(gravRing1, gravRing2);
      animatedTasks.push((dt) => {
        gravRing1.rotation.x += dt * 0.45;
        gravRing1.rotation.y += dt * 0.25;
        gravRing2.rotation.z -= dt * 0.6;
      });
      break;
    }

    case 'stadium_arena': {
      // 360° tiered stadium bowl + 4 corner floodlight towers + pitch ring
      for (let tier = 0; tier < 3; tier++) {
        const radT = 50 + tier * 3.5;
        const bleacher = new THREE.Mesh(
          trackGeo(new THREE.CylinderGeometry(radT + 3, radT, 2.4, 32, 1, true)),
          tier % 2 === 0 ? concreteMat : darkMetalMat,
        );
        bleacher.material.side = THREE.DoubleSide;
        bleacher.position.y = 1.4 + tier * 2.2;
        root.add(bleacher);
      }
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
        const fx = Math.cos(a) * 46;
        const fz = Math.sin(a) * 46;
        addBoxObstacle(fx, fz, 1.8, 22, 1.8, metalMat, 0, 0);
        const lamp = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(4.5, 2.2, 0.6)), accentMat);
        lamp.position.set(fx, 22, fz);
        lamp.lookAt(0, 0, 0);
        root.add(lamp);
      }
      const pitchRing = new THREE.Mesh(trackGeo(new THREE.RingGeometry(8.5, 9.2, 40)), accentMat);
      pitchRing.rotation.x = -Math.PI / 2;
      pitchRing.position.y = 0.3;
      root.add(pitchRing);
      break;
    }
  }

  // 4. Tactical Destructible Cover Crates across every map (8 per map)
  for (let i = 0; i < 8; i++) {
    const ang = (i / 8) * Math.PI * 2 + 0.35;
    const dist = Math.min(map.playableRadius * 0.45, 14 + (i % 3) * 8);
    const cx = Math.cos(ang) * dist;
    const cz = Math.sin(ang) * dist;
    const cy = sampleMapHeight(map, cx, cz);
    if (map.hasWater && cy < map.waterLevel + 0.2) continue;
    const crate = makeCrateProp(textures, map.accentColor);
    crate.position.set(cx, cy, cz);
    crate.rotation.y = i * 0.8;
    root.add(crate);
    destructibles.push({
      id: `mp_crate_${i}`,
      mesh: crate,
      pos: new THREE.Vector3(cx, cy, cz),
      hp: 25,
      broken: false,
    });
  }

  // 5. Waving Team Banners at Solar & Eclipse Bases (Every Map)
  const addTeamBanner = (bx: number, bz: number, colorHex: number) => {
    const { group, uniforms } = createWavingBanner(colorHex, 4.4);
    const by = sampleMapHeight(map, bx, bz);
    group.position.set(bx, by, bz);
    root.add(group);
    windUniformSets.push(uniforms);
  };
  addTeamBanner(map.teamSpawns.solar.x + 3.2, map.teamSpawns.solar.z, 0xf59e0b);
  addTeamBanner(map.teamSpawns.eclipse.x - 3.2, map.teamSpawns.eclipse.z, 0xe11d48);

  // 6. Interactive Proximity Sliding Gate & Moving Tactical Elevator Platform
  const gateX = 0;
  const gateZ = map.archetype === 'open_world' ? -10 : 12;
  const gateY = sampleMapHeight(map, gateX, gateZ);
  if (!map.hasWater || gateY > map.waterLevel + 0.35) {
    const gateFrame = new THREE.Group();
    gateFrame.position.set(gateX, gateY, gateZ);
    const postGeo = trackGeo(new THREE.BoxGeometry(0.45, 3.6, 0.55));
    const postL = new THREE.Mesh(postGeo, darkMetalMat);
    postL.position.set(-2.3, 1.8, 0);
    const postR = new THREE.Mesh(postGeo, darkMetalMat);
    postR.position.set(2.3, 1.8, 0);
    const lintel = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(5.2, 0.45, 0.65)), accentMat);
    lintel.position.set(0, 3.65, 0);
    const doorLeafL = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.05, 3.2, 0.24)), metalMat);
    doorLeafL.position.set(-1.05, 1.6, 0);
    const doorLeafR = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.05, 3.2, 0.24)), metalMat);
    doorLeafR.position.set(1.05, 1.6, 0);
    gateFrame.add(postL, postR, lintel, doorLeafL, doorLeafR);
    root.add(gateFrame);
    let openProgress = 0;
    animatedTasks.push((dt, _elapsed, playerPos) => {
      const dist = Math.hypot(playerPos.x - gateX, playerPos.z - gateZ);
      const targetOpen = dist < 7.2 ? 1 : 0;
      openProgress = THREE.MathUtils.damp(openProgress, targetOpen, 7, dt);
      doorLeafL.position.x = -1.05 - openProgress * 1.55;
      doorLeafR.position.x = 1.05 + openProgress * 1.55;
    });
  }

  // Moving Tactical Lift / Elevator (ferries players smoothly up & down)
  const elevX = map.archetype === 'tactical_bridge' ? 8 : 11;
  const elevZ = map.archetype === 'tactical_bridge' ? 14 : -11;
  const elevBaseY = Math.max(0.25, sampleMapHeight(map, elevX, elevZ));
  const elevDeck = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(3.8, 0.36, 3.8)), darkMetalMat);
  const elevTrim = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(3.96, 0.14, 3.96)), accentMat);
  const elevGroup = new THREE.Group();
  elevGroup.add(elevDeck, elevTrim);
  elevGroup.position.set(elevX, elevBaseY + 0.18, elevZ);
  root.add(elevGroup);
  const elevState: MovingElevator = {
    x: elevX,
    z: elevZ,
    halfW: 1.95,
    halfD: 1.95,
    currentY: elevBaseY + 0.36,
  };
  elevators.push(elevState);
  animatedTasks.push((_dt, elapsed) => {
    const lift = (Math.sin(elapsed * 0.85) * 0.5 + 0.5) * 3.4;
    elevGroup.position.y = elevBaseY + 0.18 + lift;
    elevState.currentY = elevBaseY + 0.36 + lift;
  });

  return {
    root,
    waterUniforms,
    colliders,
    destructibles,
    sampleElevatorHeight: (x: number, z: number, currentPlayerY: number) => {
      for (const el of elevators) {
        if (Math.abs(x - el.x) <= el.halfW && Math.abs(z - el.z) <= el.halfD && currentPlayerY >= el.currentY - 1.4) {
          return el.currentY;
        }
      }
      return null;
    },
    update: (dt: number, elapsed: number, playerPos: THREE.Vector3, windStrength = 1.0) => {
      if (waterUniforms) waterUniforms.uTime.value = elapsed;
      for (const wu of windUniformSets) {
        wu.uTime.value = elapsed;
        wu.uWind.value = windStrength;
      }
      for (const task of animatedTasks) {
        task(dt, elapsed, playerPos);
      }
    },
    dispose: () => {
      createdGeos.forEach((g) => g.dispose());
      createdMats.forEach((m) => m.dispose());
    },
  };
}
