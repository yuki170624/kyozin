import * as THREE from 'three';

// ============================================================================
// AERO // SLAYER — AAA GPU-Pooled Visual Effects System (Three.js r168)
// Zero-allocation runtime loops, custom shaders, volumetric steam, anime slash
// ribbons, Thunder Spear plasma/lightning detonations, and sunlit embers.
// ============================================================================

const SMOKE_POOL_SIZE = 440;
const SPARK_POOL_SIZE = 560;
const EMBER_COUNT = 140;
const SLASH_POOL_SIZE = 24;
const RING_POOL_SIZE = 20;
const SPHERE_POOL_SIZE = 10;
const BOLT_POOL_SIZE = 16;
const BOLT_SEGMENTS = 8;
const FLASH_LIGHT_POOL_SIZE = 3;

// Reusable scratch objects (zero per-frame GC)
const _v0 = new THREE.Vector3();
const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
const _fwd = new THREE.Vector3(0, 0, 1);
const _right = new THREE.Vector3(1, 0, 0);
const _q0 = new THREE.Quaternion();
const _q1 = new THREE.Quaternion();
const _m0 = new THREE.Matrix4();
const _c0 = new THREE.Color();
const _c1 = new THREE.Color();

function readVec3(src, out, fallbackX = 0, fallbackY = 0, fallbackZ = 0) {
  if (src && typeof src.x === 'number') {
    out.set(src.x, src.y || 0, src.z || 0);
  } else {
    out.set(fallbackX, fallbackY, fallbackZ);
  }
  return out;
}

// ----------------------------------------------------------------------------
// Procedural Fallback Sprite Textures (used only if texLib lacks sprites)
// ----------------------------------------------------------------------------
function createFallbackSmokeTexture() {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const cx = size * 0.5;
  const grad = ctx.createRadialGradient(cx, cx, size * 0.04, cx, cx, size * 0.48);
  grad.addColorStop(0.0, 'rgba(255,255,255,0.95)');
  grad.addColorStop(0.35, 'rgba(255,255,255,0.68)');
  grad.addColorStop(0.7, 'rgba(235,240,248,0.24)');
  grad.addColorStop(1.0, 'rgba(255,255,255,0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  // Add subtle billowing lobes
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const lx = cx + Math.cos(a) * size * 0.14;
    const ly = cx + Math.sin(a) * size * 0.14;
    const lg = ctx.createRadialGradient(lx, ly, 2, lx, ly, size * 0.28);
    lg.addColorStop(0, 'rgba(255,255,255,0.38)');
    lg.addColorStop(1, 'rgba(255,255,255,0.0)');
    ctx.fillStyle = lg;
    ctx.fillRect(0, 0, size, size);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

function createFallbackSparkTexture() {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const cx = size * 0.5;
  const grad = ctx.createRadialGradient(cx, cx, 0, cx, cx, cx);
  grad.addColorStop(0.0, 'rgba(255,255,255,1.0)');
  grad.addColorStop(0.22, 'rgba(255,250,235,0.92)');
  grad.addColorStop(0.55, 'rgba(255,210,140,0.35)');
  grad.addColorStop(1.0, 'rgba(255,160,60,0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  // Subtle cross-star flare
  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  ctx.fillRect(cx - 1.5, 4, 3, size - 8);
  ctx.fillRect(4, cx - 1.5, size - 8, 3);

  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

// ----------------------------------------------------------------------------
// Custom Sculpted 3D Tapered Anime Slash Crescent Ribbon Geometry
// Sweeps ~235 deg with razor tail, wide curving blade belly, pointed tip,
// and subtle 3D camber so slashes pop cleanly from every camera angle.
// ----------------------------------------------------------------------------
function createSlashCrescentGeometry(innerR = 1.15, outerR = 2.65, sweepRad = Math.PI * 1.32, segs = 36, camber = 0.24) {
  const vertCount = (segs + 1) * 2;
  const positions = new Float32Array(vertCount * 3);
  const uvs = new Float32Array(vertCount * 2);
  const indices = new Uint16Array(segs * 6);

  const startAngle = -sweepRad * 0.52;

  for (let i = 0; i <= segs; i++) {
    const t = i / segs; // 0 = trailing tail, 1 = leading razor tip
    const angle = startAngle + t * sweepRad;
    const ca = Math.cos(angle);
    const sa = Math.sin(angle);

    // Taper width: thin tail -> wide heroic crescent belly -> sharp leading tip
    const tailEase = Math.pow(Math.sin(Math.min(1, t) * Math.PI), 0.72);
    const tipBoost = Math.pow(t, 0.45);
    const widthFactor = tailEase * (0.35 + 0.85 * tipBoost);

    const midR = outerR - (outerR - innerR) * 0.15 * (1.0 - t);
    const halfW = (outerR - innerR) * 0.52 * widthFactor;
    const rOut = midR + halfW * 0.42;
    const rIn = Math.max(0.15, midR - halfW * 1.45);

    // Slight 3D arc camber along the blade sweep for rich 3D parallax
    const zOut = Math.sin(t * Math.PI) * camber;
    const zIn = -Math.sin(t * Math.PI) * camber * 0.35;

    const vi = i * 2;
    // Inner edge (v = 0)
    positions[vi * 3 + 0] = ca * rIn;
    positions[vi * 3 + 1] = sa * rIn;
    positions[vi * 3 + 2] = zIn;
    uvs[vi * 2 + 0] = t;
    uvs[vi * 2 + 1] = 0.0;

    // Outer razor edge (v = 1)
    positions[(vi + 1) * 3 + 0] = ca * rOut;
    positions[(vi + 1) * 3 + 1] = sa * rOut;
    positions[(vi + 1) * 3 + 2] = zOut;
    uvs[(vi + 1) * 2 + 0] = t;
    uvs[(vi + 1) * 2 + 1] = 1.0;

    if (i < segs) {
      const ii = i * 6;
      indices[ii + 0] = vi;
      indices[ii + 1] = vi + 1;
      indices[ii + 2] = vi + 2;
      indices[ii + 3] = vi + 1;
      indices[ii + 4] = vi + 3;
      indices[ii + 5] = vi + 2;
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(new THREE.BufferAttribute(indices, 1));
  geo.computeVertexNormals();
  return geo;
}

// Fallback Slash Ribbon ShaderMaterial (when shaders.createSlashRibbonMaterial isn't supplied)
function createFallbackSlashMaterial(colorHex) {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uColor: { value: new THREE.Color(colorHex) },
      uProgress: { value: 0.0 },
      uOpacity: { value: 1.0 },
      uTime: { value: 0.0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uProgress;
      uniform float uOpacity;
      uniform float uTime;
      varying vec2 vUv;

      void main() {
        // Animated wipe from tail (0) toward leading tip (1)
        float tailCut = smoothstep(uProgress * 1.15 - 0.18, uProgress * 1.15 + 0.12, vUv.x);
        float tipFade = smoothstep(1.0, 0.88, vUv.x);
        float edgeGlow = pow(vUv.y, 1.35);
        float hotCore = smoothstep(0.66, 0.98, vUv.y) * (0.55 + 0.45 * vUv.x);

        // Energy speed streaks along arc
        float streak = 0.78 + 0.22 * sin(vUv.y * 38.0 - uTime * 28.0 + vUv.x * 12.0);
        float alpha = tailCut * tipFade * edgeGlow * streak * uOpacity;
        if (alpha < 0.01) discard;

        vec3 col = mix(uColor * 1.45, vec3(1.0, 0.99, 0.96), hotCore);
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
}

// White-hot inner slash core shader (pairs with any external slash ribbon material)
function createSlashCoreMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uColor: { value: new THREE.Color(0xffffff) },
      uProgress: { value: 0.0 },
      uOpacity: { value: 1.0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uProgress;
      uniform float uOpacity;
      varying vec2 vUv;

      void main() {
        float wipe = smoothstep(uProgress * 1.2 - 0.1, uProgress * 1.2 + 0.12, vUv.x);
        float razor = smoothstep(0.55, 0.95, vUv.y) * smoothstep(1.0, 0.92, vUv.x);
        float alpha = wipe * razor * uOpacity;
        if (alpha < 0.01) discard;
        vec3 col = mix(uColor, vec3(1.0, 1.0, 1.0), 0.78);
        gl_FragColor = vec4(col * 1.6, alpha);
      }
    `,
  });
}

// Shockwave Ring ShaderMaterial
function createShockwaveRingMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uColor: { value: new THREE.Color(0x88eeff) },
      uOpacity: { value: 1.0 },
      uProgress: { value: 0.0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uOpacity;
      uniform float uProgress;
      varying vec2 vUv;

      void main() {
        // Ring radial falloff: crisp glowing outer rim + hot inner core
        float radial = smoothstep(0.0, 0.35, vUv.y) * smoothstep(1.0, 0.65, vUv.y);
        float rim = smoothstep(0.45, 0.85, vUv.y);
        vec3 col = mix(uColor * 1.35, vec3(1.0, 0.98, 0.95), rim * (1.0 - uProgress * 0.5));
        float alpha = radial * uOpacity;
        if (alpha < 0.01) discard;
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
}

// Plasma / Flash Core Sphere ShaderMaterial (Fresnel fiery plasma or cyan concussion)
function createPlasmaSphereMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uInnerColor: { value: new THREE.Color(0xfff6d0) },
      uOuterColor: { value: new THREE.Color(0xff5511) },
      uOpacity: { value: 1.0 },
      uTime: { value: 0.0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vNormal;
      varying vec3 vViewDir;
      varying vec3 vPos;
      void main() {
        vPos = position;
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vNormal = normalize(normalMatrix * normal);
        vViewDir = normalize(-mvPos.xyz);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uInnerColor;
      uniform vec3 uOuterColor;
      uniform float uOpacity;
      uniform float uTime;
      varying vec3 vNormal;
      varying vec3 vViewDir;
      varying vec3 vPos;

      void main() {
        float ndv = clamp(abs(dot(normalize(vNormal), normalize(vViewDir))), 0.0, 1.0);
        float fresnel = pow(1.0 - ndv, 1.8);
        float turbulence = 0.86 + 0.14 * sin(vPos.x * 9.0 + uTime * 22.0) * cos(vPos.y * 9.0 - uTime * 18.0);
        vec3 col = mix(uInnerColor * 1.5, uOuterColor * 1.35, fresnel) * turbulence;
        float alpha = (0.45 + 0.55 * (1.0 - fresnel * 0.45)) * uOpacity;
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
}

// ----------------------------------------------------------------------------
// GPU Billboard Particle Pool Helper (1 Draw Call for hundreds of particles)
// ----------------------------------------------------------------------------
function createParticlePool(scene, maxCount, texture, isAdditive) {
  const positions = new Float32Array(maxCount * 3);
  const colors = new Float32Array(maxCount * 3);
  const sizes = new Float32Array(maxCount);
  const alphas = new Float32Array(maxCount);
  const rots = new Float32Array(maxCount);

  // Move unused slots out of sight with alpha = 0
  for (let i = 0; i < maxCount; i++) {
    positions[i * 3 + 1] = -9999;
    alphas[i] = 0;
    sizes[i] = 0;
  }

  const geo = new THREE.BufferGeometry();
  const posAttr = new THREE.BufferAttribute(positions, 3);
  const colAttr = new THREE.BufferAttribute(colors, 3);
  const sizeAttr = new THREE.BufferAttribute(sizes, 1);
  const alphaAttr = new THREE.BufferAttribute(alphas, 1);
  const rotAttr = new THREE.BufferAttribute(rots, 1);

  posAttr.setUsage(THREE.DynamicDrawUsage);
  colAttr.setUsage(THREE.DynamicDrawUsage);
  sizeAttr.setUsage(THREE.DynamicDrawUsage);
  alphaAttr.setUsage(THREE.DynamicDrawUsage);
  rotAttr.setUsage(THREE.DynamicDrawUsage);

  geo.setAttribute('position', posAttr);
  geo.setAttribute('aColor', colAttr);
  geo.setAttribute('aSize', sizeAttr);
  geo.setAttribute('aAlpha', alphaAttr);
  geo.setAttribute('aRot', rotAttr);

  const pixelRatio = typeof window !== 'undefined' ? Math.min(window.devicePixelRatio || 1, 2) : 1;

  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: isAdditive ? THREE.AdditiveBlending : THREE.NormalBlending,
    uniforms: {
      uMap: { value: texture },
      uScaleFactor: { value: pixelRatio * 340.0 },
      uAdditive: { value: isAdditive ? 1.0 : 0.0 },
    },
    vertexShader: /* glsl */ `
      attribute vec3 aColor;
      attribute float aSize;
      attribute float aAlpha;
      attribute float aRot;

      uniform float uScaleFactor;

      varying vec3 vColor;
      varying float vAlpha;
      varying float vRot;

      void main() {
        vColor = aColor;
        vAlpha = aAlpha;
        vRot = aRot;

        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        float dist = max(0.6, -mvPosition.z);
        gl_PointSize = clamp(aSize * (uScaleFactor / dist), 0.0, 260.0);
        if (aAlpha <= 0.002) {
          gl_PointSize = 0.0;
        }
        gl_Position = projectionMatrix * mvPosition;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMap;
      uniform float uAdditive;

      varying vec3 vColor;
      varying float vAlpha;
      varying float vRot;

      void main() {
        if (vAlpha <= 0.002) discard;
        vec2 uv = gl_PointCoord - vec2(0.5);
        float c = cos(vRot);
        float s = sin(vRot);
        vec2 rotUv = vec2(uv.x * c - uv.y * s, uv.x * s + uv.y * c) + vec2(0.5);

        vec4 tex = texture2D(uMap, rotUv);
        float a = tex.a * vAlpha;
        if (a <= 0.004) discard;

        vec3 col = tex.rgb * vColor;
        if (uAdditive > 0.5) {
          // White-hot glowing core for sparks/plasma
          float core = smoothstep(0.55, 0.98, tex.a);
          col = mix(col * 1.45, vec3(1.0, 0.99, 0.95) * 1.65, core * 0.65);
        } else {
          // Soft top-lit warm sunlight shading on volumetric smoke/steam
          float sunGrad = clamp(1.0 - gl_PointCoord.y, 0.0, 1.0);
          col *= mix(0.84, 1.12, sunGrad);
        }

        gl_FragColor = vec4(col, a);
      }
    `,
  });

  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  points.renderOrder = isAdditive ? 12 : 9;
  scene.add(points);

  // Structure-of-Arrays CPU simulation state (zero heap allocs)
  const active = new Uint8Array(maxCount);
  const age = new Float32Array(maxCount);
  const life = new Float32Array(maxCount);
  const vx = new Float32Array(maxCount);
  const vy = new Float32Array(maxCount);
  const vz = new Float32Array(maxCount);
  const drag = new Float32Array(maxCount);
  const grav = new Float32Array(maxCount);
  const sizeStart = new Float32Array(maxCount);
  const sizeEnd = new Float32Array(maxCount);
  const maxAlpha = new Float32Array(maxCount);
  const rotVel = new Float32Array(maxCount);
  const fadeInFrac = new Float32Array(maxCount);
  const bounce = new Uint8Array(maxCount);

  let cursor = 0;
  let activeCount = 0;

  function spawn(
    px, py, pz,
    ivx, ivy, ivz,
    r, g, b,
    s0, s1,
    alphaPeak,
    duration,
    airDrag,
    gravity,
    spin = 0,
    fadeIn = 0.12,
    floorBounce = 0
  ) {
    // Ring-buffer allocation: O(1), overwrites oldest if saturated
    let idx = cursor;
    cursor = (cursor + 1) % maxCount;

    if (!active[idx]) activeCount++;
    active[idx] = 1;
    age[idx] = 0;
    life[idx] = Math.max(0.05, duration);

    const p3 = idx * 3;
    positions[p3 + 0] = px;
    positions[p3 + 1] = py;
    positions[p3 + 2] = pz;

    colors[p3 + 0] = r;
    colors[p3 + 1] = g;
    colors[p3 + 2] = b;

    vx[idx] = ivx;
    vy[idx] = ivy;
    vz[idx] = ivz;
    drag[idx] = airDrag;
    grav[idx] = gravity;
    sizeStart[idx] = s0;
    sizeEnd[idx] = s1;
    maxAlpha[idx] = alphaPeak;
    rotVel[idx] = spin;
    fadeInFrac[idx] = fadeIn;
    bounce[idx] = floorBounce;

    sizes[idx] = s0;
    alphas[idx] = fadeIn > 0.001 ? 0.01 : alphaPeak;
    rots[idx] = Math.random() * Math.PI * 2;
  }

  function update(dt) {
    if (activeCount === 0 && !posAttr.needsUpdate) return;
    let dirty = false;

    for (let i = 0; i < maxCount; i++) {
      if (!active[i]) continue;
      dirty = true;

      const a = age[i] + dt;
      const l = life[i];
      if (a >= l) {
        active[i] = 0;
        activeCount--;
        alphas[i] = 0;
        sizes[i] = 0;
        positions[i * 3 + 1] = -9999;
        continue;
      }

      age[i] = a;
      const t = a / l;

      // Velocity integration with exponential-like drag & gravity/buoyancy
      const damp = Math.max(0, 1.0 - drag[i] * dt);
      vx[i] *= damp;
      vy[i] = vy[i] * damp + grav[i] * dt;
      vz[i] *= damp;

      const p3 = i * 3;
      positions[p3 + 0] += vx[i] * dt;
      positions[p3 + 1] += vy[i] * dt;
      positions[p3 + 2] += vz[i] * dt;

      // Optional floor bounce for hot sparks
      if (bounce[i] && positions[p3 + 1] < 0.08) {
        positions[p3 + 1] = 0.08;
        vy[i] = Math.abs(vy[i]) * 0.42;
        vx[i] *= 0.72;
        vz[i] *= 0.72;
      }

      // Smooth scale growth (ease-out)
      const easeOut = 1.0 - (1.0 - t) * (1.0 - t);
      sizes[i] = sizeStart[i] + (sizeEnd[i] - sizeStart[i]) * easeOut;

      // Alpha envelope: crisp fade-in + smooth quadratic fade-out
      const fi = fadeInFrac[i];
      let env;
      if (fi > 0.001 && t < fi) {
        env = t / fi;
      } else {
        const outT = (t - fi) / Math.max(0.001, 1.0 - fi);
        env = (1.0 - outT) * (1.0 - outT);
      }
      alphas[i] = maxAlpha[i] * env;
      rots[i] += rotVel[i] * dt;
    }

    if (dirty) {
      posAttr.needsUpdate = true;
      colAttr.needsUpdate = true;
      sizeAttr.needsUpdate = true;
      alphaAttr.needsUpdate = true;
      rotAttr.needsUpdate = true;
    }
  }

  return { spawn, update };
}

// ----------------------------------------------------------------------------
// Atmospheric Floating Golden Embers & Sunlit Dust Motes (220 GPU particles)
// Wraps infinitely around playerPos purely on the GPU (zero CPU loop overhead).
// ----------------------------------------------------------------------------
function createAtmosphericEmbers(scene, sparkTex) {
  const count = EMBER_COUNT;
  const boxX = 76.0;
  const boxY = 42.0;
  const boxZ = 76.0;

  const basePos = new Float32Array(count * 3);
  const seeds = new Float32Array(count * 3); // x: phase, y: size, z: hueMix

  for (let i = 0; i < count; i++) {
    basePos[i * 3 + 0] = (Math.random() - 0.5) * boxX;
    basePos[i * 3 + 1] = (Math.random() - 0.5) * boxY;
    basePos[i * 3 + 2] = (Math.random() - 0.5) * boxZ;

    seeds[i * 3 + 0] = Math.random() * 62.83;
    seeds[i * 3 + 1] = 0.24 + Math.random() * 0.56;
    seeds[i * 3 + 2] = Math.random(); // 0 = golden sunlit dust, 1 = glowing warm ember
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(basePos, 3));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 3));

  const pixelRatio = typeof window !== 'undefined' ? Math.min(window.devicePixelRatio || 1, 2) : 1;

  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uMap: { value: sparkTex },
      uTime: { value: 0.0 },
      uCenter: { value: new THREE.Vector3(0, 12, 0) },
      uBox: { value: new THREE.Vector3(boxX, boxY, boxZ) },
      uScaleFactor: { value: pixelRatio * 290.0 },
    },
    vertexShader: /* glsl */ `
      attribute vec3 aSeed;

      uniform float uTime;
      uniform vec3 uCenter;
      uniform vec3 uBox;
      uniform float uScaleFactor;

      varying float vAlpha;
      varying float vHue;

      void main() {
        float phase = aSeed.x;
        float baseSize = aSeed.y;
        vHue = aSeed.z;

        // Gentle upward thermal + crosswind breeze
        vec3 drift = vec3(
          uTime * (0.65 + 0.35 * sin(phase)) + sin(uTime * 0.65 + phase) * 1.9,
          uTime * (0.48 + 0.25 * cos(phase * 1.3)) + cos(uTime * 0.52 + phase * 0.7) * 1.1,
          uTime * (0.38 + 0.22 * cos(phase)) + sin(uTime * 0.58 + phase * 1.4) * 1.7
        );

        vec3 halfBox = uBox * 0.5;
        vec3 wrappedOffset = mod(position + drift - uCenter + halfBox, uBox) - halfBox;
        vec3 worldPos = uCenter + wrappedOffset;
        // Keep embers above ground plane
        worldPos.y = max(0.6, worldPos.y);

        // Smooth edge fade so particles never pop at box boundary
        vec3 edgeNorm = abs(wrappedOffset) / halfBox;
        float edgeDist = max(edgeNorm.x, max(edgeNorm.y, edgeNorm.z));
        float edgeFade = smoothstep(1.0, 0.72, edgeDist);

        // Soft sunlight glint twinkle
        float twinkle = 0.45 + 0.55 * sin(uTime * (1.8 + vHue * 2.2) + phase * 3.0);
        vAlpha = edgeFade * twinkle * mix(0.42, 0.82, vHue);

        vec4 mvPos = modelViewMatrix * vec4(worldPos, 1.0);
        float dist = max(1.0, -mvPos.z);
        gl_PointSize = clamp(baseSize * (uScaleFactor / dist), 1.5, 22.0);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMap;
      varying float vAlpha;
      varying float vHue;

      void main() {
        vec4 tex = texture2D(uMap, gl_PointCoord);
        float a = tex.a * vAlpha;
        if (a < 0.006) discard;
        // Blend between sunlit warm ivory dust & glowing golden-orange Attack on Titan embers
        vec3 dustCol = vec3(1.0, 0.93, 0.74);
        vec3 emberCol = vec3(1.0, 0.62, 0.20);
        vec3 col = mix(dustCol, emberCol, vHue) * 1.25;
        gl_FragColor = vec4(col, a);
      }
    `,
  });

  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  points.renderOrder = 8;
  scene.add(points);

  return {
    update(dt, playerPos) {
      mat.uniforms.uTime.value += dt;
      if (playerPos && typeof playerPos.x === 'number') {
        mat.uniforms.uCenter.value.set(playerPos.x, Math.max(10, playerPos.y + 4), playerPos.z);
      }
    },
  };
}

// ============================================================================
// Main Factory: createVFXSystem(scene, texLib, shaders)
// ============================================================================
export function createVFXSystem(scene, texLib, shaders) {
  const smokeTex = (texLib && texLib.smokeSprite) || createFallbackSmokeTexture();
  const sparkTex = (texLib && texLib.sparkSprite) || createFallbackSparkTexture();

  // 1. GPU Pooled Particle Systems
  const smokePool = createParticlePool(scene, SMOKE_POOL_SIZE, smokeTex, false);
  const sparkPool = createParticlePool(scene, SPARK_POOL_SIZE, sparkTex, true);
  const embers = createAtmosphericEmbers(scene, sparkTex);

  // 2. Pooled 3D Anime Slash Arc Ribbons
  const slashGeo = createSlashCrescentGeometry(1.15, 2.75, Math.PI * 1.34, 36, 0.24);
  const slashCoreGeo = createSlashCrescentGeometry(1.88, 2.78, Math.PI * 1.32, 32, 0.26);

  const slashPool = [];
  let slashCursor = 0;

  function makeSlashMaterial(colorHex) {
    if (shaders && typeof shaders.createSlashRibbonMaterial === 'function') {
      try {
        const externalMat = shaders.createSlashRibbonMaterial(colorHex);
        if (externalMat) {
          externalMat.side = THREE.DoubleSide;
          externalMat.transparent = true;
          externalMat.depthWrite = false;
          return externalMat;
        }
      } catch (_) {
        // Fallback smoothly if external shader factory throws
      }
    }
    return createFallbackSlashMaterial(colorHex);
  }

  function applyColorToMaterial(mat, colorHex) {
    _c0.set(colorHex);
    if (mat.uniforms) {
      if (mat.uniforms.uColor && mat.uniforms.uColor.value && mat.uniforms.uColor.value.isColor) {
        mat.uniforms.uColor.value.copy(_c0);
        return true;
      }
      if (mat.uniforms.color && mat.uniforms.color.value && mat.uniforms.color.value.isColor) {
        mat.uniforms.color.value.copy(_c0);
        return true;
      }
    }
    if (mat.color && mat.color.isColor) {
      mat.color.copy(_c0);
      return true;
    }
    return false;
  }

  function updateExternalMaterialUniforms(mat, progress, opacity, age) {
    if (mat.uniforms) {
      if (mat.uniforms.uProgress) mat.uniforms.uProgress.value = progress;
      if (mat.uniforms.uOpacity) mat.uniforms.uOpacity.value = opacity;
      if (mat.uniforms.uAlpha) mat.uniforms.uAlpha.value = opacity;
      if (mat.uniforms.opacity) mat.uniforms.opacity.value = opacity;
      if (mat.uniforms.uTime) mat.uniforms.uTime.value = age;
    }
    if ('opacity' in mat) mat.opacity = opacity;
  }

  for (let i = 0; i < SLASH_POOL_SIZE; i++) {
    const group = new THREE.Group();
    group.visible = false;

    const ribbonMat = makeSlashMaterial(0x38e8ff);
    const ribbonMesh = new THREE.Mesh(slashGeo, ribbonMat);
    ribbonMesh.frustumCulled = false;
    ribbonMesh.renderOrder = 14;

    const coreMat = createSlashCoreMaterial();
    const coreMesh = new THREE.Mesh(slashCoreGeo, coreMat);
    coreMesh.frustumCulled = false;
    coreMesh.renderOrder = 15;

    group.add(ribbonMesh);
    group.add(coreMesh);
    scene.add(group);

    slashPool.push({
      active: false,
      delay: 0,
      age: 0,
      life: 0.24,
      baseScale: 1.0,
      spinSpeed: 8.0,
      spinDir: 1,
      group,
      ribbonMesh,
      ribbonMat,
      coreMesh,
      coreMat,
      colorCache: 0x38e8ff,
    });
  }

  function activateSlashSlot(pos, dir, colorHex, scale, rollAngle, spinDir, duration, delay) {
    const slot = slashPool[slashCursor];
    slashCursor = (slashCursor + 1) % SLASH_POOL_SIZE;

    slot.active = true;
    slot.delay = delay;
    slot.age = 0;
    slot.life = duration;
    slot.baseScale = scale;
    slot.spinDir = spinDir;
    slot.spinSpeed = (5.5 + Math.random() * 2.5) * spinDir;

    // Update color without recreating material if uniform/color is mutable
    if (slot.colorCache !== colorHex) {
      const updated = applyColorToMaterial(slot.ribbonMat, colorHex);
      if (!updated) {
        const nextMat = makeSlashMaterial(colorHex);
        slot.ribbonMesh.material = nextMat;
        if (slot.ribbonMat && slot.ribbonMat.dispose) slot.ribbonMat.dispose();
        slot.ribbonMat = nextMat;
      }
      slot.colorCache = colorHex;
    }
    slot.coreMat.uniforms.uColor.value.set(colorHex);

    // Orient slash plane cleanly along attack direction + dynamic diagonal roll
    slot.group.position.copy(pos);
    if (dir.lengthSq() > 0.0001) {
      _v1.copy(dir).normalize();
    } else {
      _v1.set(0, 0, -1);
    }
    _q0.setFromUnitVectors(_fwd, _v1);
    // Tilt plane slightly so crescent arcs across forward strike vector
    _q1.setFromAxisAngle(_right, Math.PI * 0.44);
    _q0.multiply(_q1);
    _q1.setFromAxisAngle(_fwd, rollAngle);
    _q0.multiply(_q1);
    slot.group.quaternion.copy(_q0);

    const startSpin = -0.75 * spinDir;
    slot.ribbonMesh.rotation.set(0, 0, startSpin);
    slot.coreMesh.rotation.set(0, 0, startSpin);
    slot.group.scale.setScalar(scale * 0.45);
    slot.group.visible = delay <= 0;

    updateExternalMaterialUniforms(slot.ribbonMat, 0, 1, 0);
    slot.coreMat.uniforms.uProgress.value = 0;
    slot.coreMat.uniforms.uOpacity.value = 1;
  }

  // 3. Pooled 3D Shockwave Rings
  const ringGeo = new THREE.RingGeometry(0.68, 1.0, 44, 1);
  // Map UVs so vUv.y runs 0 (inner) -> 1 (outer) cleanly for shockwave shader
  {
    const posAttr = ringGeo.attributes.position;
    const uvAttr = ringGeo.attributes.uv;
    for (let i = 0; i < posAttr.count; i++) {
      const x = posAttr.getX(i);
      const y = posAttr.getY(i);
      const r = Math.sqrt(x * x + y * y);
      const ang = (Math.atan2(y, x) + Math.PI) / (Math.PI * 2);
      uvAttr.setXY(i, ang, (r - 0.68) / (1.0 - 0.68));
    }
    uvAttr.needsUpdate = true;
  }

  const ringPool = [];
  let ringCursor = 0;
  for (let i = 0; i < RING_POOL_SIZE; i++) {
    const mat = createShockwaveRingMaterial();
    const mesh = new THREE.Mesh(ringGeo, mat);
    mesh.visible = false;
    mesh.frustumCulled = false;
    mesh.renderOrder = 13;
    scene.add(mesh);
    ringPool.push({
      active: false,
      age: 0,
      life: 0.35,
      rStart: 0.5,
      rEnd: 8.0,
      maxOpacity: 0.9,
      mesh,
      mat,
    });
  }

  function spawnRing(pos, colorHex, rStart, rEnd, duration, maxOpacity = 0.92, tiltX = -Math.PI * 0.5, tiltY = 0, tiltZ = 0) {
    const slot = ringPool[ringCursor];
    ringCursor = (ringCursor + 1) % RING_POOL_SIZE;
    slot.active = true;
    slot.age = 0;
    slot.life = duration;
    slot.rStart = rStart;
    slot.rEnd = rEnd;
    slot.maxOpacity = maxOpacity;

    slot.mat.uniforms.uColor.value.set(colorHex);
    slot.mat.uniforms.uOpacity.value = maxOpacity;
    slot.mat.uniforms.uProgress.value = 0;

    slot.mesh.position.copy(pos);
    slot.mesh.rotation.set(tiltX, tiltY, tiltZ);
    slot.mesh.scale.setScalar(rStart);
    slot.mesh.visible = true;
  }

  // 4. Pooled Plasma / Flash Core Spheres
  const sphereGeo = new THREE.SphereGeometry(1.0, 24, 18);
  const spherePool = [];
  let sphereCursor = 0;
  for (let i = 0; i < SPHERE_POOL_SIZE; i++) {
    const mat = createPlasmaSphereMaterial();
    const mesh = new THREE.Mesh(sphereGeo, mat);
    mesh.visible = false;
    mesh.frustumCulled = false;
    mesh.renderOrder = 14;
    scene.add(mesh);
    spherePool.push({
      active: false,
      age: 0,
      life: 0.4,
      rStart: 0.5,
      rEnd: 7.0,
      maxOpacity: 0.95,
      mesh,
      mat,
    });
  }

  function spawnPlasmaSphere(pos, innerHex, outerHex, rStart, rEnd, duration, maxOpacity = 0.95) {
    const slot = spherePool[sphereCursor];
    sphereCursor = (sphereCursor + 1) % SPHERE_POOL_SIZE;
    slot.active = true;
    slot.age = 0;
    slot.life = duration;
    slot.rStart = rStart;
    slot.rEnd = rEnd;
    slot.maxOpacity = maxOpacity;

    slot.mat.uniforms.uInnerColor.value.set(innerHex);
    slot.mat.uniforms.uOuterColor.value.set(outerHex);
    slot.mat.uniforms.uOpacity.value = maxOpacity;
    slot.mat.uniforms.uTime.value = 0;

    slot.mesh.position.copy(pos);
    slot.mesh.scale.setScalar(rStart);
    slot.mesh.visible = true;
  }

  // 5. Pooled Jagged Yellow-Cyan Thunder Spear Lightning Arcs
  const boltPool = [];
  let boltCursor = 0;
  for (let i = 0; i < BOLT_POOL_SIZE; i++) {
    const positions = new Float32Array((BOLT_SEGMENTS + 1) * 3);
    const geo = new THREE.BufferGeometry();
    const attr = new THREE.BufferAttribute(positions, 3);
    attr.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', attr);

    const mat = new THREE.LineBasicMaterial({
      color: 0xffe866,
      transparent: true,
      opacity: 1.0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    const line = new THREE.Line(geo, mat);
    line.visible = false;
    line.frustumCulled = false;
    line.renderOrder = 15;
    scene.add(line);

    boltPool.push({
      active: false,
      age: 0,
      life: 0.3,
      jitterTimer: 0,
      origin: new THREE.Vector3(),
      dir: new THREE.Vector3(),
      length: 8.0,
      spread: 1.5,
      positions,
      attr,
      mat,
      line,
    });
  }

  function rebuildBoltVertices(slot, expandFrac) {
    const curLen = slot.length * (0.35 + 0.65 * expandFrac);
    const p = slot.positions;
    const ox = slot.origin.x;
    const oy = slot.origin.y;
    const oz = slot.origin.z;
    const dx = slot.dir.x;
    const dy = slot.dir.y;
    const dz = slot.dir.z;

    for (let s = 0; s <= BOLT_SEGMENTS; s++) {
      const f = s / BOLT_SEGMENTS;
      const jitter = (s === 0 || s === BOLT_SEGMENTS) ? 0 : Math.sin(f * Math.PI) * slot.spread;
      p[s * 3 + 0] = ox + dx * curLen * f + (Math.random() - 0.5) * 2.0 * jitter;
      p[s * 3 + 1] = oy + dy * curLen * f + (Math.random() - 0.5) * 2.0 * jitter;
      p[s * 3 + 2] = oz + dz * curLen * f + (Math.random() - 0.5) * 2.0 * jitter;
    }
    slot.attr.needsUpdate = true;
  }

  function spawnLightningBolt(origin, length, spread, colorHex, duration) {
    const slot = boltPool[boltCursor];
    boltCursor = (boltCursor + 1) % BOLT_POOL_SIZE;

    slot.active = true;
    slot.age = 0;
    slot.life = duration;
    slot.jitterTimer = 0;
    slot.origin.copy(origin);

    // Random unit direction biased slightly upward
    const theta = Math.random() * Math.PI * 2;
    const phi = Math.acos(2 * Math.random() - 1);
    slot.dir.set(
      Math.sin(phi) * Math.cos(theta),
      Math.cos(phi) * 0.75 + 0.25,
      Math.sin(phi) * Math.sin(theta)
    ).normalize();

    slot.length = length;
    slot.spread = spread;
    slot.mat.color.set(colorHex);
    slot.mat.opacity = 1.0;
    slot.line.visible = true;
    rebuildBoltVertices(slot, 0.2);
  }

  // 6. Pooled Dynamic PointLights (pre-added to scene at intensity 0 -> ZERO shader stalls!)
  const flashLightPool = [];
  let flashLightCursor = 0;
  for (let i = 0; i < FLASH_LIGHT_POOL_SIZE; i++) {
    const light = new THREE.PointLight(0xff8822, 0, 52, 1.6);
    light.position.set(0, -500, 0);
    scene.add(light);
    flashLightPool.push({
      active: false,
      age: 0,
      life: 0.45,
      peakIntensity: 0,
      light,
    });
  }

  function spawnFlashLight(pos, colorHex, intensity, distance, duration) {
    const slot = flashLightPool[flashLightCursor];
    flashLightCursor = (flashLightCursor + 1) % FLASH_LIGHT_POOL_SIZE;
    slot.active = true;
    slot.age = 0;
    slot.life = duration;
    slot.peakIntensity = intensity;
    slot.light.color.set(colorHex);
    slot.light.distance = distance;
    slot.light.intensity = intensity;
    slot.light.position.copy(pos);
  }

  // ==========================================================================
  // Public VFX Spawn API
  // ==========================================================================

  /**
   * Authentic Attack on Titan pressurized white compressed-gas jet puffs (ZERO giant cyan toothpaste smear!)
   */
  function spawnGasTrail(pos, vel) {
    readVec3(pos, _v0);
    readVec3(vel, _v1, 0, 0, 0);
    const spd = _v1.length();

    // Tight, crisp pure-white / pale-silver pressurized steam puffs directly from rear nozzle
    const count = 1;
    for (let i = 0; i < count; i++) {
      const spread = 0.85;
      const vx = -_v1.x * 0.08 + (Math.random() - 0.5) * spread;
      const vy = -_v1.y * 0.08 + (Math.random() - 0.5) * spread + 0.35;
      const vz = -_v1.z * 0.08 + (Math.random() - 0.5) * spread;

      const tint = Math.random();
      const r = 0.90 + tint * 0.10;
      const g = 0.93 + tint * 0.07;
      const b = 0.96 + tint * 0.04;

      smokePool.spawn(
        _v0.x + (Math.random() - 0.5) * 0.14,
        _v0.y + (Math.random() - 0.5) * 0.14,
        _v0.z + (Math.random() - 0.5) * 0.14,
        vx, vy, vz,
        r, g, b,
        0.28 + Math.random() * 0.16,
        1.05 + Math.random() * 0.45,
        0.26 + Math.random() * 0.10,
        0.22 + Math.random() * 0.12,
        4.2,
        0.8,
        (Math.random() - 0.5) * 2.8,
        0.06,
        0
      );
    }

    // Subtle tiny steel-white pressure glint at extreme velocity
    if (spd > 34 && Math.random() < 0.28) {
      sparkPool.spawn(
        _v0.x + (Math.random() - 0.5) * 0.18,
        _v0.y + (Math.random() - 0.5) * 0.18,
        _v0.z + (Math.random() - 0.5) * 0.18,
        -_v1.x * 0.18 + (Math.random() - 0.5) * 2.5,
        -_v1.y * 0.18 + (Math.random() - 0.5) * 2.5,
        -_v1.z * 0.18 + (Math.random() - 0.5) * 2.5,
        0.88, 0.94, 1.0,
        0.22, 0.03,
        0.65,
        0.14 + Math.random() * 0.08,
        4.0,
        -1.5,
        0,
        0.02,
        0
      );
    }
  }

  /**
   * 3D Anime / AAA Curved Slash Arc Ribbon(s) + Visceral Blood Mist & High-Heat Titan Steam
   * style: 'single' | 'cross' | 'dual' | 'spiral' | 'crit'
   */
  function spawnSlashArc(pos, dir, colorHex = 0xf4d382, scale = 1.0, style = 'single') {
    readVec3(pos, _v0);
    readVec3(dir, _v1, 0, 0, -1);
    if (_v1.lengthSq() < 0.0001) _v1.set(0, 0, -1);
    _v1.normalize();

    const s = Math.max(0.35, scale || 1.0);
    const isCross = style === 'cross' || style === 'dual' || style === 'crit';
    const isSpiral = style === 'spiral' || style === 'spin';

    if (isCross) {
      // Iconic X-Slash twin crossed razor crescent arcs
      activateSlashSlot(_v0, _v1, colorHex, s * 1.15, 0.72, 1, 0.24, 0.0);
      activateSlashSlot(_v0, _v1, 0xff5a36, s * 1.22, -0.72, -1, 0.26, 0.025);

      spawnRing(_v0, colorHex, 0.5 * s, 4.4 * s, 0.24, 0.78, Math.random() * Math.PI, Math.random() * Math.PI, 0);
      spawnFlashLight(_v0, colorHex, 12.0 * Math.min(s, 2.0), 24.0, 0.15);
      spawnHitSparks(_v0, 0xffaa33, 28);

      // Visceral deep crimson vapor mist rapidly evaporating into bright white Titan steam
      for (let i = 0; i < 6; i++) {
        smokePool.spawn(
          _v0.x + (Math.random() - 0.5) * 0.8,
          _v0.y + (Math.random() - 0.5) * 0.8,
          _v0.z + (Math.random() - 0.5) * 0.8,
          (Math.random() - 0.5) * 7.5,
          1.5 + Math.random() * 4.0,
          (Math.random() - 0.5) * 7.5,
          0.58, 0.08, 0.08,
          0.95, 2.8,
          0.52,
          0.45 + Math.random() * 0.25,
          2.2,
          -2.5,
          (Math.random() - 0.5) * 3.0,
          0.05,
          0
        );
      }
      spawnTitanSteam(_v0, Math.min(1.6, s * 0.45));
    } else if (isSpiral) {
      activateSlashSlot(_v0, _v1, 0xdfefff, s * 1.15, 0.2, 1, 0.24, 0.0);
      activateSlashSlot(_v0, _v1, colorHex, s * 1.05, 1.5, -1, 0.24, 0.03);
      spawnRing(_v0, 0xdfefff, 0.6 * s, 4.5 * s, 0.26, 0.65, -Math.PI * 0.5, 0, 0);
      spawnHitSparks(_v0, 0xffcc66, 20);
    } else {
      const roll = (Math.random() < 0.5 ? 1 : -1) * (0.35 + Math.random() * 0.55);
      const spinDir = roll >= 0 ? 1 : -1;
      activateSlashSlot(_v0, _v1, colorHex, s, roll, spinDir, 0.20, 0.0);
      spawnHitSparks(_v0, 0xffbb55, 12);
    }
  }

  /**
   * Hot Metallic Sparks (blade clangs, armor shatters, critical cleaves, blood vapor)
   */
  function spawnHitSparks(pos, colorHex = 0xffcc44, count = 16) {
    readVec3(pos, _v0);
    _c0.set(colorHex);
    const n = Math.min(64, Math.max(4, count | 0));

    for (let i = 0; i < n; i++) {
      // Spherical burst biased slightly upward
      const theta = Math.random() * Math.PI * 2;
      const u = Math.random() * 2 - 1;
      const rad = Math.sqrt(Math.max(0, 1 - u * u));
      const spd = 7.5 + Math.random() * 22.0;

      const vx = rad * Math.cos(theta) * spd;
      const vy = (u * 0.75 + 0.32) * spd;
      const vz = rad * Math.sin(theta) * spd;

      // Mix hot white-yellow core sparks with saturated colorHex sparks
      const hotMix = Math.random() < 0.32 ? 0.65 : 0.12;
      const r = _c0.r + (1.0 - _c0.r) * hotMix;
      const g = _c0.g + (0.96 - _c0.g) * hotMix;
      const b = _c0.b + (0.85 - _c0.b) * hotMix;

      sparkPool.spawn(
        _v0.x + (Math.random() - 0.5) * 0.35,
        _v0.y + (Math.random() - 0.5) * 0.35,
        _v0.z + (Math.random() - 0.5) * 0.35,
        vx, vy, vz,
        r, g, b,
        0.48 + Math.random() * 0.68,
        0.04,
        1.0,
        0.26 + Math.random() * 0.36,
        2.1,
        -22.0,
        (Math.random() - 0.5) * 8.0,
        0.02,
        1
      );
    }

    // Subtle blood/vapor impact mist cloud if crimson or high count
    if (n >= 14) {
      const puffs = Math.min(5, Math.floor(n / 6));
      for (let i = 0; i < puffs; i++) {
        smokePool.spawn(
          _v0.x + (Math.random() - 0.5) * 0.5,
          _v0.y + (Math.random() - 0.5) * 0.5,
          _v0.z + (Math.random() - 0.5) * 0.5,
          (Math.random() - 0.5) * 4.5,
          1.2 + Math.random() * 2.5,
          (Math.random() - 0.5) * 4.5,
          Math.min(1, _c0.r * 0.75 + 0.25),
          Math.min(1, _c0.g * 0.75 + 0.22),
          Math.min(1, _c0.b * 0.75 + 0.22),
          0.9, 2.8,
          0.42,
          0.42 + Math.random() * 0.22,
          2.2,
          2.6,
          (Math.random() - 0.5) * 2.5,
          0.08,
          0
        );
      }
    }
  }

  /**
   * Crisp burst of metallic piton sparks + tiny impact ring when wire embeds
   */
  function spawnAnchorSpark(pos) {
    readVec3(pos, _v0);

    // 14 sharp metallic yellow-white sparks
    for (let i = 0; i < 14; i++) {
      const theta = Math.random() * Math.PI * 2;
      const u = Math.random() * 2 - 1;
      const rad = Math.sqrt(Math.max(0, 1 - u * u));
      const spd = 6.0 + Math.random() * 14.5;
      const warm = Math.random();

      sparkPool.spawn(
        _v0.x, _v0.y, _v0.z,
        rad * Math.cos(theta) * spd,
        (u * 0.7 + 0.25) * spd,
        rad * Math.sin(theta) * spd,
        1.0,
        0.78 + warm * 0.2,
        0.32 + warm * 0.58,
        0.42 + Math.random() * 0.36,
        0.04,
        1.0,
        0.18 + Math.random() * 0.20,
        2.8,
        -24.0,
        0,
        0.01,
        1
      );
    }

    // Crisp double impact flash rings (gold piton spark + cyan kinetic shock!)
    spawnRing(_v0, 0xffe488, 0.16, 1.45, 0.16, 0.92, Math.random() * Math.PI, Math.random() * Math.PI, 0);
    spawnRing(_v0, 0x62e6ff, 0.12, 1.95, 0.13, 0.65, Math.random() * Math.PI, Math.random() * Math.PI, 0);

    // Subtle stone chip dust puffs
    for (let i = 0; i < 3; i++) {
      smokePool.spawn(
        _v0.x, _v0.y, _v0.z,
        (Math.random() - 0.5) * 3.0,
        0.8 + Math.random() * 1.8,
        (Math.random() - 0.5) * 3.0,
        0.86, 0.84, 0.78,
        0.45, 1.55,
        0.38,
        0.34 + Math.random() * 0.16,
        2.6,
        0.9,
        (Math.random() - 0.5) * 2.0,
        0.06,
        0
      );
    }
  }

  /**
   * Warm-white billowing Titan steam
   */
  function spawnTitanSteam(pos, scale = 1.0) {
    readVec3(pos, _v0);
    const s = Math.max(0.3, scale || 1.0);
    const count = Math.min(8, Math.max(2, Math.round(3 * s)));

    for (let i = 0; i < count; i++) {
      const jitter = 0.85 * s;
      const warm = Math.random();
      smokePool.spawn(
        _v0.x + (Math.random() - 0.5) * jitter,
        _v0.y + (Math.random() - 0.5) * jitter,
        _v0.z + (Math.random() - 0.5) * jitter,
        (Math.random() - 0.5) * 2.4 * s,
        (2.4 + Math.random() * 3.2) * Math.sqrt(s),
        (Math.random() - 0.5) * 2.4 * s,
        0.96 + warm * 0.04,
        0.93 + warm * 0.05,
        0.90 + warm * 0.06,
        (1.6 + Math.random() * 1.1) * s,
        (5.4 + Math.random() * 2.8) * s,
        0.44 + Math.random() * 0.16,
        1.15 + Math.random() * 0.75,
        0.85,
        3.4,
        (Math.random() - 0.5) * 1.35,
        0.16,
        0
      );
    }
  }

  /**
   * Dramatic Titan Death Steam Eruption + Crimson Evaporating Vapor
   */
  function spawnTitanDeathBurst(pos, scale = 1.0) {
    readVec3(pos, _v0);
    const s = Math.max(0.5, scale || 1.0);

    // 1. Billowing superheated white-warm steam column erupting skyward
    const steamCount = Math.min(48, Math.round(28 * Math.min(s, 1.8)));
    for (let i = 0; i < steamCount; i++) {
      const angle = Math.random() * Math.PI * 2;
      const rad = Math.random() * 3.2 * s;
      const burstSpd = (3.0 + Math.random() * 7.5) * Math.sqrt(s);

      smokePool.spawn(
        _v0.x + Math.cos(angle) * rad,
        _v0.y + (Math.random() - 0.35) * 4.5 * s,
        _v0.z + Math.sin(angle) * rad,
        Math.cos(angle) * burstSpd,
        (4.5 + Math.random() * 10.5) * Math.sqrt(s),
        Math.sin(angle) * burstSpd,
        0.98, 0.95, 0.92,
        (2.4 + Math.random() * 1.8) * s,
        (8.8 + Math.random() * 5.2) * s,
        0.58 + Math.random() * 0.18,
        1.45 + Math.random() * 1.15,
        1.05,
        5.2,
        (Math.random() - 0.5) * 1.9,
        0.12,
        0
      );
    }

    // 2. Crimson evaporating Titan blood-vapor core
    const crimsonCount = Math.min(26, Math.round(16 * Math.min(s, 1.7)));
    for (let i = 0; i < crimsonCount; i++) {
      const angle = Math.random() * Math.PI * 2;
      const spd = (3.5 + Math.random() * 8.0) * Math.sqrt(s);
      const bright = Math.random();

      smokePool.spawn(
        _v0.x + (Math.random() - 0.5) * 2.2 * s,
        _v0.y + (Math.random() - 0.4) * 2.4 * s,
        _v0.z + (Math.random() - 0.5) * 2.2 * s,
        Math.cos(angle) * spd,
        (3.5 + Math.random() * 7.5) * Math.sqrt(s),
        Math.sin(angle) * spd,
        0.82 + bright * 0.18,
        0.12 + bright * 0.14,
        0.16 + bright * 0.12,
        (1.8 + Math.random() * 1.3) * s,
        (6.4 + Math.random() * 3.0) * s,
        0.52,
        0.85 + Math.random() * 0.55,
        1.55,
        4.4,
        (Math.random() - 0.5) * 2.6,
        0.08,
        0
      );
    }

    // 3. Superheated crimson-amber rising embers
    for (let i = 0; i < 28; i++) {
      const angle = Math.random() * Math.PI * 2;
      const spd = (4.0 + Math.random() * 12.0) * Math.sqrt(s);
      sparkPool.spawn(
        _v0.x + (Math.random() - 0.5) * 2.5 * s,
        _v0.y + (Math.random() - 0.3) * 2.5 * s,
        _v0.z + (Math.random() - 0.5) * 2.5 * s,
        Math.cos(angle) * spd,
        6.0 + Math.random() * 14.0,
        Math.sin(angle) * spd,
        1.0, 0.34 + Math.random() * 0.36, 0.18,
        0.75 * Math.sqrt(s), 0.1,
        0.95,
        0.65 + Math.random() * 0.65,
        1.4,
        3.2, // glowing embers rise with steam updraft!
        0,
        0.04,
        0
      );
    }

    // 4. Steam pressure shockwave ring & brief warm glow
    spawnRing(_v0, 0xffd6c2, 1.0 * s, 9.5 * s, 0.48, 0.72, -Math.PI * 0.5, 0, 0);
    spawnFlashLight(_v0, 0xff5533, 18.0 * Math.min(s, 2.0), 34.0, 0.32);
  }

  /**
   * Thunder Spear Explosion:
   * Expanding fiery plasma core + shockwave rings + jagged yellow-cyan lightning arcs
   * + billowing black/orange smoke + spark shower + intense orange PointLight flash (0.45s)!
   */
  function spawnExplosion(pos, scale = 1.0) {
    readVec3(pos, _v0);
    const s = Math.max(0.45, scale || 1.0);

    // 1. Expanding fiery plasma core sphere (white-yellow center -> intense orange rim)
    spawnPlasmaSphere(_v0, 0xfff8d8, 0xff4e08, 0.75 * s, 6.4 * s, 0.36, 0.96);
    // Secondary hot inner flash sphere
    spawnPlasmaSphere(_v0, 0xffffff, 0xffcc33, 0.45 * s, 3.8 * s, 0.22, 1.0);

    // 2. Twin shockwave rings (horizontal + angled blast plane)
    spawnRing(_v0, 0xffaa33, 0.8 * s, 14.0 * s, 0.42, 0.95, -Math.PI * 0.5, 0, 0);
    spawnRing(_v0, 0xffe488, 0.6 * s, 11.2 * s, 0.34, 0.82, Math.PI * 0.28, Math.random() * Math.PI, 0.4);

    // 3. Jagged yellow-cyan Thunder Spear lightning arcs crackling outward
    const boltCount = 7;
    for (let i = 0; i < boltCount; i++) {
      const isCyan = i % 3 === 0;
      spawnLightningBolt(
        _v0,
        (6.8 + Math.random() * 5.2) * s,
        (1.1 + Math.random() * 0.8) * s,
        isCyan ? 0x66f4ff : 0xffe84a,
        0.24 + Math.random() * 0.16
      );
    }

    // 4. Billowing orange fireball clouds + thick black detonation smoke
    for (let i = 0; i < 18; i++) {
      const theta = Math.random() * Math.PI * 2;
      const u = Math.random() * 2 - 1;
      const rad = Math.sqrt(Math.max(0, 1 - u * u));
      const spd = (5.0 + Math.random() * 12.0) * Math.sqrt(s);

      // Fireball core smoke (bright orange-amber)
      smokePool.spawn(
        _v0.x + rad * Math.cos(theta) * 0.9 * s,
        _v0.y + u * 0.9 * s,
        _v0.z + rad * Math.sin(theta) * 0.9 * s,
        rad * Math.cos(theta) * spd,
        (u * 0.65 + 0.45) * spd,
        rad * Math.sin(theta) * spd,
        1.0, 0.46 + Math.random() * 0.28, 0.08,
        2.0 * s, 6.2 * s,
        0.72,
        0.48 + Math.random() * 0.28,
        2.4,
        4.2,
        (Math.random() - 0.5) * 3.0,
        0.05,
        0
      );
    }

    for (let i = 0; i < 24; i++) {
      const theta = Math.random() * Math.PI * 2;
      const u = Math.random() * 2 - 1;
      const rad = Math.sqrt(Math.max(0, 1 - u * u));
      const spd = (6.0 + Math.random() * 14.0) * Math.sqrt(s);
      const shade = 0.10 + Math.random() * 0.14;

      // Dark billowing charcoal/black smoke
      smokePool.spawn(
        _v0.x + rad * Math.cos(theta) * 1.4 * s,
        _v0.y + u * 1.2 * s,
        _v0.z + rad * Math.sin(theta) * 1.4 * s,
        rad * Math.cos(theta) * spd,
        (u * 0.6 + 0.55) * spd,
        rad * Math.sin(theta) * spd,
        shade + 0.05, shade + 0.02, shade,
        2.6 * s, 9.6 * s,
        0.68,
        1.10 + Math.random() * 0.85,
        1.8,
        3.6,
        (Math.random() - 0.5) * 2.2,
        0.10,
        0
      );
    }

    // 5. High-velocity spark shower with gravity & ground bounce
    for (let i = 0; i < 48; i++) {
      const theta = Math.random() * Math.PI * 2;
      const u = Math.random() * 2 - 1;
      const rad = Math.sqrt(Math.max(0, 1 - u * u));
      const spd = (12.0 + Math.random() * 28.0) * Math.sqrt(s);
      const isElectric = i % 6 === 0;

      sparkPool.spawn(
        _v0.x, _v0.y, _v0.z,
        rad * Math.cos(theta) * spd,
        (u * 0.72 + 0.42) * spd,
        rad * Math.sin(theta) * spd,
        isElectric ? 0.55 : 1.0,
        isElectric ? 0.95 : (0.55 + Math.random() * 0.42),
        isElectric ? 1.0 : (0.12 + Math.random() * 0.25),
        (0.65 + Math.random() * 0.75) * Math.sqrt(s),
        0.05,
        1.0,
        0.42 + Math.random() * 0.48,
        1.5,
        -26.0,
        0,
        0.01,
        1
      );
    }

    // 6. Intense temporary orange PointLight flash decaying cleanly over 0.45s
    spawnFlashLight(_v0, 0xff7a1a, 52.0 * Math.min(s, 2.2), 62.0 * Math.min(s, 1.8), 0.45);
  }

  /**
   * Radial dust cloud ring kicked up under Titan feet
   */
  function spawnStompDust(pos, scale = 1.0) {
    readVec3(pos, _v0);
    const s = Math.max(0.4, scale || 1.0);
    const groundY = Math.max(0.35, _v0.y);

    const ringCount = 24;
    for (let i = 0; i < ringCount; i++) {
      const ang = (i / ringCount) * Math.PI * 2 + (Math.random() - 0.5) * 0.24;
      const rad = (1.6 + Math.random() * 1.4) * s;
      const outSpd = (7.5 + Math.random() * 8.5) * Math.sqrt(s);
      const tone = 0.62 + Math.random() * 0.16;

      smokePool.spawn(
        _v0.x + Math.cos(ang) * rad,
        groundY + Math.random() * 0.6 * s,
        _v0.z + Math.sin(ang) * rad,
        Math.cos(ang) * outSpd,
        (1.6 + Math.random() * 2.8) * Math.sqrt(s),
        Math.sin(ang) * outSpd,
        tone, tone * 0.91, tone * 0.76,
        (1.8 + Math.random() * 1.1) * s,
        (6.4 + Math.random() * 2.8) * s,
        0.56,
        0.95 + Math.random() * 0.55,
        2.1,
        1.1,
        (Math.random() - 0.5) * 2.2,
        0.08,
        0
      );
    }

    // Debris sparks / kicked stone grit
    for (let i = 0; i < 14; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = (6.0 + Math.random() * 11.0) * Math.sqrt(s);
      sparkPool.spawn(
        _v0.x + Math.cos(ang) * 1.8 * s,
        groundY + 0.2,
        _v0.z + Math.sin(ang) * 1.8 * s,
        Math.cos(ang) * spd,
        4.5 + Math.random() * 7.5,
        Math.sin(ang) * spd,
        0.92, 0.80, 0.58,
        0.45 * Math.sqrt(s), 0.12,
        0.72,
        0.45 + Math.random() * 0.25,
        1.4,
        -24.0,
        0,
        0.02,
        1
      );
    }

    // Expanding ground-level dust shockwave ring
    _v2.set(_v0.x, groundY + 0.15, _v0.z);
    spawnRing(_v2, 0xe8d3ae, 1.4 * s, 11.5 * s, 0.42, 0.55, -Math.PI * 0.5, 0, 0);
  }

  /**
   * Flashbang Ring: expanding brilliant cyan-white light sphere & shockwaves
   */
  function spawnFlashRing(pos) {
    readVec3(pos, _v0);

    // Expanding brilliant cyan-white concussion sphere
    spawnPlasmaSphere(_v0, 0xffffff, 0x55eeff, 0.7, 9.5, 0.34, 0.98);

    // Twin intersecting brilliant shockwave rings
    spawnRing(_v0, 0xc8fbff, 0.8, 17.5, 0.38, 0.98, -Math.PI * 0.5, 0, 0);
    spawnRing(_v0, 0x66e8ff, 0.6, 14.0, 0.32, 0.85, Math.PI * 0.22, 0.6, 0.35);

    // Starburst of radiant cyan-white sparks
    for (let i = 0; i < 32; i++) {
      const theta = Math.random() * Math.PI * 2;
      const u = Math.random() * 2 - 1;
      const rad = Math.sqrt(Math.max(0, 1 - u * u));
      const spd = 14.0 + Math.random() * 24.0;
      sparkPool.spawn(
        _v0.x, _v0.y, _v0.z,
        rad * Math.cos(theta) * spd,
        u * spd,
        rad * Math.sin(theta) * spd,
        0.78, 0.97, 1.0,
        0.75 + Math.random() * 0.55,
        0.06,
        1.0,
        0.26 + Math.random() * 0.22,
        3.2,
        -4.0,
        0,
        0.01,
        0
      );
    }

    // Brilliant cyan-white PointLight flash
    spawnFlashLight(_v0, 0x99f6ff, 44.0, 60.0, 0.35);
  }

  // ==========================================================================
  // Per-Frame Update Loop (Zero Allocations, Bullet-Time Friendly)
  // ==========================================================================
  function update(dt, rawDt, playerPos) {
    const simDt = Math.min(Math.max(dt || 0, 0), 0.05);
    const realDt = Math.min(Math.max(rawDt !== undefined ? rawDt : simDt, 0), 0.05);

    // 1. Update GPU Particle Pools
    smokePool.update(simDt);
    sparkPool.update(simDt);
    embers.update(realDt, playerPos);

    // 2. Update 3D Slash Arc Ribbons
    for (let i = 0; i < SLASH_POOL_SIZE; i++) {
      const s = slashPool[i];
      if (!s.active) continue;

      if (s.delay > 0) {
        s.delay -= simDt;
        if (s.delay <= 0) {
          s.group.visible = true;
        }
        continue;
      }

      s.age += simDt;
      if (s.age >= s.life) {
        s.active = false;
        s.group.visible = false;
        continue;
      }

      const p = s.age / s.life;
      const easeOut = 1.0 - (1.0 - p) * (1.0 - p) * (1.0 - p);
      const fade = Math.pow(1.0 - p, 1.45);

      const radialScale = s.baseScale * (0.48 + 0.96 * easeOut);
      const zThin = s.baseScale * Math.max(0.05, 1.0 - p * 0.72);
      s.group.scale.set(radialScale, radialScale, zThin);

      s.ribbonMesh.rotation.z += s.spinSpeed * simDt;
      s.coreMesh.rotation.z = s.ribbonMesh.rotation.z;

      updateExternalMaterialUniforms(s.ribbonMat, p, fade, s.age);
      s.coreMat.uniforms.uProgress.value = p;
      s.coreMat.uniforms.uOpacity.value = Math.pow(1.0 - p, 1.15);
    }

    // 3. Update Shockwave Rings
    for (let i = 0; i < RING_POOL_SIZE; i++) {
      const r = ringPool[i];
      if (!r.active) continue;

      r.age += simDt;
      if (r.age >= r.life) {
        r.active = false;
        r.mesh.visible = false;
        continue;
      }

      const p = r.age / r.life;
      const ease = 1.0 - Math.pow(1.0 - p, 3.0);
      const curR = r.rStart + (r.rEnd - r.rStart) * ease;
      r.mesh.scale.setScalar(curR);
      r.mat.uniforms.uProgress.value = p;
      r.mat.uniforms.uOpacity.value = r.maxOpacity * (1.0 - p) * (1.0 - p);
    }

    // 4. Update Plasma / Flash Core Spheres
    for (let i = 0; i < SPHERE_POOL_SIZE; i++) {
      const sp = spherePool[i];
      if (!sp.active) continue;

      sp.age += simDt;
      if (sp.age >= sp.life) {
        sp.active = false;
        sp.mesh.visible = false;
        continue;
      }

      const p = sp.age / sp.life;
      const ease = 1.0 - Math.pow(1.0 - p, 2.5);
      const curR = sp.rStart + (sp.rEnd - sp.rStart) * ease;
      sp.mesh.scale.setScalar(curR);
      sp.mat.uniforms.uTime.value = sp.age;
      sp.mat.uniforms.uOpacity.value = sp.maxOpacity * Math.pow(1.0 - p, 1.5);
    }

    // 5. Update Jagged Thunder Spear Lightning Arcs
    for (let i = 0; i < BOLT_POOL_SIZE; i++) {
      const b = boltPool[i];
      if (!b.active) continue;

      b.age += simDt;
      if (b.age >= b.life) {
        b.active = false;
        b.line.visible = false;
        continue;
      }

      const p = b.age / b.life;
      b.jitterTimer += simDt;
      if (b.jitterTimer >= 0.042) {
        b.jitterTimer = 0;
        rebuildBoltVertices(b, Math.min(1.0, p * 2.2));
      }
      // Electric strobe flicker fade
      const flicker = 0.65 + 0.35 * Math.sin(b.age * 95.0);
      b.mat.opacity = (1.0 - p) * flicker;
    }

    // 6. Update Pooled Temporary PointLights
    for (let i = 0; i < FLASH_LIGHT_POOL_SIZE; i++) {
      const fl = flashLightPool[i];
      if (!fl.active) continue;

      fl.age += realDt;
      if (fl.age >= fl.life) {
        fl.active = false;
        fl.light.intensity = 0;
        fl.light.position.set(0, -500, 0);
        continue;
      }

      const p = fl.age / fl.life;
      // Sharp exponential flash decay
      fl.light.intensity = fl.peakIntensity * Math.pow(1.0 - p, 2.1);
    }
  }

  return {
    spawnGasTrail,
    spawnSlashArc,
    spawnAnchorSpark,
    spawnTitanSteam,
    spawnTitanDeathBurst,
    spawnExplosion,
    spawnStompDust,
    spawnHitSparks,
    spawnFlashRing,
    update,
  };
}
