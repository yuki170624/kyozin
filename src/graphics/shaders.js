import * as THREE from 'three';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';

const DEFAULT_SUN_DIR = new THREE.Vector3(0.65, 0.24, -0.72).normalize();

// ============================================================================
// 1. Atmospheric Golden-Hour Sky Dome (createAtmosphericSky)
// ============================================================================

const SKY_VERTEX_SHADER = /* glsl */ `
  varying vec3 vWorldDir;

  void main() {
    vWorldDir = position;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const SKY_FRAGMENT_SHADER = /* glsl */ `
  uniform vec3 uSunDir;
  uniform float uTime;

  varying vec3 vWorldDir;

  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  float noise2D(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    float a = hash21(i);
    float b = hash21(i + vec2(1.0, 0.0));
    float c = hash21(i + vec2(0.0, 1.0));
    float d = hash21(i + vec2(1.0, 1.0));
    return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
  }

  float fbmClouds(vec2 p) {
    mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
    float val = 0.0;
    float amp = 0.50;
    for (int i = 0; i < 5; i++) {
      val += amp * noise2D(p);
      p = rot * p * 2.04 + vec2(13.7, 7.3);
      amp *= 0.50;
    }
    return val;
  }

  void main() {
    vec3 rd = normalize(vWorldDir);
    vec3 sun = normalize(uSunDir);

    float elev = clamp(rd.y, 0.0, 1.0);
    float sunCos = max(dot(rd, sun), 0.0);
    float sunRaw = dot(rd, sun);

    // ------------------------------------------------------------------------
    // Physically-inspired Rayleigh + Mie Golden-Hour Atmosphere
    // ------------------------------------------------------------------------
    vec3 zenithCol = vec3(0.078, 0.165, 0.290);   // Deep twilight teal-indigo (#142a4a)
    vec3 midSkyCol = vec3(0.210, 0.315, 0.445);   // Atmospheric slate-teal
    vec3 duskBand  = vec3(0.560, 0.375, 0.395);   // Dramatic AoT dusty rose-violet transition
    vec3 horizonCol = vec3(0.910, 0.608, 0.353);  // Warm amber-gold horizon glow (#e89b5a)

    // Elevation curves
    float lowBand = pow(max(1.0 - elev, 0.0001), 4.6);
    float midBand = smoothstep(0.02, 0.42, elev);
    float highBand = smoothstep(0.22, 0.92, elev);

    vec3 sky = mix(horizonCol, duskBand, smoothstep(0.0, 0.16, elev));
    sky = mix(sky, midSkyCol, midBand);
    sky = mix(sky, zenithCol, highBand);

    // Warm azimuthal sunset glow concentrated around the sun horizon
    float horizonFactor = pow(max(1.0 - abs(rd.y), 0.0001), 5.5);
    float sunAzimuth = pow(max(sunCos, 0.0001), 2.4);
    sky += vec3(0.42, 0.20, 0.07) * horizonFactor * (0.45 + 0.85 * sunAzimuth);
    sky += vec3(0.16, 0.08, 0.03) * lowBand * sunAzimuth;

    // Mie forward-scattering halo & fiery corona
    float mieBroad = pow(max(sunCos, 0.0001), 6.0);
    float mieTight = pow(max(sunCos, 0.0001), 46.0);
    float corona = pow(max(sunCos, 0.0001), 260.0);
    vec3 sunGlow = vec3(0.98, 0.56, 0.24) * mieBroad * 0.34
                 + vec3(1.15, 0.72, 0.32) * mieTight * 0.62
                 + vec3(1.60, 1.18, 0.74) * corona * 1.15;
    sky += sunGlow;

    // Radiant solar disc (HDR value > 1.0 for cinematic bloom)
    float sunDisc = smoothstep(0.99905, 0.99968, sunRaw);
    float sunRing = smoothstep(0.9972, 0.9992, sunRaw) * (1.0 - sunDisc);
    vec3 solarColor = vec3(2.8, 2.25, 1.55) * sunDisc + vec3(1.55, 0.92, 0.42) * sunRing * 0.8;

    // ------------------------------------------------------------------------
    // Dramatic Animated Backlit Multi-Octave fBm Clouds
    // ------------------------------------------------------------------------
    float cloudMask = smoothstep(0.015, 0.18, rd.y);
    float cloudOcclusion = 0.0;

    if (cloudMask > 0.001) {
      // Curved dome projection onto high stratocumulus layer
      float invY = 1.0 / (max(rd.y, 0.0) + 0.145);
      vec2 baseUV = rd.xz * invY * 0.34;
      vec2 wind = vec2(uTime * 0.0085, uTime * 0.0035);

      // Subtle domain warp for painterly billowing formations
      vec2 warp = vec2(
        fbmClouds(baseUV * 0.85 + wind * 0.6),
        fbmClouds(baseUV * 0.85 + vec2(4.2, -3.1) - wind * 0.4)
      );
      vec2 cloudUV = baseUV + (warp - 0.5) * 0.48 + wind;

      float densityRaw = fbmClouds(cloudUV * 1.35);
      float detail = fbmClouds(cloudUV * 3.10 - wind * 1.4);
      float density = smoothstep(0.45, 0.78, densityRaw * 0.78 + detail * 0.28);

      // Directional optical depth sample toward sun for backlit golden rims
      float sunHorizLen = length(sun.xz);
      vec2 sunStep = (sunHorizLen > 0.001 ? sun.xz / sunHorizLen : vec2(1.0, 0.0)) * 0.13;
      float densityTowardSun = fbmClouds((cloudUV + sunStep) * 1.35);
      float litEdge = clamp((densityRaw - densityTowardSun) * 2.4 + 0.38, 0.0, 1.0);

      // Silver-lining transmittance along thin cloud borders facing the sun
      float thinEdge = smoothstep(0.05, 0.48, density) * (1.0 - smoothstep(0.42, 0.92, density));
      float rimPower = pow(max(sunCos, 0.0001), 4.5);

      vec3 cloudShadow = vec3(0.18, 0.18, 0.28);    // Moody violet-slate underside
      vec3 cloudMid    = vec3(0.66, 0.38, 0.33);    // Warm dusty rose-amber body
      vec3 cloudRim    = vec3(1.48, 0.92, 0.46);    // Fiery golden-rimmed backlit edge

      vec3 cloudCol = mix(cloudShadow, cloudMid, smoothstep(0.15, 0.85, litEdge));
      cloudCol = mix(cloudCol, cloudRim, clamp(thinEdge * (0.35 + 1.15 * rimPower) + litEdge * rimPower * 0.75, 0.0, 1.0));
      // Extra fiery scatter directly near the sun
      cloudCol += vec3(1.15, 0.62, 0.22) * pow(max(sunCos, 0.0001), 14.0) * (1.0 - density * 0.55) * 0.65;

      // Blend distant clouds softly into golden horizon mist
      float mistFade = smoothstep(0.015, 0.26, rd.y);
      float finalCloudAlpha = density * cloudMask * mix(0.48, 0.90, mistFade);
      cloudCol = mix(horizonCol * 0.95, cloudCol, mix(0.35, 1.0, mistFade));

      sky = mix(sky, cloudCol, finalCloudAlpha);
      cloudOcclusion = finalCloudAlpha;
    }

    // Add solar disc attenuated softly by passing clouds
    sky += solarColor * (1.0 - cloudOcclusion * 0.82);

    // Subtle twilight zenith stars peeking through upper indigo sky
    if (rd.y > 0.38) {
      vec2 starCell = floor(rd.xz / (rd.y + 0.1) * 180.0);
      float rnd = hash21(starCell);
      if (rnd > 0.9965) {
        float twinkle = 0.65 + 0.35 * sin(uTime * 2.6 + rnd * 120.0);
        float starFade = smoothstep(0.38, 0.80, rd.y) * (1.0 - cloudOcclusion) * (1.0 - mieBroad);
        sky += vec3(0.75, 0.86, 1.0) * twinkle * starFade * 0.55;
      }
    }

    // Smooth sub-horizon twilight haze (prevents harsh ground seam)
    if (rd.y < 0.0) {
      float below = smoothstep(0.0, 0.22, -rd.y);
      vec3 groundMist = vec3(0.24, 0.19, 0.20);
      sky = mix(sky, groundMist, below);
    }

    gl_FragColor = vec4(sky, 1.0);
  }
`;

export function createAtmosphericSky(scene, sunDir) {
  const dir = sunDir ? sunDir.clone().normalize() : DEFAULT_SUN_DIR.clone();

  const uniforms = {
    uSunDir: { value: dir },
    uTime: { value: 0.0 },
  };

  const geo = new THREE.SphereGeometry(580, 48, 32);
  const mat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: SKY_VERTEX_SHADER,
    fragmentShader: SKY_FRAGMENT_SHADER,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = -1000;
  mesh.name = 'AtmosphericSkyDome';

  if (scene) {
    scene.add(mesh);
  }

  return {
    mesh,
    sunDir: dir,
    update(time) {
      uniforms.uTime.value = time;
    },
  };
}

// ============================================================================
// 2. Cinematic AAA Post-Processing ShaderPass (createCinematicShaderPass)
// ============================================================================

const CINEMATIC_VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;

  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const CINEMATIC_FRAGMENT_SHADER = /* glsl */ `
  uniform sampler2D tDiffuse;
  uniform float uSpeed;
  uniform float uDamage;
  uniform float uSlowMo;
  uniform float uImpact;
  uniform float uTime;
  uniform float uVignette;

  varying vec2 vUv;

  float hash12(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
  }

  void main() {
    vec2 centered = vUv - 0.5;
    float dist = length(centered);
    vec2 radialDir = dist > 0.0001 ? centered / dist : vec2(0.0);

    // Edge-weighted mask keeps center crystal sharp for high-speed aiming
    float edgeMask = smoothstep(0.16, 0.74, dist);
    float speedFactor = smoothstep(0.25, 1.0, clamp(uSpeed, 0.0, 1.0));
    float impactClamped = clamp(uImpact, 0.0, 1.0);

    // ------------------------------------------------------------------------
    // 1. Speed-Driven Subtle Radial Motion Blur & Edge Chromatic Aberration
    // ------------------------------------------------------------------------
    vec3 col = texture2D(tDiffuse, vUv).rgb;

    float blurAmt = speedFactor * edgeMask * 0.017 + impactClamped * edgeMask * 0.009;
    if (blurAmt > 0.0004) {
      vec3 acc = col * 0.34;
      acc += texture2D(tDiffuse, clamp(vUv - centered * blurAmt * 0.45, 0.001, 0.999)).rgb * 0.24;
      acc += texture2D(tDiffuse, clamp(vUv - centered * blurAmt * 0.95, 0.001, 0.999)).rgb * 0.18;
      acc += texture2D(tDiffuse, clamp(vUv - centered * blurAmt * 1.50, 0.001, 0.999)).rgb * 0.14;
      acc += texture2D(tDiffuse, clamp(vUv - centered * blurAmt * 2.10, 0.001, 0.999)).rgb * 0.10;
      col = acc;
    }

    float caAmt = (speedFactor * 0.0052 + impactClamped * 0.0065) * edgeMask;
    if (caAmt > 0.0002) {
      vec2 caOff = radialDir * caAmt;
      float rChan = texture2D(tDiffuse, clamp(vUv + caOff, 0.001, 0.999)).r;
      float bChan = texture2D(tDiffuse, clamp(vUv - caOff, 0.001, 0.999)).b;
      col.r = mix(col.r, rChan, 0.72);
      col.b = mix(col.b, bChan, 0.72);
    }

    // Subtle high-speed anime radial rush lines at outer screen rim
    if (uSpeed > 0.50) {
      float rushStrength = smoothstep(0.50, 1.0, uSpeed) * smoothstep(0.40, 0.78, dist);
      float ang = atan(centered.y, centered.x + 0.00001);
      float streakSeed = floor(ang * 44.0);
      float streak = smoothstep(0.76, 0.98, hash12(vec2(streakSeed, floor(uTime * 22.0))));
      col += vec3(0.95, 0.97, 1.0) * streak * rushStrength * 0.14;
    }

    // ------------------------------------------------------------------------
    // 2. Crisp AAA Anime-meets-PBR Split-Tone Color Grading
    // ------------------------------------------------------------------------
    float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));

    // Gentle S-curve micro-contrast (punchy without crushing shadows)
    vec3 contrasted = col * col * (3.0 - 2.0 * clamp(col, 0.0, 1.0));
    col = mix(col, contrasted, 0.16);

    // Warm golden highlights + cool deep-teal shadows split-tone
    vec3 shadowTint = vec3(0.94, 0.99, 1.05);
    vec3 highlightTint = vec3(1.045, 1.012, 0.955);
    float toneWeight = smoothstep(0.12, 0.78, luma);
    col *= mix(shadowTint, highlightTint, toneWeight);

    // Tasteful vibrance boost so emerald capes, terracotta roofs & slashes pop
    float maxC = max(col.r, max(col.g, col.b));
    float minC = min(col.r, min(col.g, col.b));
    float sat = maxC - minC;
    float vibAmt = (1.0 - clamp(sat, 0.0, 1.0)) * 0.10;
    col = mix(vec3(luma), col, 1.0 + vibAmt);

    // ------------------------------------------------------------------------
    // 3. Slow-Mo Hyper-Focus Tint & Subtle Desaturation (uSlowMo)
    // ------------------------------------------------------------------------
    float slowClamped = clamp(uSlowMo, 0.0, 1.0);
    if (slowClamped > 0.001) {
      float curLuma = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = mix(col, vec3(curLuma) * vec3(0.90, 0.98, 1.06), slowClamped * 0.34);
      float cyanRim = smoothstep(0.30, 0.80, dist) * slowClamped;
      col += vec3(0.10, 0.56, 0.82) * cyanRim * 0.32;
    }

    // ------------------------------------------------------------------------
    // 4. Dramatic Manga / Anime High-Contrast Ink-Flash (uImpact)
    // ------------------------------------------------------------------------
    if (impactClamped > 0.001) {
      float curLuma = dot(col, vec3(0.2126, 0.7152, 0.0722));
      // Stark graphic ink silhouette contrast (deep indigo-black shadows + blazing ivory-white highlights)
      float inkMask = smoothstep(0.24, 0.58, curLuma);
      vec3 inkFrame = mix(vec3(0.03, 0.04, 0.08), vec3(1.18, 1.12, 1.02), inkMask);
      col = mix(col, inkFrame, impactClamped * 0.62);
      // Radial white-gold kill-flash burst
      float ringDist = abs(dist - (1.0 - impactClamped) * 0.65);
      float flashRing = 1.0 - smoothstep(0.0, 0.65, ringDist);
      col += vec3(1.0, 0.94, 0.82) * (impactClamped * 0.22 + flashRing * impactClamped * 0.18);
    }

    // ------------------------------------------------------------------------
    // 5. Arterial Red Damage Pulse (uDamage)
    // ------------------------------------------------------------------------
    float dmgClamped = clamp(uDamage, 0.0, 1.0);
    if (dmgClamped > 0.001) {
      float pulse = 0.78 + 0.22 * sin(uTime * 15.0);
      float dmgEdge = smoothstep(0.24, 0.78, dist) * dmgClamped * pulse;
      col = mix(col, vec3(0.58, 0.03, 0.04), dmgEdge * 0.68);
      col.r += dmgEdge * 0.18;
    }

    // ------------------------------------------------------------------------
    // 6. Soft Cinematic Vignette & Fine Anti-Banding Film Grain
    // ------------------------------------------------------------------------
    float vig = 1.0 - smoothstep(0.36, 0.96, dist) * clamp(uVignette, 0.0, 1.0);
    col *= vig;

    float grain = (hash12(vUv * 950.0 + fract(uTime * 17.37)) - 0.5) * 0.022;
    col += grain;

    gl_FragColor = vec4(max(col, 0.0), 1.0);
  }
`;

export function createCinematicShaderPass() {
  const CinematicShader = {
    name: 'AeroSlayerCinematicShader',
    uniforms: {
      tDiffuse: { value: null },
      uSpeed: { value: 0.0 },
      uDamage: { value: 0.0 },
      uSlowMo: { value: 0.0 },
      uImpact: { value: 0.0 },
      uTime: { value: 0.0 },
      uVignette: { value: 0.35 },
    },
    vertexShader: CINEMATIC_VERTEX_SHADER,
    fragmentShader: CINEMATIC_FRAGMENT_SHADER,
  };

  return new ShaderPass(CinematicShader);
}

// ============================================================================
// 3. Organic Titan Nape Weakpoint Pulse Material (createNapePulseMaterial)
// ============================================================================

const NAPE_VERTEX_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uLock;
  uniform float uSweet;

  varying vec3 vNormalView;
  varying vec3 vViewDir;
  varying vec2 vUv;
  varying vec3 vLocalPos;

  void main() {
    vUv = uv;
    vLocalPos = position;

    // Subtle organic muscular heartbeat swell
    float freq = mix(4.2, 10.5, clamp(uLock * 0.5 + uSweet * 0.7, 0.0, 1.0));
    float beat = sin(uTime * freq) * 0.5 + 0.5;
    float swell = (0.012 + uSweet * 0.024) * beat;
    vec3 displaced = position + normal * swell;

    vec4 mvPos = modelViewMatrix * vec4(displaced, 1.0);
    vNormalView = normalize(normalMatrix * normal);
    vViewDir = normalize(-mvPos.xyz);

    gl_Position = projectionMatrix * mvPos;
  }
`;

const NAPE_FRAGMENT_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uLock;
  uniform float uSweet;

  varying vec3 vNormalView;
  varying vec3 vViewDir;
  varying vec2 vUv;
  varying vec3 vLocalPos;

  void main() {
    vec3 N = normalize(vNormalView);
    vec3 V = normalize(vViewDir);
    float ndotv = max(dot(N, V), 0.0);
    float fresnel = pow(max(1.0 - ndotv, 0.0001), 2.2);

    float lockC = clamp(uLock, 0.0, 1.0);
    float sweetC = clamp(uSweet, 0.0, 1.0);

    // Striated organic muscle fibers running along the nape
    float fiberA = sin(vLocalPos.x * 26.0 + sin(vLocalPos.y * 12.0 + uTime * 1.4) * 1.6) * 0.5 + 0.5;
    float fiberB = sin(vUv.x * 38.0 - vUv.y * 10.0) * 0.5 + 0.5;
    float fibers = mix(fiberA, fiberB, 0.4);

    // Organic dual-pulse heartbeat wave
    float freq = mix(4.0, 10.0, clamp(lockC * 0.5 + sweetC * 0.65, 0.0, 1.0));
    float phase = fract(uTime * freq * 0.16);
    float dBeat1 = (phase - 0.22) * 7.5;
    float dBeat2 = (phase - 0.42) * 9.5;
    float beat1 = exp(-dBeat1 * dBeat1);
    float beat2 = exp(-dBeat2 * dBeat2) * 0.65;
    float pulse = clamp(0.32 + (beat1 + beat2) * 0.95, 0.0, 1.35);

    // Anatomical crimson muscle base -> fiery amber locked -> incandescent gold-white sweet spot
    vec3 deepMuscle = vec3(0.34, 0.04, 0.05);
    vec3 activeCrimson = vec3(0.95, 0.18, 0.10);
    vec3 amberLock = vec3(1.35, 0.56, 0.14);
    vec3 sweetGold = vec3(2.10, 1.72, 0.85);

    vec3 coreCol = mix(deepMuscle, activeCrimson, 0.35 + fibers * 0.65);
    coreCol = mix(coreCol, amberLock, lockC * (0.45 + 0.55 * fibers));
    coreCol = mix(coreCol, sweetGold, sweetC * (0.55 + 0.45 * pulse));

    // Arterial vein hot streaks pulsing across the nape
    float veinWave = smoothstep(0.66, 0.96, sin(vLocalPos.y * 18.0 - uTime * 4.2 + fiberA * 3.0) * 0.5 + 0.5);
    vec3 veinGlow = mix(vec3(1.25, 0.32, 0.12), vec3(2.2, 1.65, 0.72), sweetC) * veinWave * (0.45 + 0.75 * pulse);

    // High-visibility aerial Fresnel rim so weakpoint reads instantly at 100 km/h
    vec3 rimTint = mix(vec3(1.35, 0.42, 0.18), vec3(1.85, 0.98, 0.34), lockC);
    rimTint = mix(rimTint, vec3(2.50, 2.20, 1.35), sweetC);
    vec3 rim = rimTint * fresnel * (0.85 + 0.75 * pulse + lockC * 0.55 + sweetC * 0.90);

    vec3 finalCol = coreCol * (0.72 + 0.42 * pulse) + veinGlow * 0.55 + rim;
    gl_FragColor = vec4(finalCol, 1.0);
  }
`;

export function createNapePulseMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0.0 },
      uLock: { value: 0.0 },
      uSweet: { value: 0.0 },
    },
    vertexShader: NAPE_VERTEX_SHADER,
    fragmentShader: NAPE_FRAGMENT_SHADER,
    side: THREE.FrontSide,
    depthWrite: true,
    transparent: false,
  });
}

// ============================================================================
// 4. City Canal Animated Water Material (createWaterMaterial)
// ============================================================================

const WATER_VERTEX_SHADER = /* glsl */ `
  uniform float uTime;

  varying vec3 vWorldPos;
  varying vec2 vUv;

  void main() {
    vUv = uv;
    vec4 worldPosition = modelMatrix * vec4(position, 1.0);

    // Subtle vertex undulation for living canal surface
    float swell = sin(worldPosition.x * 0.22 + uTime * 1.45) * 0.035
                + cos(worldPosition.z * 0.19 - uTime * 1.15) * 0.035;
    worldPosition.y += swell;

    vWorldPos = worldPosition.xyz;
    gl_Position = projectionMatrix * viewMatrix * worldPosition;
  }
`;

const WATER_FRAGMENT_SHADER = /* glsl */ `
  uniform float uTime;
  uniform vec3 uSunDir;

  varying vec3 vWorldPos;
  varying vec2 vUv;

  // Evaluates 5 directional crossed wave trains & analytical derivatives (dh/dx, dh/dz)
  vec3 computeWaveNormalAndHeight(vec2 pos, float t) {
    float dhdx = 0.0;
    float dhdz = 0.0;
    float h = 0.0;

    // Wave 1: Primary canal flow swell
    vec2 d1 = normalize(vec2(0.85, 0.52));
    float p1 = dot(pos, d1) * 0.42 + t * 1.55;
    float c1 = cos(p1) * 0.042;
    dhdx += d1.x * c1;
    dhdz += d1.y * c1;
    h += sin(p1) * 0.10;

    // Wave 2: Crossed breeze ripple
    vec2 d2 = normalize(vec2(-0.62, 0.78));
    float p2 = dot(pos, d2) * 0.78 + t * 2.15;
    float c2 = cos(p2) * 0.036;
    dhdx += d2.x * c2;
    dhdz += d2.y * c2;
    h += sin(p2) * 0.07;

    // Wave 3: Mid-frequency chop
    vec2 d3 = normalize(vec2(0.32, -0.95));
    float p3 = dot(pos, d3) * 1.45 + t * 2.90;
    float c3 = cos(p3) * 0.030;
    dhdx += d3.x * c3;
    dhdz += d3.y * c3;
    h += sin(p3) * 0.04;

    // Wave 4: Fine capillary sparkle ripples
    vec2 d4 = normalize(vec2(-0.92, -0.38));
    float p4 = dot(pos, d4) * 2.75 - t * 3.60;
    float c4 = cos(p4) * 0.024;
    dhdx += d4.x * c4;
    dhdz += d4.y * c4;

    // Wave 5: High-frequency sun-glitter facets
    vec2 d5 = normalize(vec2(0.54, 0.84));
    float p5 = dot(pos, d5) * 4.40 + t * 4.30;
    float c5 = cos(p5) * 0.018;
    dhdx += d5.x * c5;
    dhdz += d5.y * c5;

    return vec3(dhdx, dhdz, h);
  }

  vec3 sampleGoldenSkyReflection(vec3 R, vec3 sun) {
    float elev = clamp(R.y, 0.0, 1.0);
    vec3 zenith = vec3(0.078, 0.165, 0.290);
    vec3 mid = vec3(0.240, 0.340, 0.455);
    vec3 horizon = vec3(0.910, 0.608, 0.353);

    vec3 col = mix(horizon, mid, smoothstep(0.0, 0.32, elev));
    col = mix(col, zenith, smoothstep(0.25, 0.85, elev));

    float sunAlign = max(dot(R, sun), 0.0);
    col += vec3(1.05, 0.62, 0.28) * pow(max(sunAlign, 0.0001), 10.0) * 0.55;
    return col;
  }

  void main() {
    vec3 sun = normalize(uSunDir);
    vec3 V = normalize(cameraPosition - vWorldPos);

    vec3 waveData = computeWaveNormalAndHeight(vWorldPos.xz, uTime);
    vec3 N = normalize(vec3(-waveData.x * 2.4, 1.0, -waveData.y * 2.4));

    // Physical Schlick Fresnel
    float ndotv = max(dot(N, V), 0.0);
    float fresnel = 0.04 + 0.96 * pow(max(1.0 - ndotv, 0.0001), 4.6);

    // Canal shoreline proximity from UVs (supports both banks & ends)
    float edgeDist = min(min(vUv.x, 1.0 - vUv.x), min(vUv.y, 1.0 - vUv.y));
    float shallowMask = 1.0 - smoothstep(0.0, 0.16, edgeDist);

    // Deep emerald-teal absorption + sunlit shallow jade tint
    vec3 deepWater = vec3(0.022, 0.125, 0.148);
    vec3 shallowWater = vec3(0.075, 0.275, 0.260);
    vec3 waterBody = mix(deepWater, shallowWater, shallowMask);

    // Subtle subsurface turquoise scatter on wave crests facing sunlight
    float crestScatter = clamp(waveData.z * 2.5 + 0.35, 0.0, 1.0) * max(dot(N, sun), 0.0);
    waterBody += vec3(0.04, 0.16, 0.14) * crestScatter;

    // Golden-hour sky reflection
    vec3 R = reflect(-V, N);
    vec3 skyRefl = sampleGoldenSkyReflection(R, sun);

    vec3 col = mix(waterBody, skyRefl, clamp(fresnel * 0.92, 0.06, 0.94));

    // Blazing golden sun path + crisp sparkling water glints
    vec3 H = normalize(sun + V);
    float ndoth = max(dot(N, H), 0.0);
    float broadSpec = pow(max(ndoth, 0.0001), 48.0) * 0.65;
    float sparkle = pow(max(ndoth, 0.0001), 380.0) * 2.85;
    col += vec3(1.15, 0.78, 0.42) * broadSpec + vec3(1.80, 1.48, 0.98) * sparkle;

    // Animated frothy shoreline foam edge
    float foamWave = sin(vWorldPos.x * 1.4 + vWorldPos.z * 1.4 + uTime * 2.4) * 0.5 + 0.5;
    float foamNoise = sin(vWorldPos.x * 3.8 - uTime * 1.9) * cos(vWorldPos.z * 3.6 + uTime * 2.1) * 0.5 + 0.5;
    float foamLine = 1.0 - smoothstep(0.004, 0.062, edgeDist + (foamWave * 0.6 + foamNoise * 0.4 - 0.5) * 0.028);
    float secondaryRipple = (1.0 - smoothstep(0.0, 0.014, abs(edgeDist - 0.055 - foamWave * 0.015))) * 0.42;
    float foam = clamp(foamLine + secondaryRipple, 0.0, 1.0);
    vec3 foamCol = vec3(0.95, 0.87, 0.76);
    col = mix(col, foamCol, foam * 0.84);

    // Distance golden-twilight atmospheric blend
    float camDist = length(cameraPosition - vWorldPos);
    float haze = smoothstep(140.0, 440.0, camDist);
    vec3 hazeCol = vec3(0.58, 0.44, 0.38);
    col = mix(col, hazeCol, haze * 0.68);

    float alpha = clamp(0.88 + fresnel * 0.10 + foam * 0.12, 0.86, 0.98);
    gl_FragColor = vec4(col, alpha);
  }
`;

export function createWaterMaterial(texLib) {
  // texLib accepted for signature compatibility & future optional reflection/detail hooks
  void texLib;
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0.0 },
      uSunDir: { value: DEFAULT_SUN_DIR.clone() },
    },
    vertexShader: WATER_VERTEX_SHADER,
    fragmentShader: WATER_FRAGMENT_SHADER,
    transparent: true,
    depthWrite: true,
    side: THREE.FrontSide,
  });
}

// ============================================================================
// 5. Razor-Sharp Glowing Slash Ribbon Material (createSlashRibbonMaterial)
// ============================================================================

const SLASH_VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;

  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const SLASH_FRAGMENT_SHADER = /* glsl */ `
  uniform vec3 uColor;
  uniform float uOpacity;
  uniform float uTime;

  varying vec2 vUv;

  float hash21(vec2 p) {
    p = fract(p * vec2(234.34, 435.345));
    p += dot(p, p + 34.23);
    return fract(p.x * p.y);
  }

  float streakNoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    float a = hash21(i);
    float b = hash21(i + vec2(1.0, 0.0));
    float c = hash21(i + vec2(0.0, 1.0));
    float d = hash21(i + vec2(1.0, 1.0));
    return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
  }

  void main() {
    // vUv.x: along slash arc (0 = trailing tail, 1 = leading blade tip)
    // vUv.y: across ribbon width (0 = inner wake, 1 = outer cutting edge)

    // Taper smoothly into razor-sharp crescent tips at both ends of the arc
    float headTaper = 1.0 - smoothstep(0.86, 1.0, vUv.x);
    float tailTaper = pow(max(smoothstep(0.0, 0.65, vUv.x), 0.0001), 1.25);
    float arcEnvelope = headTaper * tailTaper;

    // Animated high-speed energy filaments flowing backward along the slash
    vec2 flowUv = vec2(vUv.x * 5.0 - uTime * 9.0, vUv.y * 14.0);
    float filaments = streakNoise(flowUv) * 0.65 + streakNoise(flowUv * 2.2 + vec2(3.1, 1.7)) * 0.35;

    // Razor-sharp white-hot cutting core near outer edge (vUv.y ~ 0.84)
    float outerCut = 1.0 - smoothstep(0.90, 1.0, vUv.y);
    float coreDist = (vUv.y - 0.84) * 11.5;
    float hotCore = exp(-coreDist * coreDist) * outerCut;

    // Sweeping colored plasma wake trailing behind the cutting edge
    float wakeBody = smoothstep(0.04, 0.78, vUv.y) * outerCut;
    float wakeStreaks = wakeBody * (0.45 + 0.75 * filaments);

    // Combine white-hot steel edge with vibrant colored plasma energy (HDR for bloom)
    vec3 hotWhite = vec3(2.35, 2.42, 2.55);
    vec3 plasmaCol = uColor * (1.45 + 0.55 * filaments);

    vec3 col = mix(plasmaCol, hotWhite, clamp(hotCore * 1.15, 0.0, 1.0));
    // Subtle hot highlight burst near the leading blade tip
    col += uColor * smoothstep(0.65, 0.95, vUv.x) * hotCore * 0.75;

    float alpha = clamp((hotCore * 1.10 + wakeStreaks * 0.68) * arcEnvelope * uOpacity, 0.0, 1.0);
    if (alpha < 0.004) discard;

    gl_FragColor = vec4(col * alpha, alpha);
  }
`;

export function createSlashRibbonMaterial(colorHex = 0x66e0ff) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(colorHex) },
      uOpacity: { value: 1.0 },
      uTime: { value: 0.0 },
    },
    vertexShader: SLASH_VERTEX_SHADER,
    fragmentShader: SLASH_FRAGMENT_SHADER,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
}
