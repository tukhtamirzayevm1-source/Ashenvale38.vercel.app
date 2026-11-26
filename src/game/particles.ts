import * as THREE from 'three';
import type { ProceduralTextureSet } from './textures';

interface ParticleSlot {
  active: boolean;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  age: number;
  life: number;
  size: number;
  gravity: number;
  color: THREE.Color;
  fadeOut: boolean;
}

interface ShockwaveRing {
  mesh: THREE.Mesh;
  age: number;
  life: number;
  maxRadius: number;
}

interface SlashRibbon {
  mesh: THREE.Mesh;
  age: number;
  life: number;
}

interface MuzzleFlash {
  mesh: THREE.Mesh;
  light: THREE.PointLight;
  age: number;
  life: number;
}

interface TumblingPiece {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  rotVel: THREE.Vector3;
  floorY: number;
  age: number;
  life: number;
  bounces: number;
  isLeaf?: boolean;
}

export class ParticleSystem {
  private pool: ParticleSlot[] = [];
  private maxParticles = 360;
  private geometry: THREE.BufferGeometry;
  private posAttr: THREE.BufferAttribute;
  private colAttr: THREE.BufferAttribute;
  private points: THREE.Points;

  private rings: ShockwaveRing[] = [];
  private slashes: SlashRibbon[] = [];
  private flashes: MuzzleFlash[] = [];
  private pieces: TumblingPiece[] = [];
  private scene: THREE.Scene;

  private casingGeo: THREE.CylinderGeometry;
  private debrisGeo: THREE.BoxGeometry;
  private leafGeo: THREE.PlaneGeometry;
  private flashGeo: THREE.OctahedronGeometry;

  constructor(scene: THREE.Scene, textures: ProceduralTextureSet) {
    this.scene = scene;
    for (let i = 0; i < this.maxParticles; i++) {
      this.pool.push({
        active: false,
        pos: new THREE.Vector3(0, -500, 0),
        vel: new THREE.Vector3(),
        age: 0,
        life: 1,
        size: 1,
        gravity: 0,
        color: new THREE.Color(1, 1, 1),
        fadeOut: true,
      });
    }

    const positions = new Float32Array(this.maxParticles * 3);
    const colors = new Float32Array(this.maxParticles * 3);
    for (let i = 0; i < this.maxParticles; i++) {
      positions[i * 3 + 1] = -500;
    }

    this.geometry = new THREE.BufferGeometry();
    this.posAttr = new THREE.BufferAttribute(positions, 3);
    this.colAttr = new THREE.BufferAttribute(colors, 3);
    this.geometry.setAttribute('position', this.posAttr);
    this.geometry.setAttribute('color', this.colAttr);

    const mat = new THREE.PointsMaterial({
      size: 0.55,
      map: textures.softParticle,
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    this.points = new THREE.Points(this.geometry, mat);
    this.points.frustumCulled = false;
    scene.add(this.points);

    this.casingGeo = new THREE.CylinderGeometry(0.025, 0.025, 0.11, 6);
    this.debrisGeo = new THREE.BoxGeometry(0.24, 0.08, 0.12);
    this.leafGeo = new THREE.PlaneGeometry(0.14, 0.08);
    this.flashGeo = new THREE.OctahedronGeometry(0.22, 0);
  }

  public spawnBurst(
    origin: THREE.Vector3,
    count: number,
    colorHex: number,
    speed = 4.5,
    life = 0.55,
    gravity = -9.8,
  ): void {
    let spawned = 0;
    for (let i = 0; i < this.maxParticles && spawned < count; i++) {
      const p = this.pool[i];
      if (!p.active) {
        p.active = true;
        p.pos.copy(origin);
        const theta = Math.random() * Math.PI * 2;
        const phi = Math.random() * Math.PI * 0.65;
        const spd = speed * (0.4 + Math.random() * 0.8);
        p.vel.set(
          Math.sin(phi) * Math.cos(theta) * spd,
          Math.cos(phi) * spd * 0.9 + 1.2,
          Math.sin(phi) * Math.sin(theta) * spd,
        );
        p.age = 0;
        p.life = life * (0.7 + Math.random() * 0.5);
        p.gravity = gravity;
        p.color.setHex(colorHex);
        p.fadeOut = true;
        spawned++;
      }
    }
  }

  public spawnFireSmoke(origin: THREE.Vector3, isSmoke = false): void {
    for (let i = 0; i < this.maxParticles; i++) {
      const p = this.pool[i];
      if (!p.active) {
        p.active = true;
        p.pos.set(
          origin.x + (Math.random() - 0.5) * 0.35,
          origin.y + (isSmoke ? 0.9 : 0.2),
          origin.z + (Math.random() - 0.5) * 0.35,
        );
        p.vel.set((Math.random() - 0.5) * 0.45, isSmoke ? 1.8 + Math.random() * 0.9 : 2.1 + Math.random() * 1.1, (Math.random() - 0.5) * 0.45);
        p.age = 0;
        p.life = isSmoke ? 1.3 : 0.55;
        p.gravity = 0.6;
        p.color.setHex(isSmoke ? 0x6b7280 : Math.random() > 0.4 ? 0xff7b29 : 0xfacc15);
        p.fadeOut = true;
        break;
      }
    }
  }

  public spawnMuzzleFlash(pos: THREE.Vector3, colorHex = 0x7dd3fc): void {
    const mat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(this.flashGeo, mat);
    mesh.position.copy(pos);
    mesh.rotation.set(Math.random() * 3, Math.random() * 3, Math.random() * 3);
    const light = new THREE.PointLight(colorHex, 3.8, 7.5, 2);
    light.position.copy(pos);
    this.scene.add(mesh, light);
    this.flashes.push({ mesh, light, age: 0, life: 0.11 });
  }

  public spawnCasingEjection(pos: THREE.Vector3, rightX: number, rightZ: number, floorY: number, colorHex = 0xfde047): void {
    if (this.pieces.length > 48) return;
    const mat = new THREE.MeshStandardMaterial({
      color: colorHex,
      emissive: colorHex,
      emissiveIntensity: 0.9,
      roughness: 0.25,
      metalness: 0.85,
      transparent: true,
      opacity: 1,
    });
    const mesh = new THREE.Mesh(this.casingGeo, mat);
    mesh.position.copy(pos);
    this.scene.add(mesh);
    this.pieces.push({
      mesh,
      vel: new THREE.Vector3(rightX * (2.6 + Math.random() * 1.2), 2.8 + Math.random() * 1.1, rightZ * (2.6 + Math.random() * 1.2)),
      rotVel: new THREE.Vector3(12, 16, 9),
      floorY,
      age: 0,
      life: 1.2,
      bounces: 0,
    });
  }

  public spawnCrateDebris(pos: THREE.Vector3, floorY: number, count = 7): void {
    for (let i = 0; i < count && this.pieces.length < 56; i++) {
      const mat = new THREE.MeshStandardMaterial({
        color: i % 3 === 0 ? 0x4b5563 : 0x8b5e3c,
        roughness: i % 3 === 0 ? 0.35 : 0.85,
        metalness: i % 3 === 0 ? 0.8 : 0.05,
        transparent: true,
        opacity: 1,
      });
      const mesh = new THREE.Mesh(this.debrisGeo, mat);
      mesh.position.set(pos.x + (Math.random() - 0.5) * 0.6, pos.y + 0.5 + Math.random() * 0.4, pos.z + (Math.random() - 0.5) * 0.6);
      const ang = Math.random() * Math.PI * 2;
      const spd = 2.2 + Math.random() * 3.8;
      this.scene.add(mesh);
      this.pieces.push({
        mesh,
        vel: new THREE.Vector3(Math.cos(ang) * spd, 3.2 + Math.random() * 2.8, Math.sin(ang) * spd),
        rotVel: new THREE.Vector3((Math.random() - 0.5) * 14, (Math.random() - 0.5) * 14, (Math.random() - 0.5) * 14),
        floorY,
        age: 0,
        life: 1.5,
        bounces: 0,
      });
    }
  }

  public spawnFallingLeaf(origin: THREE.Vector3, windStrength = 1, colorHex = 0x588157): void {
    if (this.pieces.length > 52) return;
    const mat = new THREE.MeshBasicMaterial({
      color: colorHex,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.88,
    });
    const mesh = new THREE.Mesh(this.leafGeo, mat);
    mesh.position.set(origin.x + (Math.random() - 0.5) * 26, origin.y + 7 + Math.random() * 6, origin.z + (Math.random() - 0.5) * 26);
    this.scene.add(mesh);
    this.pieces.push({
      mesh,
      vel: new THREE.Vector3(0.8 * windStrength + (Math.random() - 0.5) * 0.8, -1.1 - Math.random() * 0.6, (Math.random() - 0.5) * 0.8),
      rotVel: new THREE.Vector3(2.4, 3.1, 1.8),
      floorY: origin.y - 0.5,
      age: 0,
      life: 3.4,
      bounces: 0,
      isLeaf: true,
    });
  }

  public spawnShockwave(pos: THREE.Vector3, maxRadius: number, colorHex: number, life = 0.48): void {
    const geo = new THREE.RingGeometry(0.65, 1.0, 32);
    geo.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(pos.x, pos.y + 0.08, pos.z);
    mesh.scale.setScalar(0.2);
    this.scene.add(mesh);
    this.rings.push({ mesh, age: 0, life, maxRadius });
  }

  public spawnSlashArc(pos: THREE.Vector3, yaw: number, colorHex: number, heavy: boolean): void {
    const arcGeo = new THREE.RingGeometry(heavy ? 1.35 : 1.05, heavy ? 2.45 : 1.85, 20, 1, -Math.PI * 0.48, Math.PI * 0.96);
    arcGeo.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.88,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const mesh = new THREE.Mesh(arcGeo, mat);
    mesh.position.set(pos.x, pos.y + 1.15, pos.z);
    mesh.rotation.y = yaw + Math.PI / 2;
    mesh.rotation.z = heavy ? 0.12 : (Math.random() - 0.5) * 0.45;
    this.scene.add(mesh);
    this.slashes.push({ mesh, age: 0, life: heavy ? 0.28 : 0.18 });
  }

  public update(dt: number): void {
    for (let i = 0; i < this.maxParticles; i++) {
      const p = this.pool[i];
      if (!p.active) {
        this.posAttr.setXYZ(i, 0, -500, 0);
        continue;
      }
      p.age += dt;
      if (p.age >= p.life) {
        p.active = false;
        this.posAttr.setXYZ(i, 0, -500, 0);
        continue;
      }
      p.vel.y += p.gravity * dt;
      p.pos.addScaledVector(p.vel, dt);
      const t = 1 - p.age / p.life;
      this.posAttr.setXYZ(i, p.pos.x, p.pos.y, p.pos.z);
      this.colAttr.setXYZ(i, p.color.r * t, p.color.g * t, p.color.b * t);
    }
    this.posAttr.needsUpdate = true;
    this.colAttr.needsUpdate = true;

    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i];
      r.age += dt;
      const p = r.age / r.life;
      if (p >= 1) {
        this.scene.remove(r.mesh);
        r.mesh.geometry.dispose();
        (r.mesh.material as THREE.Material).dispose();
        this.rings.splice(i, 1);
      } else {
        const s = THREE.MathUtils.lerp(0.25, r.maxRadius, 1 - Math.pow(1 - p, 2));
        r.mesh.scale.setScalar(s);
        (r.mesh.material as THREE.MeshBasicMaterial).opacity = (1 - p) * 0.85;
      }
    }

    for (let i = this.slashes.length - 1; i >= 0; i--) {
      const s = this.slashes[i];
      s.age += dt;
      const p = s.age / s.life;
      if (p >= 1) {
        this.scene.remove(s.mesh);
        s.mesh.geometry.dispose();
        (s.mesh.material as THREE.Material).dispose();
        this.slashes.splice(i, 1);
      } else {
        s.mesh.scale.setScalar(1 + p * 0.35);
        (s.mesh.material as THREE.MeshBasicMaterial).opacity = (1 - p) * 0.9;
      }
    }

    for (let i = this.flashes.length - 1; i >= 0; i--) {
      const f = this.flashes[i];
      f.age += dt;
      const p = f.age / f.life;
      if (p >= 1) {
        this.scene.remove(f.mesh, f.light);
        (f.mesh.material as THREE.Material).dispose();
        this.flashes.splice(i, 1);
      } else {
        f.mesh.scale.setScalar(1 + p * 1.4);
        f.light.intensity = (1 - p) * 3.8;
        (f.mesh.material as THREE.MeshBasicMaterial).opacity = 1 - p;
      }
    }

    for (let i = this.pieces.length - 1; i >= 0; i--) {
      const pc = this.pieces[i];
      pc.age += dt;
      const p = pc.age / pc.life;
      if (p >= 1) {
        this.scene.remove(pc.mesh);
        (pc.mesh.material as THREE.Material).dispose();
        this.pieces.splice(i, 1);
        continue;
      }
      if (pc.isLeaf) {
        pc.mesh.position.x += (pc.vel.x + Math.sin(pc.age * 4.5 + i) * 0.8) * dt;
        pc.mesh.position.y += pc.vel.y * dt;
        pc.mesh.position.z += (pc.vel.z + Math.cos(pc.age * 3.5 + i) * 0.6) * dt;
      } else {
        pc.vel.y -= 13.5 * dt;
        pc.mesh.position.addScaledVector(pc.vel, dt);
        if (pc.mesh.position.y <= pc.floorY + 0.05) {
          pc.mesh.position.y = pc.floorY + 0.05;
          pc.vel.y = Math.abs(pc.vel.y) * 0.42;
          pc.vel.x *= 0.68;
          pc.vel.z *= 0.68;
          pc.rotVel.multiplyScalar(0.6);
          pc.bounces++;
        }
      }
      pc.mesh.rotation.x += pc.rotVel.x * dt;
      pc.mesh.rotation.y += pc.rotVel.y * dt;
      pc.mesh.rotation.z += pc.rotVel.z * dt;
      if (p > 0.65) {
        (pc.mesh.material as THREE.Material & { opacity: number }).opacity = Math.max(0, (1 - p) / 0.35);
      }
    }
  }
}
