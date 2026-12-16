import * as THREE from 'three';

const TEX_SIZE = 128;
const SPRITE_SIZE = 128;

// ============================================================================
// Fast Deterministic PRNG & Seamless Tileable 2D Noise / fBm Engine
// ============================================================================

function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash2D(ix, iy, seed) {
  let h = (Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(seed, 1442695041)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function smoothstep01(t) {
  return t * t * (3.0 - 2.0 * t);
}

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

/**
 * Generates a seamlessly tileable 2D fBm Float32Array [0..1] of size (size x size).
 * Supports anisotropic frequencies (periodX, periodY) for streaks, fibers, wood grain, fur.
 */
function generateTileableFbm(size, basePeriodX, basePeriodY, octaves, persistence, seed) {
  const out = new Float32Array(size * size);
  let amp = 1.0;
  let totalAmp = 0.0;
  let px = basePeriodX;
  let py = basePeriodY;

  for (let o = 0; o < octaves; o++) {
    const grid = new Float32Array(px * py);
    const oSeed = seed + o * 1013;
    for (let gy = 0; gy < py; gy++) {
      const row = gy * px;
      for (let gx = 0; gx < px; gx++) {
        grid[row + gx] = hash2D(gx, gy, oSeed);
      }
    }

    const scaleX = px / size;
    const scaleY = py / size;

    for (let y = 0; y < size; y++) {
      const fy = y * scaleY;
      const y0 = fy | 0;
      const y1 = (y0 + 1) % py;
      const ty = smoothstep01(fy - y0);
      const r0 = y0 * px;
      const r1 = y1 * px;
      const dstRow = y * size;

      for (let x = 0; x < size; x++) {
        const fx = x * scaleX;
        const x0 = fx | 0;
        const x1 = (x0 + 1) % px;
        const tx = smoothstep01(fx - x0);

        const v00 = grid[r0 + x0];
        const v10 = grid[r0 + x1];
        const v01 = grid[r1 + x0];
        const v11 = grid[r1 + x1];

        const top = v00 + (v10 - v00) * tx;
        const bot = v01 + (v11 - v01) * tx;
        out[dstRow + x] += (top + (bot - top) * ty) * amp;
      }
    }

    totalAmp += amp;
    amp *= persistence;
    px = Math.min(size, px * 2);
    py = Math.min(size, py * 2);
  }

  const inv = 1.0 / totalAmp;
  for (let i = 0; i < out.length; i++) {
    out[i] *= inv;
  }
  return out;
}

function createNoiseBank(size) {
  return {
    coarse: generateTileableFbm(size, 4, 4, 4, 0.52, 11),
    med: generateTileableFbm(size, 10, 10, 4, 0.52, 37),
    fine: generateTileableFbm(size, 28, 28, 3, 0.55, 73),
    streakV: generateTileableFbm(size, 24, 4, 4, 0.55, 119),
    streakH: generateTileableFbm(size, 4, 24, 4, 0.55, 191),
    fiberV: generateTileableFbm(size, 48, 8, 3, 0.55, 251),
    organic: generateTileableFbm(size, 16, 16, 4, 0.5, 317),
  };
}

// ============================================================================
// Canvas Helpers, Seamless Wrapping Draw & Sobel Normal Map Generator
// ============================================================================

function makeCanvas(size = TEX_SIZE) {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  return c;
}

function configureTexture(canvas, isSRGB, repeat = true) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = isSRGB ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  if (repeat) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.anisotropy = 4;
    // Crisp voxel pixel-art sampling for architectural & terrain surfaces
    tex.generateMipmaps = true;
    tex.minFilter = THREE.NearestMipmapLinearFilter;
    tex.magFilter = THREE.NearestFilter;
  } else {
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.anisotropy = 2;
    tex.generateMipmaps = true;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.magFilter = THREE.LinearFilter;
  }
  tex.needsUpdate = true;
  return tex;
}

/**
 * Draws a callback with 3x3 toroidal wrapping so vector shapes tile seamlessly.
 */
function drawWrapped(ctx, size, drawFn, wrapX = true, wrapY = true) {
  const oxList = wrapX ? [-size, 0, size] : [0];
  const oyList = wrapY ? [-size, 0, size] : [0];
  for (let i = 0; i < oxList.length; i++) {
    for (let j = 0; j < oyList.length; j++) {
      ctx.save();
      ctx.translate(oxList[i], oyList[j]);
      drawFn(ctx);
      ctx.restore();
    }
  }
}

/**
 * Extracts grayscale height [0..1] from a Canvas into a Float32Array.
 */
function canvasToHeightBuffer(canvas) {
  const w = canvas.width;
  const h = canvas.height;
  const data = canvas.getContext('2d').getImageData(0, 0, w, h).data;
  const out = new Float32Array(w * h);
  for (let i = 0, p = 0; i < out.length; i++, p += 4) {
    out[i] = (data[p] * 0.299 + data[p + 1] * 0.587 + data[p + 2] * 0.114) / 255.0;
  }
  return out;
}

/**
 * High-precision wrapped Sobel height-to-normal generator (OpenGL +Y tangent space for Three.js flipY=true).
 */
function heightBufferToNormalCanvas(heightBuf, size, strength = 4.0) {
  const canvas = makeCanvas(size);
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(size, size);
  const dst = img.data;
  const mask = size - 1; // size is power of 2 (512)

  for (let y = 0; y < size; y++) {
    const ym = ((y - 1) & mask) * size;
    const yc = y * size;
    const yp = ((y + 1) & mask) * size;

    for (let x = 0; x < size; x++) {
      const xm = (x - 1) & mask;
      const xp = (x + 1) & mask;

      const tl = heightBuf[ym + xm];
      const tc = heightBuf[ym + x];
      const tr = heightBuf[ym + xp];
      const ml = heightBuf[yc + xm];
      const mr = heightBuf[yc + xp];
      const bl = heightBuf[yp + xm];
      const bc = heightBuf[yp + x];
      const br = heightBuf[yp + xp];

      // Sobel derivatives
      const dX = (tr + 2.0 * mr + br) - (tl + 2.0 * ml + bl);
      const dY = (bl + 2.0 * bc + br) - (tl + 2.0 * tc + tr);

      let nx = -dX * strength;
      let ny = dY * strength; // +Y canvas corresponds to -V UV, so +dY maps to +Y OpenGL normal
      let nz = 1.0;

      const invLen = 1.0 / Math.sqrt(nx * nx + ny * ny + nz * nz);
      nx *= invLen;
      ny *= invLen;
      nz *= invLen;

      const p = (yc + x) * 4;
      dst[p] = clamp(Math.round((nx * 0.5 + 0.5) * 255), 0, 255);
      dst[p + 1] = clamp(Math.round((ny * 0.5 + 0.5) * 255), 0, 255);
      dst[p + 2] = clamp(Math.round((nz * 0.5 + 0.5) * 255), 0, 255);
      dst[p + 3] = 255;
    }
  }

  ctx.putImageData(img, 0, 0);
  return canvas;
}

function buildRoughnessCanvasFromBuffer(roughBuf, size) {
  const canvas = makeCanvas(size);
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(size, size);
  const dst = img.data;
  for (let i = 0, p = 0; i < roughBuf.length; i++, p += 4) {
    const v = clamp(Math.round(roughBuf[i] * 255), 0, 255);
    dst[p] = v;
    dst[p + 1] = v;
    dst[p + 2] = v;
    dst[p + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return canvas;
}

function buildPBRSet(albedoCanvas, heightBuf, roughBuf, normalStrength = 4.2) {
  const normalCanvas = heightBufferToNormalCanvas(heightBuf, TEX_SIZE, normalStrength);
  const roughCanvas = buildRoughnessCanvasFromBuffer(roughBuf, TEX_SIZE);
  return {
    map: configureTexture(albedoCanvas, true, true),
    normalMap: configureTexture(normalCanvas, false, true),
    roughnessMap: configureTexture(roughCanvas, false, true),
  };
}

function roundRectPath(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w * 0.5, h * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.lineTo(x + w - rr, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
  ctx.lineTo(x + w, y + h - rr);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
  ctx.lineTo(x + rr, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
  ctx.lineTo(x, y + rr);
  ctx.quadraticCurveTo(x, y, x + rr, y);
  ctx.closePath();
}

// ============================================================================
// 1. European Weathered Cobblestones (cobble)
// ============================================================================

function generateCobble(noise) {
  const S = TEX_SIZE;
  const rng = mulberry32(101);
  const albedo = makeCanvas(S);
  const aCtx = albedo.getContext('2d');
  const hCanvas = makeCanvas(S);
  const hCtx = hCanvas.getContext('2d');

  // Deep earthy mortar base
  aCtx.fillStyle = '#2d2822';
  aCtx.fillRect(0, 0, S, S);
  hCtx.fillStyle = '#141414';
  hCtx.fillRect(0, 0, S, S);

  const rows = 10;
  const rowH = S / rows;

  const stonePalette = [
    [126, 118, 108],
    [110, 105, 98],
    [138, 124, 109],
    [98, 96, 94],
    [122, 112, 102],
    [146, 134, 118],
    [90, 92, 96],
  ];

  for (let r = 0; r < rows; r++) {
    const cols = 8 + ((r % 2) * 2);
    const baseY = r * rowH;
    let xCursor = (r % 2) * (S / cols) * 0.45;
    const widths = [];
    let sumW = 0;
    for (let c = 0; c < cols; c++) {
      const w = 0.8 + rng() * 0.4;
      widths.push(w);
      sumW += w;
    }

    for (let c = 0; c < cols; c++) {
      const cellW = (widths[c] / sumW) * S;
      const gapX = 3.2 + rng() * 2.2;
      const gapY = 3.2 + rng() * 2.0;
      const sw = cellW - gapX;
      const sh = rowH - gapY;
      const sx = xCursor + gapX * 0.5;
      const sy = baseY + gapY * 0.5 + (rng() - 0.5) * 1.8;
      const rad = 7 + rng() * 5;
      const pal = stonePalette[Math.floor(rng() * stonePalette.length)];
      const shade = 0.86 + rng() * 0.28;
      const cr = clamp(Math.round(pal[0] * shade), 0, 255);
      const cg = clamp(Math.round(pal[1] * shade), 0, 255);
      const cb = clamp(Math.round(pal[2] * shade), 0, 255);
      const heightPeak = Math.round(180 + rng() * 62);

      // Albedo stone with pillowed gradient & subtle edge wear
      drawWrapped(aCtx, S, (ctx) => {
        const cx = sx + sw * 0.5;
        const cy = sy + sh * 0.5;
        const grad = ctx.createRadialGradient(
          cx - sw * 0.12, cy - sh * 0.15, sw * 0.08,
          cx, cy, Math.max(sw, sh) * 0.68
        );
        grad.addColorStop(0, `rgb(${clamp(cr + 22, 0, 255)}, ${clamp(cg + 20, 0, 255)}, ${clamp(cb + 17, 0, 255)})`);
        grad.addColorStop(0.7, `rgb(${cr}, ${cg}, ${cb})`);
        grad.addColorStop(1, `rgb(${clamp(cr - 32, 0, 255)}, ${clamp(cg - 30, 0, 255)}, ${clamp(cb - 26, 0, 255)})`);
        roundRectPath(ctx, sx, sy, sw, sh, rad);
        ctx.fillStyle = grad;
        ctx.fill();
        ctx.lineWidth = 1.2;
        ctx.strokeStyle = 'rgba(20, 17, 14, 0.55)';
        ctx.stroke();
      });

      // Height stone with smooth dome bevel
      drawWrapped(hCtx, S, (ctx) => {
        const cx = sx + sw * 0.5;
        const cy = sy + sh * 0.5;
        const grad = ctx.createRadialGradient(
          cx, cy, Math.min(sw, sh) * 0.12,
          cx, cy, Math.max(sw, sh) * 0.66
        );
        grad.addColorStop(0, `rgb(${heightPeak},${heightPeak},${heightPeak})`);
        grad.addColorStop(0.75, `rgb(${Math.round(heightPeak * 0.82)},${Math.round(heightPeak * 0.82)},${Math.round(heightPeak * 0.82)})`);
        grad.addColorStop(1, 'rgb(52,52,52)');
        roundRectPath(ctx, sx, sy, sw, sh, rad);
        ctx.fillStyle = grad;
        ctx.fill();
      });

      xCursor += cellW;
    }
  }

  // Pixel-level micro-grain, moss in mortar crevices, damp specular variation
  const aImg = aCtx.getImageData(0, 0, S, S);
  const ad = aImg.data;
  const hBuf = canvasToHeightBuffer(hCanvas);
  const rBuf = new Float32Array(S * S);

  for (let i = 0; i < S * S; i++) {
    const p = i * 4;
    const h = hBuf[i];
    const fine = noise.fine[i];
    const med = noise.med[i];
    const coarse = noise.coarse[i];

    // Micro grit on stones & mortar
    const grit = (fine - 0.5) * 28 + (med - 0.5) * 16;
    let r = ad[p] + grit;
    let g = ad[p + 1] + grit;
    let b = ad[p + 2] + grit * 0.9;

    // Subtle moss nestled in mortar crevices
    const isCrevice = clamp(1.0 - (h - 0.16) / 0.32, 0.0, 1.0);
    const moss = clamp((coarse - 0.54) * 3.4, 0.0, 1.0) * isCrevice;
    if (moss > 0.01) {
      r = lerp(r, 58 + fine * 18, moss * 0.78);
      g = lerp(g, 82 + med * 24, moss * 0.82);
      b = lerp(b, 44 + fine * 12, moss * 0.78);
    }

    // Damp patches lower roughness and slightly darken albedo
    const damp = clamp((0.42 - coarse) * 2.8, 0.0, 1.0);
    const dampDark = 1.0 - damp * 0.16;
    ad[p] = clamp(Math.round(r * dampDark), 0, 255);
    ad[p + 1] = clamp(Math.round(g * dampDark), 0, 255);
    ad[p + 2] = clamp(Math.round(b * dampDark), 0, 255);

    // Micro height pitting
    hBuf[i] = clamp(h + (fine - 0.5) * 0.08 + (med - 0.5) * 0.04, 0.0, 1.0);

    // Roughness: burnished stone tops (0.52-0.68), damp stones (0.30-0.44), rough mortar/moss (0.90+)
    let rough = lerp(0.92, 0.54 + fine * 0.14, clamp((h - 0.25) / 0.45, 0.0, 1.0));
    rough = lerp(rough, 0.30 + fine * 0.08, damp * 0.72 * (1.0 - isCrevice * 0.5));
    rough = lerp(rough, 0.94, moss);
    rBuf[i] = clamp(rough, 0.22, 0.98);
  }

  aCtx.putImageData(aImg, 0, 0);
  return buildPBRSet(albedo, hBuf, rBuf, 5.2);
}

// ============================================================================
// 2. Half-Timbered Medieval House Facade (plasterTimber)
// ============================================================================

function generatePlasterTimber(noise) {
  const S = TEX_SIZE;
  const rng = mulberry32(202);
  const albedo = makeCanvas(S);
  const aCtx = albedo.getContext('2d');
  const hCanvas = makeCanvas(S);
  const hCtx = hCanvas.getContext('2d');
  const rMask = makeCanvas(S);
  const rCtx = rMask.getContext('2d');

  // 1. Warm weathered plaster base
  const plasterGrad = aCtx.createLinearGradient(0, 0, 0, S);
  plasterGrad.addColorStop(0, '#cfc0a4');
  plasterGrad.addColorStop(0.55, '#dcd0b8');
  plasterGrad.addColorStop(0.84, '#c7b598');
  plasterGrad.addColorStop(1, '#9e907a');
  aCtx.fillStyle = plasterGrad;
  aCtx.fillRect(0, 0, S, S);

  hCtx.fillStyle = '#7c7c7c';
  hCtx.fillRect(0, 0, S, S);

  // Roughness mask base: plaster ~0.88 (224)
  rCtx.fillStyle = 'rgb(224,224,224)';
  rCtx.fillRect(0, 0, S, S);

  // Subtle plaster water stains & cracks
  for (let i = 0; i < 16; i++) {
    const cx = rng() * S;
    const cy = rng() * 410;
    const rad = 28 + rng() * 55;
    const g = aCtx.createRadialGradient(cx, cy, 4, cx, cy, rad);
    g.addColorStop(0, 'rgba(128, 108, 84, 0.14)');
    g.addColorStop(1, 'rgba(128, 108, 84, 0.0)');
    aCtx.fillStyle = g;
    aCtx.fillRect(cx - rad, cy - rad, rad * 2, rad * 2);
  }
  aCtx.strokeStyle = 'rgba(72, 58, 44, 0.35)';
  aCtx.lineWidth = 1.1;
  hCtx.strokeStyle = 'rgba(55, 55, 55, 0.7)';
  hCtx.lineWidth = 1.4;
  for (let c = 0; c < 14; c++) {
    let x = rng() * S;
    let y = 30 + rng() * 380;
    aCtx.beginPath();
    hCtx.beginPath();
    aCtx.moveTo(x, y);
    hCtx.moveTo(x, y);
    for (let s = 0; s < 5; s++) {
      x += (rng() - 0.5) * 28;
      y += 8 + rng() * 18;
      aCtx.lineTo(x, y);
      hCtx.lineTo(x, y);
    }
    aCtx.stroke();
    hCtx.stroke();
  }

  // 2. Stone plinth base (bottom 84px: y = 428..512)
  const plinthY = 428;
  aCtx.fillStyle = '#5c554c';
  aCtx.fillRect(0, plinthY, S, S - plinthY);
  hCtx.fillStyle = '#3c3c3c';
  hCtx.fillRect(0, plinthY, S, S - plinthY);
  rCtx.fillStyle = 'rgb(218,218,218)';
  rCtx.fillRect(0, plinthY, S, S - plinthY);

  const plinthRows = 2;
  const pRowH = (S - plinthY) / plinthRows;
  for (let pr = 0; pr < plinthRows; pr++) {
    const cols = 6;
    const cw = S / cols;
    const off = (pr % 2) * (cw * 0.5);
    for (let pc = -1; pc <= cols; pc++) {
      const bx = pc * cw + off + 2;
      const by = plinthY + pr * pRowH + 2;
      const bw = cw - 4;
      const bh = pRowH - 4;
      const tone = 112 + Math.floor(rng() * 32);
      aCtx.fillStyle = `rgb(${tone}, ${tone - 5}, ${tone - 12})`;
      aCtx.fillRect(bx, by, bw, bh);
      aCtx.strokeStyle = 'rgba(30,26,22,0.5)';
      aCtx.strokeRect(bx, by, bw, bh);
      hCtx.fillStyle = `rgb(${155 + Math.floor(rng() * 25)}, ${155 + Math.floor(rng() * 25)}, ${155 + Math.floor(rng() * 25)})`;
      hCtx.fillRect(bx + 1, by + 1, bw - 2, bh - 2);
    }
  }

  // Helper for weathered dark aged oak timber beam
  const drawBeam = (x1, y1, x2, y2, width) => {
    const drawOn = (ctx, color, extraW = 0) => {
      ctx.save();
      ctx.strokeStyle = color;
      ctx.lineWidth = width + extraW;
      ctx.lineCap = 'butt';
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
      ctx.restore();
    };
    // Subtle AO drop shadow on plaster
    aCtx.save();
    aCtx.strokeStyle = 'rgba(38, 28, 18, 0.34)';
    aCtx.lineWidth = width + 6;
    aCtx.beginPath();
    aCtx.moveTo(x1 + 2, y1 + 3);
    aCtx.lineTo(x2 + 2, y2 + 3);
    aCtx.stroke();
    aCtx.restore();

    // Base oak fill
    drawOn(aCtx, '#3a2619', 0);
    // Warm aged highlight edge
    drawOn(aCtx, '#4f3523', -5);
    // Fine dark wood grain strokes
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len;
    const ny = dx / len;
    for (let g = -width * 0.38; g <= width * 0.38; g += 3.2) {
      aCtx.strokeStyle = (Math.abs(g) % 6 < 3) ? 'rgba(24,14,8,0.42)' : 'rgba(105,74,48,0.24)';
      aCtx.lineWidth = 1.2;
      aCtx.beginPath();
      aCtx.moveTo(x1 + nx * g, y1 + ny * g);
      aCtx.lineTo(x2 + nx * g, y2 + ny * g);
      aCtx.stroke();
    }

    // Height: beams sit proud above plaster
    drawOn(hCtx, '#d8d8d8', 0);
    drawOn(hCtx, '#ececec', -6);
    // Roughness: aged oak ~0.76 (194)
    drawOn(rCtx, 'rgb(194,194,194)', 0);
  };

  // 3. Diagonal half-timber braces (drawn first so main framing overlaps cleanly)
  drawBeam(22, 422, 126, 268, 16);
  drawBeam(244, 422, 140, 268, 16);
  drawBeam(268, 422, 372, 268, 16);
  drawBeam(490, 422, 386, 268, 16);
  // Upper bay corner struts
  drawBeam(20, 96, 86, 20, 14);
  drawBeam(244, 96, 178, 20, 14);
  drawBeam(268, 96, 334, 20, 14);
  drawBeam(492, 96, 426, 20, 14);

  // 4. Primary vertical & horizontal oak beams
  drawBeam(0, 14, S, 14, 24);       // Top plate
  drawBeam(0, 256, S, 256, 26);     // Mid-floor jetty beam
  drawBeam(0, 424, S, 424, 22);     // Sill beam above stone plinth
  drawBeam(11, 0, 11, 428, 22);     // Left edge post (wraps with right)
  drawBeam(S - 11, 0, S - 11, 428, 22); // Right edge post
  drawBeam(256, 0, 256, 428, 24);   // Center structural post

  // 5. Recessed Medieval Mullioned Windows (two bays in upper floor)
  const drawWindow = (wx, wy, ww, wh) => {
    // Deep recessed shadow frame
    aCtx.fillStyle = '#24170f';
    aCtx.fillRect(wx - 8, wy - 8, ww + 16, wh + 16);
    hCtx.fillStyle = '#c8c8c8';
    hCtx.fillRect(wx - 8, wy - 8, ww + 16, wh + 16);

    // Recessed glass interior: warm amber hearth glow at bottom + cool twilight reflection at top
    const glassGrad = aCtx.createLinearGradient(wx, wy, wx, wy + wh);
    glassGrad.addColorStop(0.0, '#1e2c3d');
    glassGrad.addColorStop(0.32, '#2d3744');
    glassGrad.addColorStop(0.62, '#8a5526');
    glassGrad.addColorStop(0.88, '#d98a38');
    glassGrad.addColorStop(1.0, '#f0b156');
    aCtx.fillStyle = glassGrad;
    aCtx.fillRect(wx, wy, ww, wh);

    // Subtle diagonal glass highlight reflection
    aCtx.save();
    aCtx.beginPath();
    aCtx.rect(wx, wy, ww, wh);
    aCtx.clip();
    const refl = aCtx.createLinearGradient(wx, wy, wx + ww, wy + wh * 0.65);
    refl.addColorStop(0, 'rgba(215, 225, 245, 0.24)');
    refl.addColorStop(0.45, 'rgba(255, 210, 155, 0.06)');
    refl.addColorStop(1, 'rgba(0, 0, 0, 0)');
    aCtx.fillStyle = refl;
    aCtx.beginPath();
    aCtx.moveTo(wx, wy);
    aCtx.lineTo(wx + ww * 0.72, wy);
    aCtx.lineTo(wx + ww * 0.24, wy + wh);
    aCtx.lineTo(wx, wy + wh);
    aCtx.closePath();
    aCtx.fill();
    aCtx.restore();

    // Recessed glass height & glossy glass roughness (~0.14 -> 36)
    hCtx.fillStyle = '#2a2a2a';
    hCtx.fillRect(wx, wy, ww, wh);
    rCtx.fillStyle = 'rgb(36,36,36)';
    rCtx.fillRect(wx, wy, ww, wh);

    // Leaded muntin grid & central timber mullion
    aCtx.strokeStyle = '#1d1510';
    aCtx.lineWidth = 2.6;
    hCtx.strokeStyle = '#707070';
    hCtx.lineWidth = 2.6;
    rCtx.strokeStyle = 'rgb(170,170,170)';
    rCtx.lineWidth = 2.6;
    const cols = 3;
    const rows = 4;
    for (let c = 1; c < cols; c++) {
      const gx = wx + (ww * c) / cols;
      [aCtx, hCtx, rCtx].forEach((ctx) => {
        ctx.beginPath();
        ctx.moveTo(gx, wy);
        ctx.lineTo(gx, wy + wh);
        ctx.stroke();
      });
    }
    for (let r = 1; r < rows; r++) {
      const gy = wy + (wh * r) / rows;
      [aCtx, hCtx, rCtx].forEach((ctx) => {
        ctx.beginPath();
        ctx.moveTo(wx, gy);
        ctx.lineTo(wx + ww, gy);
        ctx.stroke();
      });
    }

    // Thick wooden window frame & projecting stone sill
    aCtx.strokeStyle = '#3b2618';
    aCtx.lineWidth = 7;
    aCtx.strokeRect(wx - 3, wy - 3, ww + 6, wh + 6);
    aCtx.fillStyle = '#6e6559';
    aCtx.fillRect(wx - 12, wy + wh + 3, ww + 24, 12);
    hCtx.fillStyle = '#f2f2f2';
    hCtx.fillRect(wx - 12, wy + wh + 3, ww + 24, 12);
    rCtx.fillStyle = 'rgb(205,205,205)';
    rCtx.fillRect(wx - 12, wy + wh + 3, ww + 24, 12);
  };

  drawWindow(76, 86, 114, 126);
  drawWindow(322, 86, 114, 126);

  // Pixel micro-detail pass (stucco roughness, wood grain height, rain weathering)
  const aImg = aCtx.getImageData(0, 0, S, S);
  const ad = aImg.data;
  const hBuf = canvasToHeightBuffer(hCanvas);
  const rData = rCtx.getImageData(0, 0, S, S).data;
  const rBuf = new Float32Array(S * S);

  for (let i = 0; i < S * S; i++) {
    const p = i * 4;
    const baseRough = rData[p] / 255.0;
    const isGlass = baseRough < 0.25;
    const fine = noise.fine[i];
    const med = noise.med[i];
    const streak = noise.streakV[i];

    if (!isGlass) {
      const grain = (fine - 0.5) * 20 + (med - 0.5) * 14 + (streak - 0.5) * 10;
      ad[p] = clamp(Math.round(ad[p] + grain), 0, 255);
      ad[p + 1] = clamp(Math.round(ad[p + 1] + grain * 0.96), 0, 255);
      ad[p + 2] = clamp(Math.round(ad[p + 2] + grain * 0.90), 0, 255);
      hBuf[i] = clamp(hBuf[i] + (fine - 0.5) * 0.07 + (streak - 0.5) * 0.04, 0.0, 1.0);
      rBuf[i] = clamp(baseRough + (fine - 0.5) * 0.08, 0.55, 0.97);
    } else {
      rBuf[i] = clamp(baseRough + (fine - 0.5) * 0.03, 0.08, 0.24);
    }
  }

  aCtx.putImageData(aImg, 0, 0);
  return buildPBRSet(albedo, hBuf, rBuf, 4.4);
}

// ============================================================================
// 3. Overlapping Terracotta Clay Roof Shingles (roofTile)
// ============================================================================

function generateRoofTile(noise) {
  const S = TEX_SIZE;
  const rng = mulberry32(303);
  const albedo = makeCanvas(S);
  const aCtx = albedo.getContext('2d');
  const hCanvas = makeCanvas(S);
  const hCtx = hCanvas.getContext('2d');

  aCtx.fillStyle = '#4a2114';
  aCtx.fillRect(0, 0, S, S);
  hCtx.fillStyle = '#181818';
  hCtx.fillRect(0, 0, S, S);

  const rows = 12;
  const cols = 14;
  const rowH = S / rows;
  const colW = S / cols;

  const palette = [
    [164, 72, 42],
    [148, 60, 36],
    [178, 86, 48],
    [132, 54, 34],
    [158, 78, 46],
    [186, 98, 56],
    [118, 52, 34],
  ];

  // Draw bottom-to-top so each upper row overlaps the row below it.
  // Re-draw the bottom-most row shifted by -S at the end so the vertical seam overlaps identically.
  const bottomRowTiles = [];
  for (let r = rows - 1; r >= 0; r--) {
    const offset = (r % 2) * (colW * 0.5);
    const yTop = r * rowH;

    for (let c = 0; c < cols; c++) {
      const xLeft = (c * colW + offset) % S;
      const base = palette[Math.floor(rng() * palette.length)];
      const vary = 0.85 + rng() * 0.30;
      const cr = clamp(Math.round(base[0] * vary), 0, 255);
      const cg = clamp(Math.round(base[1] * vary), 0, 255);
      const cb = clamp(Math.round(base[2] * vary), 0, 255);
      const tileH = rowH * 1.24;

      const drawShingleAlbedo = (ctx, yOverride = yTop) => {
        const w = colW - 1.2;
        const h = tileH;
        const x = xLeft + 0.6;
        const y = yOverride;

        // Cast shadow beneath overlapping shingle lip
        ctx.fillStyle = 'rgba(24, 10, 6, 0.55)';
        ctx.beginPath();
        ctx.moveTo(x, y + h * 0.62);
        ctx.lineTo(x + w, y + h * 0.62);
        ctx.lineTo(x + w, y + h + 4);
        ctx.quadraticCurveTo(x + w * 0.5, y + h + 11, x, y + h + 4);
        ctx.closePath();
        ctx.fill();

        // Horizontal cylindrical curvature gradient
        const grad = ctx.createLinearGradient(x, y, x + w, y);
        grad.addColorStop(0.0, `rgb(${clamp(cr - 32, 0, 255)}, ${clamp(cg - 18, 0, 255)}, ${clamp(cb - 12, 0, 255)})`);
        grad.addColorStop(0.35, `rgb(${clamp(cr + 16, 0, 255)}, ${clamp(cg + 10, 0, 255)}, ${clamp(cb + 6, 0, 255)})`);
        grad.addColorStop(0.65, `rgb(${cr}, ${cg}, ${cb})`);
        grad.addColorStop(1.0, `rgb(${clamp(cr - 36, 0, 255)}, ${clamp(cg - 20, 0, 255)}, ${clamp(cb - 14, 0, 255)})`);

        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + w, y);
        ctx.lineTo(x + w, y + h - 8);
        ctx.quadraticCurveTo(x + w * 0.5, y + h + 4, x, y + h - 8);
        ctx.closePath();
        ctx.fillStyle = grad;
        ctx.fill();

        // Subtle bright terracotta edge highlight on bottom lip
        ctx.strokeStyle = `rgba(${clamp(cr + 42, 0, 255)}, ${clamp(cg + 26, 0, 255)}, ${clamp(cb + 16, 0, 255)}, 0.45)`;
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(x + 2, y + h - 8);
        ctx.quadraticCurveTo(x + w * 0.5, y + h + 3, x + w - 2, y + h - 8);
        ctx.stroke();
      };

      const drawShingleHeight = (ctx, yOverride = yTop) => {
        const w = colW - 1.4;
        const h = tileH;
        const x = xLeft + 0.7;
        const y = yOverride;

        const vGrad = ctx.createLinearGradient(x, y, x, y + h);
        vGrad.addColorStop(0.0, 'rgb(70,70,70)');
        vGrad.addColorStop(0.82, 'rgb(225,225,225)');
        vGrad.addColorStop(1.0, 'rgb(195,195,195)');

        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + w, y);
        ctx.lineTo(x + w, y + h - 8);
        ctx.quadraticCurveTo(x + w * 0.5, y + h + 4, x, y + h - 8);
        ctx.closePath();
        ctx.fillStyle = vGrad;
        ctx.fill();

        // Arched ridge highlight down center of each shingle
        const cGrad = ctx.createLinearGradient(x, y, x + w, y);
        cGrad.addColorStop(0.0, 'rgba(0,0,0,0.42)');
        cGrad.addColorStop(0.5, 'rgba(255,255,255,0.22)');
        cGrad.addColorStop(1.0, 'rgba(0,0,0,0.42)');
        ctx.fillStyle = cGrad;
        ctx.fill();
      };

      drawWrapped(aCtx, S, (ctx) => drawShingleAlbedo(ctx, yTop), true, false);
      drawWrapped(hCtx, S, (ctx) => drawShingleHeight(ctx, yTop), true, false);

      if (r === rows - 1) {
        bottomRowTiles.push({ drawShingleAlbedo, drawShingleHeight, yTop });
      }
    }
  }
  for (let i = 0; i < bottomRowTiles.length; i++) {
    const t = bottomRowTiles[i];
    drawWrapped(aCtx, S, (ctx) => t.drawShingleAlbedo(ctx, t.yTop - S), true, false);
    drawWrapped(hCtx, S, (ctx) => t.drawShingleHeight(ctx, t.yTop - S), true, false);
  }

  const aImg = aCtx.getImageData(0, 0, S, S);
  const ad = aImg.data;
  const hBuf = canvasToHeightBuffer(hCanvas);
  const rBuf = new Float32Array(S * S);

  for (let i = 0; i < S * S; i++) {
    const p = i * 4;
    const fine = noise.fine[i];
    const coarse = noise.coarse[i];
    const streak = noise.streakV[i];

    // Weathering soot streaks & subtle ochre/moss patina
    const grime = (fine - 0.5) * 20 + (streak - 0.5) * 18;
    const moss = clamp((coarse - 0.62) * 3.2, 0.0, 1.0) * (1.0 - hBuf[i] * 0.45);
    let r = ad[p] + grime;
    let g = ad[p + 1] + grime * 0.85;
    let b = ad[p + 2] + grime * 0.7;

    if (moss > 0.01) {
      r = lerp(r, 72, moss * 0.65);
      g = lerp(g, 90, moss * 0.65);
      b = lerp(b, 48, moss * 0.65);
    }

    ad[p] = clamp(Math.round(r), 0, 255);
    ad[p + 1] = clamp(Math.round(g), 0, 255);
    ad[p + 2] = clamp(Math.round(b), 0, 255);

    hBuf[i] = clamp(hBuf[i] + (fine - 0.5) * 0.06, 0.0, 1.0);
    rBuf[i] = clamp(0.68 + fine * 0.16 + moss * 0.16 - (streak - 0.5) * 0.08, 0.54, 0.96);
  }

  aCtx.putImageData(aImg, 0, 0);
  return buildPBRSet(albedo, hBuf, rBuf, 5.8);
}

// ============================================================================
// 4. Dark Blue-Grey Slate Shingles (roofSlate)
// ============================================================================

function generateRoofSlate(noise) {
  const S = TEX_SIZE;
  const rng = mulberry32(404);
  const albedo = makeCanvas(S);
  const aCtx = albedo.getContext('2d');
  const hCanvas = makeCanvas(S);
  const hCtx = hCanvas.getContext('2d');

  aCtx.fillStyle = '#171c24';
  aCtx.fillRect(0, 0, S, S);
  hCtx.fillStyle = '#141414';
  hCtx.fillRect(0, 0, S, S);

  const rows = 14;
  const cols = 12;
  const rowH = S / rows;
  const colW = S / cols;

  const bottomRowSlate = [];
  for (let r = rows - 1; r >= 0; r--) {
    const offset = (r % 2) * (colW * 0.5);
    const yTop = r * rowH;

    for (let c = 0; c < cols; c++) {
      const xLeft = (c * colW + offset) % S;
      const tone = 44 + Math.floor(rng() * 28);
      const blueShift = 8 + Math.floor(rng() * 14);
      const cr = tone;
      const cg = tone + Math.floor(blueShift * 0.55);
      const cb = tone + blueShift;
      const tileH = rowH * 1.18;
      const chamf = 5;

      const drawSlateAlbedo = (ctx, yOverride = yTop) => {
        const x = xLeft + 0.8;
        const y = yOverride;
        const w = colW - 1.6;
        const h = tileH;

        // Overlap shadow
        ctx.fillStyle = 'rgba(8, 10, 15, 0.65)';
        ctx.fillRect(x, y + h - 2, w, 6);

        const grad = ctx.createLinearGradient(x, y, x, y + h);
        grad.addColorStop(0, `rgb(${clamp(cr - 10, 0, 255)}, ${clamp(cg - 10, 0, 255)}, ${clamp(cb - 8, 0, 255)})`);
        grad.addColorStop(0.75, `rgb(${cr}, ${cg}, ${cb})`);
        grad.addColorStop(1, `rgb(${clamp(cr + 14, 0, 255)}, ${clamp(cg + 15, 0, 255)}, ${clamp(cb + 18, 0, 255)})`);

        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + w, y);
        ctx.lineTo(x + w, y + h - chamf);
        ctx.lineTo(x + w - chamf, y + h);
        ctx.lineTo(x + chamf, y + h);
        ctx.lineTo(x, y + h - chamf);
        ctx.closePath();
        ctx.fillStyle = grad;
        ctx.fill();

        ctx.strokeStyle = 'rgba(130, 148, 170, 0.22)';
        ctx.lineWidth = 1;
        ctx.stroke();
      };

      const drawSlateHeight = (ctx, yOverride = yTop) => {
        const x = xLeft + 0.9;
        const y = yOverride;
        const w = colW - 1.8;
        const h = tileH;

        const vGrad = ctx.createLinearGradient(x, y, x, y + h);
        vGrad.addColorStop(0, 'rgb(65,65,65)');
        vGrad.addColorStop(0.88, 'rgb(228,228,228)');
        vGrad.addColorStop(1, 'rgb(190,190,190)');

        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + w, y);
        ctx.lineTo(x + w, y + h - chamf);
        ctx.lineTo(x + w - chamf, y + h);
        ctx.lineTo(x + chamf, y + h);
        ctx.lineTo(x, y + h - chamf);
        ctx.closePath();
        ctx.fillStyle = vGrad;
        ctx.fill();
      };

      drawWrapped(aCtx, S, (ctx) => drawSlateAlbedo(ctx, yTop), true, false);
      drawWrapped(hCtx, S, (ctx) => drawSlateHeight(ctx, yTop), true, false);

      if (r === rows - 1) {
        bottomRowSlate.push({ drawSlateAlbedo, drawSlateHeight, yTop });
      }
    }
  }
  for (let i = 0; i < bottomRowSlate.length; i++) {
    const t = bottomRowSlate[i];
    drawWrapped(aCtx, S, (ctx) => t.drawSlateAlbedo(ctx, t.yTop - S), true, false);
    drawWrapped(hCtx, S, (ctx) => t.drawSlateHeight(ctx, t.yTop - S), true, false);
  }

  const aImg = aCtx.getImageData(0, 0, S, S);
  const ad = aImg.data;
  const hBuf = canvasToHeightBuffer(hCanvas);
  const rBuf = new Float32Array(S * S);

  for (let i = 0; i < S * S; i++) {
    const p = i * 4;
    const fine = noise.fine[i];
    const streak = noise.streakV[i];
    const coarse = noise.coarse[i];
    const grain = (fine - 0.5) * 16 + (streak - 0.5) * 14;
    const lichen = clamp((coarse - 0.68) * 3.8, 0.0, 1.0);

    let r = ad[p] + grain;
    let g = ad[p + 1] + grain;
    let b = ad[p + 2] + grain * 1.1;

    if (lichen > 0.01) {
      r = lerp(r, 118, lichen * 0.35);
      g = lerp(g, 126, lichen * 0.38);
      b = lerp(b, 112, lichen * 0.32);
    }

    ad[p] = clamp(Math.round(r), 0, 255);
    ad[p + 1] = clamp(Math.round(g), 0, 255);
    ad[p + 2] = clamp(Math.round(b), 0, 255);

    hBuf[i] = clamp(hBuf[i] + (fine - 0.5) * 0.05 + (streak - 0.5) * 0.04, 0.0, 1.0);
    rBuf[i] = clamp(0.46 + fine * 0.16 + lichen * 0.25, 0.36, 0.88);
  }

  aCtx.putImageData(aImg, 0, 0);
  return buildPBRSet(albedo, hBuf, rBuf, 5.4);
}

// ============================================================================
// 5. Colossal Wall Maria/Rose Megalithic Stone Blocks (wallStone)
// ============================================================================

function generateWallStone(noise) {
  const S = TEX_SIZE;
  const rng = mulberry32(505);
  const albedo = makeCanvas(S);
  const aCtx = albedo.getContext('2d');
  const hCanvas = makeCanvas(S);
  const hCtx = hCanvas.getContext('2d');

  // Dark deep mortar
  aCtx.fillStyle = '#38342e';
  aCtx.fillRect(0, 0, S, S);
  hCtx.fillStyle = '#181818';
  hCtx.fillRect(0, 0, S, S);

  const courses = 8;
  const courseH = S / courses;

  for (let r = 0; r < courses; r++) {
    const blocks = 3 + (r % 2);
    const y = r * courseH;
    const widths = [];
    let sum = 0;
    for (let b = 0; b < blocks; b++) {
      const w = 0.75 + rng() * 0.5;
      widths.push(w);
      sum += w;
    }

    let xCursor = (r % 2) * (S / (blocks * 2));
    for (let b = 0; b < blocks; b++) {
      const bw = (widths[b] / sum) * S;
      const gap = 4.2;
      const sx = xCursor + gap * 0.5;
      const sy = y + gap * 0.5;
      const sw = bw - gap;
      const sh = courseH - gap;

      const baseTone = 132 + Math.floor(rng() * 34);
      const warm = Math.floor(rng() * 10);
      const cr = baseTone + warm;
      const cg = baseTone + Math.floor(warm * 0.7) - 3;
      const cb = baseTone - 12;
      const hVal = 175 + Math.floor(rng() * 55);

      drawWrapped(aCtx, S, (ctx) => {
        const g = ctx.createLinearGradient(sx, sy, sx, sy + sh);
        g.addColorStop(0, `rgb(${clamp(cr + 12, 0, 255)}, ${clamp(cg + 11, 0, 255)}, ${clamp(cb + 10, 0, 255)})`);
        g.addColorStop(0.85, `rgb(${cr}, ${cg}, ${cb})`);
        g.addColorStop(1, `rgb(${clamp(cr - 22, 0, 255)}, ${clamp(cg - 22, 0, 255)}, ${clamp(cb - 20, 0, 255)})`);
        ctx.fillStyle = g;
        ctx.fillRect(sx, sy, sw, sh);

        // Chiseled edge bevel highlight/shadow
        ctx.strokeStyle = 'rgba(225, 218, 204, 0.25)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(sx + 1, sy + sh - 1);
        ctx.lineTo(sx + 1, sy + 1);
        ctx.lineTo(sx + sw - 1, sy + 1);
        ctx.stroke();

        ctx.strokeStyle = 'rgba(28, 25, 22, 0.45)';
        ctx.beginPath();
        ctx.moveTo(sx + sw - 1, sy + 1);
        ctx.lineTo(sx + sw - 1, sy + sh - 1);
        ctx.lineTo(sx + 1, sy + sh - 1);
        ctx.stroke();
      }, true, false);

      drawWrapped(hCtx, S, (ctx) => {
        ctx.fillStyle = `rgb(${hVal},${hVal},${hVal})`;
        ctx.fillRect(sx + 2, sy + 2, sw - 4, sh - 4);
        ctx.strokeStyle = 'rgb(110,110,110)';
        ctx.lineWidth = 3;
        ctx.strokeRect(sx + 1, sy + 1, sw - 2, sh - 2);
      }, true, false);

      xCursor += bw;
    }
  }

  // Stress fractures across stone faces
  aCtx.strokeStyle = 'rgba(34, 30, 26, 0.55)';
  hCtx.strokeStyle = 'rgba(28, 28, 28, 0.85)';
  for (let f = 0; f < 16; f++) {
    let fx = rng() * S;
    let fy = rng() * S;
    aCtx.lineWidth = 1.0 + rng() * 1.1;
    hCtx.lineWidth = 1.5 + rng() * 1.2;
    aCtx.beginPath();
    hCtx.beginPath();
    aCtx.moveTo(fx, fy);
    hCtx.moveTo(fx, fy);
    for (let s = 0; s < 5; s++) {
      fx += (rng() - 0.5) * 34;
      fy += 6 + rng() * 20;
      aCtx.lineTo(fx, fy);
      hCtx.lineTo(fx, fy);
    }
    aCtx.stroke();
    hCtx.stroke();
  }

  // Vertical rain-streak weathering, micro-stone grain & mossy crevices
  const aImg = aCtx.getImageData(0, 0, S, S);
  const ad = aImg.data;
  const hBuf = canvasToHeightBuffer(hCanvas);
  const rBuf = new Float32Array(S * S);

  for (let y = 0; y < S; y++) {
    const baseMossMask = clamp((y / S - 0.62) / 0.38, 0.0, 1.0);
    for (let x = 0; x < S; x++) {
      const i = y * S + x;
      const p = i * 4;
      const fine = noise.fine[i];
      const med = noise.med[i];
      const coarse = noise.coarse[i];
      const rain = noise.streakV[i];

      // Rain streaks darken vertically
      const rainDark = 1.0 - clamp((rain - 0.48) * 1.35, 0.0, 0.42) * 0.48;
      const grit = (fine - 0.5) * 26 + (med - 0.5) * 18;
      let r = (ad[p] + grit) * rainDark;
      let g = (ad[p + 1] + grit * 0.98) * rainDark;
      let b = (ad[p + 2] + grit * 0.94) * rainDark;

      const crevice = clamp(1.0 - (hBuf[i] - 0.15) / 0.38, 0.0, 1.0);
      const moss = clamp((coarse - 0.48) * 2.8, 0.0, 1.0) * clamp(baseMossMask * 0.75 + crevice * 0.65, 0.0, 1.0);
      if (moss > 0.01) {
        r = lerp(r, 64, moss * 0.62);
        g = lerp(g, 82, moss * 0.68);
        b = lerp(b, 50, moss * 0.62);
      }

      ad[p] = clamp(Math.round(r), 0, 255);
      ad[p + 1] = clamp(Math.round(g), 0, 255);
      ad[p + 2] = clamp(Math.round(b), 0, 255);

      hBuf[i] = clamp(hBuf[i] + (fine - 0.5) * 0.09 + (med - 0.5) * 0.06, 0.0, 1.0);
      rBuf[i] = clamp(0.80 + fine * 0.13 - (1.0 - rainDark) * 0.35 + moss * 0.12, 0.56, 0.97);
    }
  }

  aCtx.putImageData(aImg, 0, 0);
  return buildPBRSet(albedo, hBuf, rBuf, 5.6);
}

// ============================================================================
// 6 & 7. Titan Organic Anatomical Skin (titanSkin & titanAbnormalSkin)
// ============================================================================

function generateTitanSkinVariant(noise, isAbnormal) {
  const S = TEX_SIZE;
  const rng = mulberry32(isAbnormal ? 707 : 606);
  const albedo = makeCanvas(S);
  const aCtx = albedo.getContext('2d');
  const img = aCtx.createImageData(S, S);
  const ad = img.data;
  const hBuf = new Float32Array(S * S);
  const rBuf = new Float32Array(S * S);

  const baseR = isAbnormal ? 202 : 208;
  const baseG = isAbnormal ? 148 : 162;
  const baseB = isAbnormal ? 138 : 134;

  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const i = y * S + x;
      const p = i * 4;
      const fine = noise.fine[i];
      const med = noise.med[i];
      const coarse = noise.coarse[i];
      const fiber = noise.fiberV[i];
      const organic = noise.organic[i];

      // Subtle subcutaneous muscle striations warped organically
      const warp = (med - 0.5) * 2.4 + (coarse - 0.5) * 1.6;
      const striaWave = Math.sin((x / S) * Math.PI * (isAbnormal ? 24.0 : 16.0) + warp * Math.PI);
      const stria = striaWave * 0.5 + 0.5;
      const muscleFactor = lerp(stria, fiber, 0.45);

      // Subsurface capillary vein network (thin ridge near noise ~ 0.5)
      const veinDist = Math.abs(organic - 0.5);
      const vein = clamp(1.0 - veinDist / (isAbnormal ? 0.042 : 0.026), 0.0, 1.0);
      const veinMask = vein * vein * (isAbnormal ? 0.65 : 0.32);

      // Pore micro-detail
      const pore = (fine - 0.5);

      // Crevice grime & reddish subsurface warmth in valleys
      const valley = 1.0 - muscleFactor;
      const grime = clamp((coarse - 0.52) * 1.8, 0.0, 1.0) * 0.25;

      let r = baseR + (muscleFactor - 0.5) * (isAbnormal ? 26 : 18) + valley * (isAbnormal ? 14 : 6) + pore * 18;
      let g = baseG + (muscleFactor - 0.5) * (isAbnormal ? 22 : 16) - valley * (isAbnormal ? 18 : 8) + pore * 14;
      let b = baseB + (muscleFactor - 0.5) * (isAbnormal ? 18 : 14) - valley * (isAbnormal ? 14 : 8) + pore * 12;

      // Blend veins (muted crimson-indigo)
      r = lerp(r, isAbnormal ? 128 : 142, veinMask);
      g = lerp(g, isAbnormal ? 58 : 82, veinMask);
      b = lerp(b, isAbnormal ? 72 : 88, veinMask);

      // Subtle battle grime / shadow mottling
      r *= (1.0 - grime * 0.35);
      g *= (1.0 - grime * 0.38);
      b *= (1.0 - grime * 0.40);

      ad[p] = clamp(Math.round(r), 0, 255);
      ad[p + 1] = clamp(Math.round(g), 0, 255);
      ad[p + 2] = clamp(Math.round(b), 0, 255);
      ad[p + 3] = 255;

      // Height: smooth organic musculature + subtle vein ridges + micro skin pores
      const h = 0.5 + (muscleFactor - 0.5) * (isAbnormal ? 0.36 : 0.24)
        + veinMask * 0.14
        + pore * 0.09
        + (med - 0.5) * 0.12;
      hBuf[i] = clamp(h, 0.0, 1.0);

      // Roughness: taut dewy sheen on ridges, rougher in pores & grime
      const baseRough = isAbnormal ? 0.44 : 0.52;
      rBuf[i] = clamp(baseRough + valley * 0.14 + grime * 0.22 - veinMask * 0.08 + pore * 0.08, 0.32, 0.84);
    }
  }

  aCtx.putImageData(img, 0, 0);

  // Add subtle fine anatomical stretch-marks / micro-creases on canvas
  aCtx.strokeStyle = isAbnormal ? 'rgba(115, 42, 46, 0.22)' : 'rgba(118, 72, 58, 0.16)';
  for (let k = 0; k < (isAbnormal ? 48 : 28); k++) {
    let x = rng() * S;
    let y = rng() * S;
    aCtx.lineWidth = 0.8 + rng() * 1.4;
    drawWrapped(aCtx, S, (ctx) => {
      ctx.beginPath();
      ctx.moveTo(x, y);
      let cx = x;
      let cy = y;
      for (let s = 0; s < 5; s++) {
        cx += (rng() - 0.5) * 18;
        cy += 12 + rng() * 20;
        ctx.lineTo(cx, cy);
      }
      ctx.stroke();
    }, true, true);
  }

  return buildPBRSet(albedo, hBuf, rBuf, isAbnormal ? 3.8 : 2.9);
}

// ============================================================================
// 8. Beast / Thrower Titan Shaggy Fur & Leathery Hide (titanThrowerSkin)
// ============================================================================

function generateTitanThrowerSkin(noise) {
  const S = TEX_SIZE;
  const rng = mulberry32(808);
  const albedo = makeCanvas(S);
  const aCtx = albedo.getContext('2d');
  const hCanvas = makeCanvas(S);
  const hCtx = hCanvas.getContext('2d');

  // Dark leathery under-hide
  aCtx.fillStyle = '#231710';
  aCtx.fillRect(0, 0, S, S);
  hCtx.fillStyle = '#282828';
  hCtx.fillRect(0, 0, S, S);

  const furColors = [
    '#1c120c',
    '#2c1d14',
    '#3b281c',
    '#4c3424',
    '#5e422e',
    '#261a12',
  ];

  // Layer 1: Dense dark undercoat fur clumps
  // Layer 2: Mid shaggy tufts
  // Layer 3: Sun-catching outer coarse hair strands
  for (let layer = 0; layer < 3; layer++) {
    const count = layer === 0 ? 900 : layer === 1 ? 850 : 650;
    for (let i = 0; i < count; i++) {
      const x = rng() * S;
      const y = rng() * S;
      const len = (layer === 0 ? 36 : layer === 1 ? 44 : 52) + rng() * 26;
      const sway = (rng() - 0.5) * 18;
      const sway2 = sway + (rng() - 0.5) * 14;
      const lw = (layer === 0 ? 4.2 : layer === 1 ? 2.8 : 1.7) + rng() * 1.4;
      const col = furColors[Math.min(furColors.length - 1, Math.floor(rng() * 3) + layer)];
      const hShade = Math.round(70 + layer * 68 + rng() * 44);

      const drawStrand = (ctx, stroke, width) => {
        ctx.strokeStyle = stroke;
        ctx.lineWidth = width;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.quadraticCurveTo(x + sway, y + len * 0.52, x + sway2, y + len);
        ctx.stroke();
      };

      // Wrap vertically & horizontally for seamless tiling
      for (let oy = -1; oy <= 1; oy++) {
        if (oy === -1 && y + len < S) continue;
        if (oy === 1 && y > 0) continue;
        const ty = oy * S;
        for (let ox = -1; ox <= 1; ox++) {
          if (ox === -1 && x + 36 < S) continue;
          if (ox === 1 && x - 36 > 0) continue;
          const tx = ox * S;
          aCtx.save();
          aCtx.translate(tx, ty);
          drawStrand(aCtx, col, lw);
          aCtx.restore();

          hCtx.save();
          hCtx.translate(tx, ty);
          drawStrand(hCtx, `rgb(${hShade},${hShade},${hShade})`, lw * 0.9);
          hCtx.restore();
        }
      }
    }
  }

  const aImg = aCtx.getImageData(0, 0, S, S);
  const ad = aImg.data;
  const hBuf = canvasToHeightBuffer(hCanvas);
  const rBuf = new Float32Array(S * S);

  for (let i = 0; i < S * S; i++) {
    const p = i * 4;
    const fine = noise.fine[i];
    const coarse = noise.coarse[i];
    const h = hBuf[i];
    const dust = (coarse - 0.5) * 18 + (fine - 0.5) * 14;

    ad[p] = clamp(Math.round(ad[p] + dust), 0, 255);
    ad[p + 1] = clamp(Math.round(ad[p + 1] + dust * 0.85), 0, 255);
    ad[p + 2] = clamp(Math.round(ad[p + 2] + dust * 0.7), 0, 255);

    hBuf[i] = clamp(h + (fine - 0.5) * 0.08, 0.0, 1.0);
    // Outer hair crowns catch subtle rim sheen (~0.64), deep undercoat very matte (~0.94)
    rBuf[i] = clamp(lerp(0.94, 0.62, h) + (fine - 0.5) * 0.08, 0.54, 0.98);
  }

  aCtx.putImageData(aImg, 0, 0);
  return buildPBRSet(albedo, hBuf, rBuf, 5.2);
}

// ============================================================================
// 9. Armored Titan Hardened Bone/Chitin Plating (titanArmor)
// ============================================================================

function generateTitanArmor(noise) {
  const S = TEX_SIZE;
  const rng = mulberry32(909);
  const albedo = makeCanvas(S);
  const aCtx = albedo.getContext('2d');
  const hCanvas = makeCanvas(S);
  const hCtx = hCanvas.getContext('2d');

  // Deep crimson-brown seam undertone between armor plates
  aCtx.fillStyle = '#3b1e1a';
  aCtx.fillRect(0, 0, S, S);
  hCtx.fillStyle = '#141414';
  hCtx.fillRect(0, 0, S, S);

  // Overlapping organic calcified armor plates (chevron / interlocking lamellar layout)
  const plateRows = 4;
  const rowH = S / plateRows;
  for (let r = 0; r < plateRows; r++) {
    const cols = 3;
    const colW = S / cols;
    const off = (r % 2) * (colW * 0.5);

    for (let c = 0; c < cols; c++) {
      const px = (c * colW + off) % S;
      const py = r * rowH;
      const pw = colW - 6;
      const ph = rowH - 6;
      const tone = 186 + Math.floor(rng() * 28);

      drawWrapped(aCtx, S, (ctx) => {
        const g = ctx.createLinearGradient(px, py, px, py + ph);
        g.addColorStop(0, `rgb(${clamp(tone + 14, 0, 255)}, ${clamp(tone + 2, 0, 255)}, ${clamp(tone - 22, 0, 255)})`);
        g.addColorStop(0.65, `rgb(${tone}, ${tone - 14}, ${tone - 38})`);
        g.addColorStop(1, `rgb(${clamp(tone - 36, 0, 255)}, ${clamp(tone - 46, 0, 255)}, ${clamp(tone - 64, 0, 255)})`);

        ctx.beginPath();
        ctx.moveTo(px + 8, py + 4);
        ctx.lineTo(px + pw - 8, py + 4);
        ctx.lineTo(px + pw, py + ph * 0.45);
        ctx.lineTo(px + pw - 14, py + ph);
        ctx.lineTo(px + 14, py + ph);
        ctx.lineTo(px, py + ph * 0.45);
        ctx.closePath();
        ctx.fillStyle = g;
        ctx.fill();
        ctx.strokeStyle = 'rgba(42, 22, 16, 0.72)';
        ctx.lineWidth = 2.5;
        ctx.stroke();
      }, true, true);

      drawWrapped(hCtx, S, (ctx) => {
        const g = ctx.createLinearGradient(px, py, px, py + ph);
        g.addColorStop(0, 'rgb(200,200,200)');
        g.addColorStop(0.5, 'rgb(235,235,235)');
        g.addColorStop(1, 'rgb(165,165,165)');

        ctx.beginPath();
        ctx.moveTo(px + 9, py + 5);
        ctx.lineTo(px + pw - 9, py + 5);
        ctx.lineTo(px + pw - 1, py + ph * 0.45);
        ctx.lineTo(px + pw - 15, py + ph - 1);
        ctx.lineTo(px + 15, py + ph - 1);
        ctx.lineTo(px + 1, py + ph * 0.45);
        ctx.closePath();
        ctx.fillStyle = g;
        ctx.fill();
      }, true, true);
    }
  }

  // Battle blade gouges & stress cracks
  for (let s = 0; s < 32; s++) {
    const x1 = rng() * S;
    const y1 = rng() * S;
    const ang = -0.9 + rng() * 1.8;
    const len = 24 + rng() * 68;
    const x2 = x1 + Math.cos(ang) * len;
    const y2 = y1 + Math.sin(ang) * len;

    drawWrapped(aCtx, S, (ctx) => {
      // Dark gouge core
      ctx.strokeStyle = 'rgba(65, 50, 38, 0.65)';
      ctx.lineWidth = 2.0 + rng() * 1.4;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
      // Fresh chipped bone edge highlight
      ctx.strokeStyle = 'rgba(238, 228, 206, 0.55)';
      ctx.lineWidth = 1.0;
      ctx.beginPath();
      ctx.moveTo(x1 + 1.5, y1 + 1.5);
      ctx.lineTo(x2 + 1.5, y2 + 1.5);
      ctx.stroke();
    }, true, true);

    drawWrapped(hCtx, S, (ctx) => {
      ctx.strokeStyle = 'rgba(30, 30, 30, 0.9)';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
    }, true, true);
  }

  // Layered fibrous bone striations & calcified specular sheen
  const aImg = aCtx.getImageData(0, 0, S, S);
  const ad = aImg.data;
  const hBuf = canvasToHeightBuffer(hCanvas);
  const rBuf = new Float32Array(S * S);

  for (let i = 0; i < S * S; i++) {
    const p = i * 4;
    const h = hBuf[i];
    const fiber = noise.fiberV[i];
    const fine = noise.fine[i];
    const med = noise.med[i];

    const boneGrain = (fiber - 0.5) * 32 + (fine - 0.5) * 16 + (med - 0.5) * 14;
    ad[p] = clamp(Math.round(ad[p] + boneGrain), 0, 255);
    ad[p + 1] = clamp(Math.round(ad[p + 1] + boneGrain * 0.95), 0, 255);
    ad[p + 2] = clamp(Math.round(ad[p + 2] + boneGrain * 0.85), 0, 255);

    hBuf[i] = clamp(h + (fiber - 0.5) * 0.14 + (fine - 0.5) * 0.05, 0.0, 1.0);

    // Hardened calcified bone is semi-glossy (0.38-0.56); cracks & crevices matte (0.88)
    const crackMask = clamp(1.0 - (h - 0.22) / 0.42, 0.0, 1.0);
    rBuf[i] = clamp(lerp(0.40 + fine * 0.16, 0.90, crackMask), 0.32, 0.96);
  }

  aCtx.putImageData(aImg, 0, 0);
  return buildPBRSet(albedo, hBuf, rBuf, 5.5);
}

// ============================================================================
// 10. Exposed Raw Crimson Striated Muscle Fibers (titanMuscle)
// ============================================================================

function generateTitanMuscle(noise) {
  const S = TEX_SIZE;
  const albedo = makeCanvas(S);
  const aCtx = albedo.getContext('2d');
  const img = aCtx.createImageData(S, S);
  const ad = img.data;
  const hBuf = new Float32Array(S * S);
  const rBuf = new Float32Array(S * S);

  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const i = y * S + x;
      const p = i * 4;
      const med = noise.med[i];
      const fine = noise.fine[i];
      const fiber = noise.fiberV[i];
      const coarse = noise.coarse[i];

      // Organic warped longitudinal muscle bundles
      const warp = (med - 0.5) * 3.0 + (coarse - 0.5) * 2.0;
      const u = (x / S) * Math.PI * 2.0;
      const bundle = Math.sin(u * 14.0 + warp * 2.6) * 0.5 + 0.5;
      const subFiber = Math.sin(u * 42.0 + warp * 4.5 + fiber * 3.0) * 0.5 + 0.5;
      const ridge = clamp(bundle * 0.65 + subFiber * 0.25 + fiber * 0.10, 0.0, 1.0);

      // Pale glistening fascial/tendon bands weaving periodically between muscle bundles
      const fascia = clamp((Math.sin(u * 7.0 + warp * 2.0) - 0.72) * 3.6, 0.0, 1.0) * (0.55 + coarse * 0.45);

      // Deep oxblood valleys -> vivid crimson muscle crowns -> pale pinkish tendon
      let r = lerp(74, 188, ridge) + (fine - 0.5) * 18;
      let g = lerp(12, 36, ridge) + (fine - 0.5) * 8;
      let b = lerp(14, 34, ridge) + (fine - 0.5) * 8;

      if (fascia > 0.01) {
        r = lerp(r, 218, fascia * 0.72);
        g = lerp(g, 162, fascia * 0.72);
        b = lerp(b, 152, fascia * 0.72);
      }

      ad[p] = clamp(Math.round(r), 0, 255);
      ad[p + 1] = clamp(Math.round(g), 0, 255);
      ad[p + 2] = clamp(Math.round(b), 0, 255);
      ad[p + 3] = 255;

      hBuf[i] = clamp(0.15 + ridge * 0.74 + fascia * 0.08 + (fine - 0.5) * 0.05, 0.0, 1.0);
      // Wet glistening raw muscle tissue (low roughness 0.20..0.44)
      rBuf[i] = clamp(lerp(0.44, 0.20, ridge) + (fine - 0.5) * 0.06, 0.16, 0.52);
    }
  }

  aCtx.putImageData(img, 0, 0);
  return buildPBRSet(albedo, hBuf, rBuf, 5.4);
}

// ============================================================================
// 11. Survey Corps Emerald Wool Cape + "Wings of Freedom" Crest (scoutCape)
// ============================================================================

function generateScoutCape(noise) {
  const S = TEX_SIZE;
  const albedo = makeCanvas(S);
  const aCtx = albedo.getContext('2d');
  const hCanvas = makeCanvas(S);
  const hCtx = hCanvas.getContext('2d');
  const rMask = makeCanvas(S);
  const rCtx = rMask.getContext('2d');

  // Deep Survey Corps emerald-pine wool gradient + subtle drapery fold shading
  const bg = aCtx.createLinearGradient(0, 0, 0, S);
  bg.addColorStop(0.0, '#183f2c');
  bg.addColorStop(0.45, '#1f4f37');
  bg.addColorStop(0.84, '#1b4430');
  bg.addColorStop(1.0, '#2a372a'); // Dusty weathered hem
  aCtx.fillStyle = bg;
  aCtx.fillRect(0, 0, S, S);

  // Subtle vertical cloth drapery folds
  const folds = aCtx.createLinearGradient(0, 0, S, 0);
  folds.addColorStop(0.0, 'rgba(0,0,0,0.22)');
  folds.addColorStop(0.18, 'rgba(255,255,255,0.06)');
  folds.addColorStop(0.36, 'rgba(0,0,0,0.12)');
  folds.addColorStop(0.50, 'rgba(255,255,255,0.08)');
  folds.addColorStop(0.64, 'rgba(0,0,0,0.12)');
  folds.addColorStop(0.82, 'rgba(255,255,255,0.06)');
  folds.addColorStop(1.0, 'rgba(0,0,0,0.22)');
  aCtx.fillStyle = folds;
  aCtx.fillRect(0, 0, S, S);

  // Subtle hem stitch line
  aCtx.strokeStyle = 'rgba(14, 34, 22, 0.55)';
  aCtx.lineWidth = 3;
  aCtx.beginPath();
  aCtx.moveTo(0, S - 22);
  aCtx.lineTo(S, S - 22);
  aCtx.stroke();

  hCtx.fillStyle = '#808080';
  hCtx.fillRect(0, 0, S, S);
  rCtx.fillStyle = 'rgb(226,226,226)'; // Matte heavy wool ~0.88
  rCtx.fillRect(0, 0, S, S);

  // Stylized "Wings of Freedom" Crest (centered)
  const cx = S * 0.5;
  const cy = S * 0.48;

  const drawCrest = (ctx, mode) => {
    ctx.save();
    ctx.translate(cx, cy);

    // Heraldic shield backdrop
    ctx.beginPath();
    ctx.moveTo(0, -106);
    ctx.lineTo(84, -84);
    ctx.lineTo(76, 18);
    ctx.quadraticCurveTo(64, 86, 0, 118);
    ctx.quadraticCurveTo(-64, 86, -76, 18);
    ctx.lineTo(-84, -84);
    ctx.closePath();

    if (mode === 'albedo') {
      const shGrad = ctx.createLinearGradient(0, -106, 0, 118);
      shGrad.addColorStop(0, '#182230');
      shGrad.addColorStop(1, '#0d131c');
      ctx.fillStyle = shGrad;
      ctx.fill();
      ctx.lineWidth = 6;
      ctx.strokeStyle = '#d8e0ea';
      ctx.stroke();
      ctx.lineWidth = 2;
      ctx.strokeStyle = '#475569';
      ctx.stroke();
    } else if (mode === 'height') {
      ctx.fillStyle = '#a2a2a2';
      ctx.fill();
      ctx.lineWidth = 7;
      ctx.strokeStyle = '#d4d4d4';
      ctx.stroke();
    } else {
      ctx.fillStyle = 'rgb(180,180,180)';
      ctx.fill();
    }

    // Helper for sculpted overlapping feathered wing
    const drawWing = (sign, primaryFill, highlightFill, outline) => {
      ctx.save();
      ctx.scale(sign, 1);

      // 7 layered sweeping feathers from top to bottom
      const feathers = [
        { ox: -16, oy: -66, ex: -108, ey: -108, w: 22 },
        { ox: -14, oy: -46, ex: -116, ey: -74, w: 22 },
        { ox: -10, oy: -26, ex: -112, ey: -38, w: 21 },
        { ox: -6, oy: -8, ex: -102, ey: -4, w: 20 },
        { ox: -2, oy: 10, ex: -88, ey: 28, w: 19 },
        { ox: 2, oy: 28, ex: -68, ey: 58, w: 18 },
        { ox: 4, oy: 44, ex: -44, ey: 82, w: 16 },
      ];

      for (let f = 0; f < feathers.length; f++) {
        const ft = feathers[f];
        const mx = (ft.ox + ft.ex) * 0.52;
        const my = (ft.oy + ft.ey) * 0.48 - 10;

        ctx.beginPath();
        ctx.moveTo(ft.ox, ft.oy - ft.w * 0.35);
        ctx.quadraticCurveTo(mx, my - ft.w * 0.55, ft.ex, ft.ey);
        ctx.quadraticCurveTo(mx + 6, my + ft.w * 0.65, ft.ox + 8, ft.oy + ft.w * 0.55);
        ctx.closePath();

        if (mode === 'albedo') {
          const fg = ctx.createLinearGradient(ft.ox, ft.oy, ft.ex, ft.ey);
          fg.addColorStop(0, primaryFill);
          fg.addColorStop(1, highlightFill);
          ctx.fillStyle = fg;
          ctx.fill();
          ctx.lineWidth = 2.4;
          ctx.strokeStyle = outline;
          ctx.stroke();
        } else if (mode === 'height') {
          ctx.fillStyle = '#dcdcdc';
          ctx.fill();
          ctx.lineWidth = 2.5;
          ctx.strokeStyle = '#707070';
          ctx.stroke();
        } else {
          ctx.fillStyle = 'rgb(164,164,164)';
          ctx.fill();
        }
      }

      // Inner wing shoulder crest
      ctx.beginPath();
      ctx.moveTo(-2, -68);
      ctx.quadraticCurveTo(-48, -56, -64, -18);
      ctx.quadraticCurveTo(-42, 26, -2, 56);
      ctx.closePath();
      if (mode === 'albedo') {
        ctx.fillStyle = primaryFill;
        ctx.fill();
        ctx.lineWidth = 2.6;
        ctx.strokeStyle = outline;
        ctx.stroke();
      } else if (mode === 'height') {
        ctx.fillStyle = '#e8e8e8';
        ctx.fill();
      } else {
        ctx.fillStyle = 'rgb(160,160,160)';
        ctx.fill();
      }

      ctx.restore();
    };

    // Left wing (royal/cobalt blue) tucked behind right wing (silver-white)
    drawWing(1, '#1f4fa8', '#3c82f6', '#0c1628');
    // Right wing (crisp silver-white) overlapping on top
    drawWing(-1, '#d7e2ee', '#ffffff', '#182436');

    ctx.restore();
  };

  drawCrest(aCtx, 'albedo');
  drawCrest(hCtx, 'height');
  drawCrest(rCtx, 'rough');

  // Woven wool twill texture + subtle hem dust integrated across cloth & emblem
  const aImg = aCtx.getImageData(0, 0, S, S);
  const ad = aImg.data;
  const hBuf = canvasToHeightBuffer(hCanvas);
  const rData = rCtx.getImageData(0, 0, S, S).data;
  const rBuf = new Float32Array(S * S);

  for (let y = 0; y < S; y++) {
    const hemDust = clamp((y / S - 0.80) / 0.20, 0.0, 1.0);
    for (let x = 0; x < S; x++) {
      const i = y * S + x;
      const p = i * 4;
      const fine = noise.fine[i];
      const coarse = noise.coarse[i];

      // Crisp twill wool cross-weave
      const twill = ((x + y) & 3) < 2 ? 1.0 : -1.0;
      const warp = Math.sin(x * 1.5708) * 0.5 + Math.sin(y * 1.5708) * 0.5;
      const weave = twill * 0.45 + warp * 0.55;

      const delta = weave * 7.5 + (fine - 0.5) * 14 + (coarse - 0.5) * 10;
      let r = ad[p] + delta;
      let g = ad[p + 1] + delta;
      let b = ad[p + 2] + delta;

      // Earthy battle dust along cape bottom hem
      const dustMask = hemDust * clamp((coarse - 0.32) * 1.6, 0.0, 1.0) * 0.42;
      if (dustMask > 0.01) {
        r = lerp(r, 108, dustMask);
        g = lerp(g, 96, dustMask);
        b = lerp(b, 78, dustMask);
      }

      ad[p] = clamp(Math.round(r), 0, 255);
      ad[p + 1] = clamp(Math.round(g), 0, 255);
      ad[p + 2] = clamp(Math.round(b), 0, 255);

      hBuf[i] = clamp(hBuf[i] + weave * 0.055 + (fine - 0.5) * 0.04, 0.0, 1.0);
      rBuf[i] = clamp(rData[p] / 255.0 + (fine - 0.5) * 0.06 + dustMask * 0.1, 0.58, 0.98);
    }
  }

  aCtx.putImageData(aImg, 0, 0);
  return buildPBRSet(albedo, hBuf, rBuf, 3.2);
}

// ============================================================================
// 12. Brushed Ultrahard Carbon-Steel Snap-Blade (bladeSteel)
// ============================================================================

function generateBladeSteel(noise) {
  const S = TEX_SIZE;
  const albedo = makeCanvas(S);
  const aCtx = albedo.getContext('2d');
  const hCanvas = makeCanvas(S);
  const hCtx = hCanvas.getContext('2d');
  const rMask = makeCanvas(S);
  const rCtx = rMask.getContext('2d');

  // Steel gradient across blade width (spine darker machined steel -> honed mirror edge)
  const steelGrad = aCtx.createLinearGradient(0, 0, S, 0);
  steelGrad.addColorStop(0.0, '#6a7480');
  steelGrad.addColorStop(0.22, '#8b96a3');
  steelGrad.addColorStop(0.76, '#b4c0cc');
  steelGrad.addColorStop(0.84, '#dfe8f0'); // Honed bevel gleam
  steelGrad.addColorStop(1.0, '#f4f8fc');  // Razor edge
  aCtx.fillStyle = steelGrad;
  aCtx.fillRect(0, 0, S, S);

  // Height bevel along cutting edge
  const hGrad = hCtx.createLinearGradient(0, 0, S, 0);
  hGrad.addColorStop(0.0, '#d8d8d8');
  hGrad.addColorStop(0.78, '#d4d4d4');
  hGrad.addColorStop(0.84, '#b0b0b0');
  hGrad.addColorStop(1.0, '#606060');
  hCtx.fillStyle = hGrad;
  hCtx.fillRect(0, 0, S, S);

  // Roughness across blade (spine ~0.30, flat ~0.22, honed edge ~0.10)
  const rGrad = rCtx.createLinearGradient(0, 0, S, 0);
  rGrad.addColorStop(0.0, 'rgb(82,82,82)');
  rGrad.addColorStop(0.78, 'rgb(56,56,56)');
  rGrad.addColorStop(0.86, 'rgb(30,30,30)');
  rGrad.addColorStop(1.0, 'rgb(22,22,22)');
  rCtx.fillStyle = rGrad;
  rCtx.fillRect(0, 0, S, S);

  // Iconic angled ODM snap-blade segment grooves (periodic seamlessly along Y)
  const segCount = 6;
  const segStep = S / segCount;
  const slant = 92; // Angled diagonal snap lines

  for (let s = -2; s <= segCount + 2; s++) {
    const y0 = s * segStep;
    // Deep dark groove
    aCtx.strokeStyle = 'rgba(26, 32, 40, 0.82)';
    aCtx.lineWidth = 4.2;
    aCtx.beginPath();
    aCtx.moveTo(0, y0);
    aCtx.lineTo(S, y0 - slant);
    aCtx.stroke();

    // Specular chamfer lip beside groove
    aCtx.strokeStyle = 'rgba(235, 245, 255, 0.58)';
    aCtx.lineWidth = 1.6;
    aCtx.beginPath();
    aCtx.moveTo(0, y0 + 2.6);
    aCtx.lineTo(S, y0 - slant + 2.6);
    aCtx.stroke();

    // Deep V-groove in heightmap
    hCtx.strokeStyle = '#181818';
    hCtx.lineWidth = 5.0;
    hCtx.beginPath();
    hCtx.moveTo(0, y0);
    hCtx.lineTo(S, y0 - slant);
    hCtx.stroke();

    // Rougher interior groove
    rCtx.strokeStyle = 'rgb(185,185,185)';
    rCtx.lineWidth = 4.5;
    rCtx.beginPath();
    rCtx.moveTo(0, y0);
    rCtx.lineTo(S, y0 - slant);
    rCtx.stroke();
  }

  // Brushed directional steel micro-streaks
  const aImg = aCtx.getImageData(0, 0, S, S);
  const ad = aImg.data;
  const hBuf = canvasToHeightBuffer(hCanvas);
  const rData = rCtx.getImageData(0, 0, S, S).data;
  const rBuf = new Float32Array(S * S);

  for (let i = 0; i < S * S; i++) {
    const p = i * 4;
    const brush = noise.streakV[i];
    const fine = noise.fine[i];
    const delta = (brush - 0.5) * 26 + (fine - 0.5) * 8;

    ad[p] = clamp(Math.round(ad[p] + delta), 0, 255);
    ad[p + 1] = clamp(Math.round(ad[p + 1] + delta * 1.02), 0, 255);
    ad[p + 2] = clamp(Math.round(ad[p + 2] + delta * 1.06), 0, 255);

    hBuf[i] = clamp(hBuf[i] + (brush - 0.5) * 0.05, 0.0, 1.0);
    rBuf[i] = clamp(rData[p] / 255.0 + (brush - 0.5) * 0.09, 0.08, 0.85);
  }

  aCtx.putImageData(aImg, 0, 0);
  return buildPBRSet(albedo, hBuf, rBuf, 4.6);
}

// ============================================================================
// 13. VFX Particle & Slash Sprite Textures (256x256, ClampToEdgeWrapping)
// ============================================================================

function generateSmokeSprite() {
  const S = SPRITE_SIZE;
  const canvas = makeCanvas(S);
  const ctx = canvas.getContext('2d');
  const rng = mulberry32(1301);
  const cloudNoise = generateTileableFbm(S, 6, 6, 4, 0.55, 1307);

  // Soft overlapping billowy lobes
  const cx = S * 0.5;
  const cy = S * 0.5;
  const lobes = [
    { x: 0, y: 0, r: S * 0.38, a: 0.72 },
    { x: -24, y: -16, r: S * 0.27, a: 0.52 },
    { x: 26, y: -12, r: S * 0.26, a: 0.50 },
    { x: -18, y: 24, r: S * 0.26, a: 0.48 },
    { x: 20, y: 20, r: S * 0.25, a: 0.48 },
    { x: 0, y: -26, r: S * 0.22, a: 0.42 },
  ];

  for (let k = 0; k < lobes.length; k++) {
    const lb = lobes[k];
    const lx = cx + lb.x + (rng() - 0.5) * 6;
    const ly = cy + lb.y + (rng() - 0.5) * 6;
    const g = ctx.createRadialGradient(lx, ly, lb.r * 0.08, lx, ly, lb.r);
    g.addColorStop(0.0, `rgba(255, 255, 255, ${lb.a})`);
    g.addColorStop(0.55, `rgba(242, 244, 248, ${lb.a * 0.55})`);
    g.addColorStop(1.0, 'rgba(220, 226, 234, 0.0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, S, S);
  }

  // Modulate alpha with wispy cloud fBm and guarantee smooth zero-alpha border
  const img = ctx.getImageData(0, 0, S, S);
  const d = img.data;
  for (let y = 0; y < S; y++) {
    const ny = (y - cy) / (S * 0.48);
    for (let x = 0; x < S; x++) {
      const nx = (x - cx) / (S * 0.48);
      const dist = Math.sqrt(nx * nx + ny * ny);
      const i = y * S + x;
      const p = i * 4;
      const edgeFade = clamp(1.0 - smoothstep01(clamp((dist - 0.35) / 0.65, 0.0, 1.0)), 0.0, 1.0);
      const wisp = 0.55 + cloudNoise[i] * 0.72;
      const shade = 218 + Math.round(cloudNoise[i] * 37);
      d[p] = shade;
      d[p + 1] = shade;
      d[p + 2] = Math.min(255, shade + 4);
      d[p + 3] = clamp(Math.round(d[p + 3] * wisp * edgeFade), 0, 255);
    }
  }
  ctx.putImageData(img, 0, 0);
  return configureTexture(canvas, true, false);
}

function generateSparkSprite() {
  const S = SPRITE_SIZE;
  const canvas = makeCanvas(S);
  const ctx = canvas.getContext('2d');
  const cx = S * 0.5;
  const cy = S * 0.5;

  // Warm ambient halo
  const halo = ctx.createRadialGradient(cx, cy, 2, cx, cy, S * 0.44);
  halo.addColorStop(0.0, 'rgba(255, 255, 255, 1.0)');
  halo.addColorStop(0.18, 'rgba(255, 238, 185, 0.85)');
  halo.addColorStop(0.45, 'rgba(255, 160, 68, 0.28)');
  halo.addColorStop(1.0, 'rgba(255, 96, 20, 0.0)');
  ctx.fillStyle = halo;
  ctx.fillRect(0, 0, S, S);

  // Crisp directional tapered spark needle streak (horizontal & subtle cross flare)
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(1.0, 0.16);
  const streakH = ctx.createRadialGradient(0, 0, 2, 0, 0, S * 0.48);
  streakH.addColorStop(0.0, 'rgba(255, 255, 255, 1.0)');
  streakH.addColorStop(0.35, 'rgba(255, 240, 200, 0.90)');
  streakH.addColorStop(0.75, 'rgba(255, 175, 80, 0.25)');
  streakH.addColorStop(1.0, 'rgba(255, 120, 30, 0.0)');
  ctx.fillStyle = streakH;
  ctx.fillRect(-S * 0.5, -S * 0.5, S, S);
  ctx.restore();

  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(0.14, 0.62);
  const streakV = ctx.createRadialGradient(0, 0, 2, 0, 0, S * 0.45);
  streakV.addColorStop(0.0, 'rgba(255, 255, 255, 0.95)');
  streakV.addColorStop(0.4, 'rgba(255, 224, 165, 0.45)');
  streakV.addColorStop(1.0, 'rgba(255, 140, 40, 0.0)');
  ctx.fillStyle = streakV;
  ctx.fillRect(-S * 0.5, -S * 0.5, S, S);
  ctx.restore();

  return configureTexture(canvas, true, false);
}

function generateGlowSprite() {
  const S = SPRITE_SIZE;
  const canvas = makeCanvas(S);
  const ctx = canvas.getContext('2d');
  const cx = S * 0.5;
  const cy = S * 0.5;

  const img = ctx.createImageData(S, S);
  const d = img.data;
  const maxR = S * 0.49;

  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const dist = Math.hypot(x - cx, y - cy) / maxR;
      const p = (y * S + x) * 4;
      if (dist >= 1.0) {
        d[p] = 255;
        d[p + 1] = 255;
        d[p + 2] = 255;
        d[p + 3] = 0;
        continue;
      }
      // Dual-exponential Gaussian bloom profile (bright core + lush wide halo)
      const core = Math.exp(-dist * dist * 14.0);
      const halo = Math.exp(-dist * dist * 3.8) * 0.62;
      const edge = 1.0 - smoothstep01(clamp((dist - 0.72) / 0.28, 0.0, 1.0));
      const a = clamp((core + halo) * edge, 0.0, 1.0);
      d[p] = 255;
      d[p + 1] = 255;
      d[p + 2] = 255;
      d[p + 3] = Math.round(a * 255);
    }
  }
  ctx.putImageData(img, 0, 0);
  return configureTexture(canvas, true, false);
}

function generateSlashSprite() {
  const S = SPRITE_SIZE;
  const canvas = makeCanvas(S);
  const ctx = canvas.getContext('2d');
  const cx = S * 0.5;
  const cy = S * 0.54;

  // Sweeping razor-sharp anime crescent arc with streaked plasma wake
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';

  // Outer trailing aura arcs
  const rings = [
    { r: S * 0.37, lw: 26, col: 'rgba(130, 210, 255, 0.28)' },
    { r: S * 0.39, lw: 14, col: 'rgba(195, 238, 255, 0.58)' },
    { r: S * 0.405, lw: 6, col: 'rgba(255, 255, 255, 0.96)' },
  ];

  for (let i = 0; i < rings.length; i++) {
    const rg = rings[i];
    const startAng = Math.PI * 1.12;
    const endAng = Math.PI * 1.88;
    const steps = 48;
    for (let s = 0; s < steps; s++) {
      const t0 = s / steps;
      const t1 = (s + 1) / steps;
      const a0 = lerp(startAng, endAng, t0);
      const a1 = lerp(startAng, endAng, t1);
      // Taper sharply at both crescent tips
      const taper = Math.sin(t0 * Math.PI);
      const width = Math.max(0.5, rg.lw * Math.pow(taper, 0.75));

      ctx.strokeStyle = rg.col;
      ctx.lineWidth = width;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(cx, cy, rg.r, a0, a1);
      ctx.stroke();
    }
  }

  // Fine trailing motion filaments inside the arc
  for (let f = 0; f < 5; f++) {
    const fr = S * (0.31 + f * 0.02);
    const startAng = Math.PI * (1.16 + f * 0.02);
    const endAng = Math.PI * (1.84 - f * 0.015);
    ctx.strokeStyle = `rgba(210, 240, 255, ${0.14 + f * 0.06})`;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(cx, cy, fr, startAng, endAng);
    ctx.stroke();
  }

  ctx.restore();
  return configureTexture(canvas, true, false);
}

// ============================================================================
// Public Export: createTextureLibrary()
// ============================================================================

export function createTextureLibrary() {
  const noise = createNoiseBank(TEX_SIZE);

  return {
    cobble: generateCobble(noise),
    plasterTimber: generatePlasterTimber(noise),
    roofTile: generateRoofTile(noise),
    roofSlate: generateRoofSlate(noise),
    wallStone: generateWallStone(noise),
    titanSkin: generateTitanSkinVariant(noise, false),
    titanAbnormalSkin: generateTitanSkinVariant(noise, true),
    titanThrowerSkin: generateTitanThrowerSkin(noise),
    titanArmor: generateTitanArmor(noise),
    titanMuscle: generateTitanMuscle(noise),
    scoutCape: generateScoutCape(noise),
    bladeSteel: generateBladeSteel(noise),
    smokeSprite: generateSmokeSprite(),
    sparkSprite: generateSparkSprite(),
    glowSprite: generateGlowSprite(),
    slashSprite: generateSlashSprite(),
  };
}
