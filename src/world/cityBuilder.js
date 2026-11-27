import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { CITY_R, WALL_H } from '../core/config.js';

// ============================================================================
// Deterministic Seeded PRNG & Continuous 2D Noise / Ridged Fractal Engine
// ============================================================================
function createRng(seed) {
  let s = seed >>> 0;
  return function rand() {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash2(ix, iz, seed) {
  let h =
    (Math.imul(ix, 374761393) +
      Math.imul(iz, 668265263) +
      Math.imul(seed, 1442695041)) |
    0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function smoothstep(edge0, edge1, x) {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * Signed smooth value noise in [-1, 1] evaluated in continuous world space.
 */
function valueNoise2D(x, z, seed = 41) {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);

  const a = hash2(ix, iz, seed);
  const b = hash2(ix + 1, iz, seed);
  const c = hash2(ix, iz + 1, seed);
  const d = hash2(ix + 1, iz + 1, seed);

  const v = a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
  return v * 2.0 - 1.0;
}

/**
 * Multi-octave ridged fractal noise (1.0 - Math.abs(noise)) for sharp alpine ridges.
 */
function ridgedFbm2D(x, z, octaves = 5, seed = 73) {
  let sum = 0.0;
  let amp = 0.54;
  let freq = 1.0;
  let weight = 1.0;
  let norm = 0.0;

  for (let o = 0; o < octaves; o++) {
    // Rotate domain slightly per octave to break grid alignment
    const rx = x * freq * 0.8 - z * freq * 0.6;
    const rz = x * freq * 0.6 + z * freq * 0.8;
    const n = valueNoise2D(rx, rz, seed + o * 137);
    let signal = 1.0 - Math.abs(n);
    signal = signal * signal * weight;
    weight = Math.max(0.25, Math.min(1.0, signal * 1.85));
    sum += signal * amp;
    norm += amp;
    freq *= 2.08;
    amp *= 0.48;
  }
  return sum / norm;
}

function fbm2D(x, z, octaves = 4, seed = 19) {
  let sum = 0.0;
  let amp = 0.5;
  let freq = 1.0;
  let norm = 0.0;
  for (let o = 0; o < octaves; o++) {
    sum += (valueNoise2D(x * freq, z * freq, seed + o * 97) * 0.5 + 0.5) * amp;
    norm += amp;
    freq *= 2.03;
    amp *= 0.5;
  }
  return sum / norm;
}

// ============================================================================
// PBR Texture Set Helper (gracefully adapts to texLib shapes)
// ============================================================================
function cloneTexWithRepeat(tex, rx, ry) {
  if (!tex || !tex.isTexture) return null;
  const c = tex.clone();
  c.wrapS = THREE.RepeatWrapping;
  c.wrapT = THREE.RepeatWrapping;
  c.repeat.set(rx, ry);
  c.needsUpdate = true;
  return c;
}

function makePBRMaterial(texSet, repeatX, repeatY, opts = {}) {
  const params = {
    color: opts.color !== undefined ? opts.color : 0xffffff,
    metalness: opts.metalness !== undefined ? opts.metalness : 0.03,
    roughness: opts.roughness !== undefined ? opts.roughness : 0.85,
  };
  if (opts.side !== undefined) params.side = opts.side;

  if (texSet) {
    const rawMap = texSet.isTexture ? texSet : texSet.map || null;
    const rawNormal = texSet.normalMap || texSet.normal || null;
    const rawRough = texSet.roughnessMap || texSet.roughness || null;

    if (rawMap) params.map = cloneTexWithRepeat(rawMap, repeatX, repeatY);
    if (rawNormal) {
      params.normalMap = cloneTexWithRepeat(rawNormal, repeatX, repeatY);
      const ns = opts.normalScale !== undefined ? opts.normalScale : 1.0;
      params.normalScale = new THREE.Vector2(ns, ns);
    }
    if (rawRough) {
      params.roughnessMap = cloneTexWithRepeat(rawRough, repeatX, repeatY);
      params.roughness =
        opts.roughnessWithMap !== undefined ? opts.roughnessWithMap : 1.0;
    }
  }

  return new THREE.MeshStandardMaterial(params);
}

// ============================================================================
// Procedural Textures (Botanical Foliage Fallback, Contact AO, Puddles,
// Rain-Streaked Wall Patina, Banners, Smoke, Clock, Rose Window, Flare Ring)
// ============================================================================

/**
 * High-detail botanical European oak/linden leaf-cluster alpha-cutout card texture.
 * Used seamlessly if texLib.foliage is not provided.
 */
function createProceduralFoliageTexture() {
  const S = 512;
  const canvas = document.createElement('canvas');
  canvas.width = S;
  canvas.height = S;
  const ctx = canvas.getContext('2d');
  const rng = createRng(99173);

  ctx.clearRect(0, 0, S, S);

  // Subtle dark woody interior twigs radiating from center-bottom
  ctx.strokeStyle = '#3c2e20';
  ctx.lineCap = 'round';
  const branches = [
    [256, 445, 256, 130, 8],
    [256, 360, 132, 225, 6],
    [256, 350, 384, 218, 6],
    [256, 260, 148, 138, 5],
    [256, 255, 368, 135, 5],
    [195, 290, 92, 290, 4],
    [320, 285, 420, 280, 4],
  ];
  for (const [x1, y1, x2, y2, lw] of branches) {
    ctx.lineWidth = lw;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.quadraticCurveTo((x1 + x2) * 0.5 + (rng() - 0.5) * 28, (y1 + y2) * 0.5, x2, y2);
    ctx.stroke();
  }

  // Draw 175 layered organic lobed leaves clustered around branch nodes
  const clusterCenters = [
    [256, 235, 138],
    [172, 225, 102],
    [340, 222, 104],
    [212, 145, 92],
    [304, 148, 92],
    [138, 292, 82],
    [372, 288, 82],
    [256, 332, 92],
  ];

  for (let i = 0; i < 185; i++) {
    const cc = clusterCenters[Math.floor(rng() * clusterCenters.length)];
    const a = rng() * Math.PI * 2;
    const dist = Math.pow(rng(), 0.62) * cc[2];
    const lx = cc[0] + Math.cos(a) * dist;
    const ly = cc[1] + Math.sin(a) * dist;
    if (lx < 26 || lx > S - 26 || ly < 24 || ly > S - 28) continue;

    const len = 24 + rng() * 28;
    const wid = len * (0.44 + rng() * 0.22);
    const rot = Math.atan2(ly - 290, lx - 256) + (rng() - 0.5) * 1.15;

    // Neutral light-to-dark botanical base so instanceColor tints cleanly!
    const depthShade = 0.62 + (1.0 - ly / S) * 0.34 + (rng() - 0.5) * 0.16;
    const r = Math.min(255, Math.max(95, Math.round(188 * depthShade)));
    const g = Math.min(255, Math.max(115, Math.round(218 * depthShade)));
    const b = Math.min(255, Math.max(82, Math.round(162 * depthShade)));

    ctx.save();
    ctx.translate(lx, ly);
    ctx.rotate(rot);

    // Pointed oval oak/linden leaf silhouette
    ctx.beginPath();
    ctx.moveTo(-len * 0.52, 0);
    ctx.bezierCurveTo(-len * 0.25, -wid * 0.95, len * 0.22, -wid * 0.85, len * 0.54, 0);
    ctx.bezierCurveTo(len * 0.22, wid * 0.85, -len * 0.25, wid * 0.95, -len * 0.52, 0);
    ctx.closePath();

    const grad = ctx.createLinearGradient(-len * 0.5, 0, len * 0.5, 0);
    grad.addColorStop(0.0, `rgb(${Math.round(r * 0.72)}, ${Math.round(g * 0.76)}, ${Math.round(b * 0.72)})`);
    grad.addColorStop(0.55, `rgb(${r}, ${g}, ${b})`);
    grad.addColorStop(1.0, `rgb(${Math.min(255, Math.round(r * 1.14))}, ${Math.min(255, Math.round(g * 1.12))}, ${Math.min(255, Math.round(b * 1.06))})`);
    ctx.fillStyle = grad;
    ctx.fill();

    // Crisp leaf midrib & subtle dark contour
    ctx.strokeStyle = `rgba(${Math.round(r * 0.45)}, ${Math.round(g * 0.5)}, ${Math.round(b * 0.4)}, 0.48)`;
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-len * 0.44, 0);
    ctx.lineTo(len * 0.4, 0);
    ctx.strokeStyle = `rgba(${Math.min(255, Math.round(r * 1.2))}, ${Math.min(255, Math.round(g * 1.2))}, ${Math.min(255, Math.round(b * 1.1))}, 0.35)`;
    ctx.lineWidth = 1.1;
    ctx.stroke();

    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Soft grounded Contact AO shadow texture placed under building footprints & bridges.
 */
function createContactAOTexture() {
  const S = 128;
  const canvas = document.createElement('canvas');
  canvas.width = S;
  canvas.height = S;
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(S, S);
  const d = img.data;

  for (let y = 0; y < S; y++) {
    const ny = Math.abs((y / (S - 1)) * 2 - 1);
    for (let x = 0; x < S; x++) {
      const nx = Math.abs((x / (S - 1)) * 2 - 1);
      // Soft rounded-box distance falloff so AO hugs rectangular building bases tightly
      const ex = Math.max(0, nx - 0.62) / 0.38;
      const ey = Math.max(0, ny - 0.62) / 0.38;
      const edgeDist = Math.min(1.0, Math.hypot(ex, ey));
      const a = Math.pow(1.0 - smoothstep(0.0, 1.0, edgeDist), 1.65) * 0.62;

      const p = (y * S + x) * 4;
      d[p] = 14;
      d[p + 1] = 12;
      d[p + 2] = 11;
      d[p + 3] = Math.round(a * 255);
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Organic irregular rainwater puddle alpha mask texture.
 */
function createPuddleAlphaTexture() {
  const S = 128;
  const canvas = document.createElement('canvas');
  canvas.width = S;
  canvas.height = S;
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(S, S);
  const d = img.data;

  for (let y = 0; y < S; y++) {
    const ny = (y / (S - 1)) * 2 - 1;
    for (let x = 0; x < S; x++) {
      const nx = (x / (S - 1)) * 2 - 1;
      const ang = Math.atan2(ny, nx);
      const warp =
        0.14 * Math.sin(ang * 3.0 + 0.8) +
        0.09 * Math.cos(ang * 5.0 - 1.2) +
        0.05 * Math.sin(ang * 7.0 + 2.4);
      const r = Math.hypot(nx * 1.05, ny * 0.92) + warp;
      const mask = 1.0 - smoothstep(0.42, 0.88, r);
      const p = (y * S + x) * 4;
      const v = Math.round(mask * 255);
      d[p] = v;
      d[p + 1] = v;
      d[p + 2] = v;
      d[p + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Vertical weathered rain-streak staining decal texture for colossal 56m Wall Maria.
 */
function createRainStreakTexture() {
  const W = 256;
  const H = 256;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  const rng = createRng(55123);

  ctx.clearRect(0, 0, W, H);

  // Top parapet grime & moss drip band
  const topGrad = ctx.createLinearGradient(0, 0, 0, H * 0.42);
  topGrad.addColorStop(0.0, 'rgba(26, 25, 22, 0.58)');
  topGrad.addColorStop(0.4, 'rgba(38, 37, 31, 0.25)');
  topGrad.addColorStop(1.0, 'rgba(38, 37, 31, 0.0)');
  ctx.fillStyle = topGrad;
  ctx.fillRect(0, 0, W, H * 0.42);

  // Bottom damp moss/earth splash band
  const botGrad = ctx.createLinearGradient(0, H * 0.74, 0, H);
  botGrad.addColorStop(0.0, 'rgba(28, 34, 24, 0.0)');
  botGrad.addColorStop(1.0, 'rgba(24, 28, 20, 0.62)');
  ctx.fillStyle = botGrad;
  ctx.fillRect(0, H * 0.74, W, H * 0.26);

  // Vertical rain-streak stains dripping down the towering masonry
  for (let i = 0; i < 42; i++) {
    const sx = rng() * W;
    const sw = 2 + rng() * 11;
    const sh = H * (0.28 + rng() * 0.68);
    const alpha = 0.08 + rng() * 0.22;
    const g = ctx.createLinearGradient(0, 0, 0, sh);
    g.addColorStop(0.0, `rgba(22, 20, 18, ${alpha})`);
    g.addColorStop(0.65, `rgba(34, 31, 27, ${alpha * 0.55})`);
    g.addColorStop(1.0, 'rgba(34, 31, 27, 0.0)');
    ctx.fillStyle = g;
    ctx.fillRect(sx, 0, sw, sh);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.repeat.set(9, 1);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Survey Corps Emerald or Garrison Crimson medieval cloth banner texture.
 */
function createBannerTexture(variant = 'emerald') {
  const W = 128;
  const H = 256;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');

  ctx.clearRect(0, 0, W, H);

  // Swallowtail banner silhouette
  ctx.beginPath();
  ctx.moveTo(6, 0);
  ctx.lineTo(W - 6, 0);
  ctx.lineTo(W - 6, H - 36);
  ctx.lineTo(W * 0.5, H - 4);
  ctx.lineTo(6, H - 36);
  ctx.closePath();

  const grad = ctx.createLinearGradient(0, 0, 0, H);
  if (variant === 'emerald') {
    grad.addColorStop(0, '#1f4d36');
    grad.addColorStop(0.55, '#173e2b');
    grad.addColorStop(1, '#10291c');
  } else {
    grad.addColorStop(0, '#7e2222');
    grad.addColorStop(0.55, '#631919');
    grad.addColorStop(1, '#3d1010');
  }
  ctx.fillStyle = grad;
  ctx.fill();

  // Weathered gold trim border
  ctx.strokeStyle = '#c8a252';
  ctx.lineWidth = 4;
  ctx.stroke();

  // Emblem crest in center
  ctx.save();
  ctx.translate(W * 0.5, H * 0.42);
  if (variant === 'emerald') {
    // Stylized Wings of Freedom crest (blue & silver overlapping wings)
    ctx.fillStyle = '#2c4c7a';
    ctx.beginPath();
    ctx.moveTo(-4, -34);
    ctx.quadraticCurveTo(-40, -18, -32, 26);
    ctx.quadraticCurveTo(-14, 10, -4, 34);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#e5e9ee';
    ctx.beginPath();
    ctx.moveTo(4, -38);
    ctx.quadraticCurveTo(42, -20, 32, 28);
    ctx.quadraticCurveTo(14, 12, 4, 38);
    ctx.closePath();
    ctx.fill();
  } else {
    // Garrison double-rose / shield emblem
    ctx.strokeStyle = '#e2bf6a';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(0, -10, 22, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#d4a94c';
    ctx.beginPath();
    ctx.arc(0, -10, 10, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillRect(-3, 12, 6, 26);
  }
  ctx.restore();

  // Fabric fold shadows
  for (let x = 14; x < W - 14; x += 22) {
    ctx.fillStyle = 'rgba(0, 0, 0, 0.12)';
    ctx.fillRect(x, 0, 7, H - 30);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Procedural soft radial billowy smoke puff texture (tinted per-sprite for
 * black-grey siege smoke, emerald signal flares, and gentle hearth chimney wisps).
 */
function createSmokeTexture() {
  const S = 128;
  const canvas = document.createElement('canvas');
  canvas.width = S;
  canvas.height = S;
  const ctx = canvas.getContext('2d');
  const rng = createRng(8081);

  ctx.clearRect(0, 0, S, S);
  const lobes = [
    [64, 64, 48, 0.68],
    [48, 54, 34, 0.48],
    [80, 58, 32, 0.46],
    [54, 78, 32, 0.44],
    [76, 76, 30, 0.42],
    [64, 44, 28, 0.4],
  ];
  for (const [lx, ly, r, a] of lobes) {
    const ox = lx + (rng() - 0.5) * 6;
    const oy = ly + (rng() - 0.5) * 6;
    const g = ctx.createRadialGradient(ox, oy, r * 0.1, ox, oy, r);
    g.addColorStop(0.0, `rgba(255, 255, 255, ${a})`);
    g.addColorStop(0.55, `rgba(230, 230, 230, ${a * 0.48})`);
    g.addColorStop(1.0, 'rgba(200, 200, 200, 0.0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, S, S);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Subtle diegetic emerald ground tactical ring for Survey Corps Field Supply Stations.
 */
function createResupplyRingTexture() {
  const S = 256;
  const canvas = document.createElement('canvas');
  canvas.width = S;
  canvas.height = S;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, S, S);

  const cx = 128;
  const cy = 128;

  // Soft outer emerald halo
  const halo = ctx.createRadialGradient(cx, cy, 88, cx, cy, 124);
  halo.addColorStop(0.0, 'rgba(30, 210, 140, 0.0)');
  halo.addColorStop(0.55, 'rgba(46, 230, 155, 0.24)');
  halo.addColorStop(1.0, 'rgba(30, 210, 140, 0.0)');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(cx, cy, 124, 0, Math.PI * 2);
  ctx.fill();

  // Crisp thin segmented ring
  ctx.strokeStyle = 'rgba(84, 245, 178, 0.85)';
  ctx.lineWidth = 4;
  ctx.setLineDash([28, 16]);
  ctx.beginPath();
  ctx.arc(cx, cy, 108, 0, Math.PI * 2);
  ctx.stroke();

  // Inner subtle solid ring
  ctx.setLineDash([]);
  ctx.strokeStyle = 'rgba(130, 255, 204, 0.45)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(cx, cy, 94, 0, Math.PI * 2);
  ctx.stroke();

  // 4 cardinal compass ticks
  ctx.fillStyle = 'rgba(170, 255, 220, 0.85)';
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2;
    ctx.save();
    ctx.translate(cx + Math.cos(a) * 101, cy + Math.sin(a) * 101);
    ctx.rotate(a);
    ctx.fillRect(-7, -2, 14, 4);
    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Procedural Cathedral illuminated Clock Face texture.
 */
function createClockFaceTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');

  const grad = ctx.createRadialGradient(128, 128, 14, 128, 128, 122);
  grad.addColorStop(0, '#f5e4bd');
  grad.addColorStop(0.78, '#d4af6c');
  grad.addColorStop(1, '#7a552a');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(128, 128, 122, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = '#241b14';
  ctx.lineWidth = 12;
  ctx.stroke();

  ctx.strokeStyle = '#5c411f';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(128, 128, 92, 0, Math.PI * 2);
  ctx.stroke();

  ctx.fillStyle = '#1f1610';
  for (let i = 0; i < 12; i++) {
    const a = (i * Math.PI) / 6;
    ctx.save();
    ctx.translate(128 + Math.cos(a) * 102, 128 + Math.sin(a) * 102);
    ctx.rotate(a + Math.PI / 2);
    const w = i % 3 === 0 ? 7 : 4;
    const h = i % 3 === 0 ? 18 : 13;
    ctx.fillRect(-w / 2, -h / 2, w, h);
    ctx.restore();
  }

  ctx.strokeStyle = '#1c140e';
  ctx.lineCap = 'round';
  ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.moveTo(128, 128);
  ctx.lineTo(128 + Math.cos(0.45) * 62, 128 + Math.sin(0.45) * 62);
  ctx.stroke();

  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(128, 128);
  ctx.lineTo(128 + Math.cos(-2.1) * 86, 128 + Math.sin(-2.1) * 86);
  ctx.stroke();

  ctx.fillStyle = '#d4a64c';
  ctx.beginPath();
  ctx.arc(128, 128, 9, 0, Math.PI * 2);
  ctx.fill();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Procedural Gothic Rose Window stained-glass texture.
 */
function createRoseWindowTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, 256, 256);

  const g = ctx.createRadialGradient(128, 128, 10, 128, 128, 118);
  g.addColorStop(0.0, '#f2d99b');
  g.addColorStop(0.35, '#d47c34');
  g.addColorStop(0.7, '#9e2b24');
  g.addColorStop(0.95, '#34204c');
  g.addColorStop(1.0, '#1e1916');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(128, 128, 118, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = '#241e1a';
  ctx.lineWidth = 6;
  for (let i = 0; i < 12; i++) {
    const a = (i * Math.PI) / 6;
    ctx.beginPath();
    ctx.moveTo(128, 128);
    ctx.lineTo(128 + Math.cos(a) * 118, 128 + Math.sin(a) * 118);
    ctx.stroke();
  }
  ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.arc(128, 128, 116, 0, Math.PI * 2);
  ctx.stroke();
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(128, 128, 64, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(128, 128, 28, 0, Math.PI * 2);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// ============================================================================
// Custom Sculpted Geometries (Alpine Terrain, Foliage Cards, Architectural)
// ============================================================================

/**
 * High-resolution continuous procedural Alpine Mountain Ring Terrain
 * (radius 260..560, 160 radial segments x 18 depth rings) with ridged fractal
 * peaks and realistic altitude/slope-based vertex colors.
 */
function createAlpineMountainRingGeometry() {
  const R_INNER = 260;
  const R_OUTER = 560;
  const RADIAL_SEGS = 160;
  const RING_SEGS = 18;

  const vertCols = RADIAL_SEGS + 1;
  const vertRows = RING_SEGS + 1;
  const vertCount = vertCols * vertRows;

  const positions = new Float32Array(vertCount * 3);
  const colors = new Float32Array(vertCount * 3);
  const indices = [];

  for (let j = 0; j <= RING_SEGS; j++) {
    const rt = j / RING_SEGS; // 0 = inner foot (260m), 1 = outer horizon (560m)
    const r = R_INNER + (R_OUTER - R_INNER) * rt;

    // Smooth elevation envelope: gentle foothills -> soaring alpine ridges -> horizon taper
    const riseIn = smoothstep(0.0, 0.24, rt);
    const mainMassif = smoothstep(0.12, 0.62, rt);
    const outerTaper = 1.0 - smoothstep(0.84, 1.0, rt) * 0.58;

    for (let i = 0; i <= RADIAL_SEGS; i++) {
      // Exact seam wrap at i === RADIAL_SEGS
      const angle = (i === RADIAL_SEGS ? 0 : i / RADIAL_SEGS) * Math.PI * 2;
      const cosA = Math.cos(angle);
      const sinA = Math.sin(angle);
      const x = cosA * r;
      const z = sinA * r;

      // World-space multi-octave ridged fractal noise (seamless 360 deg!)
      const ridgeMajor = ridgedFbm2D(x * 0.0046, z * 0.0046, 5, 109);
      const ridgeDetail = ridgedFbm2D(x * 0.0115 + 17.3, z * 0.0115 - 9.1, 4, 241);
      const massifMacro = fbm2D(x * 0.0024 - 5.2, z * 0.0024 + 8.7, 3, 53);

      // Carve dramatic alpine valleys & towering crag peaks
      const passMod = 0.42 + smoothstep(0.24, 0.78, massifMacro) * 1.08;
      const foothillH = 18.0 * riseIn * (0.45 + 0.55 * ridgeDetail);
      const peakH =
        (ridgeMajor * 128.0 + ridgeDetail * 36.0) *
        mainMassif *
        passMod *
        outerTaper;

      let y = -2.2 + foothillH + peakH;
      if (j === 0) y = -2.5; // Tuck inner skirt cleanly beneath outer highland plane

      const idx = (j * vertCols + i) * 3;
      positions[idx] = x;
      positions[idx + 1] = y;
      positions[idx + 2] = z;
    }
  }

  // Build CCW upward-facing triangle indices
  for (let j = 0; j < RING_SEGS; j++) {
    for (let i = 0; i < RADIAL_SEGS; i++) {
      const v00 = j * vertCols + i;
      const v10 = v00 + 1;
      const v01 = (j + 1) * vertCols + i;
      const v11 = v01 + 1;
      indices.push(v00, v10, v01);
      indices.push(v10, v11, v01);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  // Altitude & slope-based vertex colors (Pine Base -> Granite Ridges -> Snow Peaks)
  const normals = geo.attributes.normal.array;
  const colForest = new THREE.Color(0x1b2820); // Dark alpine pine forest base
  const colForestMid = new THREE.Color(0x243326);
  const colRock = new THREE.Color(0x3d3b3c); // Rugged dark granite rock ridges
  const colRockWarm = new THREE.Color(0x524c4a);
  const colSnow = new THREE.Color(0xc9c2b8); // Snow-dusted alpine peaks
  const tmpCol = new THREE.Color();

  for (let v = 0; v < vertCount; v++) {
    const pIdx = v * 3;
    const x = positions[pIdx];
    const y = positions[pIdx + 1];
    const z = positions[pIdx + 2];
    const ny = Math.max(0, normals[pIdx + 1]); // 1 = flat, 0 = vertical cliff

    const nVar = fbm2D(x * 0.018, z * 0.018, 2, 311);
    const alt = y + (nVar - 0.5) * 18.0;

    // 1. Pine forest base with subtle variation
    tmpCol.copy(colForest).lerp(colForestMid, smoothstep(0.25, 0.75, nVar));

    // 2. Transition to rugged dark granite rock on mid/high slopes & steep cliffs
    const rockAlt = smoothstep(26.0, 62.0, alt);
    const steepCliff = smoothstep(0.74, 0.44, ny) * smoothstep(10.0, 28.0, y);
    const rockFactor = Math.max(rockAlt, steepCliff);

    const rockTone = colRock.clone().lerp(colRockWarm, smoothstep(0.35, 0.85, nVar));
    tmpCol.lerp(rockTone, rockFactor);

    // 3. Dramatic snow-dusted alpine peaks catching golden sunset light
    const snowAlt = smoothstep(76.0, 114.0, alt);
    const snowSlope = smoothstep(0.36, 0.68, ny);
    const snowFactor = snowAlt * (0.35 + 0.65 * snowSlope);
    tmpCol.lerp(colSnow, Math.min(1.0, snowFactor));

    colors[pIdx] = tmpCol.r;
    colors[pIdx + 1] = tmpCol.g;
    colors[pIdx + 2] = tmpCol.b;
  }

  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geo;
}

/**
 * Slightly cupped botanical leaf-cluster card geometry (4 triangles, natural 3D volume).
 */
function createLeafCardGeometry() {
  const geo = new THREE.PlaneGeometry(1.0, 1.0, 2, 1);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    // Gentle dome cup so leaf cards catch light volumetrically from all angles
    const z = -(x * x * 0.34 + y * y * 0.14) + 0.1;
    pos.setZ(i, z);
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Slightly gnarled, root-flared European tree trunk geometry.
 */
function createGnarledTrunkGeometry() {
  const geo = new THREE.CylinderGeometry(0.18, 0.46, 4.2, 7, 4);
  geo.translate(0, 2.1, 0);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const t = y / 4.2;
    // Root flare at bottom + organic slight lean
    const flare = t < 0.22 ? 1.0 + (0.22 - t) * 1.4 : 1.0;
    const bendX = Math.sin(t * Math.PI * 0.85) * 0.16;
    const bendZ = Math.cos(t * Math.PI * 0.65) * 0.09 - 0.09;
    pos.setXYZ(i, x * flare + bendX, y, z * flare + bendZ);
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Overhanging pitched gable roof slopes with fascia thickness & soffits.
 */
function createGableRoofGeometry() {
  const ox = 0.58;
  const oz = 0.57;
  const eaveY = -0.05;
  const ridgeY = 1.0;
  const thick = 0.075;

  const pos = [];
  const uvs = [];

  function pushQuad(a, b, c, d, u0, v0, u1, v1) {
    pos.push(
      a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2],
      a[0], a[1], a[2], c[0], c[1], c[2], d[0], d[1], d[2]
    );
    uvs.push(u0, v0, u1, v0, u1, v1, u0, v0, u1, v1, u0, v1);
  }

  pushQuad([ox, eaveY, oz], [ox, eaveY, -oz], [0, ridgeY, -oz], [0, ridgeY, oz], 0, 0, 2, 1.5);
  pushQuad([-ox, eaveY, -oz], [-ox, eaveY, oz], [0, ridgeY, oz], [0, ridgeY, -oz], 0, 0, 2, 1.5);
  pushQuad([0, ridgeY - thick, oz], [0, ridgeY - thick, -oz], [ox, eaveY - thick, -oz], [ox, eaveY - thick, oz], 0, 0, 1, 1);
  pushQuad([0, ridgeY - thick, -oz], [0, ridgeY - thick, oz], [-ox, eaveY - thick, oz], [-ox, eaveY - thick, -oz], 0, 0, 1, 1);
  pushQuad([ox, eaveY - thick, oz], [ox, eaveY - thick, -oz], [ox, eaveY, -oz], [ox, eaveY, oz], 0, 0, 2, 0.12);
  pushQuad([-ox, eaveY - thick, -oz], [-ox, eaveY - thick, oz], [-ox, eaveY, oz], [-ox, eaveY, -oz], 0, 0, 2, 0.12);
  pushQuad([ox, eaveY - thick, oz], [ox, eaveY, oz], [0, ridgeY, oz], [0, ridgeY - thick, oz], 0, 0, 1, 0.15);
  pushQuad([0, ridgeY - thick, oz], [0, ridgeY, oz], [-ox, eaveY, oz], [-ox, eaveY - thick, oz], 0, 0, 1, 0.15);
  pushQuad([0, ridgeY - thick, -oz], [0, ridgeY, -oz], [ox, eaveY, -oz], [ox, eaveY - thick, -oz], 0, 0, 1, 0.15);
  pushQuad([-ox, eaveY - thick, -oz], [-ox, eaveY, -oz], [0, ridgeY, -oz], [0, ridgeY - thick, -oz], 0, 0, 1, 0.15);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.computeVertexNormals();
  return geo;
}

/**
 * Triangular plaster/timber gable end walls flush with upper facade.
 */
function createGableEndGeometry() {
  const hx = 0.5;
  const hz = 0.5;
  const topY = 0.96;

  const pos = new Float32Array([
    -hx, 0, hz, hx, 0, hz, 0, topY, hz,
    hx, 0, -hz, -hx, 0, -hz, 0, topY, -hz,
  ]);
  const uvs = new Float32Array([
    0, 0, 1, 0, 0.5, 1,
    0, 0, 1, 0, 0.5, 1,
  ]);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.computeVertexNormals();
  return geo;
}

/**
 * Steep pitched European Hip Roof for Merchant Guild Halls & Mansions.
 */
function createHipRoofGeometry() {
  const bx = 0.57;
  const bz = 0.57;
  const rz = 0.24;
  const y0 = -0.04;
  const y1 = 1.0;

  const pos = [];
  const uvs = [];

  function tri(a, b, c, ua, va, ub, vb, uc, vc) {
    pos.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
    uvs.push(ua, va, ub, vb, uc, vc);
  }
  function quad(a, b, c, d, uScale, vScale) {
    tri(a, b, c, 0, 0, uScale, 0, uScale * 0.78, vScale);
    tri(a, c, d, 0, 0, uScale * 0.78, vScale, uScale * 0.22, vScale);
  }

  quad([bx, y0, bz], [bx, y0, -bz], [0, y1, -rz], [0, y1, rz], 2.2, 1.5);
  quad([-bx, y0, -bz], [-bx, y0, bz], [0, y1, rz], [0, y1, -rz], 2.2, 1.5);
  tri([-bx, y0, bz], [bx, y0, bz], [0, y1, rz], 0, 0, 1.6, 0, 0.8, 1.4);
  tri([bx, y0, -bz], [-bx, y0, -bz], [0, y1, -rz], 0, 0, 1.6, 0, 0.8, 1.4);
  tri([-bx, y0, -bz], [bx, y0, -bz], [bx, y0, bz], 0, 0, 1, 0, 1, 1);
  tri([-bx, y0, -bz], [bx, y0, bz], [-bx, y0, bz], 0, 0, 1, 1, 0, 1);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.computeVertexNormals();
  return geo;
}

/**
 * Deep monumental tapered stone buttress for 56m Wall Maria.
 */
function createWallButtressGeometry() {
  const hw = 2.45;
  const tw = 1.75;
  const baseZ = 5.6;
  const topZ = 1.95;
  const midY = 52.8;
  const capY = 55.0;

  const pos = [];
  const uvs = [];

  function quad(a, b, c, d, us, vs) {
    pos.push(
      a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2],
      a[0], a[1], a[2], c[0], c[1], c[2], d[0], d[1], d[2]
    );
    uvs.push(0, 0, us, 0, us, vs, 0, 0, us, vs, 0, vs);
  }

  quad([-hw, 0, baseZ], [hw, 0, baseZ], [tw, midY, topZ], [-tw, midY, topZ], 1.2, 8);
  quad([-tw, midY, topZ], [tw, midY, topZ], [tw, capY, 0], [-tw, capY, 0], 1, 1);
  quad([hw, 0, baseZ], [hw, 0, 0], [tw, midY, 0], [tw, midY, topZ], 1.2, 8);
  quad([-hw, 0, 0], [-hw, 0, baseZ], [-tw, midY, topZ], [-tw, midY, 0], 1.2, 8);
  pos.push(tw, midY, topZ, tw, midY, 0, tw, capY, 0);
  uvs.push(0, 0, 1, 0, 1, 1);
  pos.push(-tw, midY, 0, -tw, midY, topZ, -tw, capY, 0);
  uvs.push(0, 0, 1, 0, 0, 1);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.computeVertexNormals();
  return geo;
}

/**
 * Semi-circular Romanesque / Gothic stone arch band (extruded along Z).
 */
function createStoneArchGeometry(innerR, outerR, depth, segments = 14) {
  const shape = new THREE.Shape();
  shape.absarc(0, 0, outerR, 0, Math.PI, false);
  shape.lineTo(-innerR, 0);
  shape.absarc(0, 0, innerR, Math.PI, 0, true);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: 0.18,
    bevelSize: 0.15,
    bevelSegments: 2,
    curveSegments: segments,
  });
  geo.translate(0, 0, -depth * 0.5);
  return geo;
}

// ============================================================================
// High-Performance InstancedMesh Batcher (with optional per-instance colors!)
// ============================================================================
class InstanceBatcher {
  constructor() {
    this.buckets = new Map();
    this._dummy = new THREE.Object3D();
    this._color = new THREE.Color();
  }

  register(key, geometry, material, castShadow = true, receiveShadow = true) {
    this.buckets.set(key, {
      geometry,
      material,
      castShadow,
      receiveShadow,
      matrices: [],
      colors: null,
    });
  }

  addTRS(key, x, y, z, rx, ry, rz, sx, sy, sz, colorHex = null) {
    const b = this.buckets.get(key);
    if (!b) return;
    const d = this._dummy;
    d.position.set(x, y, z);
    d.rotation.set(rx, ry, rz);
    d.scale.set(sx, sy, sz);
    d.updateMatrix();
    b.matrices.push(d.matrix.clone());

    if (colorHex !== null) {
      if (!b.colors) {
        b.colors = new Array(b.matrices.length - 1).fill(0xffffff);
      }
      b.colors.push(colorHex);
    } else if (b.colors) {
      b.colors.push(0xffffff);
    }
  }

  flush(parent) {
    for (const b of this.buckets.values()) {
      const count = b.matrices.length;
      if (count === 0) continue;
      const im = new THREE.InstancedMesh(b.geometry, b.material, count);
      im.castShadow = b.castShadow;
      im.receiveShadow = b.receiveShadow;
      for (let i = 0; i < count; i++) {
        im.setMatrixAt(i, b.matrices[i]);
        if (b.colors) {
          this._color.setHex(b.colors[i]);
          im.setColorAt(i, this._color);
        }
      }
      im.instanceMatrix.needsUpdate = true;
      if (im.instanceColor) im.instanceColor.needsUpdate = true;
      im.computeBoundingSphere();
      parent.add(im);
    }
  }
}

// ============================================================================
// Main Walled City Builder
// ============================================================================
export function buildWalledCity(scene, renderer, texLib, shaders, state) {
  const rand = createRng(20260850);
  const cityGroup = new THREE.Group();
  cityGroup.name = 'WalledCity';
  scene.add(cityGroup);

  // --------------------------------------------------------------------------
  // 1. Dramatic Golden-Hour Lighting, Tightened Shadows, IBL, Fog & Sky Dome
  // --------------------------------------------------------------------------
  if (renderer) {
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const pmrem = new THREE.PMREMGenerator(renderer);
    pmrem.compileEquirectangularShader();
    const envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envRT.texture;
    scene.environmentIntensity = 0.42;
    pmrem.dispose();
  }

  // Lower dramatic golden-hour sun angle for long heroic shadows & crisp rim light
  const sunDir = new THREE.Vector3(0.58, 0.28, -0.76).normalize();

  const sun = new THREE.DirectionalLight(0xffbe73, 3.6);
  sun.position.copy(sunDir).multiplyScalar(290);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.near = 25;
  sun.shadow.camera.far = 620;
  sun.shadow.camera.left = -175;
  sun.shadow.camera.right = 175;
  sun.shadow.camera.top = 175;
  sun.shadow.camera.bottom = -175;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.032;
  scene.add(sun);
  scene.add(sun.target);

  // Cool indigo-teal sky hemisphere vs dark earth bounce for rich shadow contrast
  const hemi = new THREE.HemisphereLight(0x4e7aa8, 0x221b18, 0.78);
  scene.add(hemi);

  // Opposite cool teal rim light for crisp silhouettes on rooftops & Titans
  const rimLight = new THREE.DirectionalLight(0x3b6fa0, 0.65);
  rimLight.position.set(-sunDir.x * 210, 95, -sunDir.z * 210);
  scene.add(rimLight);

  // Warm golden-dusk atmospheric fog blending seamlessly into the Alpine horizon
  scene.fog = new THREE.FogExp2(0x9a7a67, 0.00185);

  const sky =
    shaders && typeof shaders.createAtmosphericSky === 'function'
      ? shaders.createAtmosphericSky(scene, sunDir)
      : null;

  // --------------------------------------------------------------------------
  // 2. Shared AAA PBR Material Palette (Weathered Medieval Europe, Zero Plastic)
  // --------------------------------------------------------------------------
  const matCobble = makePBRMaterial(texLib && texLib.cobble, 58, 58, {
    color: 0xc8c0b4,
    roughness: 0.88,
    normalScale: 1.22,
  });
  const matBoulevard = makePBRMaterial(texLib && texLib.cobble, 10, 56, {
    color: 0xd6cec2,
    roughness: 0.84,
    normalScale: 1.08,
  });
  const matPlaza = makePBRMaterial(texLib && texLib.cobble, 16, 16, {
    color: 0xe0d6c6,
    roughness: 0.82,
    normalScale: 0.95,
  });
  const matSidewalk = makePBRMaterial(texLib && texLib.wallStone, 2, 18, {
    color: 0xbdb5a7,
    roughness: 0.88,
    normalScale: 0.85,
  });

  // Colossal Wall Maria & Fortification Stone
  const matWallMain = makePBRMaterial(texLib && texLib.wallStone, 28, 7, {
    color: 0xc9c1b3,
    roughness: 0.92,
    normalScale: 1.38,
  });
  const matWallDetail = makePBRMaterial(texLib && texLib.wallStone, 2.2, 4.2, {
    color: 0xbcb4a5,
    roughness: 0.91,
    normalScale: 1.25,
  });
  const matStoneBase = makePBRMaterial(texLib && texLib.wallStone, 2.6, 1.3, {
    color: 0xa89f92,
    roughness: 0.91,
    normalScale: 1.2,
  });
  const matPlinthDark = makePBRMaterial(texLib && texLib.wallStone, 3.0, 0.6, {
    color: 0x5c574f,
    roughness: 0.95,
    normalScale: 1.15,
  });
  const matMossyWetStone = makePBRMaterial(texLib && texLib.wallStone, 12, 0.8, {
    color: 0x3b4835,
    roughness: 0.62,
    normalScale: 1.15,
  });
  const matCathedralStone = makePBRMaterial(texLib && texLib.wallStone, 3.5, 5.5, {
    color: 0xd8cfc0,
    roughness: 0.86,
    normalScale: 1.1,
  });

  // Weathered Half-Timbered Plaster Materials (5 grounded European tones, roughness 0.82)
  const matPlasterVariants = [
    makePBRMaterial(texLib && texLib.plasterTimber, 2.1, 2.0, {
      color: 0xe2d6c3,
      roughness: 0.82,
      roughnessWithMap: 0.94,
      normalScale: 1.05,
    }),
    makePBRMaterial(texLib && texLib.plasterTimber, 2.1, 2.0, {
      color: 0xd6c2a5,
      roughness: 0.82,
      roughnessWithMap: 0.94,
      normalScale: 1.05,
    }),
    makePBRMaterial(texLib && texLib.plasterTimber, 2.1, 2.0, {
      color: 0xd3b68e,
      roughness: 0.82,
      roughnessWithMap: 0.94,
      normalScale: 1.05,
    }),
    makePBRMaterial(texLib && texLib.plasterTimber, 2.1, 2.0, {
      color: 0xc9c3b8,
      roughness: 0.84,
      roughnessWithMap: 0.95,
      normalScale: 1.05,
    }),
    makePBRMaterial(texLib && texLib.plasterTimber, 2.1, 2.0, {
      color: 0xcfb29e,
      roughness: 0.82,
      roughnessWithMap: 0.94,
      normalScale: 1.05,
    }),
  ];

  // Varied Terracotta, Moss-Weathered Clay & Dark Slate Roof Materials
  const matRoofVariants = [
    makePBRMaterial(texLib && texLib.roofTile, 3.0, 2.2, {
      color: 0xb85939,
      roughness: 0.84,
      normalScale: 1.3,
    }),
    makePBRMaterial(texLib && texLib.roofTile, 3.0, 2.2, {
      color: 0x8e4c34, // Moss-weathered aged terracotta
      roughness: 0.88,
      normalScale: 1.3,
    }),
    makePBRMaterial(texLib && texLib.roofTile, 3.0, 2.2, {
      color: 0x76543a, // Lichen & patina weathered clay
      roughness: 0.9,
      normalScale: 1.25,
    }),
    makePBRMaterial(texLib && texLib.roofSlate, 3.0, 2.2, {
      color: 0x3d4b5c, // Blue-grey alpine slate
      roughness: 0.74,
      metalness: 0.1,
      normalScale: 1.25,
    }),
    makePBRMaterial(texLib && texLib.roofSlate, 3.0, 2.2, {
      color: 0x2a3440, // Dark weathered charcoal slate
      roughness: 0.78,
      metalness: 0.12,
      normalScale: 1.25,
    }),
  ];

  const matDarkTimber = new THREE.MeshStandardMaterial({
    color: 0x2e2016,
    roughness: 0.86,
    metalness: 0.03,
  });
  const matWarmWood = new THREE.MeshStandardMaterial({
    color: 0x624228,
    roughness: 0.84,
    metalness: 0.03,
  });
  const matCrateWood = new THREE.MeshStandardMaterial({
    color: 0x7a5736,
    roughness: 0.88,
    metalness: 0.02,
  });
  const matShutterGreen = new THREE.MeshStandardMaterial({
    color: 0x2c3f31,
    roughness: 0.85,
    metalness: 0.02,
  });
  const matBrick = new THREE.MeshStandardMaterial({
    color: 0x733a2c,
    roughness: 0.92,
    metalness: 0.02,
  });
  const matDarkIron = new THREE.MeshStandardMaterial({
    color: 0x22262b,
    roughness: 0.44,
    metalness: 0.84,
  });
  const matBronze = new THREE.MeshStandardMaterial({
    color: 0x8f6c35,
    roughness: 0.36,
    metalness: 0.8,
  });
  const matGoldFinial = new THREE.MeshStandardMaterial({
    color: 0xe4b850,
    roughness: 0.28,
    metalness: 0.9,
    emissive: 0x3a2404,
    emissiveIntensity: 0.25,
  });

  // Realistic Daytime Windows: dark reflective leaded glass + rare subtle tavern glow
  const matDayWindow = new THREE.MeshStandardMaterial({
    color: 0x1d2631,
    roughness: 0.16,
    metalness: 0.72,
    envMapIntensity: 1.35,
  });
  const matTavernWindow = new THREE.MeshStandardMaterial({
    color: 0xdba052,
    emissive: 0xc96e22,
    emissiveIntensity: 0.44, // Subtle cozy tavern warmth, ZERO daytime neon yellow!
    roughness: 0.24,
    metalness: 0.2,
  });
  // Warm lantern glow ONLY for street lamps, bridge lanterns, supply lanterns & braziers
  const matLanternGlow = new THREE.MeshStandardMaterial({
    color: 0xffecc0,
    emissive: 0xffa838,
    emissiveIntensity: 1.95,
    roughness: 0.2,
  });

  // Market awnings, tent canvas & medieval banners
  const matAwningCrimson = new THREE.MeshStandardMaterial({
    color: 0x842424,
    roughness: 0.92,
    side: THREE.DoubleSide,
  });
  const matAwningNavy = new THREE.MeshStandardMaterial({
    color: 0x243b59,
    roughness: 0.92,
    side: THREE.DoubleSide,
  });
  const matAwningOchre = new THREE.MeshStandardMaterial({
    color: 0xa87628,
    roughness: 0.92,
    side: THREE.DoubleSide,
  });
  const matMilitaryCanvas = new THREE.MeshStandardMaterial({
    color: 0x4c5740,
    roughness: 0.93,
    metalness: 0.02,
    side: THREE.DoubleSide,
  });

  // Contact AO Ground Shadow Quad material
  const contactAOTex = createContactAOTexture();
  const matContactAO = new THREE.MeshBasicMaterial({
    map: contactAOTex,
    transparent: true,
    opacity: 0.85,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -2,
  });

  // Glossy Rainwater Puddle material catching sunset sky reflections!
  const puddleAlphaTex = createPuddleAlphaTexture();
  const matPuddle = new THREE.MeshStandardMaterial({
    color: 0x1d252c,
    alphaMap: puddleAlphaTex,
    transparent: true,
    opacity: 0.82,
    roughness: 0.06,
    metalness: 0.36,
    envMapIntensity: 2.3,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });

  // Survey Corps & Garrison Hanging Banners
  const matBannerEmerald = new THREE.MeshStandardMaterial({
    map: createBannerTexture('emerald'),
    alphaTest: 0.3,
    roughness: 0.88,
    side: THREE.DoubleSide,
  });
  const matBannerCrimson = new THREE.MeshStandardMaterial({
    map: createBannerTexture('crimson'),
    alphaTest: 0.3,
    roughness: 0.88,
    side: THREE.DoubleSide,
  });

  // Authentic Botanical Alpha-Cutout Foliage Material (supports texLib.foliage or procedural fallback)
  const rawFoliageTex =
    texLib && texLib.foliage
      ? texLib.foliage.isTexture
        ? texLib.foliage
        : texLib.foliage.map
      : null;
  const foliageTex = rawFoliageTex || createProceduralFoliageTexture();

  const matTrunk = new THREE.MeshStandardMaterial({
    color: 0x35271c,
    roughness: 0.95,
    metalness: 0.0,
  });
  const matFoliageCards = new THREE.MeshStandardMaterial({
    color: 0xffffff, // Tinted per-instance via instanceColor!
    map: foliageTex,
    alphaTest: 0.42,
    side: THREE.DoubleSide,
    roughness: 0.85,
    metalness: 0.0,
  });

  // --------------------------------------------------------------------------
  // 3. Cobblestone Ground, Raised-Curb Boulevards, Plaza & Alpine Mountain Ring
  // --------------------------------------------------------------------------
  const groundSize = (CITY_R + 30) * 2;
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(groundSize, groundSize),
    matCobble
  );
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  cityGroup.add(ground);

  // Outer pine-valley ground skirt seamlessly joining the Alpine Mountain Ring
  const outerTerrainMat = new THREE.MeshStandardMaterial({
    color: 0x222c21,
    roughness: 0.96,
    metalness: 0.0,
  });
  const outerGround = new THREE.Mesh(
    new THREE.CircleGeometry(562, 64),
    outerTerrainMat
  );
  outerGround.rotation.x = -Math.PI / 2;
  outerGround.position.y = -0.35;
  cityGroup.add(outerGround);

  // Continuous Procedural Alpine Mountain Range (ZERO ConeGeometry pyramids!)
  const alpineMountainGeo = createAlpineMountainRingGeometry();
  const alpineMountainMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.93,
    metalness: 0.02,
    flatShading: false,
  });
  const alpineMountainMesh = new THREE.Mesh(
    alpineMountainGeo,
    alpineMountainMat
  );
  alpineMountainMesh.receiveShadow = false;
  alpineMountainMesh.castShadow = false;
  alpineMountainMesh.name = 'AlpineMountainRange';
  cityGroup.add(alpineMountainMesh);

  // Main Boulevards (N-S & E-W) & Central Cathedral Plaza
  const nsAve = new THREE.Mesh(
    new THREE.PlaneGeometry(32, CITY_R * 2 - 4),
    matBoulevard
  );
  nsAve.rotation.x = -Math.PI / 2;
  nsAve.position.y = 0.03;
  nsAve.receiveShadow = true;
  cityGroup.add(nsAve);

  const ewAve = new THREE.Mesh(
    new THREE.PlaneGeometry(CITY_R * 2 - 4, 32),
    matBoulevard
  );
  ewAve.rotation.x = -Math.PI / 2;
  ewAve.position.y = 0.035;
  ewAve.receiveShadow = true;
  cityGroup.add(ewAve);

  const plazaDisc = new THREE.Mesh(
    new THREE.CircleGeometry(37, 48),
    matPlaza
  );
  plazaDisc.rotation.x = -Math.PI / 2;
  plazaDisc.position.y = 0.045;
  plazaDisc.receiveShadow = true;
  cityGroup.add(plazaDisc);

  const plazaRing = new THREE.Mesh(
    new THREE.RingGeometry(35.2, 37.4, 48),
    matCathedralStone
  );
  plazaRing.rotation.x = -Math.PI / 2;
  plazaRing.position.y = 0.055;
  plazaRing.receiveShadow = true;
  cityGroup.add(plazaRing);

  // --------------------------------------------------------------------------
  // 4. Upgraded Emerald-Teal Canal Network + Mossy Trim & Arched Stone Bridges
  // --------------------------------------------------------------------------
  const waterMat =
    shaders && typeof shaders.createWaterMaterial === 'function'
      ? shaders.createWaterMaterial(texLib)
      : new THREE.MeshStandardMaterial({
          color: 0x16444e,
          roughness: 0.1,
          metalness: 0.42,
        });

  if (waterMat && waterMat.uniforms && waterMat.uniforms.uSunDir) {
    waterMat.uniforms.uSunDir.value.copy(sunDir);
  }

  const CANAL_W = 7.2;
  const CANAL_HW = CANAL_W * 0.5;
  const CANAL_X = -76;
  const CANAL_Z = 64;
  const matCanalBed = new THREE.MeshStandardMaterial({
    color: 0x0b171b,
    roughness: 0.96,
  });

  // West Canal (N-S along x = -76)
  const westCanalLen = CITY_R * 2 - 8;
  const westBed = new THREE.Mesh(
    new THREE.PlaneGeometry(CANAL_W + 0.8, westCanalLen),
    matCanalBed
  );
  westBed.rotation.x = -Math.PI / 2;
  westBed.position.set(CANAL_X, 0.04, 0);
  cityGroup.add(westBed);

  const westWater = new THREE.Mesh(
    new THREE.PlaneGeometry(CANAL_W, westCanalLen, 2, 48),
    waterMat
  );
  westWater.rotation.x = -Math.PI / 2;
  westWater.position.set(CANAL_X, 0.22, 0);
  cityGroup.add(westWater);

  // South-East Canal (E-W along z = 64)
  const eastCanalStart = CANAL_X + CANAL_HW;
  const eastCanalEnd = CITY_R - 4;
  const eastCanalLen = eastCanalEnd - eastCanalStart;
  const eastCanalMidX = (eastCanalStart + eastCanalEnd) * 0.5;

  const eastBed = new THREE.Mesh(
    new THREE.PlaneGeometry(eastCanalLen, CANAL_W + 0.8),
    matCanalBed
  );
  eastBed.rotation.x = -Math.PI / 2;
  eastBed.position.set(eastCanalMidX, 0.04, CANAL_Z);
  cityGroup.add(eastBed);

  const eastWater = new THREE.Mesh(
    new THREE.PlaneGeometry(eastCanalLen, CANAL_W, 48, 2),
    waterMat
  );
  eastWater.rotation.x = -Math.PI / 2;
  eastWater.position.set(eastCanalMidX, 0.22, CANAL_Z);
  cityGroup.add(eastWater);

  // Stone retaining walls + mossy wet waterline trim + coping cap slabs
  const unitBox = new THREE.BoxGeometry(1, 1, 1);
  function addCanalWall(x, z, lenX, lenZ) {
    // Lower dark mossy wet stone waterline trim
    const wetTrim = new THREE.Mesh(unitBox, matMossyWetStone);
    wetTrim.position.set(x, 0.24, z);
    wetTrim.scale.set(lenX + 0.14, 0.48, lenZ + 0.14);
    wetTrim.receiveShadow = true;
    cityGroup.add(wetTrim);

    // Main weathered stone retaining wall
    const wall = new THREE.Mesh(unitBox, matWallDetail);
    wall.position.set(x, 0.68, z);
    wall.scale.set(lenX, 0.72, lenZ);
    wall.castShadow = true;
    wall.receiveShadow = true;
    cityGroup.add(wall);

    // Projecting stone coping cap slab
    const cap = new THREE.Mesh(unitBox, matCathedralStone);
    cap.position.set(x, 1.09, z);
    cap.scale.set(lenX + 0.22, 0.16, lenZ + 0.22);
    cap.castShadow = true;
    cap.receiveShadow = true;
    cityGroup.add(cap);
  }

  addCanalWall(CANAL_X - CANAL_HW - 0.6, 0, 1.2, westCanalLen);
  const northSegLen = CANAL_Z - CANAL_HW - (-CITY_R + 4);
  addCanalWall(
    CANAL_X + CANAL_HW + 0.6,
    -CITY_R + 4 + northSegLen * 0.5,
    1.2,
    northSegLen
  );
  const southSegLen = CITY_R - 4 - (CANAL_Z + CANAL_HW);
  addCanalWall(
    CANAL_X + CANAL_HW + 0.6,
    CANAL_Z + CANAL_HW + southSegLen * 0.5,
    1.2,
    southSegLen
  );
  addCanalWall(eastCanalMidX, CANAL_Z - CANAL_HW - 0.6, eastCanalLen, 1.2);
  addCanalWall(eastCanalMidX, CANAL_Z + CANAL_HW + 0.6, eastCanalLen, 1.2);

  // Sculpted Arched Stone Bridges with Parapets, Bollards & Under-Bridge Shadow
  const bridgeArchGeo = createStoneArchGeometry(3.4, 4.4, 1.05, 14);
  const aoPlaneGeo = new THREE.PlaneGeometry(1, 1);
  aoPlaneGeo.rotateX(-Math.PI / 2);

  function buildArchedBridge(cx, cz, spanAxis, width) {
    const g = new THREE.Group();
    g.position.set(cx, 0, cz);
    if (spanAxis === 'z') g.rotation.y = Math.PI / 2;

    // Dark cool shadow cast onto canal water beneath arch
    const waterShadow = new THREE.Mesh(aoPlaneGeo, matContactAO);
    waterShadow.position.set(0, 0.25, 0);
    waterShadow.scale.set(CANAL_W + 1.2, 1, width + 1.8);
    g.add(waterShadow);

    // Sculpted stone arch ribs
    for (const sz of [-1, 1]) {
      const rib = new THREE.Mesh(bridgeArchGeo, matCathedralStone);
      rib.position.set(0, -1.72, sz * width * 0.46);
      rib.scale.set(1.06, 0.74, 0.95);
      rib.castShadow = true;
      rib.receiveShadow = true;
      g.add(rib);
    }

    // Bridge roadway deck
    const deck = new THREE.Mesh(unitBox, matPlaza);
    deck.position.set(0, 1.12, 0);
    deck.scale.set(CANAL_W + 3.4, 0.46, width);
    deck.receiveShadow = true;
    deck.castShadow = true;
    g.add(deck);

    for (const s of [-1, 1]) {
      // Approach ramps
      const ramp = new THREE.Mesh(unitBox, matPlaza);
      ramp.position.set(s * (CANAL_W * 0.5 + 3.15), 0.56, 0);
      ramp.rotation.z = -s * 0.24;
      ramp.scale.set(4.3, 0.4, width);
      ramp.receiveShadow = true;
      g.add(ramp);

      // Stone parapet wall + coping trim
      const parapet = new THREE.Mesh(unitBox, matCathedralStone);
      parapet.position.set(0, 1.82, s * (width * 0.5 - 0.36));
      parapet.scale.set(CANAL_W + 4.8, 1.05, 0.68);
      parapet.castShadow = true;
      parapet.receiveShadow = true;
      g.add(parapet);

      const cap = new THREE.Mesh(unitBox, matPlinthDark);
      cap.position.set(0, 2.38, s * (width * 0.5 - 0.36));
      cap.scale.set(CANAL_W + 5.0, 0.16, 0.82);
      g.add(cap);

      // Corner stone bollards with iron-caged warm lanterns
      for (const sx of [-1, 1]) {
        const px = sx * (CANAL_W * 0.5 + 2.3);
        const pz = s * (width * 0.5 - 0.36);

        const post = new THREE.Mesh(unitBox, matCathedralStone);
        post.position.set(px, 2.02, pz);
        post.scale.set(0.9, 2.25, 0.9);
        post.castShadow = true;
        g.add(post);

        const ironBase = new THREE.Mesh(unitBox, matDarkIron);
        ironBase.position.set(px, 3.2, pz);
        ironBase.scale.set(0.55, 0.16, 0.55);
        g.add(ironBase);

        const lamp = new THREE.Mesh(unitBox, matLanternGlow);
        lamp.position.set(px, 3.55, pz);
        lamp.scale.set(0.36, 0.54, 0.36);
        g.add(lamp);

        const ironCap = new THREE.Mesh(
          new THREE.ConeGeometry(0.38, 0.32, 4),
          matDarkIron
        );
        ironCap.position.set(px, 3.96, pz);
        ironCap.rotation.y = Math.PI / 4;
        g.add(ironCap);
      }
    }

    cityGroup.add(g);
  }

  buildArchedBridge(CANAL_X, 0, 'x', 22);
  buildArchedBridge(CANAL_X, -120, 'x', 10);
  buildArchedBridge(CANAL_X, -48, 'x', 10);
  buildArchedBridge(CANAL_X, 118, 'x', 10);
  buildArchedBridge(0, CANAL_Z, 'z', 22);
  buildArchedBridge(72, CANAL_Z, 'z', 10);
  buildArchedBridge(132, CANAL_Z, 'z', 10);

  // --------------------------------------------------------------------------
  // 5. Colossal 56m Wall Maria + Rain-Streak Weathering, Gatehouse & Banners
  // --------------------------------------------------------------------------
  const WALL_THICK = 14;
  const WALL_FULL_SPAN = (CITY_R + WALL_THICK) * 2;

  const wallDefs = [
    {
      cx: 0,
      cz: -(CITY_R + WALL_THICK * 0.5),
      sx: WALL_FULL_SPAN,
      sz: WALL_THICK,
      innerAxis: 'north',
      col: {
        minX: -(CITY_R + WALL_THICK),
        maxX: CITY_R + WALL_THICK,
        minY: 0,
        maxY: WALL_H,
        minZ: -(CITY_R + WALL_THICK),
        maxZ: -CITY_R,
      },
    },
    {
      cx: 0,
      cz: CITY_R + WALL_THICK * 0.5,
      sx: WALL_FULL_SPAN,
      sz: WALL_THICK,
      innerAxis: 'south',
      col: {
        minX: -(CITY_R + WALL_THICK),
        maxX: CITY_R + WALL_THICK,
        minY: 0,
        maxY: WALL_H,
        minZ: CITY_R,
        maxZ: CITY_R + WALL_THICK,
      },
    },
    {
      cx: -(CITY_R + WALL_THICK * 0.5),
      cz: 0,
      sx: WALL_THICK,
      sz: CITY_R * 2,
      innerAxis: 'west',
      col: {
        minX: -(CITY_R + WALL_THICK),
        maxX: -CITY_R,
        minY: 0,
        maxY: WALL_H,
        minZ: -CITY_R,
        maxZ: CITY_R,
      },
    },
    {
      cx: CITY_R + WALL_THICK * 0.5,
      cz: 0,
      sx: WALL_THICK,
      sz: CITY_R * 2,
      innerAxis: 'east',
      col: {
        minX: CITY_R,
        maxX: CITY_R + WALL_THICK,
        minY: 0,
        maxY: WALL_H,
        minZ: -CITY_R,
        maxZ: CITY_R,
      },
    },
  ];

  const matRainStreak = new THREE.MeshBasicMaterial({
    map: createRainStreakTexture(),
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });

  for (const w of wallDefs) {
    const mesh = new THREE.Mesh(unitBox, matWallMain);
    mesh.position.set(w.cx, WALL_H * 0.5, w.cz);
    mesh.scale.set(w.sx, WALL_H, w.sz);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    cityGroup.add(mesh);

    // Massive dark weathered base plinth grounding Wall Maria into the earth
    const basePlinth = new THREE.Mesh(unitBox, matPlinthDark);
    basePlinth.position.set(w.cx, 2.2, w.cz);
    basePlinth.scale.set(w.sx + 2.2, 4.4, w.sz + 2.2);
    basePlinth.receiveShadow = true;
    cityGroup.add(basePlinth);

    // Mid-wall horizontal masonry stringcourse (breaks up 56m vertical height)
    const midBand = new THREE.Mesh(unitBox, matWallDetail);
    midBand.position.set(w.cx, 31.0, w.cz);
    midBand.scale.set(w.sx + 1.4, 1.8, w.sz + 1.4);
    midBand.receiveShadow = true;
    cityGroup.add(midBand);

    // Projecting stone cornice band at parapet top
    const cornice = new THREE.Mesh(unitBox, matCathedralStone);
    cornice.position.set(w.cx, WALL_H - 0.85, w.cz);
    cornice.scale.set(w.sx + 2.8, 2.4, w.sz + 2.8);
    cornice.receiveShadow = true;
    cityGroup.add(cornice);

    // Weathered rain-streak staining plane hugging inner colossal face
    const streakSpan =
      w.innerAxis === 'north' || w.innerAxis === 'south'
        ? CITY_R * 2
        : CITY_R * 2;
    const streakPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(streakSpan, WALL_H),
      matRainStreak
    );
    if (w.innerAxis === 'north') {
      streakPlane.position.set(0, WALL_H * 0.5, -CITY_R + 0.14);
    } else if (w.innerAxis === 'south') {
      streakPlane.position.set(0, WALL_H * 0.5, CITY_R - 0.14);
      streakPlane.rotation.y = Math.PI;
    } else if (w.innerAxis === 'west') {
      streakPlane.position.set(-CITY_R + 0.14, WALL_H * 0.5, 0);
      streakPlane.rotation.y = Math.PI / 2;
    } else {
      streakPlane.position.set(CITY_R - 0.14, WALL_H * 0.5, 0);
      streakPlane.rotation.y = -Math.PI / 2;
    }
    cityGroup.add(streakPlane);

    state.buildings.push({
      ...w.col,
      height: WALL_H,
      roofY: WALL_H,
      isWall: true,
    });
  }

  // Instanced Buttresses, Merlons, Parapet Garrison Cannons & Wall Banners
  const wallBatch = new InstanceBatcher();
  const cannonBarrelGeo = new THREE.CylinderGeometry(0.32, 0.48, 4.0, 10);
  cannonBarrelGeo.rotateX(Math.PI / 2 - 0.08);
  const cannonWheelGeo = new THREE.CylinderGeometry(0.55, 0.55, 0.22, 10);
  cannonWheelGeo.rotateZ(Math.PI / 2);

  wallBatch.register(
    'buttress',
    createWallButtressGeometry(),
    matWallDetail,
    true,
    true
  );
  wallBatch.register(
    'merlon',
    new THREE.BoxGeometry(3.2, 2.8, 1.55),
    matCathedralStone,
    true,
    true
  );
  wallBatch.register('cannonBarrel', cannonBarrelGeo, matDarkIron, false, false);
  wallBatch.register(
    'cannonCarriage',
    new THREE.BoxGeometry(1.5, 0.85, 2.5),
    matDarkTimber,
    false,
    false
  );
  wallBatch.register('cannonWheel', cannonWheelGeo, matDarkIron, false, false);
  wallBatch.register(
    'bannerEmerald',
    new THREE.PlaneGeometry(4.4, 15.5),
    matBannerEmerald,
    false,
    true
  );
  wallBatch.register(
    'bannerCrimson',
    new THREE.PlaneGeometry(4.4, 15.5),
    matBannerCrimson,
    false,
    true
  );

  // Deeper colossal buttresses every 22m + alternating Survey Corps / Garrison banners
  let bCount = 0;
  for (let p = -176; p <= 176; p += 22) {
    if (Math.abs(p) > 22) {
      wallBatch.addTRS('buttress', p, 0, -CITY_R, 0, 0, 0, 1, 1, 1);
      if (bCount % 2 === 0 && Math.abs(p) > 36) {
        wallBatch.addTRS(
          bCount % 4 === 0 ? 'bannerEmerald' : 'bannerCrimson',
          p,
          44.0,
          -CITY_R + 2.65,
          0,
          0,
          0,
          1,
          1,
          1
        );
      }
    }
    wallBatch.addTRS('buttress', p, 0, CITY_R, 0, Math.PI, 0, 1, 1, 1);
    wallBatch.addTRS('buttress', -CITY_R, 0, p, 0, Math.PI / 2, 0, 1, 1, 1);
    wallBatch.addTRS('buttress', CITY_R, 0, p, 0, -Math.PI / 2, 0, 1, 1, 1);

    if (bCount % 3 === 0 && Math.abs(p) > 30 && Math.abs(p) < 160) {
      wallBatch.addTRS(
        bCount % 6 === 0 ? 'bannerEmerald' : 'bannerCrimson',
        -CITY_R + 2.65,
        44.0,
        p,
        0,
        Math.PI / 2,
        0,
        1,
        1,
        1
      );
      wallBatch.addTRS(
        bCount % 6 === 0 ? 'bannerCrimson' : 'bannerEmerald',
        CITY_R - 2.65,
        44.0,
        p,
        0,
        -Math.PI / 2,
        0,
        1,
        1,
        1
      );
    }
    bCount++;
  }

  // Crenellated merlons around the entire parapet rim
  const merlonStep = 6.2;
  for (let p = -CITY_R; p <= CITY_R; p += merlonStep) {
    if (Math.abs(p) > 22) {
      wallBatch.addTRS('merlon', p, WALL_H + 1.4, -CITY_R + 0.65, 0, 0, 0, 1, 1, 1);
      wallBatch.addTRS(
        'merlon',
        p,
        WALL_H + 1.4,
        -CITY_R - WALL_THICK + 0.4,
        0,
        0,
        0,
        1,
        1,
        1
      );
    }
    wallBatch.addTRS('merlon', p, WALL_H + 1.4, CITY_R - 0.65, 0, 0, 0, 1, 1, 1);
    wallBatch.addTRS(
      'merlon',
      p,
      WALL_H + 1.4,
      CITY_R + WALL_THICK - 0.4,
      0,
      0,
      0,
      1,
      1,
      1
    );
    wallBatch.addTRS(
      'merlon',
      -CITY_R + 0.65,
      WALL_H + 1.4,
      p,
      0,
      Math.PI / 2,
      0,
      1,
      1,
      1
    );
    wallBatch.addTRS(
      'merlon',
      -CITY_R - WALL_THICK + 0.4,
      WALL_H + 1.4,
      p,
      0,
      Math.PI / 2,
      0,
      1,
      1,
      1
    );
    wallBatch.addTRS(
      'merlon',
      CITY_R - 0.65,
      WALL_H + 1.4,
      p,
      0,
      Math.PI / 2,
      0,
      1,
      1,
      1
    );
    wallBatch.addTRS(
      'merlon',
      CITY_R + WALL_THICK - 0.4,
      WALL_H + 1.4,
      p,
      0,
      Math.PI / 2,
      0,
      1,
      1,
      1
    );
  }

  // Rooftop Garrison Artillery Cannons on wheeled carriages
  function addParapetCannon(x, z, rotY) {
    wallBatch.addTRS('cannonCarriage', x, WALL_H + 0.78, z, 0, rotY, 0, 1, 1, 1);
    const cosR = Math.cos(rotY);
    const sinR = Math.sin(rotY);
    wallBatch.addTRS(
      'cannonBarrel',
      x + sinR * 0.95,
      WALL_H + 1.56,
      z + cosR * 0.95,
      0,
      rotY,
      0,
      1,
      1,
      1
    );
    for (const side of [-0.9, 0.9]) {
      wallBatch.addTRS(
        'cannonWheel',
        x + cosR * side,
        WALL_H + 0.55,
        z - sinR * side,
        0,
        rotY,
        0,
        1,
        1,
        1
      );
    }
  }
  for (let p = -150; p <= 150; p += 28) {
    if (Math.abs(p) > 24) {
      addParapetCannon(p, -CITY_R - 4.8, 0);
      addParapetCannon(p, -CITY_R - 9.8, Math.PI);
    }
  }
  for (let p = -130; p <= 130; p += 46) {
    addParapetCannon(-CITY_R - 6.0, p, Math.PI / 2);
    addParapetCannon(CITY_R + 6.0, p, -Math.PI / 2);
  }
  wallBatch.flush(cityGroup);

  // 4 Corner Bastion Towers at (+-194, +-194)
  const cornerRoofGeo = new THREE.ConeGeometry(13.8, 16.5, 4);
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const bx = sx * (CITY_R + 4);
      const bz = sz * (CITY_R + 4);
      const tower = new THREE.Mesh(unitBox, matWallDetail);
      tower.position.set(bx, 33, bz);
      tower.scale.set(19.5, 66, 19.5);
      tower.castShadow = true;
      tower.receiveShadow = true;
      cityGroup.add(tower);

      const roof = new THREE.Mesh(cornerRoofGeo, matRoofVariants[4]);
      roof.position.set(bx, 74.2, bz);
      roof.rotation.y = Math.PI / 4;
      cityGroup.add(roof);
    }
  }

  // Animated fluttering hero banners list
  const flutteringBanners = [];

  // Massive Recessed Arched North Outer Gatehouse (x = 0, z = -CITY_R)
  {
    const gateGroup = new THREE.Group();
    gateGroup.position.set(0, 0, -CITY_R);
    cityGroup.add(gateGroup);

    const matGateVoid = new THREE.MeshStandardMaterial({
      color: 0x090a0d,
      roughness: 1.0,
      metalness: 0.0,
    });
    const gateRecess = new THREE.Mesh(unitBox, matGateVoid);
    gateRecess.position.set(0, 11.5, 0.25);
    gateRecess.scale.set(19, 23, 2.2);
    gateGroup.add(gateRecess);

    const gateArchGeo = createStoneArchGeometry(9.4, 13.4, 5.0, 18);
    const gateArch = new THREE.Mesh(gateArchGeo, matCathedralStone);
    gateArch.position.set(0, 14.2, 1.6);
    gateArch.castShadow = true;
    gateArch.receiveShadow = true;
    gateGroup.add(gateArch);

    for (const s of [-1, 1]) {
      const jamb = new THREE.Mesh(unitBox, matCathedralStone);
      jamb.position.set(s * 11.4, 7.2, 1.6);
      jamb.scale.set(4.0, 14.4, 5.0);
      jamb.castShadow = true;
      jamb.receiveShadow = true;
      gateGroup.add(jamb);
    }

    // Heavy Forged Iron Portcullis with bottom iron spikes
    const spikeGeo = new THREE.ConeGeometry(0.24, 1.15, 4);
    spikeGeo.rotateX(Math.PI);
    for (let x = -8.2; x <= 8.21; x += 2.05) {
      const vBar = new THREE.Mesh(unitBox, matDarkIron);
      vBar.position.set(x, 12.6, 1.3);
      vBar.scale.set(0.38, 21.0, 0.38);
      gateGroup.add(vBar);

      const spike = new THREE.Mesh(spikeGeo, matDarkIron);
      spike.position.set(x, 1.65, 1.3);
      gateGroup.add(spike);
    }
    for (let y = 3.2; y <= 20.5; y += 3.1) {
      const hBar = new THREE.Mesh(unitBox, matDarkIron);
      hBar.position.set(0, y, 1.3);
      hBar.scale.set(18.6, 0.38, 0.38);
      gateGroup.add(hBar);
    }

    // Twin Flanking Gatehouse Watchtowers (72m!)
    const gateRoofGeo = new THREE.ConeGeometry(9.8, 13.5, 4);
    const heroBannerGeo = new THREE.PlaneGeometry(4.2, 16.5, 1, 6);
    for (const s of [-1, 1]) {
      const tx = s * 17.5;
      const shaft = new THREE.Mesh(unitBox, matWallDetail);
      shaft.position.set(tx, 34, 2.2);
      shaft.scale.set(12.6, 68, 15.6);
      shaft.castShadow = true;
      shaft.receiveShadow = true;
      gateGroup.add(shaft);

      const towerPlinth = new THREE.Mesh(unitBox, matPlinthDark);
      towerPlinth.position.set(tx, 1.6, 2.2);
      towerPlinth.scale.set(13.6, 3.2, 16.6);
      gateGroup.add(towerPlinth);

      const crown = new THREE.Mesh(unitBox, matCathedralStone);
      crown.position.set(tx, 66.8, 2.2);
      crown.scale.set(14.4, 3.2, 17.4);
      gateGroup.add(crown);

      const tRoof = new THREE.Mesh(gateRoofGeo, matRoofVariants[4]);
      tRoof.position.set(tx, 75.0, 2.2);
      tRoof.rotation.y = Math.PI / 4;
      gateGroup.add(tRoof);

      // Narrow recessed arrow-slits (dark daytime slits, subtle warm upper watch slit)
      for (const wy of [20, 36, 52]) {
        const slit = new THREE.Mesh(
          unitBox,
          wy === 52 ? matTavernWindow : matDayWindow
        );
        slit.position.set(tx, wy, 10.08);
        slit.scale.set(1.1, 3.2, 0.24);
        gateGroup.add(slit);
      }

      // Iconic Survey Corps Emerald & Garrison Crimson Hero Banners
      const bannerMesh = new THREE.Mesh(
        heroBannerGeo,
        s < 0 ? matBannerEmerald : matBannerCrimson
      );
      bannerMesh.position.set(tx, 43.5, 10.35);
      gateGroup.add(bannerMesh);
      flutteringBanners.push({ mesh: bannerMesh, phase: s * 1.4, baseRotX: 0 });

      state.buildings.push({
        minX: tx - 6.3,
        maxX: tx + 6.3,
        minY: 0,
        maxY: 68,
        minZ: -CITY_R - 5.5,
        maxZ: -CITY_R + 10.0,
        height: 68,
        roofY: 68,
        isWall: true,
      });
    }

    const bridgeLintel = new THREE.Mesh(unitBox, matCathedralStone);
    bridgeLintel.position.set(0, 61.5, 2.0);
    bridgeLintel.scale.set(24, 7.5, 9.5);
    bridgeLintel.castShadow = true;
    gateGroup.add(bridgeLintel);

    // Twin flaming signal braziers atop the gatehouse
    for (const s of [-1, 1]) {
      const brazier = new THREE.Mesh(
        new THREE.CylinderGeometry(1.1, 0.65, 1.4, 8),
        matDarkIron
      );
      brazier.position.set(s * 8.5, 66.0, 5.2);
      gateGroup.add(brazier);

      const flame = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.95, 0),
        matLanternGlow
      );
      flame.position.set(s * 8.5, 67.4, 5.2);
      gateGroup.add(flame);
    }
  }

  // --------------------------------------------------------------------------
  // 6. Grand Central Cathedral & 64m Gothic Clocktower (x = 0, z = 0)
  // --------------------------------------------------------------------------
  {
    const cath = new THREE.Group();
    cityGroup.add(cath);

    // Grounded Contact AO beneath Cathedral footprint
    const cathAO = new THREE.Mesh(aoPlaneGeo, matContactAO);
    cathAO.position.set(0, 0.06, 0);
    cathAO.scale.set(29, 1, 32);
    cath.add(cathAO);

    // Stepped dark stone foundation plinth
    const plinth = new THREE.Mesh(unitBox, matPlinthDark);
    plinth.position.set(0, 0.75, 0);
    plinth.scale.set(22.6, 1.5, 26.6);
    plinth.receiveShadow = true;
    cath.add(plinth);

    const nave = new THREE.Mesh(unitBox, matCathedralStone);
    nave.position.set(0, 10.5, 0);
    nave.scale.set(17, 19, 22);
    nave.castShadow = true;
    nave.receiveShadow = true;
    cath.add(nave);

    const transept = new THREE.Mesh(unitBox, matCathedralStone);
    transept.position.set(0, 9.2, 0);
    transept.scale.set(23.5, 16.5, 10.5);
    transept.castShadow = true;
    transept.receiveShadow = true;
    cath.add(transept);

    const gableRoofUnit = createGableRoofGeometry();
    const gableEndUnit = createGableEndGeometry();

    const naveRoof = new THREE.Mesh(gableRoofUnit, matRoofVariants[3]);
    naveRoof.position.set(0, 20.0, 0);
    naveRoof.scale.set(17.5, 7.6, 22.4);
    naveRoof.castShadow = true;
    cath.add(naveRoof);

    const naveGables = new THREE.Mesh(gableEndUnit, matCathedralStone);
    naveGables.position.set(0, 20.0, 0);
    naveGables.scale.set(17.0, 7.5, 22.0);
    cath.add(naveGables);

    const transRoof = new THREE.Mesh(gableRoofUnit, matRoofVariants[3]);
    transRoof.position.set(0, 17.5, 0);
    transRoof.rotation.y = Math.PI / 2;
    transRoof.scale.set(10.8, 5.8, 23.8);
    transRoof.castShadow = true;
    cath.add(transRoof);

    for (const sx of [-1, 1]) {
      for (const bz of [-8.2, -3.0, 3.0, 8.2]) {
        const butt = new THREE.Mesh(unitBox, matCathedralStone);
        butt.position.set(sx * 9.1, 8.5, bz);
        butt.scale.set(1.6, 17, 1.4);
        butt.castShadow = true;
        cath.add(butt);
      }
      for (const wz of [-5.6, 5.6]) {
        const lancet = new THREE.Mesh(unitBox, matTavernWindow);
        lancet.position.set(sx * 8.62, 11.2, wz);
        lancet.scale.set(0.25, 7.8, 2.2);
        cath.add(lancet);
      }
    }

    // Gothic Rose Windows (tasteful stained-glass glow)
    const roseTex = createRoseWindowTexture();
    const matRose = new THREE.MeshStandardMaterial({
      map: roseTex,
      emissiveMap: roseTex,
      emissive: 0xd97d32,
      emissiveIntensity: 0.62,
      roughness: 0.28,
    });
    const roseGeo = new THREE.CircleGeometry(3.4, 24);
    for (const sz of [-1, 1]) {
      const rose = new THREE.Mesh(roseGeo, matRose);
      rose.position.set(0, 14.5, sz * 11.12);
      if (sz < 0) rose.rotation.y = Math.PI;
      cath.add(rose);

      const door = new THREE.Mesh(unitBox, matDarkTimber);
      door.position.set(0, 3.8, sz * 11.08);
      door.scale.set(4.8, 6.6, 0.4);
      cath.add(door);

      const portalArch = new THREE.Mesh(
        createStoneArchGeometry(2.5, 3.5, 1.4, 14),
        matCathedralStone
      );
      portalArch.position.set(0, 6.2, sz * 11.2);
      cath.add(portalArch);

      // Flanking Survey Corps emerald banners on Cathedral front
      for (const sx of [-1, 1]) {
        const cb = new THREE.Mesh(
          new THREE.PlaneGeometry(2.1, 8.2),
          matBannerEmerald
        );
        cb.position.set(sx * 6.4, 11.2, sz * 11.25);
        if (sz < 0) cb.rotation.y = Math.PI;
        cath.add(cb);
        flutteringBanners.push({
          mesh: cb,
          phase: sx * 2.1 + sz,
          baseRotX: 0,
        });
      }
    }

    // Central Gothic Bell & Clocktower Shaft
    const towerShaft = new THREE.Mesh(unitBox, matCathedralStone);
    towerShaft.position.set(0, 29.0, 0);
    towerShaft.scale.set(10.4, 26.0, 10.4);
    towerShaft.castShadow = true;
    towerShaft.receiveShadow = true;
    cath.add(towerShaft);

    for (const sy of [27.5, 39.5, 42.2]) {
      const band = new THREE.Mesh(unitBox, matCathedralStone);
      band.position.set(0, sy, 0);
      band.scale.set(11.4, 0.95, 11.4);
      cath.add(band);
    }

    const clockTex = createClockFaceTexture();
    const matClock = new THREE.MeshStandardMaterial({
      map: clockTex,
      emissiveMap: clockTex,
      emissive: 0xdca048,
      emissiveIntensity: 0.48,
      roughness: 0.35,
    });
    const clockGeo = new THREE.CircleGeometry(3.2, 24);
    const clockAngles = [0, Math.PI / 2, Math.PI, -Math.PI / 2];
    for (const a of clockAngles) {
      const face = new THREE.Mesh(clockGeo, matClock);
      face.position.set(Math.sin(a) * 5.32, 34.0, Math.cos(a) * 5.32);
      face.rotation.y = a;
      cath.add(face);
    }

    const belfryCore = new THREE.Mesh(unitBox, matDarkIron);
    belfryCore.position.set(0, 45.2, 0);
    belfryCore.scale.set(6.2, 6.0, 6.2);
    cath.add(belfryCore);

    const bell = new THREE.Mesh(
      new THREE.CylinderGeometry(0.9, 1.85, 2.6, 12),
      matBronze
    );
    bell.position.set(0, 45.2, 0);
    cath.add(bell);

    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const pillar = new THREE.Mesh(unitBox, matCathedralStone);
        pillar.position.set(sx * 4.3, 45.4, sz * 4.3);
        pillar.scale.set(1.9, 7.0, 1.9);
        pillar.castShadow = true;
        cath.add(pillar);

        const pinnacle = new THREE.Mesh(
          new THREE.ConeGeometry(1.15, 7.6, 4),
          matCathedralStone
        );
        pinnacle.position.set(sx * 4.4, 52.6, sz * 4.4);
        pinnacle.rotation.y = Math.PI / 4;
        cath.add(pinnacle);
      }
    }

    const belfryCap = new THREE.Mesh(unitBox, matCathedralStone);
    belfryCap.position.set(0, 49.0, 0);
    belfryCap.scale.set(10.8, 1.2, 10.8);
    cath.add(belfryCap);

    const spire = new THREE.Mesh(
      new THREE.ConeGeometry(4.6, 14.5, 8),
      matRoofVariants[4]
    );
    spire.position.set(0, 56.8, 0);
    spire.castShadow = true;
    cath.add(spire);

    const finialV = new THREE.Mesh(
      new THREE.CylinderGeometry(0.14, 0.18, 3.6, 6),
      matGoldFinial
    );
    finialV.position.set(0, 64.5, 0);
    cath.add(finialV);

    const finialH = new THREE.Mesh(unitBox, matGoldFinial);
    finialH.position.set(0, 65.1, 0);
    finialH.scale.set(1.9, 0.24, 0.24);
    cath.add(finialH);

    state.buildings.push({
      minX: -9.0,
      maxX: 9.0,
      minY: 0,
      maxY: 21,
      minZ: -11.5,
      maxZ: 11.5,
      height: 21,
      roofY: 21,
      isWall: false,
    });
    state.buildings.push({
      minX: -5.4,
      maxX: 5.4,
      minY: 0,
      maxY: 50,
      minZ: -5.4,
      maxZ: 5.4,
      height: 50,
      roofY: 50,
      isWall: false,
    });
  }

  // --------------------------------------------------------------------------
  // 7. Rich Varied Medieval Architecture + Contact AO Skirting + Stepped Gables
  // --------------------------------------------------------------------------
  const archBatch = new InstanceBatcher();
  const gableRoofGeo = createGableRoofGeometry();
  const gableEndGeo = createGableEndGeometry();
  const hipRoofGeo = createHipRoofGeometry();
  const coneRoofGeo = new THREE.ConeGeometry(0.72, 1.0, 4);

  archBatch.register('contactAO', aoPlaneGeo, matContactAO, false, false);
  archBatch.register('plinthDark', unitBox, matPlinthDark, true, true);
  archBatch.register('stoneBase', unitBox, matStoneBase, true, true);
  archBatch.register('timberTrim', unitBox, matDarkTimber, false, true);
  archBatch.register('balconyWood', unitBox, matWarmWood, false, true);
  archBatch.register('shutter', unitBox, matShutterGreen, false, true);
  archBatch.register('ironBracket', unitBox, matDarkIron, false, false);
  archBatch.register('shopSign', unitBox, matWarmWood, false, true);
  archBatch.register('chimney', unitBox, matBrick, true, true);
  archBatch.register('winDay', unitBox, matDayWindow, false, false);
  archBatch.register('winTavern', unitBox, matTavernWindow, false, false);
  archBatch.register('awning0', unitBox, matAwningCrimson, false, true);
  archBatch.register('awning1', unitBox, matAwningNavy, false, true);
  archBatch.register('awning2', unitBox, matAwningOchre, false, true);
  archBatch.register(
    'towerBanner',
    new THREE.PlaneGeometry(2.6, 9.5),
    matBannerCrimson,
    false,
    true
  );

  for (let i = 0; i < matPlasterVariants.length; i++) {
    archBatch.register(`plaster${i}`, unitBox, matPlasterVariants[i], true, true);
    archBatch.register(
      `gableEnd${i}`,
      gableEndGeo,
      matPlasterVariants[i],
      true,
      true
    );
  }
  for (let i = 0; i < matRoofVariants.length; i++) {
    archBatch.register(
      `gableRoof${i}`,
      gableRoofGeo,
      matRoofVariants[i],
      true,
      true
    );
    archBatch.register(
      `hipRoof${i}`,
      hipRoofGeo,
      matRoofVariants[i],
      true,
      true
    );
    archBatch.register(
      `coneRoof${i}`,
      coneRoofGeo,
      matRoofVariants[i],
      true,
      true
    );
  }

  const placedRects = [];
  const chimneySmokePoints = [];
  const storefrontPropAnchors = [];

  const RESUPPLY_COORDS = [
    [-72, -72],
    [72, -72],
    [-72, 72],
    [72, 72],
  ];

  function isValidBuildingSlot(cx, cz, w, d) {
    const hw = w * 0.5;
    const hd = d * 0.5;
    const minX = cx - hw;
    const maxX = cx + hw;
    const minZ = cz - hd;
    const maxZ = cz + hd;

    if (minX < -168 || maxX > 168 || minZ < -166 || maxZ > 168) return false;
    if (minX < 18.8 && maxX > -18.8) return false;
    if (minZ < 18.8 && maxZ > -18.8) return false;
    if (minX < 38.5 && maxX > -38.5 && minZ < 38.5 && maxZ > -38.5) return false;
    if (minX < 34 && maxX > -34 && minZ < -136) return false;
    if (minX < CANAL_X + CANAL_HW + 5.0 && maxX > CANAL_X - CANAL_HW - 5.0)
      return false;
    if (
      maxX > CANAL_X - 6 &&
      minZ < CANAL_Z + CANAL_HW + 5.0 &&
      maxZ > CANAL_Z - CANAL_HW - 5.0
    ) {
      return false;
    }
    for (const [rx, rz] of RESUPPLY_COORDS) {
      const dx = Math.max(minX - rx, 0, rx - maxX);
      const dz = Math.max(minZ - rz, 0, rz - maxZ);
      if (dx * dx + dz * dz < 14.8 * 14.8) return false;
    }
    const pad = 2.6;
    for (let i = 0; i < placedRects.length; i++) {
      const r = placedRects[i];
      if (
        minX - pad < r.maxX &&
        maxX + pad > r.minX &&
        minZ - pad < r.maxZ &&
        maxZ + pad > r.minZ
      ) {
        return false;
      }
    }
    return true;
  }

  // Grounding helper: dark weathered stone foundation plinth + soft Contact AO quad
  function addBuildingGrounding(cx, cz, w, d) {
    archBatch.addTRS('contactAO', cx, 0.048, cz, 0, 0, 0, w + 2.8, 1, d + 2.8);
    archBatch.addTRS('plinthDark', cx, 0.36, cz, 0, 0, 0, w + 0.36, 0.72, d + 0.36);
  }

  // Recessed daytime windows with timber frames & shutters (ONLY ~7% subtle warm tavern!)
  function addFacadeWindows(cx, cz, y, w, d, rows, colsX, colsZ, allowTavern = false) {
    const rowStep = rows > 1 ? 3.25 : 0;
    const baseY = y - ((rows - 1) * rowStep) * 0.5;
    for (let r = 0; r < rows; r++) {
      const wy = baseY + r * rowStep;
      const tavernChance = allowTavern && r === 0 ? 0.09 : 0.05;

      for (let c = 0; c < colsX; c++) {
        const t = colsX === 1 ? 0 : (c / (colsX - 1) - 0.5) * (w - 3.1);
        for (const sz of [-1, 1]) {
          const wz = cz + sz * (d * 0.5 + 0.06);
          const lit = rand() < tavernChance;
          archBatch.addTRS(
            lit ? 'winTavern' : 'winDay',
            cx + t, wy, wz,
            0, 0, 0,
            1.1, 1.58, 0.14
          );
          // Sill & header timber lintel
          archBatch.addTRS(
            'timberTrim',
            cx + t, wy - 0.86, wz + sz * 0.05,
            0, 0, 0,
            1.36, 0.16, 0.22
          );
          // Occasional flanking medieval wooden shutters
          if (rand() < 0.45) {
            for (const ss of [-1, 1]) {
              archBatch.addTRS(
                'shutter',
                cx + t + ss * 0.76, wy, wz + sz * 0.02,
                0, 0, 0,
                0.38, 1.56, 0.1
              );
            }
          }
        }
      }

      for (let c = 0; c < colsZ; c++) {
        const t = colsZ === 1 ? 0 : (c / (colsZ - 1) - 0.5) * (d - 3.1);
        for (const sx of [-1, 1]) {
          const wx = cx + sx * (w * 0.5 + 0.06);
          const lit = rand() < tavernChance;
          archBatch.addTRS(
            lit ? 'winTavern' : 'winDay',
            wx, wy, cz + t,
            0, 0, 0,
            0.14, 1.58, 1.1
          );
          archBatch.addTRS(
            'timberTrim',
            wx + sx * 0.05, wy - 0.86, cz + t,
            0, 0, 0,
            0.22, 0.16, 1.36
          );
        }
      }
    }
  }

  /**
   * Type A: Varied Half-Timbered Medieval Townhouse (10m–32m silhouette variety!)
   * Features Contact AO plinth, overhanging timber jetty + diagonal knee braces,
   * pitched gable OR classic stepped gable (Treppengiebel), exposed roof trusses,
   * dormers, iron shop signs, and smoking brick chimneys.
   */
  function spawnTownhouse(cx, cz, w, d, upperH, roofH, orient90) {
    const pIdx = Math.floor(rand() * matPlasterVariants.length);
    const rIdx = Math.floor(rand() * matRoofVariants.length);
    const baseH = 3.8 + rand() * 1.4;
    const jetty = 0.78;
    const upW = w + jetty;
    const upD = d + jetty;

    // 0. Grounded Contact AO + Dark Weathered Stone Plinth
    addBuildingGrounding(cx, cz, w, d);

    // 1. Stone ground floor
    archBatch.addTRS('stoneBase', cx, baseH * 0.5, cz, 0, 0, 0, w, baseH, d);
    // Horizontal oak jetty sill beam
    archBatch.addTRS(
      'timberTrim',
      cx, baseH + 0.18, cz,
      0, 0, 0,
      upW + 0.28, 0.38, upD + 0.28
    );

    // Sculpted diagonal timber jetty corbels / knee-braces supporting the overhang!
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        archBatch.addTRS(
          'timberTrim',
          cx + sx * (w * 0.5 + 0.18),
          baseH - 0.36,
          cz + sz * (d * 0.34),
          0, 0, -sx * 0.55,
          0.22, 0.92, 0.24
        );
      }
    }

    // 2. Overhanging half-timbered upper stories
    archBatch.addTRS(
      `plaster${pIdx}`,
      cx, baseH + upperH * 0.5, cz,
      0, 0, 0,
      upW, upperH, upD
    );

    // Mid-floor horizontal timber belt courses
    if (upperH > 8.0) {
      const tiers = upperH > 14.5 ? 2 : 1;
      for (let t = 1; t <= tiers; t++) {
        archBatch.addTRS(
          'timberTrim',
          cx, baseH + (upperH * t) / (tiers + 1), cz,
          0, 0, 0,
          upW + 0.24, 0.34, upD + 0.24
        );
      }
    }

    const eaveY = baseH + upperH;
    archBatch.addTRS(
      'timberTrim',
      cx, eaveY - 0.15, cz,
      0, 0, 0,
      upW + 0.22, 0.32, upD + 0.22
    );

    // 3. Pitched Gable Roof + Plaster Gable Ends + Stepped Gables or Exposed Roof Trusses
    const rotY = orient90 ? Math.PI / 2 : 0;
    const rSpanW = orient90 ? upD : upW;
    const rSpanD = orient90 ? upW : upD;

    archBatch.addTRS(`gableRoof${rIdx}`, cx, eaveY, cz, 0, rotY, 0, rSpanW, roofH, rSpanD);
    archBatch.addTRS(`gableEnd${pIdx}`, cx, eaveY, cz, 0, rotY, 0, rSpanW, roofH, rSpanD);

    const hasSteppedGable = rand() < 0.32;
    if (hasSteppedGable) {
      // Classic European stepped brick/stone parapet gable (Treppengiebel!)
      const steps = 4;
      for (const endSign of [-1, 1]) {
        const endOff = endSign * (rSpanD * 0.5 + 0.18);
        for (let st = 0; st < steps; st++) {
          const frac = st / steps;
          const stepW = rSpanW * (1.0 - frac * 0.78);
          const stepY = eaveY + roofH * (frac + 0.14);
          const stepH = (roofH / steps) * 1.15;
          const gx = orient90 ? cx + endOff : cx;
          const gz = orient90 ? cz : cz + endOff;
          archBatch.addTRS(
            'stoneBase',
            gx, stepY, gz,
            0, rotY, 0,
            stepW, stepH, 0.55
          );
        }
      }
    } else {
      // Exposed medieval gable timber king-post & collar beam truss
      for (const endSign of [-1, 1]) {
        const endOff = endSign * (rSpanD * 0.5 + 0.07);
        const gx = orient90 ? cx + endOff : cx;
        const gz = orient90 ? cz : cz + endOff;
        archBatch.addTRS(
          'timberTrim',
          gx, eaveY + roofH * 0.44, gz,
          0, rotY, 0,
          0.26, roofH * 0.85, 0.18
        );
        archBatch.addTRS(
          'timberTrim',
          gx, eaveY + roofH * 0.42, gz,
          0, rotY, 0,
          rSpanW * 0.56, 0.24, 0.18
        );
      }
    }

    // 4. Recessed Daytime Windows (rare warm tavern window)
    const rows = upperH > 14.0 ? 3 : upperH > 8.5 ? 2 : 1;
    const colsX = Math.max(1, Math.min(3, Math.floor(upW / 4.2)));
    const colsZ = Math.max(1, Math.min(3, Math.floor(upD / 4.2)));
    addFacadeWindows(cx, cz, baseH + upperH * 0.52, upW, upD, rows, colsX, colsZ, true);

    // 5. Roof Dormer Window
    if (roofH > 4.0 && rand() < 0.68) {
      const side = rand() < 0.5 ? 1 : -1;
      const dOff = side * rSpanW * 0.24;
      const dx = orient90 ? cx : cx + dOff;
      const dz = orient90 ? cz + dOff : cz;
      const dy = eaveY + roofH * 0.42;
      archBatch.addTRS(`plaster${pIdx}`, dx, dy, dz, 0, rotY, 0, 2.2, 2.1, 2.3);
      archBatch.addTRS(
        `gableRoof${rIdx}`,
        dx, dy + 1.05, dz,
        0, rotY + Math.PI / 2, 0,
        2.3, 1.35, 2.4
      );
      const wx = orient90 ? dx : dx + side * 1.15;
      const wz = orient90 ? dz + side * 1.15 : dz;
      archBatch.addTRS(
        rand() < 0.08 ? 'winTavern' : 'winDay',
        wx, dy, wz,
        0, rotY, 0,
        0.16, 1.05, 0.98
      );
    }

    // 6. Brick Chimney Stack (curated subset emits gentle rising hearth smoke!)
    if (rand() < 0.8) {
      const chX = cx + (rand() - 0.5) * upW * 0.44;
      const chZ = cz + (rand() - 0.5) * upD * 0.44;
      const chH = roofH * 0.65 + 2.6;
      const chTopY = eaveY + roofH * 0.52 + chH * 0.5 + 0.14;
      archBatch.addTRS(
        'chimney',
        chX, eaveY + roofH * 0.52, chZ,
        0, 0, 0,
        1.05, chH, 1.05
      );
      archBatch.addTRS('plinthDark', chX, chTopY, chZ, 0, 0, 0, 1.38, 0.26, 1.38);
      if (chimneySmokePoints.length < 18 && rand() < 0.22) {
        chimneySmokePoints.push({ x: chX, y: chTopY + 0.6, z: chZ });
      }
    }

    // 7. Protruding Wrought-Iron Shop Sign on street-level facade
    if (rand() < 0.42) {
      const signSide = rand() < 0.5 ? 1 : -1;
      const sx = orient90 ? cx + signSide * (w * 0.5 + 0.72) : cx + (rand() - 0.5) * w * 0.3;
      const sz = orient90 ? cz + (rand() - 0.5) * d * 0.3 : cz + signSide * (d * 0.5 + 0.72);
      const sy = 3.55;
      archBatch.addTRS(
        'ironBracket',
        sx, sy + 0.48, sz,
        0, 0, 0,
        orient90 ? 1.45 : 0.12, 0.12, orient90 ? 0.12 : 1.45
      );
      archBatch.addTRS(
        'shopSign',
        sx + (orient90 ? signSide * 0.18 : 0),
        sy,
        sz + (orient90 ? 0 : signSide * 0.18),
        0, 0, 0,
        orient90 ? 0.92 : 0.12, 0.72, orient90 ? 0.12 : 0.92
      );
    }

    // 8. Occasional Wooden Balcony
    if (rand() < 0.34) {
      const balSide = rand() < 0.5 ? 1 : -1;
      const balY = baseH + 1.4;
      const bx = orient90 ? cx + balSide * (upW * 0.5 + 0.85) : cx;
      const bz = orient90 ? cz : cz + balSide * (upD * 0.5 + 0.85);
      const bw = orient90 ? 1.7 : Math.min(upW * 0.55, 5.2);
      const bd = orient90 ? Math.min(upD * 0.55, 5.2) : 1.7;
      archBatch.addTRS('balconyWood', bx, balY, bz, 0, 0, 0, bw, 0.28, bd);
      archBatch.addTRS('timberTrim', bx, balY + 0.92, bz, 0, 0, 0, bw, 0.16, bd);
    }

    // Track storefront anchor for street crates/barrels
    if (storefrontPropAnchors.length < 90 && rand() < 0.48) {
      const side = rand() < 0.5 ? 1 : -1;
      storefrontPropAnchors.push({
        x: orient90 ? cx + side * (w * 0.5 + 1.15) : cx + (rand() - 0.5) * w * 0.5,
        z: orient90 ? cz + (rand() - 0.5) * d * 0.5 : cz + side * (d * 0.5 + 1.15),
      });
    }

    const totalH = eaveY + roofH * 0.72;
    const rect = {
      minX: cx - upW * 0.5,
      maxX: cx + upW * 0.5,
      minY: 0,
      maxY: totalH,
      minZ: cz - upD * 0.5,
      maxZ: cz + upD * 0.5,
      height: totalH,
      roofY: eaveY,
      isWall: false,
    };
    placedRects.push(rect);
    state.buildings.push(rect);
  }

  /**
   * Type B: Wide Merchant Guild Hall / Mansion with Steep Hipped Roof & Market Awnings
   */
  function spawnGuildHall(cx, cz, w, d, upperH, roofH, orient90) {
    const pIdx = Math.floor(rand() * matPlasterVariants.length);
    const rIdx =
      rand() < 0.58
        ? 3 + Math.floor(rand() * 2)
        : Math.floor(rand() * 3);
    const baseH = 4.6;

    addBuildingGrounding(cx, cz, w, d);

    archBatch.addTRS('stoneBase', cx, baseH * 0.5, cz, 0, 0, 0, w, baseH, d);
    archBatch.addTRS(
      'timberTrim',
      cx, baseH + 0.2, cz,
      0, 0, 0,
      w + 0.62, 0.44, d + 0.62
    );
    archBatch.addTRS(
      `plaster${pIdx}`,
      cx, baseH + upperH * 0.5, cz,
      0, 0, 0,
      w + 0.36, upperH, d + 0.36
    );

    const eaveY = baseH + upperH;
    const rotY = orient90 ? Math.PI / 2 : 0;
    const rw = orient90 ? d + 0.4 : w + 0.4;
    const rd = orient90 ? w + 0.4 : d + 0.4;

    archBatch.addTRS(`hipRoof${rIdx}`, cx, eaveY, cz, 0, rotY, 0, rw, roofH, rd);
    archBatch.addTRS(
      'timberTrim',
      cx, eaveY + roofH + 0.12, cz,
      0, rotY, 0,
      0.38, 0.42, rd * 0.48
    );

    for (const s of [-1, 1]) {
      const chOff = s * rd * 0.26;
      const chX = orient90 ? cx + chOff : cx;
      const chZ = orient90 ? cz : cz + chOff;
      archBatch.addTRS(
        'chimney',
        chX, eaveY + roofH * 0.62, chZ,
        0, 0, 0,
        1.15, roofH * 0.72 + 2.1, 1.15
      );
    }

    const rows = upperH > 8.5 ? 2 : 1;
    const colsX = Math.max(2, Math.min(4, Math.floor(w / 4.2)));
    const colsZ = Math.max(2, Math.min(4, Math.floor(d / 4.2)));
    addFacadeWindows(cx, cz, baseH + upperH * 0.52, w + 0.36, d + 0.36, rows, colsX, colsZ, true);

    // Street-level market fabric awnings
    const awningKey = `awning${Math.floor(rand() * 3)}`;
    for (const sz of [-1, 1]) {
      const az = cz + sz * (d * 0.5 + 1.15);
      archBatch.addTRS(awningKey, cx, 3.15, az, sz * 0.32, 0, 0, w * 0.76, 0.14, 2.35);
      for (const sx of [-1, 1]) {
        archBatch.addTRS(
          'timberTrim',
          cx + sx * (w * 0.35), 1.45, cz + sz * (d * 0.5 + 2.1),
          0, 0, 0,
          0.22, 2.9, 0.22
        );
      }
    }

    if (storefrontPropAnchors.length < 90) {
      storefrontPropAnchors.push({
        x: cx + (rand() - 0.5) * w * 0.45,
        z: cz + (rand() < 0.5 ? 1 : -1) * (d * 0.5 + 1.35),
      });
    }

    const totalH = eaveY + roofH * 0.78;
    const rect = {
      minX: cx - w * 0.52,
      maxX: cx + w * 0.52,
      minY: 0,
      maxY: totalH,
      minZ: cz - d * 0.52,
      maxZ: cz + d * 0.52,
      height: totalH,
      roofY: eaveY,
      isWall: false,
    };
    placedRects.push(rect);
    state.buildings.push(rect);
  }

  /**
   * Type C: District Stone Watchtower (30–36m tall ODM swing anchor + hanging banner!)
   */
  function spawnWatchtower(cx, cz, shaftH) {
    const w = 7.4;
    if (!isValidBuildingSlot(cx, cz, w + 1.5, w + 1.5)) return;

    addBuildingGrounding(cx, cz, w, w);
    archBatch.addTRS('stoneBase', cx, shaftH * 0.5, cz, 0, 0, 0, w, shaftH, w);

    const galW = w + 1.8;
    archBatch.addTRS(
      'timberTrim',
      cx, shaftH - 0.3, cz,
      0, 0, 0,
      galW + 0.24, 0.55, galW + 0.24
    );
    archBatch.addTRS('plaster1', cx, shaftH + 1.8, cz, 0, 0, 0, galW, 3.6, galW);
    addFacadeWindows(cx, cz, shaftH + 1.85, galW, galW, 1, 2, 2, false);
    archBatch.addTRS(
      'coneRoof4',
      cx, shaftH + 7.6, cz,
      0, Math.PI / 4, 0,
      galW * 1.16, 8.4, galW * 1.16
    );
    // Garrison banner draped down tower shaft
    archBatch.addTRS(
      'towerBanner',
      cx, shaftH * 0.62, cz + w * 0.5 + 0.16,
      0, 0, 0,
      1, 1, 1
    );

    const rect = {
      minX: cx - w * 0.5,
      maxX: cx + w * 0.5,
      minY: 0,
      maxY: shaftH + 4.5,
      minZ: cz - w * 0.5,
      maxZ: cz + w * 0.5,
      height: shaftH + 4.5,
      roofY: shaftH + 3.6,
      isWall: false,
    };
    placedRects.push(rect);
    state.buildings.push(rect);
  }

  // 6 District Watchtowers anchoring skyline
  const watchtowerCoords = [
    [-48, -48, 32],
    [48, -48, 34],
    [48, 45, 31],
    [-118, -48, 35],
    [118, -112, 33],
    [116, 118, 32],
  ];
  for (const [wx, wz, wh] of watchtowerCoords) {
    spawnWatchtower(wx, wz, wh);
  }

  // 4 Vaulted Stone Street Archways (12m high fly-through corridors + hanging banners!)
  const streetArchGeo = createStoneArchGeometry(5.6, 7.2, 3.8, 12);
  function spawnStreetArchway(cx, cz, rotY) {
    const g = new THREE.Group();
    g.position.set(cx, 0, cz);
    g.rotation.y = rotY;

    for (const s of [-1, 1]) {
      const pier = new THREE.Mesh(unitBox, matCathedralStone);
      pier.position.set(s * 6.5, 5.2, 0);
      pier.scale.set(2.4, 10.4, 3.8);
      pier.castShadow = true;
      pier.receiveShadow = true;
      g.add(pier);

      const pierPlinth = new THREE.Mesh(unitBox, matPlinthDark);
      pierPlinth.position.set(s * 6.5, 0.45, 0);
      pierPlinth.scale.set(2.8, 0.9, 4.2);
      g.add(pierPlinth);
    }
    const arch = new THREE.Mesh(streetArchGeo, matCathedralStone);
    arch.position.set(0, 10.2, 0);
    arch.castShadow = true;
    g.add(arch);

    const topDeck = new THREE.Mesh(unitBox, matCathedralStone);
    topDeck.position.set(0, 17.6, 0);
    topDeck.scale.set(15.6, 1.4, 4.4);
    g.add(topDeck);

    // Emerald Survey Corps banner hanging from the archway keystone
    const b = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 6.2), matBannerEmerald);
    b.position.set(0, 14.2, 2.25);
    g.add(b);
    flutteringBanners.push({ mesh: b, phase: cx * 0.1 + cz * 0.05, baseRotX: 0 });

    cityGroup.add(g);
  }
  spawnStreetArchway(-48, -104, 0);
  spawnStreetArchway(48, -104, 0);
  spawnStreetArchway(48, 106, 0);
  spawnStreetArchway(-118, 32, Math.PI / 2);

  // Populate Urban Districts across all 4 quadrants with dramatic 10m–32m height rhythm!
  const cellStep = 21.5;
  for (let gx = -156; gx <= 156; gx += cellStep) {
    for (let gz = -154; gz <= 156; gz += cellStep) {
      const jx = gx + (rand() - 0.5) * 5.2;
      const jz = gz + (rand() - 0.5) * 5.2;

      const nearAvenue = Math.abs(jx) < 46 || Math.abs(jz) < 46;
      const nearCenter = Math.hypot(jx, jz) < 95;

      if (nearAvenue && rand() < 0.44) {
        const w = 15.2 + rand() * 5.8;
        const d = 11.2 + rand() * 3.8;
        const orient90 =
          Math.abs(jx) < Math.abs(jz) ? rand() < 0.7 : rand() < 0.3;
        const bw = orient90 ? d : w;
        const bd = orient90 ? w : d;
        if (isValidBuildingSlot(jx, jz, bw, bd)) {
          const upperH = 8.0 + rand() * 8.5 + (nearCenter ? 3.5 : 0);
          const roofH = 5.4 + rand() * 2.8;
          spawnGuildHall(jx, jz, bw, bd, upperH, roofH, orient90);
          continue;
        }
      }

      const w = 9.8 + rand() * 5.2;
      const d = 8.8 + rand() * 4.6;
      if (isValidBuildingSlot(jx, jz, w, d)) {
        // True 10m–32m silhouette rhythm: low cozy cottages, mid burgher houses, tall narrow spires!
        const heightRoll = rand();
        let upperH;
        let roofH;
        if (heightRoll < 0.22) {
          // Cozy 10–13m medieval cottage
          upperH = 4.2 + rand() * 2.4;
          roofH = 3.6 + rand() * 1.4;
        } else if (heightRoll > 0.78) {
          // Soaring 24–32m narrow merchant house
          upperH = 14.5 + rand() * 6.5 + (nearCenter ? 2.5 : 0);
          roofH = 5.6 + rand() * 2.8;
        } else {
          // Classic 15–22m half-timbered townhouse
          upperH = 7.5 + rand() * 6.2 + (nearCenter ? 2.0 : 0);
          roofH = 4.6 + rand() * 2.6;
        }
        spawnTownhouse(jx, jz, w, d, upperH, roofH, rand() < 0.5);
      }
    }
  }

  // Secondary infill pass: narrow cozy cottages & tall corners
  for (let i = 0; i < 95; i++) {
    const cx = (rand() - 0.5) * 320;
    const cz = (rand() - 0.5) * 320;
    const w = 8.2 + rand() * 3.6;
    const d = 7.8 + rand() * 3.4;
    if (isValidBuildingSlot(cx, cz, w, d)) {
      spawnTownhouse(
        cx,
        cz,
        w,
        d,
        4.8 + rand() * 9.0,
        3.8 + rand() * 2.6,
        rand() < 0.5
      );
    }
  }

  archBatch.flush(cityGroup);

  // --------------------------------------------------------------------------
  // 8. AAA Alpha-Cutout Foliage Trees (ZERO Lollipop Spheres!) + Street Life
  //    & Titan Siege Storytelling Props (Curbs, Crates, Barrels, Carts,
  //    Rubble, Glossy Rainwater Puddles, Street Lamps)
  // --------------------------------------------------------------------------
  const propsBatch = new InstanceBatcher();

  // Authentic European Oak/Linden & Cypress Tree geometry (gnarled trunks + branches + leaf cards!)
  const gnarledTrunkGeo = createGnarledTrunkGeometry();
  const branchGeo = new THREE.CylinderGeometry(0.06, 0.16, 2.4, 5);
  branchGeo.translate(0, 1.2, 0);
  const leafCardGeo = createLeafCardGeometry();

  propsBatch.register('treeTrunk', gnarledTrunkGeo, matTrunk, true, true);
  propsBatch.register('treeBranch', branchGeo, matTrunk, true, true);
  propsBatch.register('leafCard', leafCardGeo, matFoliageCards, true, true);

  // Street Lamps
  propsBatch.register(
    'lampPost',
    new THREE.CylinderGeometry(0.1, 0.19, 5.6, 6),
    matDarkIron,
    false,
    false
  );
  propsBatch.register('lampArm', unitBox, matDarkIron, false, false);
  propsBatch.register(
    'lampHead',
    new THREE.OctahedronGeometry(0.38, 0),
    matLanternGlow,
    false,
    false
  );

  // Raised Stone Sidewalk Curbs
  propsBatch.register('sidewalkCurb', unitBox, matSidewalk, false, true);
  propsBatch.register('curbStone', unitBox, matPlinthDark, false, true);

  // Living Medieval City & Siege Props
  propsBatch.register('crate', unitBox, matCrateWood, true, true);
  propsBatch.register(
    'barrel',
    new THREE.CylinderGeometry(0.36, 0.34, 0.92, 9),
    matWarmWood,
    true,
    true
  );
  propsBatch.register(
    'barrelHoop',
    new THREE.CylinderGeometry(0.375, 0.375, 0.08, 9),
    matDarkIron,
    false,
    false
  );
  propsBatch.register('cartBed', unitBox, matWarmWood, true, true);
  propsBatch.register(
    'cartWheel',
    new THREE.CylinderGeometry(0.62, 0.62, 0.14, 12),
    matDarkTimber,
    true,
    true
  );
  propsBatch.register(
    'rubbleStone',
    new THREE.DodecahedronGeometry(1.0, 0),
    matWallDetail,
    true,
    true
  );
  propsBatch.register('rubbleSlab', unitBox, matStoneBase, true, true);
  propsBatch.register('rubbleBeam', unitBox, matDarkTimber, true, true);
  propsBatch.register('puddle', aoPlaneGeo, matPuddle, false, false);
  propsBatch.register('propAO', aoPlaneGeo, matContactAO, false, false);

  // Natural rich olive / forest / sunlit autumn-gold foliage palette
  const oakInnerColors = [0x263820, 0x2e4225, 0x334828, 0x243622];
  const oakOuterColors = [0x3d542d, 0x4b6332, 0x5c7036, 0x38522d];
  const oakTipColors = [0x7e6d33, 0x997836, 0xb08439, 0x627337];
  const cypressColors = [0x1f3624, 0x253f28, 0x2d4a2d, 0x1b2e1f];

  /**
   * Authentic European Oak / Linden Street Tree:
   * Tapered gnarled dark-bark trunk + 3-4 diverging branches + 18-22 intersecting
   * alpha-cutout leaf-cluster cards with natural shadow-to-sunlit color grading!
   */
  function addOakTree(x, z) {
    const sc = 0.88 + rand() * 0.42;
    const baseRotY = rand() * Math.PI * 2;
    const isAutumnTinted = rand() < 0.24;

    // Ground Contact AO under tree root base
    propsBatch.addTRS('propAO', x, 0.052, z, 0, 0, 0, 4.6 * sc, 1, 4.6 * sc);

    // Gnarled trunk
    propsBatch.addTRS('treeTrunk', x, 0, z, 0, baseRotY, 0, sc, sc, sc);

    // 3 to 4 diverging upper branches
    const branchCount = 3 + (rand() < 0.55 ? 1 : 0);
    const branchTips = [];
    for (let b = 0; b < branchCount; b++) {
      const bYaw = baseRotY + (b / branchCount) * Math.PI * 2 + (rand() - 0.5) * 0.45;
      const bTilt = 0.52 + rand() * 0.28;
      const bLen = (0.85 + rand() * 0.32) * sc;
      const startY = (2.85 + rand() * 0.55) * sc;

      // Orient branch outward along bYaw with tilt
      propsBatch.addTRS(
        'treeBranch',
        x, startY, z,
        Math.cos(bYaw) * bTilt,
        bYaw,
        -Math.sin(bYaw) * bTilt,
        sc * 0.9, bLen, sc * 0.9
      );

      const reach = Math.sin(bTilt) * 2.1 * bLen;
      const tipY = startY + Math.cos(bTilt) * 2.1 * bLen;
      branchTips.push({
        x: x + Math.sin(bYaw) * reach,
        y: tipY,
        z: z + Math.cos(bYaw) * reach,
      });
    }

    // 18 to 22 intersecting angled botanical leaf-cluster cards forming an airy organic crown
    const cardCount = 18 + Math.floor(rand() * 5);
    const crownCenterY = 5.2 * sc;
    for (let c = 0; c < cardCount; c++) {
      // Anchor cards around branch tips and upper crown dome
      const anchor = branchTips[c % branchTips.length];
      const theta = rand() * Math.PI * 2;
      const phi = (rand() - 0.42) * Math.PI * 0.62;
      const spreadR = (0.55 + rand() * 1.85) * sc;

      const lx =
        (c < 6 ? x : anchor.x) + Math.cos(theta) * Math.cos(phi) * spreadR;
      const ly =
        (c < 6 ? crownCenterY + 0.55 * sc : anchor.y + 0.45 * sc) +
        Math.sin(phi) * spreadR * 0.65;
      const lz =
        (c < 6 ? z : anchor.z) + Math.sin(theta) * Math.cos(phi) * spreadR;

      const cardScale = (1.75 + rand() * 1.15) * sc;
      const rx = (rand() - 0.5) * 1.15;
      const ry = theta + (rand() - 0.5) * 1.2;
      const rz = (rand() - 0.5) * 0.85;

      // Natural canopy lighting gradient: darker inner/lower leaves, sunlit warm tips on top
      let colHex;
      if (ly < crownCenterY - 0.4 * sc) {
        colHex = oakInnerColors[Math.floor(rand() * oakInnerColors.length)];
      } else if (isAutumnTinted || (ly > crownCenterY + 0.85 * sc && rand() < 0.45)) {
        colHex = oakTipColors[Math.floor(rand() * oakTipColors.length)];
      } else {
        colHex = oakOuterColors[Math.floor(rand() * oakOuterColors.length)];
      }

      propsBatch.addTRS(
        'leafCard',
        lx, ly, lz,
        rx, ry, rz,
        cardScale, cardScale * (0.88 + rand() * 0.24), cardScale,
        colHex
      );
    }
  }

  /**
   * Tall Slender European Cypress Tree (ornamental accents near Plaza & Canal)
   */
  function addCypressTree(x, z) {
    const sc = 0.9 + rand() * 0.35;
    propsBatch.addTRS('propAO', x, 0.052, z, 0, 0, 0, 2.8 * sc, 1, 2.8 * sc);
    propsBatch.addTRS('treeTrunk', x, 0, z, 0, rand() * 6.28, 0, sc * 0.55, sc * 1.15, sc * 0.55);

    const cardCount = 15;
    for (let i = 0; i < cardCount; i++) {
      const t = i / (cardCount - 1);
      const cy = (2.1 + t * 5.8) * sc;
      const taper = Math.sin(t * Math.PI * 0.85 + 0.22);
      const rOff = 0.28 * taper * sc;
      const a = i * 1.9 + rand() * 0.5;
      const cardW = (1.15 + taper * 0.9) * sc;
      const cardH = (1.65 + taper * 0.55) * sc;
      const colHex = cypressColors[Math.floor(rand() * cypressColors.length)];

      propsBatch.addTRS(
        'leafCard',
        x + Math.cos(a) * rOff,
        cy,
        z + Math.sin(a) * rOff,
        (rand() - 0.5) * 0.35,
        a,
        (rand() - 0.5) * 0.35,
        cardW, cardH, cardW,
        colHex
      );
    }
  }

  function addStreetLamp(x, z, armDirX, armDirZ) {
    propsBatch.addTRS('lampPost', x, 2.8, z, 0, 0, 0, 1, 1, 1);
    const hx = x + armDirX * 0.68;
    const hz = z + armDirZ * 0.68;
    propsBatch.addTRS(
      'lampArm',
      x + armDirX * 0.35, 5.5, z + armDirZ * 0.35,
      0, 0, 0,
      armDirX !== 0 ? 0.92 : 0.14, 0.14, armDirZ !== 0 ? 0.92 : 0.14
    );
    propsBatch.addTRS('lampHead', hx, 5.22, hz, 0, 0, 0, 0.85, 1.12, 0.85);
  }

  // Raised Stone Sidewalk Curbs along Main N-S and E-W Boulevards
  function addSidewalkSegment(cx, cz, lenX, lenZ, curbSideX, curbSideZ) {
    propsBatch.addTRS('sidewalkCurb', cx, 0.11, cz, 0, 0, 0, lenX, 0.22, lenZ);
    const edgeX = curbSideX !== 0 ? cx + curbSideX * (lenX * 0.5 - 0.16) : cx;
    const edgeZ = curbSideZ !== 0 ? cz + curbSideZ * (lenZ * 0.5 - 0.16) : cz;
    propsBatch.addTRS(
      'curbStone',
      edgeX, 0.15, edgeZ,
      0, 0, 0,
      curbSideX !== 0 ? 0.34 : lenX,
      0.26,
      curbSideZ !== 0 ? 0.34 : lenZ
    );
  }

  // N-S Avenue raised sidewalks (skipping plaza & canal bridge)
  for (const sx of [-1, 1]) {
    const swX = sx * 16.9;
    addSidewalkSegment(swX, -94, 2.8, 108, -sx, 0);
    addSidewalkSegment(swX, 47, 2.8, 17, -sx, 0);
    addSidewalkSegment(swX, 121, 2.8, 92, -sx, 0);
  }
  // E-W Avenue raised sidewalks (skipping plaza & west canal bridge)
  for (const sz of [-1, 1]) {
    const swZ = sz * 16.9;
    addSidewalkSegment(-126, swZ, 82, 2.8, 0, -sz);
    addSidewalkSegment(-53, swZ, 28, 2.8, 0, -sz);
    addSidewalkSegment(106, swZ, 134, 2.8, 0, -sz);
  }

  // Line Main N-S Boulevard with Iron Street Lamps & Authentic Oak Trees
  for (let z = -152; z <= 156; z += 18) {
    if (Math.abs(z) < 40 || Math.abs(z - CANAL_Z) < 12) continue;
    for (const sx of [-1, 1]) {
      addStreetLamp(sx * 15.8, z, -sx, 0);
      if (Math.abs(z) % 36 !== 0 && z > -132) {
        addOakTree(sx * 17.5, z + 9);
      }
    }
  }

  // Line Main E-W Boulevard with Iron Street Lamps & Authentic Oak Trees
  for (let x = -152; x <= 152; x += 18) {
    if (Math.abs(x) < 40 || Math.abs(x - CANAL_X) < 12) continue;
    for (const sz of [-1, 1]) {
      addStreetLamp(x, sz * 15.8, 0, -sz);
      if (Math.abs(x) % 36 !== 0) {
        addOakTree(x + 9, sz * 17.5);
      }
    }
  }

  // Central Cathedral Plaza ring of stately street lamps, oaks & slender cypresses
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2 + 0.14;
    const lx = Math.cos(a) * 34.0;
    const lz = Math.sin(a) * 34.0;
    addStreetLamp(lx, lz, -Math.cos(a), -Math.sin(a));
    if (Math.abs(lx) > 15 && Math.abs(lz) > 15) {
      if (i % 2 === 0) {
        addOakTree(Math.cos(a) * 30.2, Math.sin(a) * 30.2);
      } else {
        addCypressTree(Math.cos(a) * 31.4, Math.sin(a) * 31.4);
      }
    }
  }

  // Canal promenade Oaks & Cypresses
  for (let z = -148; z <= 148; z += 26) {
    if (
      Math.abs(z) < 22 ||
      Math.abs(z - CANAL_Z) < 16 ||
      Math.abs(z + 72) < 16 ||
      Math.abs(z - 72) < 16
    ) {
      continue;
    }
    if (Math.abs(z) % 52 === 0) {
      addCypressTree(CANAL_X - CANAL_HW - 3.2, z);
    } else {
      addOakTree(CANAL_X - CANAL_HW - 3.3, z);
    }
  }
  for (let x = -48; x <= 152; x += 28) {
    if (Math.abs(x) < 22 || Math.abs(x - 72) < 16 || Math.abs(x - 132) < 10)
      continue;
    addOakTree(x, CANAL_Z + CANAL_HW + 3.3);
  }

  // Wooden Crates & Coopered Barrels stacked near storefronts
  function addBarrel(x, y, z, rx = 0, rz = 0) {
    propsBatch.addTRS('barrel', x, y, z, rx, rand() * 3.14, rz, 1, 1, 1);
    if (rx === 0 && rz === 0) {
      propsBatch.addTRS('barrelHoop', x, y + 0.28, z, 0, 0, 0, 1, 1, 1);
      propsBatch.addTRS('barrelHoop', x, y - 0.28, z, 0, 0, 0, 1, 1, 1);
    }
  }

  for (let i = 0; i < storefrontPropAnchors.length; i++) {
    const a = storefrontPropAnchors[i];
    const yaw = rand() * Math.PI;
    // Stacked crate cluster
    propsBatch.addTRS('crate', a.x, 0.45, a.z, 0, yaw, 0, 0.92, 0.9, 0.92);
    if (rand() < 0.65) {
      propsBatch.addTRS(
        'crate',
        a.x + 0.95, 0.38, a.z + 0.15,
        0, yaw + 0.35, 0,
        0.78, 0.76, 0.78
      );
    }
    if (rand() < 0.45) {
      propsBatch.addTRS(
        'crate',
        a.x + 0.12, 1.24, a.z - 0.08,
        0, yaw - 0.4, 0,
        0.72, 0.68, 0.72
      );
    }
    // Companion barrel
    if (rand() < 0.72) {
      addBarrel(a.x - 0.85, 0.46, a.z + 0.35);
      if (rand() < 0.45) {
        addBarrel(a.x - 1.48, 0.46, a.z - 0.12);
      }
    }
  }

  // Overturned Wooden Supply Carts (Titan Siege Storytelling!)
  const overturnedCartSpots = [
    [-11.5, -124, 0.45],
    [12.2, -92, -0.8],
    [-10.8, -54, 1.2],
    [54, -12.4, 2.3],
    [-46, 11.8, -0.35],
    [11.4, 96, 1.8],
    [-102, -11.5, 0.95],
    [112, 11.6, -1.6],
  ];
  for (const [cx, cz, ry] of overturnedCartSpots) {
    propsBatch.addTRS('propAO', cx, 0.056, cz, 0, ry, 0, 4.8, 1, 3.6);
    // Tilted overturned wooden cart bed
    propsBatch.addTRS('cartBed', cx, 0.72, cz, 0.48, ry, 0.68, 2.8, 0.55, 1.65);
    // Spoked wheels (one attached tilted, one snapped off lying flat nearby)
    propsBatch.addTRS(
      'cartWheel',
      cx + Math.cos(ry) * 1.15, 0.66, cz - Math.sin(ry) * 1.15,
      Math.PI / 2 + 0.42, ry, 0.25,
      1, 1, 1
    );
    propsBatch.addTRS(
      'cartWheel',
      cx - Math.cos(ry) * 1.65, 0.12, cz + Math.sin(ry) * 1.45,
      0.08, ry + 0.7, 0.04,
      1, 1, 1
    );
    // Spilled crates & tipped barrels around the wrecked cart
    propsBatch.addTRS(
      'crate',
      cx + 1.5, 0.42, cz + 0.95,
      0.18, ry + 0.6, -0.15,
      0.85, 0.82, 0.85
    );
    addBarrel(cx - 1.25, 0.36, cz - 1.15, Math.PI / 2, ry + 0.4);
  }

  // Scattered Stone Rubble Piles & Cracked Masonry (North Gate + Titan March Intersections)
  const rubbleClusters = [
    [-25, -162, 1.2],
    [26, -158, 1.2],
    [-28, -142, 1.1],
    [29, -144, 1.1],
    [-19, -172, 1.0],
    [21, -174, 1.0],
    // Titan stomp rubble near intersections & avenues
    [-13.5, -72, 0.85],
    [13.8, -46, 0.8],
    [-34, 13.5, 0.75],
    [35, -13.2, 0.75],
    [13.2, 42, 0.8],
    [-62, -13.4, 0.78],
  ];
  for (const [rx, rz, scaleMul] of rubbleClusters) {
    propsBatch.addTRS('propAO', rx, 0.056, rz, 0, 0, 0, 8.5 * scaleMul, 1, 7.5 * scaleMul);
    const stoneCount = Math.round(9 * scaleMul);
    for (let k = 0; k < stoneCount; k++) {
      const ox = rx + (rand() - 0.5) * 7.8 * scaleMul;
      const oz = rz + (rand() - 0.5) * 6.8 * scaleMul;
      const s = (0.52 + rand() * 1.15) * scaleMul;
      propsBatch.addTRS(
        'rubbleStone',
        ox, s * 0.38, oz,
        rand() * 3, rand() * 3, rand() * 3,
        s * (0.9 + rand() * 0.45), s * 0.62, s * (0.9 + rand() * 0.45)
      );
    }
    // Cracked flat masonry slabs
    for (let k = 0; k < 3; k++) {
      propsBatch.addTRS(
        'rubbleSlab',
        rx + (rand() - 0.5) * 6.0 * scaleMul,
        0.16 + rand() * 0.18,
        rz + (rand() - 0.5) * 5.5 * scaleMul,
        (rand() - 0.5) * 0.28, rand() * Math.PI, (rand() - 0.5) * 0.28,
        1.5 + rand() * 1.4, 0.28, 1.1 + rand() * 1.1
      );
    }
    // Splintered roof beams
    for (let k = 0; k < 2; k++) {
      propsBatch.addTRS(
        'rubbleBeam',
        rx + (rand() - 0.5) * 5.5,
        0.5 + rand() * 0.7,
        rz + (rand() - 0.5) * 5.5,
        (rand() - 0.5) * 0.48, rand() * Math.PI, (rand() - 0.5) * 0.55,
        0.34, 0.34, 3.6 + rand() * 2.8
      );
    }
  }

  // Glossy Rainwater Puddles catching golden sunset sky reflections!
  const puddleCoords = [
    [-6, -112, 7.5, 5.2],
    [7, -86, 6.2, 4.4],
    [-9, -48, 8.0, 5.5],
    [16, -24, 5.8, 4.2],
    [-22, 18, 6.6, 4.8],
    [18, 22, 7.2, 5.0],
    [-8, 48, 6.8, 4.6],
    [8, 92, 7.8, 5.4],
    [-52, -7, 6.4, 4.5],
    [-112, 6, 7.4, 5.2],
    [48, 7, 6.5, 4.6],
    [98, -6, 8.2, 5.6],
    [136, 5, 6.2, 4.2],
    [-83, -34, 5.6, 4.0],
    [-68, 28, 6.4, 4.4],
    [28, 55, 5.8, 4.2],
    [-6, 134, 7.2, 4.8],
    [12, -148, 8.4, 5.8],
  ];
  for (const [px, pz, pw, pd] of puddleCoords) {
    propsBatch.addTRS('puddle', px, 0.062, pz, 0, rand() * Math.PI * 2, 0, pw, 1, pd);
  }

  propsBatch.flush(cityGroup);

  // --------------------------------------------------------------------------
  // 9. Dramatic Distant Black-Grey Battle Smoke Columns + Chimney Hearth Smoke
  // --------------------------------------------------------------------------
  const smokeTex = createSmokeTexture();
  const battleSmokePlumes = [];
  const smokeOrigins = [
    { x: -102, z: -242, h: 125, scale: 42 },
    { x: 34, z: -252, h: 145, scale: 48 },
    { x: 146, z: -232, h: 118, scale: 38 },
    { x: -172, z: -218, h: 105, scale: 34 },
    { x: 242, z: -88, h: 115, scale: 38 },
    { x: 236, z: 72, h: 104, scale: 34 },
    { x: -245, z: -64, h: 110, scale: 36 },
  ];

  for (const origin of smokeOrigins) {
    for (let p = 0; p < 6; p++) {
      // Dramatic dark black-grey siege smoke (darker near fire base, charcoal-ash higher up)
      const isDark = p % 2 === 0;
      const mat = new THREE.SpriteMaterial({
        map: smokeTex,
        color: isDark ? 0x262426 : 0x454143,
        transparent: true,
        opacity: 0.48,
        depthWrite: false,
      });
      const sprite = new THREE.Sprite(mat);
      const phase = p / 6 + rand() * 0.14;
      sprite.position.set(origin.x, 28 + phase * origin.h, origin.z);
      cityGroup.add(sprite);
      battleSmokePlumes.push({
        sprite,
        origin,
        phase,
        speed: 0.042 + rand() * 0.018,
        driftX: 16 + rand() * 14,
        driftZ: 12 + rand() * 12,
        baseOpacity: isDark ? 0.54 : 0.42,
      });
    }
  }

  // Gentle rising white-grey hearth smoke wisps from curated brick chimneys
  const chimneySmokeWisps = [];
  for (let i = 0; i < chimneySmokePoints.length; i++) {
    const cp = chimneySmokePoints[i];
    for (let p = 0; p < 2; p++) {
      const mat = new THREE.SpriteMaterial({
        map: smokeTex,
        color: 0xd8cfc6,
        transparent: true,
        opacity: 0.2,
        depthWrite: false,
      });
      const sprite = new THREE.Sprite(mat);
      const phase = p * 0.5 + rand() * 0.3;
      sprite.position.set(cp.x, cp.y + phase * 11, cp.z);
      cityGroup.add(sprite);
      chimneySmokeWisps.push({
        sprite,
        origin: cp,
        phase,
        speed: 0.09 + rand() * 0.04,
      });
    }
  }

  // --------------------------------------------------------------------------
  // 10. Authentic Survey Corps Field Supply Stations (ZERO Green Laser Poles!)
  //     Wooden supply deck + canvas military tent + silver ODM gas tanks +
  //     blade crates + warm brass lantern + diegetic ground ring + iconic
  //     Attack on Titan rising wispy green signal-flare smoke plume!
  // --------------------------------------------------------------------------
  const ringTex = createResupplyRingTexture();
  const matEmeraldRing = new THREE.MeshBasicMaterial({
    map: ringTex,
    color: 0x38e89e,
    transparent: true,
    opacity: 0.56,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const matGasTank = new THREE.MeshStandardMaterial({
    color: 0xc2ccd4,
    roughness: 0.28,
    metalness: 0.84,
  });
  const matBladeSteel = new THREE.MeshStandardMaterial({
    color: 0xd4dee6,
    roughness: 0.22,
    metalness: 0.9,
  });
  const matFlareCanister = new THREE.MeshStandardMaterial({
    color: 0x26593f,
    roughness: 0.42,
    metalness: 0.65,
  });

  const deckBaseGeo = new THREE.BoxGeometry(6.8, 0.44, 6.2);
  const tentRoofGeo = createGableRoofGeometry();
  const postGeo = new THREE.BoxGeometry(0.24, 3.25, 0.24);
  const crateGeo = new THREE.BoxGeometry(1.32, 0.82, 0.92);
  const tankGeo = new THREE.CylinderGeometry(0.2, 0.2, 1.38, 10);
  const holoRingGeo = new THREE.PlaneGeometry(11.2, 11.2);
  const flarePipeGeo = new THREE.CylinderGeometry(0.14, 0.18, 0.85, 8);

  const resupplyAnimList = [];
  const greenFlarePlumes = [];

  for (const [rx, rz] of RESUPPLY_COORDS) {
    const outpost = new THREE.Group();
    outpost.position.set(rx, 0, rz);
    cityGroup.add(outpost);

    // Contact AO beneath wooden supply deck
    const deckAO = new THREE.Mesh(aoPlaneGeo, matContactAO);
    deckAO.position.y = 0.05;
    deckAO.scale.set(9.2, 1, 8.6);
    outpost.add(deckAO);

    // Heavy wooden field supply deck
    const deck = new THREE.Mesh(deckBaseGeo, matWarmWood);
    deck.position.y = 0.22;
    deck.receiveShadow = true;
    deck.castShadow = true;
    outpost.add(deck);

    // Corner timber frame beams around deck edge
    const deckRim = new THREE.Mesh(unitBox, matDarkTimber);
    deckRim.position.set(0, 0.14, 0);
    deckRim.scale.set(7.1, 0.28, 6.5);
    outpost.add(deckRim);

    // 4 Timber Tent Posts
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const post = new THREE.Mesh(postGeo, matDarkTimber);
        post.position.set(sx * 2.75, 1.98, sz * 2.35);
        post.castShadow = true;
        outpost.add(post);
      }
    }

    // Military Canvas Tent Canopy (pitched olive-drab field tent)
    const tentCanopy = new THREE.Mesh(tentRoofGeo, matMilitaryCanvas);
    tentCanopy.position.set(0, 3.45, 0);
    tentCanopy.scale.set(5.9, 1.65, 5.2);
    tentCanopy.castShadow = true;
    tentCanopy.receiveShadow = true;
    outpost.add(tentCanopy);

    // Hanging Survey Corps banner on tent back edge
    const tentBanner = new THREE.Mesh(
      new THREE.PlaneGeometry(1.5, 2.6),
      matBannerEmerald
    );
    tentBanner.position.set(0, 2.2, -2.42);
    outpost.add(tentBanner);

    // Stacked Blade Supply Crates (with gleaming steel ultrahard blade packs)
    const crate1 = new THREE.Mesh(crateGeo, matCrateWood);
    crate1.position.set(-1.55, 0.85, -0.95);
    crate1.rotation.y = 0.18;
    crate1.castShadow = true;
    outpost.add(crate1);

    const crate2 = new THREE.Mesh(crateGeo, matCrateWood);
    crate2.position.set(-1.35, 1.65, -0.92);
    crate2.rotation.y = -0.22;
    crate2.castShadow = true;
    outpost.add(crate2);

    // Gleaming spare ultrahard steel blades resting atop open blade crate
    for (let b = 0; b < 4; b++) {
      const bladeBar = new THREE.Mesh(unitBox, matBladeSteel);
      bladeBar.position.set(-1.6 + b * 0.18, 2.1, -0.9);
      bladeBar.rotation.y = -0.22;
      bladeBar.scale.set(0.08, 0.05, 0.92);
      outpost.add(bladeBar);
    }

    // Stacked Silver ODM Compressed Gas Canisters (upright rack + horizontal pyramid)
    for (let t = 0; t < 4; t++) {
      const tank = new THREE.Mesh(tankGeo, matGasTank);
      tank.position.set(1.15 + t * 0.44, 1.12, -1.15);
      tank.castShadow = true;
      outpost.add(tank);

      const valve = new THREE.Mesh(unitBox, matBronze);
      valve.position.set(1.15 + t * 0.44, 1.88, -1.15);
      valve.scale.set(0.14, 0.16, 0.14);
      outpost.add(valve);
    }
    for (let t = 0; t < 3; t++) {
      const hTank = new THREE.Mesh(tankGeo, matGasTank);
      hTank.position.set(1.45, 0.65 + (t === 2 ? 0.34 : 0), 0.72 + (t === 0 ? -0.22 : t === 1 ? 0.22 : 0));
      hTank.rotation.z = Math.PI / 2;
      hTank.castShadow = true;
      outpost.add(hTank);
    }

    // Warm Brass Field Lantern hanging from front-left tent post
    const lanternArm = new THREE.Mesh(unitBox, matDarkIron);
    lanternArm.position.set(-2.75, 3.25, 2.75);
    lanternArm.scale.set(0.1, 0.1, 0.85);
    outpost.add(lanternArm);

    const brassCap = new THREE.Mesh(
      new THREE.ConeGeometry(0.28, 0.24, 6),
      matBronze
    );
    brassCap.position.set(-2.75, 3.02, 3.05);
    outpost.add(brassCap);

    const brassLantern = new THREE.Mesh(
      new THREE.CylinderGeometry(0.17, 0.15, 0.36, 6),
      matLanternGlow
    );
    brassLantern.position.set(-2.75, 2.76, 3.05);
    outpost.add(brassLantern);

    // Signal Flare Launcher Canister on front-right deck corner
    const flareCanister = new THREE.Mesh(flarePipeGeo, matFlareCanister);
    flareCanister.position.set(2.35, 0.86, 2.0);
    outpost.add(flareCanister);

    // Subtle diegetic emerald ground tactical ring
    const ring = new THREE.Mesh(holoRingGeo, matEmeraldRing.clone());
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.085;
    outpost.add(ring);

    // Iconic Attack on Titan Rising Wispy Green Signal-Flare Smoke Plume!
    // (Serves as the contract `beacon` Object3D — ZERO ugly solid green laser pole!)
    const flareBeaconGroup = new THREE.Group();
    flareBeaconGroup.position.set(2.35, 1.35, 2.0);
    outpost.add(flareBeaconGroup);

    for (let p = 0; p < 7; p++) {
      const fMat = new THREE.SpriteMaterial({
        map: smokeTex,
        color: p < 2 ? 0x2de88a : 0x4ad68c,
        transparent: true,
        opacity: 0.42,
        depthWrite: false,
      });
      const fSprite = new THREE.Sprite(fMat);
      const phase = p / 7;
      fSprite.position.set(0, phase * 46, 0);
      flareBeaconGroup.add(fSprite);

      greenFlarePlumes.push({
        sprite: fSprite,
        phase,
        speed: 0.16 + rand() * 0.03,
        seed: rx * 0.07 + rz * 0.05 + p * 1.1,
        maxH: 48,
      });
    }

    state.resupplySpots.push({
      x: rx,
      z: rz,
      r: 7.5,
      beacon: flareBeaconGroup,
      ring,
    });
    resupplyAnimList.push({
      ring,
      phase: rx * 0.05 + rz * 0.03,
    });
  }

  // --------------------------------------------------------------------------
  // 11. Zero-GC Frame Update (Sky, Canal Water, Green Signal Flares,
  //     Battle Smoke Columns, Chimney Wisps, Banner Wind Flutter)
  // --------------------------------------------------------------------------
  function update(dt, time) {
    const t = Number.isFinite(time) ? time : 0;
    const safeDt = Number.isFinite(dt) ? Math.min(Math.max(dt, 0), 0.1) : 0.016;

    // 1. Atmospheric sky dome
    if (sky) {
      if (typeof sky.update === 'function') {
        sky.update(t, safeDt);
      } else if (sky.material && sky.material.uniforms && sky.material.uniforms.uTime) {
        sky.material.uniforms.uTime.value = t;
      } else if (sky.uniforms && sky.uniforms.uTime) {
        sky.uniforms.uTime.value = t;
      }
    }

    // 2. Shimmering canal water
    if (waterMat) {
      if (waterMat.uniforms && waterMat.uniforms.uTime) {
        waterMat.uniforms.uTime.value = t;
      } else if (waterMat.normalMap) {
        waterMat.normalMap.offset.set(t * 0.035, t * 0.02);
      }
    }

    // 3. Subtle diegetic resupply ground ring pulse & slow rotation
    for (let i = 0; i < resupplyAnimList.length; i++) {
      const item = resupplyAnimList[i];
      const pulse = 0.5 + 0.5 * Math.sin(t * 2.1 + item.phase);
      item.ring.rotation.z = t * 0.35 + item.phase;
      item.ring.material.opacity = 0.34 + pulse * 0.22;
    }

    // 4. Iconic Survey Corps Rising Wispy Green Signal-Flare Smoke Plumes
    for (let i = 0; i < greenFlarePlumes.length; i++) {
      const fp = greenFlarePlumes[i];
      fp.phase = (fp.phase + safeDt * fp.speed) % 1.0;
      const p = fp.phase;
      const riseY = p * fp.maxH;
      const windX = p * p * 7.5 + Math.sin(t * 1.15 + fp.seed + p * 4.0) * (0.4 + p * 1.4);
      const windZ = p * p * 5.2 + Math.cos(t * 0.95 + fp.seed + p * 3.5) * (0.3 + p * 1.1);
      fp.sprite.position.set(windX, riseY, windZ);
      const sc = 1.6 + p * 9.8;
      fp.sprite.scale.set(sc, sc * 0.92, 1);
      // Crisp bright ignition near canister, wispy fade-out high in the sky
      const fadeIn = Math.min(1.0, p * 9.0);
      const fadeOut = Math.pow(1.0 - p, 1.35);
      fp.sprite.material.opacity = fadeIn * fadeOut * 0.56;
    }

    // 5. Distant black-grey Titan siege battle smoke columns beyond Wall Maria
    for (let i = 0; i < battleSmokePlumes.length; i++) {
      const sp = battleSmokePlumes[i];
      sp.phase = (sp.phase + safeDt * sp.speed) % 1.0;
      const p = sp.phase;
      sp.sprite.position.set(
        sp.origin.x + p * sp.driftX + Math.sin(t * 0.32 + i) * 4.2,
        24 + p * sp.origin.h,
        sp.origin.z + p * sp.driftZ
      );
      const sc = sp.origin.scale * (0.58 + p * 1.38);
      sp.sprite.scale.set(sc, sc * 0.86, 1);
      sp.sprite.material.opacity = Math.sin(p * Math.PI) * sp.baseOpacity;
    }

    // 6. Gentle hearth chimney smoke wisps across town rooftops
    for (let i = 0; i < chimneySmokeWisps.length; i++) {
      const cw = chimneySmokeWisps[i];
      cw.phase = (cw.phase + safeDt * cw.speed) % 1.0;
      const p = cw.phase;
      cw.sprite.position.set(
        cw.origin.x + p * 3.8 + Math.sin(t * 0.8 + i) * 0.55,
        cw.origin.y + p * 11.5,
        cw.origin.z + p * 2.6
      );
      const sc = 1.1 + p * 3.6;
      cw.sprite.scale.set(sc, sc * 0.85, 1);
      cw.sprite.material.opacity = Math.sin(p * Math.PI) * 0.22;
    }

    // 7. Gentle golden-hour breeze sway on hanging hero banners
    for (let i = 0; i < flutteringBanners.length; i++) {
      const fb = flutteringBanners[i];
      fb.mesh.rotation.x =
        fb.baseRotX +
        Math.sin(t * 1.9 + fb.phase) * 0.065 +
        Math.sin(t * 3.7 + fb.phase * 1.7) * 0.025;
    }
  }

  return {
    sun,
    sky,
    waterMat,
    update,
  };
}
