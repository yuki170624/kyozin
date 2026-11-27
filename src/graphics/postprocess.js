import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

/**
 * Creates the AAA HDR post-processing pipeline for AERO // SLAYER.
 * Pipeline order: RenderPass -> UnrealBloomPass -> cinematicPass -> OutputPass
 *
 * @param {THREE.WebGLRenderer} renderer
 * @param {THREE.Scene} scene
 * @param {THREE.Camera} camera
 * @param {import('three/addons/postprocessing/ShaderPass.js').ShaderPass} [cinematicPass]
 */
export function createPostProcessing(renderer, scene, camera, cinematicPass) {
  // Filmic HDR tone mapping & sRGB output
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.02;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const size = new THREE.Vector2();
  renderer.getSize(size);
  const initW = Math.max(1, Math.floor(size.x || window.innerWidth || 1280));
  const initH = Math.max(1, Math.floor(size.y || window.innerHeight || 720));

  // Use an HDR HalfFloat MSAA render target on WebGL2 for crisp wire/rooftop edges and true HDR bloom
  let composer;
  const isWebGL2 = Boolean(renderer.capabilities && renderer.capabilities.isWebGL2);
  if (isWebGL2) {
    const maxSamples = renderer.capabilities.maxSamples || 0;
    const renderTarget = new THREE.WebGLRenderTarget(initW, initH, {
      type: THREE.HalfFloatType,
      samples: Math.min(4, maxSamples),
    });
    composer = new EffectComposer(renderer, renderTarget);
  } else {
    composer = new EffectComposer(renderer);
  }

  composer.setPixelRatio(renderer.getPixelRatio());
  composer.setSize(initW, initH);

  // 1. Base HDR scene render
  const renderPass = new RenderPass(scene, camera);
  composer.addPass(renderPass);

  // 2. Selective HDR bloom (ONLY true HDR sources: sun corona, sparks, thunder spears, blade flashes, lantern flames)
  const BASE_BLOOM_STRENGTH = 0.32;
  const bloomPass = new UnrealBloomPass(
    new THREE.Vector2(initW, initH),
    BASE_BLOOM_STRENGTH,
    0.45,
    0.90
  );
  composer.addPass(bloomPass);

  // 3. Custom cinematic shader pass (speed lines, radial blur, chromatic aberration, damage vignette, slow-mo desat)
  if (cinematicPass) {
    composer.addPass(cinematicPass);
  }

  // 4. ACES Filmic tone-mapping + sRGB encoding output pass
  const outputPass = new OutputPass();
  composer.addPass(outputPass);

  let internalTime = 0;

  function resize(w, h) {
    const width = Math.max(1, Math.floor(w));
    const height = Math.max(1, Math.floor(h));
    composer.setPixelRatio(renderer.getPixelRatio());
    composer.setSize(width, height);
    bloomPass.resolution.set(width, height);

    if (cinematicPass && cinematicPass.uniforms && cinematicPass.uniforms.uResolution) {
      cinematicPass.uniforms.uResolution.value.set(width, height);
    }
  }

  function render(dt = 0.016, fxParams = null) {
    const safeDt = Number.isFinite(dt) ? Math.min(Math.max(dt, 0), 0.1) : 0.016;
    internalTime += safeDt;

    const speed = fxParams && Number.isFinite(fxParams.speed) ? fxParams.speed : 0;
    const damage = fxParams && Number.isFinite(fxParams.damage) ? fxParams.damage : 0;
    const slowMo = fxParams && Number.isFinite(fxParams.slowMo) ? fxParams.slowMo : 0;
    const impact = fxParams && Number.isFinite(fxParams.impact) ? fxParams.impact : 0;
    const time = fxParams && Number.isFinite(fxParams.time) ? fxParams.time : internalTime;

    if (cinematicPass && cinematicPass.uniforms) {
      const u = cinematicPass.uniforms;
      if (u.uSpeed) u.uSpeed.value = speed;
      if (u.uDamage) u.uDamage.value = damage;
      if (u.uSlowMo) u.uSlowMo.value = slowMo;
      if (u.uImpact) u.uImpact.value = impact;
      if (u.uTime) u.uTime.value = time;
    }

    // Subtle HDR bloom kick on heavy crit/thunder-spear impacts without blowing out daylight
    bloomPass.strength = BASE_BLOOM_STRENGTH + impact * 0.24;

    composer.render(safeDt);
  }

  return {
    composer,
    bloomPass,
    cinematicPass,
    resize,
    render,
  };
}
