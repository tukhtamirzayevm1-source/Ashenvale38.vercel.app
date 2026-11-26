import * as THREE from 'three';
import type { BiomeType } from '../types/game';
import type { ProceduralTextureSet } from './textures';

export const WORLD_RADIUS = 104;
export const PLAYABLE_RADIUS = 88;
export const WATER_LEVEL = -1.15;

export interface StaticCollider {
  x: number;
  z: number;
  radius: number;
  height?: number;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function dist2D(x1: number, z1: number, x2: number, z2: number): number {
  const dx = x1 - x2;
  const dz = z1 - z2;
  return Math.sqrt(dx * dx + dz * dz);
}

// Deterministic multi-octave trigonometric terrain heightmap
export function groundHeightAt(x: number, z: number): number {
  // Base rolling hills
  let h =
    Math.sin(x * 0.045) * Math.cos(z * 0.045) * 1.6 +
    Math.sin(x * 0.11 + 1.2) * Math.sin(z * 0.09 - 0.7) * 0.55 +
    Math.cos((x + z) * 0.028) * 1.1;

  // 1. Sunwatch Sanctuary plateau around (0, 8)
  const dSanctuary = dist2D(x, z, 0, 8);
  const wSanctuary = 1 - smoothstep(11, 23, dSanctuary);
  h = h * (1 - wSanctuary) + 0.35 * wSanctuary;

  // 2. Lake Veridian basin around (-36, 16)
  const dLake = dist2D(x, z, -36, 16);
  const wLake = 1 - smoothstep(12, 27, dLake);
  h = h * (1 - wLake) + (-2.85) * wLake;

  // 3. Sunken Ruin Aqueduct flat courtyard around (42, -16)
  const dRuins = dist2D(x, z, 42, -16);
  const wRuins = 1 - smoothstep(13, 25, dRuins);
  h = h * (1 - wRuins) + 0.15 * wRuins;

  // 4. Eclipse Citadel elevated boss arena around (0, -64)
  const dCitadel = dist2D(x, z, 0, -64);
  const wCitadel = 1 - smoothstep(18, 30, dCitadel);
  h = h * (1 - wCitadel) + 3.4 * wCitadel;

  // Smooth ramp leading north from Sanctuary toward Eclipse Citadel
  if (z < -8 && z > -48 && Math.abs(x) < 12) {
    const rampT = smoothstep(-10, -45, z);
    const sideFade = 1 - smoothstep(4, 12, Math.abs(x));
    const rampHeight = 0.35 + rampT * 3.05;
    h = h * (1 - sideFade) + rampHeight * sideFade;
  }

  // 5. Natural surrounding alpine ridge perimeter beyond PLAYABLE_RADIUS
  const r = Math.sqrt(x * x + z * z);
  if (r > PLAYABLE_RADIUS - 6) {
    const ridgeT = smoothstep(PLAYABLE_RADIUS - 6, WORLD_RADIUS + 18, r);
    const crag = Math.sin(x * 0.14) * Math.cos(z * 0.14) * 2.2 + Math.sin(r * 0.25) * 1.4;
    h += ridgeT * ridgeT * 24 + ridgeT * crag;
  }

  return h;
}

export function getBiomeAt(x: number, z: number): BiomeType {
  if (dist2D(x, z, 0, -64) < 23) return 'citadel';
  if (dist2D(x, z, 42, -16) < 24) return 'ruins';
  if (dist2D(x, z, -36, 16) < 23) return 'lake';
  if (dist2D(x, z, 0, 8) < 17) return 'sanctuary';
  return 'woods';
}

export function getBiomeLabel(biome: BiomeType): string {
  switch (biome) {
    case 'sanctuary':
      return 'Sunwatch Sanctuary';
    case 'lake':
      return 'Lake Veridian';
    case 'ruins':
      return 'Sunken Aqueducts';
    case 'citadel':
      return 'Eclipse Citadel';
    default:
      return 'Whispering Woods';
  }
}

export function isOnRoad(x: number, z: number): number {
  // Main north-south stone causeway from Sanctuary (0, 8) to Citadel (0, -64)
  if (z <= 12 && z >= -52 && Math.abs(x) < 4.5) {
    return 1 - smoothstep(2.0, 4.5, Math.abs(x));
  }
  // West fork toward Lake Veridian (-36, 16)
  const dWest = pointToSegmentDist(x, z, 0, 8, -22, 16);
  if (dWest < 3.6) return 1 - smoothstep(1.6, 3.6, dWest);
  // East fork toward Sunken Ruins (42, -16)
  const dEast = pointToSegmentDist(x, z, 0, 4, 34, -14);
  if (dEast < 3.8) return 1 - smoothstep(1.8, 3.8, dEast);
  return 0;
}

function pointToSegmentDist(px: number, pz: number, x1: number, z1: number, x2: number, z2: number): number {
  const dx = x2 - x1;
  const dz = z2 - z1;
  const lenSq = dx * dx + dz * dz;
  if (lenSq === 0) return dist2D(px, pz, x1, z1);
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (pz - z1) * dz) / lenSq));
  return dist2D(px, pz, x1 + t * dx, z1 + t * dz);
}

export function buildTerrainMesh(textures: ProceduralTextureSet): THREE.Mesh {
  const size = (WORLD_RADIUS + 26) * 2;
  const segs = 160;
  const geo = new THREE.PlaneGeometry(size, size, segs, segs);
  geo.rotateX(-Math.PI / 2);

  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const cTmp = new THREE.Color();

  const colGrass = new THREE.Color(0x3f5e36);
  const colMoss = new THREE.Color(0x2d4a2f);
  const colSand = new THREE.Color(0x8e7c5b);
  const colStone = new THREE.Color(0x69645c);
  const colObsidian = new THREE.Color(0x322d36);
  const colCliff = new THREE.Color(0x4b4640);

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const y = groundHeightAt(x, z);
    pos.setY(i, y);

    const biome = getBiomeAt(x, z);
    const roadW = isOnRoad(x, z);
    const r = Math.sqrt(x * x + z * z);

    cTmp.copy(colGrass);
    // Subtle organic meadow variation
    const n = (Math.sin(x * 0.19) * Math.cos(z * 0.17) + 1) * 0.5;
    cTmp.lerp(colMoss, n * 0.55);

    if (y < WATER_LEVEL + 0.55) {
      const shoreT = smoothstep(WATER_LEVEL + 0.55, WATER_LEVEL - 0.6, y);
      cTmp.lerp(colSand, shoreT * 0.9);
    }

    if (biome === 'sanctuary' || biome === 'ruins') {
      cTmp.lerp(colStone, 0.55);
    } else if (biome === 'citadel') {
      cTmp.lerp(colObsidian, 0.85);
    }

    if (roadW > 0) {
      cTmp.lerp(colStone, roadW * 0.82);
    }

    if (r > PLAYABLE_RADIUS - 3 || y > 4.6) {
      const cliffT = smoothstep(4.2, 10.5, y);
      cTmp.lerp(colCliff, Math.min(1, cliffT + smoothstep(PLAYABLE_RADIUS - 3, WORLD_RADIUS, r) * 0.8));
    }

    colors[i * 3] = cTmp.r;
    colors[i * 3 + 1] = cTmp.g;
    colors[i * 3 + 2] = cTmp.b;
  }

  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();

  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    map: textures.terrainColor,
    bumpMap: textures.terrainBump,
    bumpScale: 0.22,
    roughness: 0.88,
    metalness: 0.04,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  return mesh;
}

export interface WaterUniforms {
  uTime: { value: number };
  uSunDir: { value: THREE.Vector3 };
  uSkyColor: { value: THREE.Color };
}

export function buildLakeWater(textures: ProceduralTextureSet): {
  mesh: THREE.Mesh;
  uniforms: WaterUniforms;
} {
  const uniforms: WaterUniforms = {
    uTime: { value: 0 },
    uSunDir: { value: new THREE.Vector3(0.4, 0.6, 0.4) },
    uSkyColor: { value: new THREE.Color(0x6ea8cc) },
  };

  const geo = new THREE.CircleGeometry(24, 48);
  geo.rotateX(-Math.PI / 2);

  const mat = new THREE.MeshPhysicalMaterial({
    color: 0x1d5b6e,
    roughness: 0.14,
    metalness: 0.15,
    clearcoat: 0.9,
    clearcoatRoughness: 0.12,
    bumpMap: textures.waterBump,
    bumpScale: 0.08,
    transparent: true,
    opacity: 0.86,
  });

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uniforms.uTime;
    shader.vertexShader =
      `uniform float uTime;\n` +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         float w1 = sin(position.x * 0.55 + uTime * 1.9) * 0.045;
         float w2 = cos(position.z * 0.65 - uTime * 1.5) * 0.035;
         transformed.y += w1 + w2;`,
      );
  };

  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(-36, WATER_LEVEL, 16);
  mesh.receiveShadow = true;
  return { mesh, uniforms };
}

export interface WindUniforms {
  uTime: { value: number };
  uWind: { value: number };
}

export function buildAnimatedGrass(isSoftwareGl: boolean): {
  mesh: THREE.InstancedMesh;
  uniforms: WindUniforms;
} {
  const uniforms: WindUniforms = {
    uTime: { value: 0 },
    uWind: { value: 1.0 },
  };
  const count = isSoftwareGl ? 700 : 1800;
  const bladeGeo = new THREE.PlaneGeometry(0.14, 0.56, 1, 3);
  bladeGeo.translate(0, 0.28, 0);

  const mat = new THREE.MeshStandardMaterial({
    color: 0x528044,
    roughness: 0.86,
    metalness: 0.02,
    side: THREE.DoubleSide,
  });

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uniforms.uTime;
    shader.uniforms.uWind = uniforms.uWind;
    shader.vertexShader =
      `uniform float uTime;\nuniform float uWind;\n` +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         float hFactor = clamp(position.y / 0.56, 0.0, 1.0);
         vec3 instPos = vec3(0.0);
         #ifdef USE_INSTANCING
           instPos = instanceMatrix[3].xyz;
         #endif
         float sway = sin(uTime * (2.2 + uWind * 1.1) + instPos.x * 0.45 + instPos.z * 0.35) * 0.18 * uWind * hFactor * hFactor;
         transformed.x += sway;
         transformed.z += cos(uTime * 1.8 + instPos.z * 0.5) * 0.08 * uWind * hFactor * hFactor;`,
      );
  };

  const mesh = new THREE.InstancedMesh(bladeGeo, mat, count);
  mesh.receiveShadow = true;
  const dummy = new THREE.Object3D();
  const tint = new THREE.Color();
  let placed = 0;
  let tries = 0;

  while (placed < count && tries < count * 8) {
    tries++;
    const r = 10 + Math.random() * 68;
    const a = Math.random() * Math.PI * 2;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    const y = groundHeightAt(x, z);
    const biome = getBiomeAt(x, z);
    if (biome === 'citadel' || biome === 'sanctuary' || y < WATER_LEVEL + 0.35 || isOnRoad(x, z) > 0.35) continue;

    dummy.position.set(x, y - 0.04, z);
    dummy.rotation.set(0, Math.random() * Math.PI * 2, 0);
    const s = 0.75 + Math.random() * 0.75;
    dummy.scale.set(s, s * (0.85 + Math.random() * 0.45), s);
    dummy.updateMatrix();
    mesh.setMatrixAt(placed, dummy.matrix);
    tint.setHSL(0.28 + (Math.random() - 0.5) * 0.06, 0.48, 0.28 + Math.random() * 0.12);
    mesh.setColorAt(placed, tint);
    placed++;
  }
  mesh.count = placed;
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.computeBoundingSphere();

  return { mesh, uniforms };
}

export function createWavingBanner(colorHex: number, height = 4.2): {
  group: THREE.Group;
  uniforms: WindUniforms;
} {
  const uniforms: WindUniforms = {
    uTime: { value: 0 },
    uWind: { value: 1.0 },
  };
  const group = new THREE.Group();
  const pole = new THREE.Mesh(
    new THREE.CylinderGeometry(0.055, 0.07, height, 8),
    new THREE.MeshStandardMaterial({ color: 0x78716c, roughness: 0.4, metalness: 0.75 }),
  );
  pole.position.y = height / 2;
  pole.castShadow = true;

  const finial = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.14, 0),
    new THREE.MeshStandardMaterial({ color: 0xeab308, emissive: 0xd97706, emissiveIntensity: 0.6, metalness: 0.88, roughness: 0.2 }),
  );
  finial.position.y = height + 0.14;

  const clothGeo = new THREE.PlaneGeometry(1.5, 0.82, 10, 4);
  clothGeo.translate(0.75, 0, 0);
  const clothMat = new THREE.MeshStandardMaterial({
    color: colorHex,
    roughness: 0.75,
    side: THREE.DoubleSide,
  });
  clothMat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uniforms.uTime;
    shader.uniforms.uWind = uniforms.uWind;
    shader.vertexShader =
      `uniform float uTime;\nuniform float uWind;\n` +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         float distPin = clamp(position.x / 1.5, 0.0, 1.0);
         transformed.z += sin(position.x * 4.5 - uTime * (4.2 + uWind * 2.0)) * 0.16 * uWind * distPin;
         transformed.y += cos(position.x * 3.2 - uTime * 3.4) * 0.05 * uWind * distPin;`,
      );
  };
  const cloth = new THREE.Mesh(clothGeo, clothMat);
  cloth.position.set(0.05, height - 0.55, 0);
  cloth.castShadow = true;

  group.add(pole, finial, cloth);
  return { group, uniforms };
}

