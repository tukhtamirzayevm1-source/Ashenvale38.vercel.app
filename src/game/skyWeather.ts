import * as THREE from 'three';
import type { WeatherType } from '../types/game';
import { soundEngine } from '../audio/soundEngine';

const _zenithCol = new THREE.Color();
const _horizonCol = new THREE.Color();
const _sunCol = new THREE.Color();
const _fogCol = new THREE.Color();

export class SkyWeatherSystem {
  public skyMesh: THREE.Mesh;
  public sunLight: THREE.DirectionalLight;
  public hemiLight: THREE.HemisphereLight;
  public rimLight: THREE.DirectionalLight;
  public sunDir = new THREE.Vector3(0.4, 0.7, 0.5);
  public horizonColor = new THREE.Color(0x9ec4db);

  private skyMat: THREE.ShaderMaterial;
  private cloudsGroup: THREE.Group;
  private cloudMat: THREE.MeshStandardMaterial;
  private cloudClusters: { group: THREE.Group; speed: number; baseZ: number }[] = [];

  private rainInstanced: THREE.InstancedMesh;
  private rainPositions: Float32Array;
  private rainCount = 450;

  private emberPoints: THREE.Points;
  private emberPositions: Float32Array;
  private emberCount = 160;

  private lightningTimer = 5;
  private lightningFlash = 0;
  private mapTintOverride: { zenith: THREE.Color; horizon: THREE.Color } | null = null;

  private dummy = new THREE.Object3D();

  public setMapTintOverride(zenithHex: number, horizonHex: number): void {
    this.mapTintOverride = {
      zenith: new THREE.Color(zenithHex),
      horizon: new THREE.Color(horizonHex),
    };
  }

  public clearMapTintOverride(): void {
    this.mapTintOverride = null;
  }

  public getWindStrength(weather: WeatherType): number {
    if (weather === 'storm') return 2.45;
    if (weather === 'dust') return 2.15;
    if (weather === 'rain') return 1.55;
    if (weather === 'snow') return 1.25;
    return 0.85;
  }

  public isLowVisibility(timeOfDay: number, weather: WeatherType): boolean {
    const sunAngle = (timeOfDay - 0.25) * Math.PI * 2;
    const sunY = Math.sin(sunAngle);
    return sunY < 0.08 || weather === 'fog' || weather === 'storm' || weather === 'mist';
  }

  constructor(scene: THREE.Scene, isSoftwareGl: boolean) {
    // 1. Procedural Skybox Dome
    const skyGeo = new THREE.SphereGeometry(260, 32, 20);
    this.skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        uZenith: { value: new THREE.Color(0x1f4f82) },
        uHorizon: { value: new THREE.Color(0x9ec4db) },
        uSunDir: { value: new THREE.Vector3(0, 1, 0) },
        uSunColor: { value: new THREE.Color(0xfff1cc) },
        uNightFactor: { value: 0 },
        uTime: { value: 0 },
      },
      vertexShader: `
        varying vec3 vWorldDir;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldDir = normalize(position);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform vec3 uZenith;
        uniform vec3 uHorizon;
        uniform vec3 uSunDir;
        uniform vec3 uSunColor;
        uniform float uNightFactor;
        uniform float uTime;
        varying vec3 vWorldDir;

        float hash(vec3 p) {
          p = fract(p * 0.3183099 + 0.1);
          p *= 17.0;
          return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
        }

        void main() {
          vec3 dir = normalize(vWorldDir);
          float h = clamp(dir.y, 0.0, 1.0);
          vec3 col = mix(uHorizon, uZenith, pow(h, 0.52));

          // Sun disc & corona glow
          float sunDot = max(dot(dir, normalize(uSunDir)), 0.0);
          col += uSunColor * pow(sunDot, 12.0) * 0.45;
          col += uSunColor * smoothstep(0.996, 0.9992, sunDot) * 2.2;

          // Moon opposite sun at night
          float moonDot = max(dot(dir, normalize(-uSunDir)), 0.0);
          col += vec3(0.65, 0.78, 1.0) * pow(moonDot, 24.0) * 0.25 * uNightFactor;
          col += vec3(0.9, 0.95, 1.0) * smoothstep(0.997, 0.9994, moonDot) * 1.1 * uNightFactor;

          // Twinkling Stars at night
          if (uNightFactor > 0.05 && dir.y > 0.02) {
            vec3 cell = floor(dir * 190.0);
            float s = hash(cell);
            if (s > 0.992) {
              float twinkle = 0.65 + 0.35 * sin(uTime * 2.6 + s * 100.0);
              col += vec3(0.9, 0.94, 1.0) * twinkle * uNightFactor * smoothstep(0.02, 0.25, dir.y);
            }
          }

          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    this.skyMesh = new THREE.Mesh(skyGeo, this.skyMat);
    scene.add(this.skyMesh);

    // 2. Three-Point Dynamic Sun/Moon & Hemisphere GI Rig
    this.hemiLight = new THREE.HemisphereLight(0x88bbee, 0x3b3326, 0.85);
    scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xfff0d6, 2.1);
    this.sunLight.position.set(30, 50, 25);
    this.sunLight.castShadow = !isSoftwareGl;
    this.sunLight.shadow.mapSize.set(isSoftwareGl ? 512 : 2048, isSoftwareGl ? 512 : 2048);
    const d = 34;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.camera.near = 1;
    this.sunLight.shadow.camera.far = 140;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.025;
    scene.add(this.sunLight);
    scene.add(this.sunLight.target);

    this.rimLight = new THREE.DirectionalLight(0x60a5fa, 0.55);
    this.rimLight.position.set(-30, 20, -30);
    scene.add(this.rimLight);

    scene.fog = new THREE.FogExp2(0x9ec4db, 0.0075);

    // 3. Volumetric-Style Layered Cloud Clusters
    this.cloudsGroup = new THREE.Group();
    this.cloudMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.95,
      metalness: 0.0,
      transparent: true,
      opacity: 0.82,
    });
    const puffGeo = new THREE.IcosahedronGeometry(1, 1);

    for (let c = 0; c < 18; c++) {
      const cluster = new THREE.Group();
      const puffs = 4 + (c % 4);
      for (let p = 0; p < puffs; p++) {
        const m = new THREE.Mesh(puffGeo, this.cloudMat);
        m.position.set((p - puffs / 2) * 4.2 + (Math.random() - 0.5) * 2, (Math.random() - 0.5) * 1.4, (Math.random() - 0.5) * 3.5);
        m.scale.set(4.5 + Math.random() * 3.5, 1.8 + Math.random() * 1.2, 3.6 + Math.random() * 2.5);
        cluster.add(m);
      }
      const x = (Math.random() - 0.5) * 220;
      const z = (Math.random() - 0.5) * 220;
      cluster.position.set(x, 38 + Math.random() * 14, z);
      this.cloudsGroup.add(cluster);
      this.cloudClusters.push({ group: cluster, speed: 0.8 + Math.random() * 1.1, baseZ: z });
    }
    scene.add(this.cloudsGroup);

    // 4. Rain Instanced Streaks
    const rainGeo = new THREE.CylinderGeometry(0.015, 0.015, 1.35, 4);
    const rainMat = new THREE.MeshBasicMaterial({
      color: 0xcbe4ff,
      transparent: true,
      opacity: 0.45,
      depthWrite: false,
    });
    this.rainInstanced = new THREE.InstancedMesh(rainGeo, rainMat, this.rainCount);
    this.rainInstanced.frustumCulled = false;
    this.rainInstanced.visible = false;
    this.rainPositions = new Float32Array(this.rainCount * 3);
    for (let i = 0; i < this.rainCount; i++) {
      this.rainPositions[i * 3] = (Math.random() - 0.5) * 44;
      this.rainPositions[i * 3 + 1] = Math.random() * 24;
      this.rainPositions[i * 3 + 2] = (Math.random() - 0.5) * 44;
    }
    scene.add(this.rainInstanced);

    // 5. Ambient Embers / Wisps / Snowflakes / Dust Storm Motes
    const eGeo = new THREE.BufferGeometry();
    this.emberPositions = new Float32Array(this.emberCount * 3);
    for (let i = 0; i < this.emberCount; i++) {
      this.emberPositions[i * 3] = (Math.random() - 0.5) * 40;
      this.emberPositions[i * 3 + 1] = Math.random() * 14;
      this.emberPositions[i * 3 + 2] = (Math.random() - 0.5) * 40;
    }
    eGeo.setAttribute('position', new THREE.BufferAttribute(this.emberPositions, 3));
    const eMat = new THREE.PointsMaterial({
      color: 0xffd166,
      size: 0.24,
      transparent: true,
      opacity: 0.8,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.emberPoints = new THREE.Points(eGeo, eMat);
    this.emberPoints.frustumCulled = false;
    scene.add(this.emberPoints);
  }

  public update(
    dt: number,
    elapsed: number,
    timeOfDay: number,
    weather: WeatherType,
    playerPos: THREE.Vector3,
    scene: THREE.Scene,
  ): void {
    // Keep sky dome centered on player
    this.skyMesh.position.copy(playerPos);
    this.skyMat.uniforms.uTime.value = elapsed;

    // Sun orbital arc: timeOfDay 0.25 = sunrise, 0.5 = noon, 0.75 = sunset, 0/1 = midnight
    const sunAngle = (timeOfDay - 0.25) * Math.PI * 2;
    const sunY = Math.sin(sunAngle);
    const sunX = Math.cos(sunAngle) * 0.85;
    const sunZ = 0.42;
    this.sunDir.set(sunX, sunY, sunZ).normalize();
    this.skyMat.uniforms.uSunDir.value.copy(this.sunDir);

    const dayFactor = THREE.MathUtils.clamp((sunY + 0.15) / 0.45, 0, 1);
    const sunsetFactor = Math.exp(-Math.pow((sunY - 0.04) / 0.2, 2));
    const nightFactor = 1 - dayFactor;

    this.skyMat.uniforms.uNightFactor.value = nightFactor;

    // Sky colors across Dawn -> Noon -> Sunset -> Night
    _zenithCol.setRGB(0.06, 0.09, 0.18).lerp(new THREE.Color(0x1f5b96), dayFactor);
    _horizonCol.setRGB(0.11, 0.14, 0.23).lerp(new THREE.Color(0x98c4de), dayFactor);
    if (sunsetFactor > 0.02) {
      _zenithCol.lerp(new THREE.Color(0x4b3b69), sunsetFactor * 0.55);
      _horizonCol.lerp(new THREE.Color(0xf48c5b), sunsetFactor * 0.75);
    }

    if (this.mapTintOverride) {
      _zenithCol.lerp(this.mapTintOverride.zenith, 0.72);
      _horizonCol.lerp(this.mapTintOverride.horizon, 0.72);
    }

    const isRainy = weather === 'rain' || weather === 'storm';
    const isFoggy = weather === 'mist' || weather === 'fog';

    // Weather adjustments
    if (weather === 'storm') {
      _zenithCol.lerp(new THREE.Color(0x1a2029), 0.78);
      _horizonCol.lerp(new THREE.Color(0x3a4654), 0.78);
    } else if (weather === 'rain') {
      _zenithCol.lerp(new THREE.Color(0x28323e), 0.7);
      _horizonCol.lerp(new THREE.Color(0x4a5763), 0.72);
    } else if (isFoggy) {
      _horizonCol.lerp(new THREE.Color(0xb8c6cf), weather === 'fog' ? 0.68 : 0.55);
    } else if (weather === 'snow') {
      _zenithCol.lerp(new THREE.Color(0x607c99), 0.55);
      _horizonCol.lerp(new THREE.Color(0xd7e6f2), 0.7);
    } else if (weather === 'dust') {
      _zenithCol.lerp(new THREE.Color(0x875c34), 0.65);
      _horizonCol.lerp(new THREE.Color(0xd9a264), 0.78);
    } else if (weather === 'ashfall') {
      _zenithCol.lerp(new THREE.Color(0x2d1e24), 0.65);
      _horizonCol.lerp(new THREE.Color(0x6b3a34), 0.65);
    }

    _sunCol.set(0xfff1cc).lerp(new THREE.Color(0xff7d3b), sunsetFactor * 0.85);
    this.skyMat.uniforms.uZenith.value.copy(_zenithCol);
    this.skyMat.uniforms.uHorizon.value.copy(_horizonCol);
    this.skyMat.uniforms.uSunColor.value.copy(_sunCol);
    this.horizonColor.copy(_horizonCol);

    // Move Sun DirectionalLight tightly around player for razor-sharp shadows
    const activeLightDir = sunY > -0.08 ? this.sunDir : this.sunDir.clone().negate();
    this.sunLight.position.copy(playerPos).addScaledVector(activeLightDir, 55);
    this.sunLight.target.position.copy(playerPos);
    this.sunLight.target.updateMatrixWorld();

    // Lightning flash during rain / storm
    if (isRainy) {
      this.lightningTimer -= dt * (weather === 'storm' ? 1.8 : 0.85);
      if (this.lightningTimer <= 0) {
        this.lightningFlash = weather === 'storm' ? 1.35 : 0.9;
        this.lightningTimer = (weather === 'storm' ? 4.5 : 8) + Math.random() * 9;
        soundEngine.playThunder();
      }
      this.lightningFlash = Math.max(0, this.lightningFlash - dt * 3.5);
    } else {
      this.lightningFlash = 0;
    }

    const sunIntensity =
      (sunY > -0.05 ? 0.85 + dayFactor * 1.6 : 0.45) *
      (weather === 'storm' ? 0.42 : weather === 'rain' ? 0.56 : weather === 'dust' ? 0.8 : weather === 'ashfall' ? 0.7 : 1.0) +
      this.lightningFlash * 3.8;
    this.sunLight.intensity = sunIntensity;
    this.sunLight.color
      .copy(sunY > -0.05 ? _sunCol : new THREE.Color(0x7aa4d6))
      .lerp(new THREE.Color(0xffffff), Math.min(1, this.lightningFlash * 0.8));

    // Hemisphere GI fill
    this.hemiLight.color.copy(_zenithCol).lerp(new THREE.Color(0xffffff), 0.35);
    this.hemiLight.groundColor.set(0x2a241d).lerp(new THREE.Color(0x524838), dayFactor);
    this.hemiLight.intensity = 0.44 + dayFactor * 0.52 + this.lightningFlash * 0.65;

    // Fog density & color
    if (scene.fog instanceof THREE.FogExp2) {
      _fogCol.copy(_horizonCol);
      scene.fog.color.copy(_fogCol);
      const targetDensity =
        weather === 'fog'
          ? 0.024
          : weather === 'mist'
            ? 0.017
            : weather === 'dust'
              ? 0.018
              : weather === 'storm'
                ? 0.015
                : weather === 'snow'
                  ? 0.014
                  : weather === 'rain'
                    ? 0.013
                    : weather === 'ashfall'
                      ? 0.012
                      : 0.0055;
      scene.fog.density = THREE.MathUtils.damp(scene.fog.density, targetDensity, 2.5, dt);
    }

    // Cloud movement & tint
    this.cloudMat.color.copy(_horizonCol).lerp(new THREE.Color(0xffffff), 0.45 * dayFactor);
    this.cloudMat.opacity = isRainy ? 0.92 : weather === 'clear' || weather === 'sunny' ? 0.68 : 0.84;
    for (const c of this.cloudClusters) {
      c.group.position.x += c.speed * (weather === 'storm' || weather === 'dust' ? 2.2 : 1.0) * dt;
      if (c.group.position.x > 125) c.group.position.x = -125;
    }

    // Rain / Storm animation
    this.rainInstanced.visible = isRainy;
    if (isRainy) {
      const speedMult = weather === 'storm' ? 1.35 : 1.0;
      for (let i = 0; i < this.rainCount; i++) {
        const idx = i * 3;
        this.rainPositions[idx + 1] -= 28 * speedMult * dt;
        this.rainPositions[idx] -= (weather === 'storm' ? 6.5 : 3.2) * dt;
        if (this.rainPositions[idx + 1] < -2) {
          this.rainPositions[idx] = (Math.random() - 0.5) * 44;
          this.rainPositions[idx + 1] = 20 + Math.random() * 6;
          this.rainPositions[idx + 2] = (Math.random() - 0.5) * 44;
        }
        this.dummy.position.set(
          playerPos.x + this.rainPositions[idx],
          playerPos.y + this.rainPositions[idx + 1],
          playerPos.z + this.rainPositions[idx + 2],
        );
        this.dummy.rotation.set(0, 0, weather === 'storm' ? -0.22 : -0.11);
        this.dummy.updateMatrix();
        this.rainInstanced.setMatrixAt(i, this.dummy.matrix);
      }
      this.rainInstanced.instanceMatrix.needsUpdate = true;
    }

    // Ambient Fireflies / Snow / Dust Storm / Pollen / Ashfall
    const eMat = this.emberPoints.material as THREE.PointsMaterial;
    if (weather === 'snow') {
      this.emberPoints.visible = true;
      eMat.color.setHex(0xf0f9ff);
      eMat.size = 0.28;
    } else if (weather === 'dust') {
      this.emberPoints.visible = true;
      eMat.color.setHex(0xeab375);
      eMat.size = 0.34;
    } else if (weather === 'ashfall') {
      this.emberPoints.visible = true;
      eMat.color.setHex(0xff7847);
      eMat.size = 0.26;
    } else if (nightFactor > 0.35 && !isRainy) {
      this.emberPoints.visible = true;
      eMat.color.setHex(0xa3e635);
      eMat.size = 0.22;
    } else if (isFoggy || weather === 'sunny') {
      this.emberPoints.visible = true;
      eMat.color.setHex(0xfde68a);
      eMat.size = 0.18;
    } else {
      this.emberPoints.visible = false;
    }

    if (this.emberPoints.visible) {
      const posAttr = this.emberPoints.geometry.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < this.emberCount; i++) {
        const idx = i * 3;
        const driftY =
          weather === 'snow'
            ? -2.8 * dt
            : weather === 'ashfall'
              ? -1.9 * dt
              : weather === 'dust'
                ? Math.sin(elapsed * 2 + i) * 0.7 * dt
                : Math.sin(elapsed * 1.4 + i) * 0.4 * dt;
        const driftX =
          weather === 'dust'
            ? 8.5 * dt
            : weather === 'snow'
              ? Math.sin(elapsed * 1.8 + i) * 1.4 * dt
              : Math.sin(elapsed + i * 0.7) * 0.6 * dt;
        this.emberPositions[idx] += driftX;
        this.emberPositions[idx + 1] += driftY;
        this.emberPositions[idx + 2] += Math.cos(elapsed * 0.8 + i * 0.5) * 0.6 * dt;
        if (this.emberPositions[idx] > 20 || this.emberPositions[idx] < -20) {
          this.emberPositions[idx] = -20;
        }
        if (this.emberPositions[idx + 1] < -1 || this.emberPositions[idx + 1] > 16) {
          this.emberPositions[idx] = (Math.random() - 0.5) * 38;
          this.emberPositions[idx + 1] = weather === 'ashfall' || weather === 'snow' ? 14 : 1 + Math.random() * 6;
          this.emberPositions[idx + 2] = (Math.random() - 0.5) * 38;
        }
        posAttr.setXYZ(
          i,
          playerPos.x + this.emberPositions[idx],
          playerPos.y + this.emberPositions[idx + 1],
          playerPos.z + this.emberPositions[idx + 2],
        );
      }
      posAttr.needsUpdate = true;
    }
  }
}
