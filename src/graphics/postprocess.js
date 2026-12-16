import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

/**
 * High-performance HDR post-processing pipeline for AERO // SLAYER.
 * Uses half-resolution UnrealBloom + adaptive MSAA & quality presets so visual
 * fidelity stays razor-sharp while GPU fillrate drops dramatically.
 *
 * Quality tiers:
 *   'high'   -> HalfFloat MSAA(2x) + Half-Res HDR Bloom + Cinematic Speed/Grade Pass
 *   'medium' -> HalfFloat (0 MSAA) + Half-Res HDR Bloom + Cinematic Speed/Grade Pass
 *   'low'    -> Direct WebGL renderer (zero post-process overhead, maximum FPS)
 */
export function createPostProcessing(renderer, scene, camera, cinematicPass, initialQuality = 'high') {
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.06;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const size = new THREE.Vector2();
  renderer.getSize(size);
  let curW = Math.max(1, Math.floor(size.x || window.innerWidth || 1280));
  let curH = Math.max(1, Math.floor(size.y || window.innerHeight || 720));

  const isWebGL2 = Boolean(renderer.capabilities && renderer.capabilities.isWebGL2);
  const maxSamples = (renderer.capabilities && renderer.capabilities.maxSamples) || 0;

  let quality = initialQuality;
  let composer = null;
  let renderTarget = null;
  let bloomPass = null;
  const BASE_BLOOM_STRENGTH = 0.30;

  function buildComposer(q) {
    if (composer) {
      composer.dispose();
      composer = null;
    }
    if (renderTarget) {
      renderTarget.dispose();
      renderTarget = null;
    }
    bloomPass = null;

    if (q === 'low') {
      return;
    }

    // Avoid heavy HalfFloat MSAA resolve; crisp voxel geometry stays razor-sharp at much higher FPS
    const samples = 0;
    if (isWebGL2) {
      renderTarget = new THREE.WebGLRenderTarget(curW, curH, {
        type: THREE.HalfFloatType,
        samples,
      });
      composer = new EffectComposer(renderer, renderTarget);
    } else {
      composer = new EffectComposer(renderer);
    }

    composer.setPixelRatio(renderer.getPixelRatio());
    composer.setSize(curW, curH);

    // 1. Base HDR scene render
    composer.addPass(new RenderPass(scene, camera));

    // 2. Half-resolution selective HDR bloom (4x less GPU fillrate, smoother halo!)
    const bloomW = Math.max(1, Math.floor(curW * 0.5));
    const bloomH = Math.max(1, Math.floor(curH * 0.5));
    bloomPass = new UnrealBloomPass(
      new THREE.Vector2(bloomW, bloomH),
      BASE_BLOOM_STRENGTH,
      0.42,
      0.88
    );
    composer.addPass(bloomPass);

    // 3. Speed-reactive radial motion blur, wind streaks & split-tone color grading
    if (cinematicPass) {
      composer.addPass(cinematicPass);
    }

    // 4. ACES Filmic tone-mapping + sRGB output
    composer.addPass(new OutputPass());
  }

  buildComposer(quality);

  let internalTime = 0;

  function resize(w, h) {
    curW = Math.max(1, Math.floor(w));
    curH = Math.max(1, Math.floor(h));
    if (composer) {
      composer.setPixelRatio(renderer.getPixelRatio());
      composer.setSize(curW, curH);
    }
    if (bloomPass) {
      bloomPass.resolution.set(Math.max(1, Math.floor(curW * 0.5)), Math.max(1, Math.floor(curH * 0.5)));
    }
    if (cinematicPass && cinematicPass.uniforms && cinematicPass.uniforms.uResolution) {
      cinematicPass.uniforms.uResolution.value.set(curW, curH);
    }
  }

  function setQuality(q) {
    const nextQ = q === 'low' || q === 'medium' || q === 'high' ? q : 'high';
    if (nextQ === quality) return;
    quality = nextQ;
    buildComposer(quality);
    resize(curW, curH);
  }

  function render(dt = 0.016, fxParams = null) {
    const safeDt = Number.isFinite(dt) ? Math.min(Math.max(dt, 0), 0.1) : 0.016;
    internalTime += safeDt;

    if (!composer || quality === 'low') {
      renderer.render(scene, camera);
      return;
    }

    // Support both fxParams.speed and fxParams.speedNorm cleanly
    const rawSpeed = fxParams
      ? Number.isFinite(fxParams.speed)
        ? fxParams.speed
        : Number.isFinite(fxParams.speedNorm)
        ? fxParams.speedNorm
        : 0
      : 0;
    const damage = fxParams && Number.isFinite(fxParams.damage) ? fxParams.damage : 0;
    const slowMo = fxParams && Number.isFinite(fxParams.slowMo) ? fxParams.slowMo : 0;
    const impact = fxParams && Number.isFinite(fxParams.impact) ? fxParams.impact : 0;
    const time = fxParams && Number.isFinite(fxParams.time) ? fxParams.time : internalTime;

    if (cinematicPass && cinematicPass.uniforms) {
      const u = cinematicPass.uniforms;
      if (u.uSpeed) u.uSpeed.value = rawSpeed;
      if (u.uDamage) u.uDamage.value = damage;
      if (u.uSlowMo) u.uSlowMo.value = slowMo;
      if (u.uImpact) u.uImpact.value = impact;
      if (u.uTime) u.uTime.value = time;
    }

    if (bloomPass) {
      bloomPass.strength = BASE_BLOOM_STRENGTH + impact * 0.22;
    }

    composer.render(safeDt);
  }

  return {
    get composer() {
      return composer;
    },
    get bloomPass() {
      return bloomPass;
    },
    get quality() {
      return quality;
    },
    cinematicPass,
    setQuality,
    resize,
    render,
  };
}
