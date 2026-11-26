import * as THREE from 'three';

export interface ProceduralTextureSet {
  terrainColor: THREE.CanvasTexture;
  terrainBump: THREE.CanvasTexture;
  stoneColor: THREE.CanvasTexture;
  stoneBump: THREE.CanvasTexture;
  woodColor: THREE.CanvasTexture;
  metalRoughness: THREE.CanvasTexture;
  waterBump: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  softParticle: THREE.CanvasTexture;
}

function makeCanvas(size: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

function seededRand(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

export function createProceduralTextures(maxAnisotropy: number): ProceduralTextureSet {
  const aniso = Math.min(8, Math.max(1, maxAnisotropy));

  // 1. Terrain organic soil/grass micro-detail (modulated by vertex colors in terrain)
  const [tColCanvas, tColCtx] = makeCanvas(512);
  const [tBmpCanvas, tBmpCtx] = makeCanvas(512);
  const randT = seededRand(101);
  tColCtx.fillStyle = '#cfcfcf';
  tColCtx.fillRect(0, 0, 512, 512);
  tBmpCtx.fillStyle = '#808080';
  tBmpCtx.fillRect(0, 0, 512, 512);

  for (let i = 0; i < 6000; i++) {
    const x = randT() * 512;
    const y = randT() * 512;
    const r = 1 + randT() * 3.5;
    const v = 185 + Math.floor(randT() * 65);
    tColCtx.fillStyle = `rgba(${v},${v},${v},0.35)`;
    tColCtx.beginPath();
    tColCtx.arc(x, y, r, 0, Math.PI * 2);
    tColCtx.fill();

    const bv = 90 + Math.floor(randT() * 90);
    tBmpCtx.fillStyle = `rgba(${bv},${bv},${bv},0.4)`;
    tBmpCtx.fillRect(x, y, r * 1.3, r * 1.3);
  }
  // Subtle organic blades/pebbles
  for (let i = 0; i < 1800; i++) {
    const x = randT() * 512;
    const y = randT() * 512;
    tColCtx.strokeStyle = randT() > 0.5 ? 'rgba(245,245,245,0.22)' : 'rgba(130,130,130,0.25)';
    tColCtx.lineWidth = 1.1;
    tColCtx.beginPath();
    tColCtx.moveTo(x, y);
    tColCtx.lineTo(x + (randT() - 0.5) * 6, y - 3 - randT() * 5);
    tColCtx.stroke();
  }

  const terrainColor = new THREE.CanvasTexture(tColCanvas);
  terrainColor.colorSpace = THREE.SRGBColorSpace;
  terrainColor.wrapS = terrainColor.wrapT = THREE.RepeatWrapping;
  terrainColor.repeat.set(28, 28);
  terrainColor.anisotropy = aniso;

  const terrainBump = new THREE.CanvasTexture(tBmpCanvas);
  terrainBump.wrapS = terrainBump.wrapT = THREE.RepeatWrapping;
  terrainBump.repeat.set(28, 28);
  terrainBump.anisotropy = aniso;

  // 2. Carved Ancient Stone Masonry
  const [sColCanvas, sColCtx] = makeCanvas(512);
  const [sBmpCanvas, sBmpCtx] = makeCanvas(512);
  const randS = seededRand(202);

  sColCtx.fillStyle = '#5c5852';
  sColCtx.fillRect(0, 0, 512, 512);
  sBmpCtx.fillStyle = '#404040';
  sBmpCtx.fillRect(0, 0, 512, 512);

  const rows = 8;
  const rowH = 512 / rows;
  for (let r = 0; r < rows; r++) {
    const cols = r % 2 === 0 ? 4 : 5;
    const offset = r % 2 === 0 ? 0 : -40;
    const colW = 512 / cols;
    for (let c = -1; c <= cols; c++) {
      const bx = c * colW + offset + 3;
      const by = r * rowH + 3;
      const bw = colW - 6;
      const bh = rowH - 6;
      const tone = 115 + Math.floor(randS() * 34);
      sColCtx.fillStyle = `rgb(${tone},${tone - 4},${tone - 9})`;
      sColCtx.fillRect(bx, by, bw, bh);

      // Highlight bevel
      sColCtx.strokeStyle = 'rgba(220,215,205,0.22)';
      sColCtx.lineWidth = 2;
      sColCtx.strokeRect(bx + 1, by + 1, bw - 2, bh - 2);

      // Bump block face
      const bt = 160 + Math.floor(randS() * 50);
      sBmpCtx.fillStyle = `rgb(${bt},${bt},${bt})`;
      sBmpCtx.fillRect(bx, by, bw, bh);
    }
  }
  // Stone surface pitting & moss flecks
  for (let i = 0; i < 3200; i++) {
    const x = randS() * 512;
    const y = randS() * 512;
    const sz = 1 + randS() * 3;
    sColCtx.fillStyle = randS() > 0.88 ? 'rgba(84,108,74,0.28)' : 'rgba(35,33,30,0.16)';
    sColCtx.fillRect(x, y, sz, sz);
    sBmpCtx.fillStyle = randS() > 0.5 ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.18)';
    sBmpCtx.fillRect(x, y, sz, sz);
  }

  const stoneColor = new THREE.CanvasTexture(sColCanvas);
  stoneColor.colorSpace = THREE.SRGBColorSpace;
  stoneColor.wrapS = stoneColor.wrapT = THREE.RepeatWrapping;
  stoneColor.anisotropy = aniso;

  const stoneBump = new THREE.CanvasTexture(sBmpCanvas);
  stoneBump.wrapS = stoneBump.wrapT = THREE.RepeatWrapping;
  stoneBump.anisotropy = aniso;

  // 3. Weathered Wood Planks
  const [wCanvas, wCtx] = makeCanvas(256);
  const randW = seededRand(303);
  wCtx.fillStyle = '#6f4e37';
  wCtx.fillRect(0, 0, 256, 256);
  for (let p = 0; p < 4; p++) {
    const py = p * 64;
    wCtx.fillStyle = `rgb(${102 + Math.floor(randW() * 20)}, ${70 + Math.floor(randW() * 14)}, ${46 + Math.floor(randW() * 10)})`;
    wCtx.fillRect(0, py + 2, 256, 60);
    for (let g = 0; g < 40; g++) {
      wCtx.strokeStyle = randW() > 0.5 ? 'rgba(42,26,15,0.28)' : 'rgba(155,115,82,0.2)';
      wCtx.lineWidth = 1;
      wCtx.beginPath();
      const gy = py + 4 + randW() * 56;
      wCtx.moveTo(0, gy);
      wCtx.bezierCurveTo(85, gy + (randW() - 0.5) * 6, 170, gy + (randW() - 0.5) * 6, 256, gy);
      wCtx.stroke();
    }
  }
  const woodColor = new THREE.CanvasTexture(wCanvas);
  woodColor.colorSpace = THREE.SRGBColorSpace;
  woodColor.wrapS = woodColor.wrapT = THREE.RepeatWrapping;
  woodColor.anisotropy = aniso;

  // 4. Brushed Metal Roughness Map
  const [mCanvas, mCtx] = makeCanvas(256);
  const randM = seededRand(404);
  mCtx.fillStyle = '#555555';
  mCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 650; i++) {
    const y = randM() * 256;
    const v = 55 + Math.floor(randM() * 90);
    mCtx.strokeStyle = `rgba(${v},${v},${v},0.35)`;
    mCtx.beginPath();
    mCtx.moveTo(0, y);
    mCtx.lineTo(256, y + (randM() - 0.5) * 2);
    mCtx.stroke();
  }
  const metalRoughness = new THREE.CanvasTexture(mCanvas);
  metalRoughness.wrapS = metalRoughness.wrapT = THREE.RepeatWrapping;
  metalRoughness.anisotropy = aniso;

  // 5. Water Ripple Bump Texture
  const [wbCanvas, wbCtx] = makeCanvas(256);
  const randWb = seededRand(505);
  wbCtx.fillStyle = '#808080';
  wbCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 160; i++) {
    const cx = randWb() * 256;
    const cy = randWb() * 256;
    const rad = 10 + randWb() * 28;
    const grad = wbCtx.createRadialGradient(cx, cy, 1, cx, cy, rad);
    grad.addColorStop(0, 'rgba(210,210,210,0.35)');
    grad.addColorStop(0.5, 'rgba(90,90,90,0.2)');
    grad.addColorStop(1, 'rgba(128,128,128,0)');
    wbCtx.fillStyle = grad;
    wbCtx.beginPath();
    wbCtx.arc(cx, cy, rad, 0, Math.PI * 2);
    wbCtx.fill();
  }
  const waterBump = new THREE.CanvasTexture(wbCanvas);
  waterBump.wrapS = waterBump.wrapT = THREE.RepeatWrapping;
  waterBump.repeat.set(8, 8);

  // 6. Soft Radial Contact Shadow
  const [csCanvas, csCtx] = makeCanvas(128);
  const csGrad = csCtx.createRadialGradient(64, 64, 4, 64, 64, 60);
  csGrad.addColorStop(0, 'rgba(0,0,0,0.75)');
  csGrad.addColorStop(0.55, 'rgba(0,0,0,0.32)');
  csGrad.addColorStop(1, 'rgba(0,0,0,0)');
  csCtx.fillStyle = csGrad;
  csCtx.fillRect(0, 0, 128, 128);
  const contactShadow = new THREE.CanvasTexture(csCanvas);

  // 7. Soft Particle Sprite
  const [spCanvas, spCtx] = makeCanvas(128);
  const spGrad = spCtx.createRadialGradient(64, 64, 2, 64, 64, 62);
  spGrad.addColorStop(0, 'rgba(255,255,255,1)');
  spGrad.addColorStop(0.35, 'rgba(255,255,255,0.7)');
  spGrad.addColorStop(1, 'rgba(255,255,255,0)');
  spCtx.fillStyle = spGrad;
  spCtx.fillRect(0, 0, 128, 128);
  const softParticle = new THREE.CanvasTexture(spCanvas);
  softParticle.colorSpace = THREE.SRGBColorSpace;

  return {
    terrainColor,
    terrainBump,
    stoneColor,
    stoneBump,
    woodColor,
    metalRoughness,
    waterBump,
    contactShadow,
    softParticle,
  };
}
