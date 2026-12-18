import * as THREE from 'three';

/**
 * Crisp 32x40 pixel-art Wings of Freedom emerald voxel cloak texture (NearestFilter).
 */
let _sharedVoxelCapeTex = null;
function getVoxelCapeTexture() {
  if (_sharedVoxelCapeTex) return _sharedVoxelCapeTex;
  const w = 32;
  const h = 40;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');

  // Deep Survey Corps emerald voxel cloth base
  ctx.fillStyle = '#144931';
  ctx.fillRect(0, 0, w, h);

  // Subtle pixel weave checker
  ctx.fillStyle = '#185439';
  for (let y = 0; y < h; y += 2) {
    for (let x = (y % 4 === 0 ? 0 : 1); x < w; x += 2) {
      ctx.fillRect(x, y, 1, 1);
    }
  }

  // Dark emerald stitched hem border
  ctx.fillStyle = '#0a291a';
  ctx.fillRect(0, 0, w, 2);
  ctx.fillRect(0, h - 3, w, 3);
  ctx.fillRect(0, 0, 2, h);
  ctx.fillRect(w - 2, 0, 2, h);

  // Iconic Pixel-Art Survey Corps Shield + Blue & White Wings of Freedom
  ctx.fillStyle = '#0e161d';
  ctx.fillRect(9, 10, 14, 15);
  ctx.fillRect(11, 25, 10, 3);
  ctx.fillRect(13, 28, 6, 2);
  ctx.fillRect(15, 30, 2, 1);

  // Shield steel rim
  ctx.fillStyle = '#cfd8e3';
  ctx.fillRect(9, 10, 14, 1);
  ctx.fillRect(9, 10, 1, 15);
  ctx.fillRect(22, 10, 1, 15);

  // Left Blue Wing (pixel feathers)
  ctx.fillStyle = '#1d6ec2';
  for (let i = 0; i < 5; i++) {
    ctx.fillRect(10, 12 + i * 2, 6 - Math.floor(i * 0.5), 2);
  }
  ctx.fillRect(12, 22, 4, 3);

  // Right White Wing (overlapping pixel feathers)
  ctx.fillStyle = '#f5f8fc';
  for (let i = 0; i < 5; i++) {
    ctx.fillRect(16, 11 + i * 2, 6 - Math.floor(i * 0.5), 2);
  }
  ctx.fillRect(16, 21, 4, 4);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  _sharedVoxelCapeTex = tex;
  return tex;
}

function makeBox(w, h, d, mat, x = 0, y = 0, z = 0, cast = false) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  m.castShadow = cast;
  m.receiveShadow = true;
  return m;
}

function createWireAnchorGroup(metalMat, tipMat, glowMat) {
  const anchor = new THREE.Group();
  // Heavy steel piton collar + razor arrowhead tip
  anchor.add(makeBox(0.11, 0.11, 0.24, metalMat, 0, 0, 0));
  anchor.add(makeBox(0.075, 0.075, 0.28, tipMat, 0, 0, 0.20));

  // 4 articulated grapple prongs that snap open on impact!
  const prongGeo = new THREE.BoxGeometry(0.036, 0.036, 0.24);
  const prongs = [];
  for (let i = 0; i < 4; i++) {
    const angle = (i / 4) * Math.PI * 2 + Math.PI * 0.25;
    const holder = new THREE.Group();
    holder.rotation.z = angle;
    const p = new THREE.Mesh(prongGeo, metalMat);
    p.position.set(0.07, 0, -0.02);
    p.rotation.y = -0.52;
    holder.add(p);
    anchor.add(holder);
    prongs.push(p);
  }
  anchor.userData.prongs = prongs;

  const sparkRing = new THREE.Mesh(new THREE.RingGeometry(0.14, 0.28, 12), glowMat);
  sparkRing.visible = false;
  anchor.add(sparkRing);
  anchor.userData.sparkRing = sparkRing;
  anchor.visible = false;
  return anchor;
}

function createSteelWireMesh(wireMat) {
  // 24 lengthwise segments for silky catenary sag, 3D spiral whip wave & high-tension vibration!
  const segs = 24;
  const geo = new THREE.CylinderGeometry(0.022, 0.022, 1.0, 5, segs, false);
  geo.translate(0, 0.5, 0);
  const basePos = new Float32Array(geo.attributes.position.array);
  geo.userData.basePos = basePos;

  const mesh = new THREE.Mesh(geo, wireMat);
  mesh.frustumCulled = false;
  mesh.castShadow = false;
  mesh.visible = false;
  return mesh;
}

function dampAngle(current, target, lambda, dt) {
  let diff = target - current;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return current + diff * (1 - Math.exp(-lambda * dt));
}

/**
 * High-craft, ultra-lightweight Voxel Survey Corps Scout Rig!
 * Preserves 100% of ODM wire attachments, weapon switching, slash poses,
 * aerodynamic banking, gas boost plumes, and Levi-spin animations.
 */
export function createScoutModel(scene, texLib = {}) {
  void texLib;
  const root = new THREE.Group();
  root.name = 'VoxelScoutHero';
  if (scene) scene.add(root);

  // =========================================================================
  // CRISP VOXEL MATERIALS (Zero plastic shine, warm matte Survey Corps tones)
  // =========================================================================
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xf1c7a5, roughness: 0.78, metalness: 0.0 });
  const hairMat = new THREE.MeshStandardMaterial({ color: 0x161922, roughness: 0.68, metalness: 0.05 });
  const eyeMat = new THREE.MeshStandardMaterial({ color: 0x121822, roughness: 0.25 });
  const tunicMat = new THREE.MeshStandardMaterial({ color: 0xece8df, roughness: 0.85 });
  const jacketMat = new THREE.MeshStandardMaterial({ color: 0x8f6644, roughness: 0.84 });
  const harnessMat = new THREE.MeshStandardMaterial({ color: 0x3b2618, roughness: 0.72 });
  const skirtMat = new THREE.MeshStandardMaterial({ color: 0x62442e, roughness: 0.86 });
  const breechesMat = new THREE.MeshStandardMaterial({ color: 0xebe6db, roughness: 0.88 });
  const bootMat = new THREE.MeshStandardMaterial({ color: 0x2f1e14, roughness: 0.65 });
  const gloveMat = new THREE.MeshStandardMaterial({ color: 0x261d17, roughness: 0.72 });

  const capeTex = getVoxelCapeTexture();
  const capeMat = new THREE.MeshStandardMaterial({
    map: capeTex,
    color: 0xffffff,
    roughness: 0.88,
    metalness: 0.02,
  });
  const mantleMat = new THREE.MeshStandardMaterial({ color: 0x164e34, roughness: 0.88 });

  const odmBoxMat = new THREE.MeshStandardMaterial({ color: 0xa2aeb8, roughness: 0.34, metalness: 0.82 });
  const odmDarkMat = new THREE.MeshStandardMaterial({ color: 0x2a313b, roughness: 0.48, metalness: 0.72 });
  const steelMat = new THREE.MeshStandardMaterial({ color: 0xd9e4ee, roughness: 0.22, metalness: 0.92 });
  const brassMat = new THREE.MeshStandardMaterial({ color: 0xd9ab48, roughness: 0.36, metalness: 0.80 });
  const bladeGlintMat = new THREE.MeshStandardMaterial({
    color: 0xf4fbff,
    emissive: 0x7adfff,
    emissiveIntensity: 0.6,
    roughness: 0.14,
    metalness: 0.95,
  });

  const spearTubeMat = new THREE.MeshStandardMaterial({ color: 0x2d343e, roughness: 0.42, metalness: 0.78 });
  const spearGlowMat = new THREE.MeshStandardMaterial({
    color: 0xffa629,
    emissive: 0xff6200,
    emissiveIntensity: 2.0,
    roughness: 0.25,
  });

  const wireMatL = new THREE.MeshStandardMaterial({
    color: 0xe6f0fa,
    emissive: 0x3b6080,
    emissiveIntensity: 0.55,
    roughness: 0.18,
    metalness: 0.95,
  });
  const wireMatR = wireMatL.clone();
  const anchorGlowMat = new THREE.MeshBasicMaterial({
    color: 0xfff0b0,
    transparent: true,
    opacity: 0.9,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const muzzleFlashMatL = new THREE.MeshBasicMaterial({
    color: 0x8cf4ff,
    transparent: true,
    opacity: 0.0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const muzzleFlashMatR = muzzleFlashMatL.clone();
  const gasGaugeMat = new THREE.MeshBasicMaterial({
    color: 0x38d9ff,
  });
  const bladeTrailMat = new THREE.MeshBasicMaterial({
    color: 0x9cf0ff,
    transparent: true,
    opacity: 0.0,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  // =========================================================================
  // HIERARCHY: root -> bodyTilt -> spinGroup -> pelvisGroup -> limbs & torso
  // =========================================================================
  const bodyTilt = new THREE.Group();
  root.add(bodyTilt);

  const spinGroup = new THREE.Group();
  bodyTilt.add(spinGroup);

  const pelvisGroup = new THREE.Group();
  pelvisGroup.position.y = 0.92;
  spinGroup.add(pelvisGroup);

  // Pelvis & Voxel Waist Skirt-Wrap
  pelvisGroup.add(makeBox(0.38, 0.18, 0.24, breechesMat, 0, 0, 0, true));
  pelvisGroup.add(makeBox(0.42, 0.08, 0.28, harnessMat, 0, 0.07, 0));
  pelvisGroup.add(makeBox(0.08, 0.07, 0.04, brassMat, 0, 0.07, -0.15));
  pelvisGroup.add(makeBox(0.44, 0.26, 0.30, skirtMat, 0, -0.10, 0.02, true));

  // Torso (Cropped Survey Corps Voxel Jacket + White Tunic + Cross Straps)
  const torsoGroup = new THREE.Group();
  torsoGroup.position.y = 0.10;
  pelvisGroup.add(torsoGroup);

  torsoGroup.add(makeBox(0.36, 0.50, 0.22, tunicMat, 0, 0.25, 0, true));
  // Cropped tan jacket shell
  torsoGroup.add(makeBox(0.42, 0.34, 0.26, jacketMat, 0, 0.34, 0.01, true));
  // White Survey Corps cravat on chest (-Z is forward)
  torsoGroup.add(makeBox(0.11, 0.18, 0.05, tunicMat, 0, 0.44, -0.13));
  // Harness straps
  torsoGroup.add(makeBox(0.06, 0.44, 0.28, harnessMat, -0.12, 0.27, 0));
  torsoGroup.add(makeBox(0.06, 0.44, 0.28, harnessMat, 0.12, 0.27, 0));
  // Emerald mantle collar
  torsoGroup.add(makeBox(0.48, 0.11, 0.32, mantleMat, 0, 0.51, 0.02, true));

  // =========================================================================
  // VOXEL HEAD & LAYERED STEPPED HAIR
  // =========================================================================
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 0.56, 0);
  torsoGroup.add(headGroup);

  headGroup.add(makeBox(0.12, 0.10, 0.12, skinMat, 0, 0.03, 0));
  // Crisp cubic voxel head
  headGroup.add(makeBox(0.30, 0.30, 0.30, skinMat, 0, 0.22, 0, true));
  // Expressive pixel eyes (-Z face)
  headGroup.add(makeBox(0.06, 0.05, 0.02, eyeMat, -0.07, 0.22, -0.155));
  headGroup.add(makeBox(0.06, 0.05, 0.02, eyeMat, 0.07, 0.22, -0.155));
  // Voxel dark hair crown, bangs, sideburns & back swept blocks
  headGroup.add(makeBox(0.34, 0.11, 0.34, hairMat, 0, 0.36, 0.01, true));
  headGroup.add(makeBox(0.33, 0.24, 0.10, hairMat, 0, 0.25, 0.13, true));
  headGroup.add(makeBox(0.05, 0.18, 0.26, hairMat, -0.16, 0.26, 0.02));
  headGroup.add(makeBox(0.05, 0.18, 0.26, hairMat, 0.16, 0.26, 0.02));
  // Stepped spiky undercut bangs
  headGroup.add(makeBox(0.09, 0.09, 0.05, hairMat, -0.09, 0.30, -0.16));
  headGroup.add(makeBox(0.11, 0.07, 0.05, hairMat, 0.04, 0.31, -0.16));

  // =========================================================================
  // DYNAMIC ARTICULATED VOXEL SURVEY CORPS CAPE (Wings of Freedom Crest!)
  // =========================================================================
  const capeRoot = new THREE.Group();
  capeRoot.position.set(0, 0.51, 0.16);
  torsoGroup.add(capeRoot);

  // Main upper emerald voxel cloak slab (shows pixel Wings of Freedom cleanly!)
  const capeUpper = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.56, 0.055), capeMat);
  capeUpper.position.set(0, -0.28, 0.03);
  capeUpper.castShadow = true;
  capeRoot.add(capeUpper);

  // Articulated lower billowing voxel cape hem (waves with airspeed!)
  const capeLowerPivot = new THREE.Group();
  capeLowerPivot.position.set(0, -0.54, 0.03);
  capeRoot.add(capeLowerPivot);
  const capeLower = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.36, 0.045), mantleMat);
  capeLower.position.set(0, -0.17, 0);
  capeLower.castShadow = true;
  capeLowerPivot.add(capeLower);

  // =========================================================================
  // VOXEL ODM GEAR (Hip Holsters, Gas Cylinders, Winches, Turbine & Boost Jet)
  // =========================================================================
  const odmGroup = new THREE.Group();
  pelvisGroup.add(odmGroup);

  const winchL = new THREE.Object3D();
  const winchR = new THREE.Object3D();
  let winchDrumL = null;
  let winchDrumR = null;
  let muzzleFlashL = null;
  let muzzleFlashR = null;
  const gasGaugeBars = [];

  for (const side of [-1, 1]) {
    const hipPack = new THREE.Group();
    hipPack.position.set(side * 0.28, -0.04, 0.05);
    hipPack.rotation.set(0.32, side * 0.08, side * 0.08);
    odmGroup.add(hipPack);

    // Precision angular blade holster housing + brass clamps
    hipPack.add(makeBox(0.11, 0.16, 0.74, odmBoxMat, 0, 0, 0.08, true));
    hipPack.add(makeBox(0.125, 0.03, 0.10, brassMat, 0, 0.02, -0.14));
    hipPack.add(makeBox(0.125, 0.03, 0.10, brassMat, 0, 0.02, 0.24));
    // Spare blade steel tips peeking out
    hipPack.add(makeBox(0.08, 0.11, 0.09, steelMat, 0, 0, -0.30));

    // Pressurized cylindrical gas canister mounted above holster + live pressure LED bar
    const canister = new THREE.Mesh(new THREE.CylinderGeometry(0.046, 0.046, 0.54, 8), steelMat);
    canister.rotation.x = Math.PI * 0.5;
    canister.position.set(side * 0.04, 0.105, 0.10);
    hipPack.add(canister);
    hipPack.add(makeBox(0.055, 0.055, 0.06, brassMat, side * 0.04, 0.105, -0.18));

    const gaugeBar = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.016, 0.34), gasGaugeMat);
    gaugeBar.position.set(side * 0.082, 0.105, 0.10);
    hipPack.add(gaugeBar);
    gasGaugeBars.push(gaugeBar);

    // Spinning steel wire winch reel drum + barrel nozzle + firing muzzle flash!
    const drum = new THREE.Group();
    drum.position.set(side * 0.055, 0.06, -0.11);
    drum.add(makeBox(0.075, 0.075, 0.075, odmDarkMat));
    drum.add(makeBox(0.088, 0.024, 0.088, brassMat));
    hipPack.add(drum);
    if (side < 0) winchDrumL = drum;
    else winchDrumR = drum;

    hipPack.add(makeBox(0.065, 0.065, 0.15, odmDarkMat, side * 0.05, 0.08, -0.21));
    hipPack.add(makeBox(0.042, 0.042, 0.05, brassMat, side * 0.05, 0.08, -0.29));

    const flash = new THREE.Mesh(
      new THREE.ConeGeometry(0.11, 0.42, 6).rotateX(-Math.PI * 0.5),
      side < 0 ? muzzleFlashMatL : muzzleFlashMatR
    );
    flash.position.set(side * 0.05, 0.08, -0.44);
    flash.visible = false;
    hipPack.add(flash);
    if (side < 0) muzzleFlashL = flash;
    else muzzleFlashR = flash;

    const wNode = side < 0 ? winchL : winchR;
    wNode.position.set(side * 0.05, 0.08, -0.30);
    hipPack.add(wNode);
  }

  // Lower-Back ODM Turbine Housing + Counter-Rotating Rotor + Side Attitude Thrusters + Mach Boost Plume!
  const turbineGroup = new THREE.Group();
  turbineGroup.position.set(0, 0.04, 0.22);
  odmGroup.add(turbineGroup);

  turbineGroup.add(makeBox(0.26, 0.21, 0.18, odmDarkMat, 0, 0, 0, true));
  turbineGroup.add(makeBox(0.18, 0.18, 0.06, brassMat, 0, 0, 0.09));
  // Twin angled attitude-control thruster pods
  turbineGroup.add(makeBox(0.07, 0.07, 0.12, odmBoxMat, -0.15, 0.02, 0.04));
  turbineGroup.add(makeBox(0.07, 0.07, 0.12, odmBoxMat, 0.15, 0.02, 0.04));

  const turbineFan = new THREE.Group();
  turbineFan.position.set(0, 0, 0.13);
  turbineFan.add(makeBox(0.16, 0.036, 0.028, steelMat));
  turbineFan.add(makeBox(0.036, 0.16, 0.028, steelMat));
  turbineGroup.add(turbineFan);

  const turbineFanInner = new THREE.Group();
  turbineFanInner.position.set(0, 0, 0.145);
  turbineFanInner.add(makeBox(0.11, 0.024, 0.022, brassMat));
  turbineFanInner.add(makeBox(0.024, 0.11, 0.022, brassMat));
  turbineGroup.add(turbineFanInner);

  const jetOuterMat = new THREE.MeshBasicMaterial({
    color: 0x38d8ff,
    transparent: true,
    opacity: 0.0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const jetInnerMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const gasJetGroup = new THREE.Group();
  gasJetGroup.position.set(0, 0, 0.18);
  gasJetGroup.visible = false;
  const jetOuter = new THREE.Mesh(new THREE.ConeGeometry(0.14, 1.55, 8).rotateX(Math.PI * 0.5), jetOuterMat);
  jetOuter.position.z = 0.78;
  const jetInner = new THREE.Mesh(new THREE.ConeGeometry(0.075, 0.96, 6).rotateX(Math.PI * 0.5), jetInnerMat);
  jetInner.position.z = 0.48;
  // Twin Mach shock-diamond rings inside the supersonic plume!
  const jetRing1 = new THREE.Mesh(new THREE.RingGeometry(0.08, 0.14, 10), jetInnerMat);
  jetRing1.position.z = 0.36;
  const jetRing2 = new THREE.Mesh(new THREE.RingGeometry(0.06, 0.11, 10), jetOuterMat);
  jetRing2.position.z = 0.82;
  gasJetGroup.add(jetOuter, jetInner, jetRing1, jetRing2);
  turbineGroup.add(gasJetGroup);

  // Side attitude-thruster puff cones (fire during lateral banking & aerial barrel rolls!)
  const sideJetMatL = new THREE.MeshBasicMaterial({
    color: 0x7ef2ff,
    transparent: true,
    opacity: 0.0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const sideJetMatR = sideJetMatL.clone();
  const sideJetL = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.62, 6).rotateZ(Math.PI * 0.5), sideJetMatL);
  sideJetL.position.set(-0.44, 0.02, 0.08);
  sideJetL.visible = false;
  const sideJetR = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.62, 6).rotateZ(-Math.PI * 0.5), sideJetMatR);
  sideJetR.position.set(0.44, 0.02, 0.08);
  sideJetR.visible = false;
  turbineGroup.add(sideJetL, sideJetR);

  // =========================================================================
  // ARTICULATED VOXEL ARMS & 3 VOXEL WEAPON MODELS
  // =========================================================================
  function buildVoxelWeaponSet(isRight) {
    // 0: Ultrahard Voxel Blade + High-Speed Airstream Ribbon Trail!
    const wBlade = new THREE.Group();
    wBlade.add(makeBox(0.05, 0.14, 0.06, odmDarkMat, 0, -0.02, 0));
    wBlade.add(makeBox(0.035, 0.05, 0.18, odmBoxMat, 0, 0.04, -0.06));
    wBlade.add(makeBox(0.024, 0.065, 1.06, bladeGlintMat, 0, 0.04, -0.66));
    const bladeTrail = new THREE.Mesh(new THREE.PlaneGeometry(0.11, 1.45), bladeTrailMat);
    bladeTrail.rotation.x = Math.PI * 0.5;
    bladeTrail.rotation.y = Math.PI * 0.5;
    bladeTrail.position.set(0, 0.04, 0.25);
    wBlade.add(bladeTrail);

    // 1: Voxel Thunder Spear
    const wSpear = new THREE.Group();
    wSpear.add(makeBox(0.11, 0.11, 0.96, spearTubeMat, 0, 0.06, -0.24));
    wSpear.add(makeBox(0.14, 0.14, 0.24, spearGlowMat, 0, 0.06, -0.78));
    wSpear.add(makeBox(0.08, 0.08, 0.18, steelMat, 0, 0.06, -0.96));
    wSpear.visible = false;

    // 2: Massive Voxel Titan Greatblade (Right hand)
    let wGreat = null;
    if (isRight) {
      wGreat = new THREE.Group();
      wGreat.add(makeBox(0.06, 0.06, 0.34, odmDarkMat, 0, 0, 0.06));
      wGreat.add(makeBox(0.24, 0.08, 0.08, brassMat, 0, 0, -0.12));
      wGreat.add(makeBox(0.04, 0.14, 1.85, odmBoxMat, 0, 0, -1.08));
      wGreat.add(makeBox(0.025, 0.05, 1.90, bladeGlintMat, 0, 0.075, -1.10));
      wGreat.visible = false;
    }

    return { wBlade, wSpear, wGreat };
  }

  function buildVoxelArm(side) {
    const isRight = side > 0;
    const shoulderPivot = new THREE.Group();
    shoulderPivot.position.set(side * 0.27, 0.44, 0);
    torsoGroup.add(shoulderPivot);

    shoulderPivot.add(makeBox(0.14, 0.30, 0.14, jacketMat, 0, -0.14, 0, true));

    const elbowPivot = new THREE.Group();
    elbowPivot.position.y = -0.28;
    shoulderPivot.add(elbowPivot);

    elbowPivot.add(makeBox(0.13, 0.26, 0.13, jacketMat, 0, -0.12, 0, true));
    elbowPivot.add(makeBox(0.13, 0.10, 0.13, gloveMat, 0, -0.27, 0));

    const weaponMount = new THREE.Group();
    weaponMount.position.set(0, -0.28, -0.05);
    elbowPivot.add(weaponMount);

    const weapons = buildVoxelWeaponSet(isRight);
    weaponMount.add(weapons.wBlade, weapons.wSpear);
    if (weapons.wGreat) weaponMount.add(weapons.wGreat);

    return { shoulderPivot, elbowPivot, ...weapons };
  }

  const armL = buildVoxelArm(-1);
  const armR = buildVoxelArm(1);

  // =========================================================================
  // ARTICULATED VOXEL LEGS & BOOTS
  // =========================================================================
  function buildVoxelLeg(side) {
    const hipPivot = new THREE.Group();
    hipPivot.position.set(side * 0.11, -0.06, 0);
    pelvisGroup.add(hipPivot);

    hipPivot.add(makeBox(0.16, 0.40, 0.16, breechesMat, 0, -0.20, 0, true));
    hipPivot.add(makeBox(0.175, 0.05, 0.175, harnessMat, 0, -0.14, 0));

    const kneePivot = new THREE.Group();
    kneePivot.position.y = -0.40;
    hipPivot.add(kneePivot);

    kneePivot.add(makeBox(0.16, 0.42, 0.17, bootMat, 0, -0.21, 0, true));
    kneePivot.add(makeBox(0.165, 0.12, 0.24, bootMat, 0, -0.38, -0.04, true));

    return { hipPivot, kneePivot };
  }

  const legL = buildVoxelLeg(-1);
  const legR = buildVoxelLeg(1);

  // =========================================================================
  // WORLD-SPACE 3D STEEL ODM WIRES & ARTICULATED 4-PRONG GRAPPLE ANCHORS
  // =========================================================================
  const wireMeshL = createSteelWireMesh(wireMatL);
  const wireMeshR = createSteelWireMesh(wireMatR);
  const anchorMeshL = createWireAnchorGroup(odmDarkMat, steelMat, anchorGlowMat);
  const anchorMeshR = createWireAnchorGroup(odmDarkMat, steelMat, anchorGlowMat);
  if (scene) {
    scene.add(wireMeshL, wireMeshR, anchorMeshL, anchorMeshR);
  }

  // Animation state
  let activeWeapon = 0;
  let slashTimer = 0;
  let slashDuration = 0.26;
  let slashComboIdx = 0;
  let slashWeaponIdx = 0;
  let smoothYaw = 0;
  let smoothPitch = 0;
  let smoothRoll = 0;
  let runPhase = 0;
  let spinAngle = 0;
  let boostBlend = 0;
  let prevYaw = 0;
  let prevOnGround = true;
  let prevVy = 0;
  let landingTimer = 0;
  let landingStrength = 0;
  let headYawSmooth = 0;
  let headPitchSmooth = 0;
  let torsoRollSmooth = 0;
  let pelvisRollSmooth = 0;

  const _origL = new THREE.Vector3();
  const _origR = new THREE.Vector3();
  const _anchorPos = new THREE.Vector3();
  const _tipPos = new THREE.Vector3();
  const _wireDir = new THREE.Vector3();
  const _upAxis = new THREE.Vector3(0, 1, 0);
  const _worldDown = new THREE.Vector3(0, -1, 0);
  const _localDown = new THREE.Vector3();
  const _quat = new THREE.Quaternion();
  const _invQuat = new THREE.Quaternion();
  const _rightVec = new THREE.Vector3();

  function setWeapon(idx) {
    activeWeapon = ((idx % 3) + 3) % 3;
    armL.wBlade.visible = activeWeapon === 0;
    armR.wBlade.visible = activeWeapon === 0;
    armL.wSpear.visible = activeWeapon === 1;
    armR.wSpear.visible = activeWeapon === 1;
    if (armR.wGreat) armR.wGreat.visible = activeWeapon === 2;
  }
  setWeapon(0);

  function triggerSlashPose(combo = 0, weaponIdx = activeWeapon) {
    slashWeaponIdx = typeof weaponIdx === 'number' ? weaponIdx : activeWeapon;
    slashComboIdx = ((combo % 3) + 3) % 3;
    slashDuration = slashWeaponIdx === 2 ? 0.38 : slashWeaponIdx === 1 ? 0.26 : 0.28;
    slashTimer = slashDuration;
  }

  function getWireOrigins() {
    root.updateMatrixWorld(true);
    winchL.getWorldPosition(_origL);
    winchR.getWorldPosition(_origR);
    return { left: _origL, right: _origR, L: _origL, R: _origR };
  }

  function updateWireVisual(
    wireState,
    origin,
    wireMesh,
    wireMat,
    anchorMesh,
    muzzleMesh,
    muzzleMat,
    time,
    totalSpd,
    isOverdrive
  ) {
    if (!wireState || !wireState.active) {
      wireMesh.visible = false;
      anchorMesh.visible = false;
      if (muzzleMesh) muzzleMesh.visible = false;
      return;
    }

    _anchorPos.set(wireState.x, wireState.y, wireState.z);
    _wireDir.subVectors(_anchorPos, origin);
    const fullDist = _wireDir.length();
    if (fullDist < 0.08) {
      wireMesh.visible = false;
      anchorMesh.visible = false;
      if (muzzleMesh) muzzleMesh.visible = false;
      return;
    }

    const fireAge = wireState.fireTime ? Math.max(0, time - wireState.fireTime) : 1.0;

    // 1. Ultra-snappy projectile extension from hip winch to anchor point (0.075s launch!)
    const launchDur = 0.075;
    const launchT = fireAge < launchDur ? 1.0 - Math.pow(1.0 - fireAge / launchDur, 2.2) : 1.0;
    const dist = Math.max(0.25, fullDist * launchT);
    const landed = launchT >= 0.995;

    wireMesh.visible = true;
    anchorMesh.visible = true;

    wireMesh.position.copy(origin);
    _wireDir.divideScalar(fullDist);
    _quat.setFromUnitVectors(_upAxis, _wireDir);
    wireMesh.quaternion.copy(_quat);

    // 2. Real Physical Wire Tension (0 = slack catenary sag, 1 = razor-taut high-G swing!)
    const restLen = wireState.restLen || fullDist;
    const stretchTension = THREE.MathUtils.clamp((fullDist - restLen + 1.8) / 4.2, 0, 1);
    const speedTension = THREE.MathUtils.clamp((totalSpd - 16) / 36, 0, 1);
    const tension = landed ? Math.max(stretchTension, speedTension * 0.78) : 0.15;

    // 3. Tension-reactive emissive glow on steel cable (silver -> icy cyan / golden Overdrive!)
    if (wireMat) {
      if (isOverdrive) {
        wireMat.emissive.setHex(0xffc94a);
        wireMat.emissiveIntensity = 0.65 + tension * 1.15;
      } else if (wireState.titan) {
        wireMat.emissive.setHex(tension > 0.65 ? 0x5ef0ff : 0x3f7aa8);
        wireMat.emissiveIntensity = 0.45 + tension * 1.1;
      } else {
        wireMat.emissive.setHex(tension > 0.65 ? 0x4ad8ff : 0x3a5470);
        wireMat.emissiveIntensity = 0.35 + tension * 0.85;
      }
    }

    const thicknessBoost = 1.0 + Math.min(1.1, dist * 0.011) + (landed ? tension * 0.22 : 0.25);
    wireMesh.scale.set(thicknessBoost, dist, thicknessBoost);

    // 4. True 3D Gravity Catenary Sag + 2-Axis Spiral Launch Whip + High-Tension Micro-Hum!
    _invQuat.copy(_quat).invert();
    _localDown.copy(_worldDown).applyQuaternion(_invQuat);
    // Remove axial component so sag acts purely perpendicular to wire axis
    _localDown.y = 0;
    const sagMag = landed
      ? Math.min(0.68, dist * 0.018) * (1.0 - tension * 0.92)
      : Math.min(0.28, dist * 0.012);
    const whipAmp = fireAge < 0.44 ? Math.exp(-fireAge * 7.8) * Math.min(0.52, dist * 0.024) : 0.0;
    const tautVib = landed && tension > 0.55 ? (tension - 0.55) * 0.045 : 0.0;

    const posAttr = wireMesh.geometry.attributes.position;
    const basePos = wireMesh.geometry.userData.basePos;
    const invT = 1.0 / thicknessBoost;
    const needsDeform = sagMag > 0.004 || whipAmp > 0.002 || tautVib > 0.001;

    if (needsDeform) {
      for (let i = 0; i < posAttr.count; i++) {
        const bx = basePos[i * 3];
        const by = basePos[i * 3 + 1];
        const bz = basePos[i * 3 + 2];
        const env = Math.sin(by * Math.PI); // 0 at winch & anchor, 1 at midpoint

        // Gravity catenary curve (4 * t * (1 - t))
        const cat = 4.0 * by * (1.0 - by) * sagMag;
        let dx = _localDown.x * cat;
        let dz = _localDown.z * cat;

        // 3D corkscrew whip wave racing from hip to anchor right after launch!
        if (whipAmp > 0.002) {
          const ph = by * Math.PI * 3.5 - fireAge * 52.0;
          const amp = env * whipAmp;
          dx += Math.sin(ph) * amp;
          dz += Math.cos(ph * 1.15) * amp * 0.65;
        }

        // High-frequency steel string vibration under heavy centrifugal load!
        if (tautVib > 0.001) {
          const vib = Math.sin(by * Math.PI * 5.0 + time * 95.0) * env * tautVib;
          dx += vib;
          dz -= vib * 0.5;
        }

        posAttr.setXYZ(i, bx + dx * invT, by, bz + dz * invT);
      }
      posAttr.needsUpdate = true;
    } else if (wireMesh.userData.wasDeformed) {
      posAttr.array.set(basePos);
      posAttr.needsUpdate = true;
    }
    wireMesh.userData.wasDeformed = needsDeform;

    // 5. Flying Anchor Piton + Snap-Open 4 Prongs on Embed!
    _tipPos.copy(origin).addScaledVector(_wireDir, dist);
    anchorMesh.position.copy(_tipPos);
    anchorMesh.lookAt(_tipPos.x + _wireDir.x, _tipPos.y + _wireDir.y, _tipPos.z + _wireDir.z);

    const prongs = anchorMesh.userData.prongs;
    if (prongs) {
      // Aerodynamically folded tight in flight (-0.12), snap wide open (-0.78) on embed!
      const openAngle = landed
        ? THREE.MathUtils.lerp(-0.12, -0.78, Math.min(1, (fireAge - launchDur) / 0.09))
        : -0.12;
      for (let i = 0; i < prongs.length; i++) {
        prongs[i].rotation.y = openAngle;
      }
    }

    // 6. Hip Winch Firing Muzzle Flash
    if (muzzleMesh && muzzleMat) {
      if (fireAge < 0.14) {
        const mp = 1.0 - fireAge / 0.14;
        muzzleMesh.visible = true;
        muzzleMesh.scale.set(0.75 + mp * 0.65, 0.75 + mp * 0.65, 0.6 + mp * 0.9);
        muzzleMat.opacity = mp * 0.85;
      } else {
        muzzleMesh.visible = false;
      }
    }

    // 7. Crisp Impact Ring right when piton embeds!
    const sparkRing = anchorMesh.userData.sparkRing;
    if (sparkRing) {
      const impactAge = fireAge - launchDur;
      if (impactAge >= 0 && impactAge < 0.24) {
        sparkRing.visible = true;
        sparkRing.scale.setScalar(0.85 + impactAge * 6.5);
        anchorGlowMat.opacity = Math.max(0, 1.0 - impactAge / 0.24);
      } else {
        sparkRing.visible = false;
      }
    }
  }

  function update(dt, state, time = 0) {
    if (!state || !state.player) return;
    const P = state.player;
    const safeDt = Math.min(0.05, Math.max(0.0001, dt || 0.016));

    if (P.weapon !== activeWeapon) setWeapon(P.weapon);

    root.position.set(P.x, P.y, P.z);

    const hSpd = Math.hypot(P.vx, P.vz);
    const totalSpd = Math.hypot(P.vx, P.vy, P.vz);
    const isWireActive = Boolean(P.wireL?.active || P.wireR?.active);
    const isAir = !P.onGround || isWireActive;
    const isOverdrive = Boolean(P.ultTimer && P.ultTimer > 0);
    const isSpinning = Boolean(P.spiralTimer && P.spiralTimer > 0);
    const isDodging = Boolean(P.dodgeTimer && P.dodgeTimer > 0);

    let targetYaw = P.yaw || 0;
    if (hSpd > 2.5 && slashTimer <= 0 && !isSpinning && !isDodging) {
      targetYaw = Math.atan2(-P.vx, -P.vz);
    }
    smoothYaw = dampAngle(smoothYaw, targetYaw, 13, safeDt);
    let yawRate = (smoothYaw - prevYaw) / safeDt;
    if (yawRate > 12) yawRate = 12;
    if (yawRate < -12) yawRate = -12;
    prevYaw = smoothYaw;
    root.rotation.y = smoothYaw;

    _rightVec.set(Math.cos(smoothYaw), 0, -Math.sin(smoothYaw));
    const latVel = P.vx * _rightVec.x + P.vz * _rightVec.z;

    let targetPitch = 0;
    let targetRoll = 0;
    if (isAir) {
      const divePitch = THREE.MathUtils.clamp(-P.vy * 0.018, -0.38, 0.45);
      targetPitch = -0.34 - Math.min(0.42, totalSpd * 0.009) - divePitch * 0.45;
      targetRoll = THREE.MathUtils.clamp(
        (state.camRoll || 0) * 2.4 - latVel * 0.025 + yawRate * 0.08,
        -0.68,
        0.68
      );
      if (P.wallRunning && P.wallNormal) {
        const wallSide = P.wallNormal.x * _rightVec.x + P.wallNormal.z * _rightVec.z;
        targetRoll = -wallSide * 0.48;
      }
    } else if (hSpd > 1.2) {
      targetPitch = -Math.min(0.28, hSpd * 0.016);
      targetRoll = THREE.MathUtils.clamp(-yawRate * 0.06, -0.22, 0.22);
    }

    const dampK = 1 - Math.exp(-11 * safeDt);
    smoothPitch += (targetPitch - smoothPitch) * dampK;
    smoothRoll += (targetRoll - smoothRoll) * dampK;
    bodyTilt.rotation.set(smoothPitch, 0, smoothRoll);

    if (isDodging) {
      // Crisp 360-degree aerial barrel roll / front-back flip in chosen dodge direction!
      const dur = Math.max(0.12, P.dodgeDuration || 0.38);
      const p = THREE.MathUtils.clamp(1.0 - P.dodgeTimer / dur, 0, 1);
      const spinEase = p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) * 0.5;
      const rollDir = P.dodgeRollDir || 0;
      const flipDir = P.dodgeFlipDir || 0;
      spinGroup.rotation.y *= Math.exp(-16 * safeDt);
      if (rollDir !== 0 && flipDir === 0) {
        spinGroup.rotation.z = -rollDir * spinEase * Math.PI * 2.0;
        spinGroup.rotation.x *= Math.exp(-16 * safeDt);
      } else if (flipDir !== 0 && rollDir === 0) {
        spinGroup.rotation.x = -flipDir * spinEase * Math.PI * 2.0;
        spinGroup.rotation.z *= Math.exp(-16 * safeDt);
      } else if (rollDir !== 0 && flipDir !== 0) {
        spinGroup.rotation.z = -rollDir * spinEase * Math.PI * 2.0;
        spinGroup.rotation.x = -flipDir * spinEase * Math.PI * 1.4;
      } else {
        spinGroup.rotation.z = -spinEase * Math.PI * 2.0;
      }
      spinAngle = 0;
    } else if (isSpinning) {
      spinAngle += safeDt * 25.0;
      spinGroup.rotation.y = spinAngle;
      spinGroup.rotation.z = Math.sin(spinAngle * 0.5) * 0.22;
      spinGroup.rotation.x *= Math.exp(-14 * safeDt);
    } else {
      spinAngle = dampAngle(spinAngle, 0, 14, safeDt);
      spinGroup.rotation.y = spinAngle;
      spinGroup.rotation.z *= Math.exp(-14 * safeDt);
      spinGroup.rotation.x *= Math.exp(-14 * safeDt);
    }

    if (slashTimer > 0) slashTimer = Math.max(0, slashTimer - safeDt);

    // Landing impact detection (absorbs fall momentum with superhero landing crouch!)
    if (!prevOnGround && P.onGround && !isWireActive) {
      const impactSpd = Math.max(0, -prevVy);
      if (impactSpd > 6.5) {
        landingStrength = THREE.MathUtils.clamp((impactSpd - 5) / 26, 0.25, 1.0);
        landingTimer = 0.26 + landingStrength * 0.16;
      }
    }
    prevOnGround = Boolean(P.onGround);
    prevVy = P.vy || 0;
    if (landingTimer > 0) landingTimer = Math.max(0, landingTimer - safeDt);

    // Wire launch tactile recoil kick (0..0.18s after firing either wire)
    const ageL = P.wireL?.active && P.wireL.fireTime ? Math.max(0, time - P.wireL.fireTime) : 9;
    const ageR = P.wireR?.active && P.wireR.fireTime ? Math.max(0, time - P.wireR.fireTime) : 9;
    const wireRecoilAge = Math.min(ageL, ageR);
    const wireRecoil = wireRecoilAge < 0.18 ? Math.sin((1 - wireRecoilAge / 0.18) * Math.PI) : 0;

    let pelvisBob = 0;
    let pelvisRoll = 0;
    let torsoTwistY = 0;
    let torsoLeanX = 0;
    let torsoRollZ = 0;
    let headPitchTarget = 0;
    let armLX = 0, armLY = 0, armLZ = -0.22, elbowLX = 0.35;
    let armRX = 0, armRY = 0, armRZ = 0.22, elbowRX = 0.35;
    let legLX = 0, legLZ = 0, kneeLX = -0.06;
    let legRX = 0, legRZ = 0, kneeRX = -0.06;

    const hzType = P.hazard?.type || null;

    if (P.downed) {
      // Dramatic downed posture on cobblestones awaiting teammate revive!
      const pant = Math.sin(time * 5.0);
      pelvisBob = -0.68;
      torsoLeanX = 1.42 + pant * 0.04;
      torsoRollZ = 0.24;
      armLX = 0.45; armLZ = -0.78; elbowLX = 0.65;
      armRX = 0.32; armRZ = 0.85; elbowRX = 0.72;
      legLX = -0.25; kneeLX = -0.55;
      legRX = 0.15; kneeRX = -0.28;
      headPitchTarget = -0.35;
    } else if (hzType === 'grabbed') {
      // Struggling desperately inside a Titan's clenched fist!
      const thrash = Math.sin(time * 24.0);
      const thrash2 = Math.cos(time * 19.0);
      torsoTwistY = thrash * 0.38;
      torsoLeanX = -0.18 + thrash2 * 0.12;
      armLX = 1.35 + thrash * 0.55; armLZ = -0.85; elbowLX = 0.75;
      armRX = 1.35 - thrash * 0.55; armRZ = 0.85; elbowRX = 0.75;
      legLX = 0.45 + thrash2 * 0.65; kneeLX = -1.15;
      legRX = 0.45 - thrash2 * 0.65; kneeRX = -1.15;
    } else if (hzType === 'wire_grabbed') {
      // Pulled taut by snatched wire while reaching to sever it!
      const pullVib = Math.sin(time * 28.0) * 0.08;
      torsoLeanX = -0.55;
      torsoTwistY = 0.45;
      armRX = 1.45 + pullVib; armRZ = 0.35; elbowRX = 0.35;
      armLX = -0.45; armLZ = -0.95; elbowLX = 0.45;
      legLX = -0.55; kneeLX = -0.35;
      legRX = -0.35; kneeRX = -0.65;
    } else if (isDodging) {
      // Compact athletic tuck pose during 360-degree aerial barrel roll / flip!
      torsoLeanX = -0.58;
      torsoTwistY = (P.dodgeRollDir || 0) * 0.35;
      armLX = 0.72; armLZ = -0.38; elbowLX = 1.35;
      armRX = 0.72; armRZ = 0.38; elbowRX = 1.35;
      legLX = 1.22; kneeLX = -1.82;
      legRX = 1.02; kneeRX = -1.72;
    } else if (isSpinning) {
      torsoLeanX = -0.36;
      armLX = 0.15; armLZ = -1.48; elbowLX = 0.12;
      armRX = 0.15; armRZ = 1.48; elbowRX = 0.12;
      legLX = 0.72; kneeLX = -1.18;
      legRX = -0.25; kneeRX = -0.95;
    } else if (isAir) {
      // 4-Phase Dynamic ODM Aerial Motion (Climb / High-Speed Wing-Sweep / Dive / Wall-Run)!
      const airSway = Math.sin(time * 5.6) * 0.055;
      const climbT = THREE.MathUtils.clamp((P.vy - 3) / 18, 0, 1);
      const diveT = THREE.MathUtils.clamp((-P.vy - 5) / 22, 0, 1);
      const fastT = THREE.MathUtils.clamp((totalSpd - 16) / 28, 0, 1);
      const bankSign = THREE.MathUtils.clamp(-latVel * 0.045, -1, 1);

      pelvisBob = Math.sin(time * 4.4) * 0.025 + wireRecoil * 0.05;
      torsoLeanX = -0.14 - fastT * 0.32 - diveT * 0.28 + climbT * 0.20 - wireRecoil * 0.18;
      torsoTwistY = bankSign * 0.32;
      torsoRollZ = bankSign * 0.16;
      headPitchTarget = 0.18 + fastT * 0.16 + diveT * 0.24 - climbT * 0.18;

      if (P.wallRunning) {
        runPhase += safeDt * (13.0 + totalSpd * 0.28);
        const s = Math.sin(runPhase);
        const c = Math.cos(runPhase);
        pelvisBob = Math.abs(c) * 0.045;
        torsoTwistY = s * 0.24;
        legLX = s * 0.92; legRX = -s * 0.92;
        kneeLX = -Math.max(0.15, -c * 0.95 + 0.52);
        kneeRX = -Math.max(0.15, c * 0.95 + 0.52);
      } else if (diveT > 0.35) {
        // Aggressive hawk-dive pose: legs streamlined straight back, blades swept wide!
        legLX = -0.58 - diveT * 0.32 + airSway; kneeLX = -0.42;
        legRX = -0.42 - diveT * 0.28 - airSway; kneeRX = -0.68;
      } else if (climbT > 0.35) {
        // Heroic upward winch climb: lead knee tucked high, trailing leg extended!
        legLX = 0.88 * climbT + 0.25; kneeLX = -(1.45 * climbT + 0.45);
        legRX = -0.45 * climbT - 0.12; kneeRX = -0.42;
      } else {
        // Signature Survey Corps aerodynamic swing stance (asymmetrical knees + lateral bank!)
        legLX = 0.56 - fastT * 0.36 + airSway; kneeLX = -(1.18 - fastT * 0.22);
        legRX = -0.22 - fastT * 0.32 - airSway; kneeRX = -(0.65 + fastT * 0.18);
        legLZ = -0.06 + bankSign * 0.12;
        legRZ = 0.06 + bankSign * 0.12;
      }

      if (activeWeapon === 1) {
        // Thunder Spear: twin launchers braced forward on forearms
        armLX = 0.78 + climbT * 0.15; armLZ = -0.24; elbowLX = 0.58;
        armRX = 0.78 + climbT * 0.15; armRZ = 0.24; elbowRX = 0.58;
      } else if (activeWeapon === 2) {
        // Greatblade: heavy blade swept back over right shoulder, left arm balances
        armRX = -0.78 - fastT * 0.25; armRZ = 0.42 + fastT * 0.22; elbowRX = 0.22;
        armLX = -0.42 + bankSign * 0.25; armLZ = -0.55 - fastT * 0.25; elbowLX = 0.38;
      } else {
        // Dual Blades: swept back like swept-wing jet fighters at high speed!
        const wingSweep = fastT * 0.48 + diveT * 0.28 + wireRecoil * 0.22;
        armLX = -0.68 - wingSweep + airSway; armLZ = -0.42 - wingSweep * 0.95; elbowLX = 0.28 - fastT * 0.14;
        armRX = -0.68 - wingSweep - airSway; armRZ = 0.42 + wingSweep * 0.95; elbowRX = 0.28 - fastT * 0.14;
      }
    } else if (hSpd > 0.85) {
      // Athletic Ground Run / Full Sprint with hip contrapposto & weapon-specific arm carriage!
      const sprintT = THREE.MathUtils.clamp((hSpd - 6) / 8, 0, 1);
      runPhase += safeDt * (6.8 + hSpd * 0.64);
      const s = Math.sin(runPhase);
      const c = Math.cos(runPhase);
      pelvisBob = Math.abs(c) * (0.048 + sprintT * 0.025) - 0.028;
      pelvisRoll = s * (0.06 + sprintT * 0.04);
      torsoTwistY = s * (0.18 + sprintT * 0.10);
      torsoLeanX = -0.14 - sprintT * 0.18;
      headPitchTarget = 0.10 + sprintT * 0.12;
      legLX = s * (0.78 + sprintT * 0.24);
      legRX = -s * (0.78 + sprintT * 0.24);
      kneeLX = -Math.max(0.08, (-c * 0.62 + 0.52) * (s < 0.2 ? 1.15 : 0.48));
      kneeRX = -Math.max(0.08, (c * 0.62 + 0.52) * (s > -0.2 ? 1.15 : 0.48));
      if (activeWeapon === 2) {
        armLX = -0.28 - s * 0.48; armLZ = -0.28; elbowLX = 0.52;
        armRX = -0.72 + s * 0.16; armRZ = 0.34; elbowRX = 0.24;
      } else {
        armLX = -0.42 - sprintT * 0.25 - s * 0.42; armLZ = -0.28 - sprintT * 0.12; elbowLX = 0.46;
        armRX = -0.42 - sprintT * 0.25 + s * 0.42; armRZ = 0.28 + sprintT * 0.12; elbowRX = 0.46;
      }
    } else {
      // Alive Combat-Ready Idle Stance (subtle breathing, weight shift & weapon poise!)
      const breath = Math.sin(time * 2.4);
      const shift = Math.sin(time * 1.15);
      pelvisBob = breath * 0.016;
      pelvisRoll = shift * 0.022;
      torsoLeanX = -0.05 + breath * 0.015;
      torsoTwistY = -0.14 + shift * 0.04;
      legLX = 0.12; legLZ = -0.05; kneeLX = -0.16;
      legRX = -0.14; legRZ = 0.06; kneeRX = -0.18;
      if (activeWeapon === 1) {
        armLX = 0.32 + breath * 0.03; armLZ = -0.26; elbowLX = 0.68;
        armRX = 0.32 - breath * 0.03; armRZ = 0.26; elbowRX = 0.68;
      } else if (activeWeapon === 2) {
        armLX = -0.18 + breath * 0.03; armLZ = -0.28; elbowLX = 0.45;
        armRX = -0.58 + breath * 0.02; armRZ = 0.32; elbowRX = 0.22;
      } else {
        armLX = -0.22 + breath * 0.03; armLZ = -0.30; elbowLX = 0.48;
        armRX = -0.26 - breath * 0.03; armRZ = 0.32; elbowRX = 0.52;
      }
    }

    // Additive Superhero Landing Impact Squash & Spring Recovery!
    if (landingTimer > 0 && !isAir && !P.downed) {
      const lp = Math.sin(Math.min(1, landingTimer / 0.34) * Math.PI);
      const str = lp * landingStrength;
      pelvisBob -= str * 0.28;
      torsoLeanX -= str * 0.38;
      legLX += str * 0.62;
      legRX += str * 0.48;
      kneeLX -= str * 1.15;
      kneeRX -= str * 0.98;
      armLX += str * 0.35;
      armLZ -= str * 0.35;
      armRX -= str * 0.25;
      armRZ += str * 0.35;
    }

    // Precision 3-Hit Dual Blade Combo / Heavy Greatblade Cleave / Thunder Spear Recoil!
    if (slashTimer > 0 && !P.downed) {
      const p = 1.0 - slashTimer / slashDuration;
      // Snappy ease-out attack curve: quick anticipation -> explosive cleave -> clean follow-through!
      const snap = p < 0.22 ? (p / 0.22) * 0.15 : 0.15 + Math.pow((p - 0.22) / 0.78, 0.58) * 0.85;
      const swing = Math.sin(snap * Math.PI);
      const sweep = (snap - 0.5) * 2.0;

      if (slashWeaponIdx === 1) {
        // Thunder Spear: firm dual-arm fire & sharp recoil kick
        const recoil = Math.exp(-p * 6.5) * Math.sin(p * Math.PI * 1.5);
        torsoLeanX = -0.06 + recoil * 0.28;
        armLX = 1.42 - recoil * 0.45; armLZ = -0.14; elbowLX = 0.18 + recoil * 0.35;
        armRX = 1.42 - recoil * 0.45; armRZ = 0.14; elbowRX = 0.18 + recoil * 0.35;
      } else if (slashWeaponIdx === 2) {
        // Greatblade: dramatic torso windup -> massive diagonal titan-severing cleave!
        torsoTwistY = -1.25 + snap * 2.45;
        torsoLeanX = -0.28 - swing * 0.34;
        torsoRollZ = sweep * 0.28;
        armRX = 1.85 - snap * 2.75; armRY = -0.68 + snap * 1.45; armRZ = 0.65 + swing * 0.55; elbowRX = 0.14;
        armLX = 0.62 - snap * 0.85; armLZ = -0.58; elbowLX = 0.65;
      } else if (slashComboIdx === 0) {
        // Combo 1: Right diagonal downward cleave + left reverse counter!
        torsoTwistY = -0.85 + snap * 1.85;
        torsoLeanX = -0.32 - swing * 0.18;
        torsoRollZ = 0.22 * swing;
        armRX = 1.65 - snap * 2.45; armRY = -0.55 + snap * 1.15; armRZ = 0.95; elbowRX = 0.10;
        armLX = -0.55 + snap * 0.85; armLZ = -0.85; elbowLX = 0.42;
      } else if (slashComboIdx === 1) {
        // Combo 2: Left rising cross-slash + body counter-twist!
        torsoTwistY = 0.85 - snap * 1.85;
        torsoLeanX = -0.26 - swing * 0.18;
        torsoRollZ = -0.22 * swing;
        armLX = -0.55 + snap * 2.25; armLY = 0.55 - snap * 1.15; armLZ = -0.98; elbowLX = 0.10;
        armRX = -0.45 - snap * 0.55; armRZ = 0.88; elbowRX = 0.35;
      } else {
        // Combo 3: Signature Levi/Mikasa Twin-Blade X-CROSS SCISSOR CLEAVE!!
        const spread = p < 0.24 ? 1.45 : THREE.MathUtils.lerp(1.45, -0.38, (p - 0.24) / 0.76);
        torsoTwistY = 0;
        torsoLeanX = -0.42 - swing * 0.26;
        armRX = 1.25 - snap * 1.95; armRY = -0.35 + snap * 0.95; armRZ = spread; elbowRX = 0.08;
        armLX = 1.25 - snap * 1.95; armLY = 0.35 - snap * 0.95; armLZ = -spread; elbowLX = 0.08;
      }
    }

    // Dynamic Head Look-At Tracking (naturally tracks camera aim / turn direction!)
    let headYawTarget = 0;
    if (!P.downed && !isDodging && !isSpinning) {
      const aimDiff = Math.atan2(Math.sin((state.camYaw || 0) - smoothYaw), Math.cos((state.camYaw || 0) - smoothYaw));
      headYawTarget = THREE.MathUtils.clamp(aimDiff * 0.65 - torsoTwistY * 0.45, -0.72, 0.72);
      headPitchTarget += THREE.MathUtils.clamp(-(state.camPitch || 0) * 0.45, -0.38, 0.38);
    }

    const poseLerp = 1 - Math.exp(-20 * safeDt);
    const headLerp = 1 - Math.exp(-14 * safeDt);
    pelvisGroup.position.y += (0.92 + pelvisBob - pelvisGroup.position.y) * poseLerp;
    pelvisRollSmooth += (pelvisRoll - pelvisRollSmooth) * poseLerp;
    pelvisGroup.rotation.z = pelvisRollSmooth;

    torsoGroup.rotation.y += (torsoTwistY - torsoGroup.rotation.y) * poseLerp;
    torsoGroup.rotation.x += (torsoLeanX - torsoGroup.rotation.x) * poseLerp;
    torsoRollSmooth += (torsoRollZ - torsoRollSmooth) * poseLerp;
    torsoGroup.rotation.z = torsoRollSmooth;

    headYawSmooth += (headYawTarget - headYawSmooth) * headLerp;
    headPitchSmooth += (headPitchTarget - headPitchSmooth) * headLerp;
    headGroup.rotation.y = headYawSmooth;
    headGroup.rotation.x = headPitchSmooth;

    armL.shoulderPivot.rotation.x += (armLX - armL.shoulderPivot.rotation.x) * poseLerp;
    armL.shoulderPivot.rotation.y += (armLY - armL.shoulderPivot.rotation.y) * poseLerp;
    armL.shoulderPivot.rotation.z += (armLZ - armL.shoulderPivot.rotation.z) * poseLerp;
    armL.elbowPivot.rotation.x += (elbowLX - armL.elbowPivot.rotation.x) * poseLerp;

    armR.shoulderPivot.rotation.x += (armRX - armR.shoulderPivot.rotation.x) * poseLerp;
    armR.shoulderPivot.rotation.y += (armRY - armR.shoulderPivot.rotation.y) * poseLerp;
    armR.shoulderPivot.rotation.z += (armRZ - armR.shoulderPivot.rotation.z) * poseLerp;
    armR.elbowPivot.rotation.x += (elbowRX - armR.elbowPivot.rotation.x) * poseLerp;

    legL.hipPivot.rotation.x += (legLX - legL.hipPivot.rotation.x) * poseLerp;
    legL.hipPivot.rotation.z += (legLZ - legL.hipPivot.rotation.z) * poseLerp;
    legL.kneePivot.rotation.x += (kneeLX - legL.kneePivot.rotation.x) * poseLerp;
    legR.hipPivot.rotation.x += (legRX - legR.hipPivot.rotation.x) * poseLerp;
    legR.hipPivot.rotation.z += (legRZ - legR.hipPivot.rotation.z) * poseLerp;
    legR.kneePivot.rotation.x += (kneeRX - legR.kneePivot.rotation.x) * poseLerp;

    // Articulated Voxel Cape Billow (Zero geometry mutation, blazing fast!)
    const spdNorm = Math.min(1.0, totalSpd / 42.0);
    const capeLift = 0.12 + spdNorm * 1.08 + THREE.MathUtils.clamp(-P.vy * 0.02, -0.28, 0.32);
    const capeFlutter = Math.sin(time * (6.0 + spdNorm * 15.0)) * (0.04 + spdNorm * 0.16);
    const capeSide = THREE.MathUtils.clamp(yawRate * 0.10 - smoothRoll * 0.45, -0.55, 0.55);
    capeRoot.rotation.x += (capeLift + capeFlutter - capeRoot.rotation.x) * poseLerp;
    capeRoot.rotation.z += (capeSide - capeRoot.rotation.z) * poseLerp;
    capeLowerPivot.rotation.x = Math.sin(time * (7.5 + spdNorm * 18.0) - 0.9) * (0.08 + spdNorm * 0.28) + spdNorm * 0.22;

    const glintTarget = isOverdrive
      ? 2.8
      : isSpinning
        ? 2.4
        : slashTimer > 0
          ? 2.1
          : 0.35 + Math.min(0.95, totalSpd * 0.018);
    bladeGlintMat.emissiveIntensity += (glintTarget - bladeGlintMat.emissiveIntensity) * poseLerp;
    bladeGlintMat.emissive.setHex(isOverdrive ? 0xffd24a : 0x7adfff);

    // High-speed aerodynamic blade vapor trails (> 90 km/h = 25 m/s!)
    const bladeTrailTarget =
      activeWeapon === 0 && (totalSpd > 25 || isSpinning || slashTimer > 0)
        ? Math.min(0.58, (totalSpd - 20) * 0.014 + (slashTimer > 0 ? 0.35 : 0) + (isOverdrive ? 0.25 : 0))
        : 0;
    bladeTrailMat.opacity += (bladeTrailTarget - bladeTrailMat.opacity) * poseLerp;
    bladeTrailMat.color.setHex(isOverdrive ? 0xffe285 : 0x9cf0ff);

    // Live hip gas canister pressure LED bar (cyan -> amber -> pulsing red when low!)
    const gasRatio = THREE.MathUtils.clamp((P.gas || 0) / Math.max(1, P.maxGas || 100), 0.04, 1.0);
    for (let gi = 0; gi < gasGaugeBars.length; gi++) {
      gasGaugeBars[gi].scale.z = gasRatio;
    }
    if (gasRatio < 0.22) {
      gasGaugeMat.color.setHex(Math.sin(time * 18) > 0 ? 0xff3b5c : 0x55111c);
    } else if (isOverdrive) {
      gasGaugeMat.color.setHex(0xffd24a);
    } else {
      gasGaugeMat.color.setHex(0x38d9ff);
    }

    // Spin hip wire winch drums actively while wires are deployed / reeling in!
    if (winchDrumL && P.wireL?.active) winchDrumL.rotation.x += safeDt * (18 + totalSpd * 0.6);
    if (winchDrumR && P.wireR?.active) winchDrumR.rotation.x += safeDt * (18 + totalSpd * 0.6);

    // Counter-rotating ODM Turbine + Mach Boost Plume + Side Attitude-Control Thrusters!
    const isBoosting = !!(
      (state.keys && state.keys['Space'] && P.gas > 0.5 && (isAir || isWireActive)) ||
      isSpinning ||
      isDodging ||
      isOverdrive ||
      (isAir && totalSpd > 38)
    );
    boostBlend += ((isBoosting ? 1.0 : 0.0) - boostBlend) * (1 - Math.exp(-14 * safeDt));
    const rotorSpd = 4.0 + boostBlend * (isOverdrive ? 72.0 : 46.0);
    turbineFan.rotation.z += safeDt * rotorSpd;
    turbineFanInner.rotation.z -= safeDt * rotorSpd * 1.35;
    jetOuterMat.color.setHex(isOverdrive ? 0xffb830 : isDodging ? 0x5efce8 : 0x38d8ff);
    if (boostBlend > 0.04) {
      gasJetGroup.visible = true;
      const flicker = 0.85 + Math.sin(time * 55.0) * 0.15;
      const odScale = isOverdrive ? 1.48 : isDodging ? 1.35 : 1.0;
      gasJetGroup.scale.set(
        (0.75 + boostBlend * 0.45) * (isOverdrive ? 1.25 : 1.0),
        (0.75 + boostBlend * 0.45) * (isOverdrive ? 1.25 : 1.0),
        boostBlend * (0.9 + Math.min(0.68, totalSpd * 0.015)) * flicker * odScale
      );
      jetOuterMat.opacity = 0.62 * boostBlend;
      jetInnerMat.opacity = 0.94 * boostBlend;
    } else {
      gasJetGroup.visible = false;
    }

    // Side attitude thruster jets fire opposite to lateral bank / barrel-roll direction!
    const bankRight =
      (isDodging && P.dodgeRollDir > 0) || (isAir && state.keys && (state.keys['KeyD'] || state.keys['ArrowRight']));
    const bankLeft =
      (isDodging && P.dodgeRollDir < 0) || (isAir && state.keys && (state.keys['KeyA'] || state.keys['ArrowLeft']));
    const sideFlicker = 0.8 + Math.sin(time * 62) * 0.2;
    if (bankRight && (P.gas > 0.5 || isOverdrive)) {
      sideJetL.visible = true;
      sideJetL.scale.set(1, sideFlicker * (isDodging ? 1.45 : 0.9), 1);
      sideJetMatL.opacity = isDodging ? 0.85 : 0.48;
    } else {
      sideJetL.visible = false;
    }
    if (bankLeft && (P.gas > 0.5 || isOverdrive)) {
      sideJetR.visible = true;
      sideJetR.scale.set(1, sideFlicker * (isDodging ? 1.45 : 0.9), 1);
      sideJetMatR.opacity = isDodging ? 0.85 : 0.48;
    } else {
      sideJetR.visible = false;
    }

    if (root.visible) {
      root.updateMatrixWorld(true);
      winchL.getWorldPosition(_origL);
      winchR.getWorldPosition(_origR);
      updateWireVisual(
        P.wireL,
        _origL,
        wireMeshL,
        wireMatL,
        anchorMeshL,
        muzzleFlashL,
        muzzleFlashMatL,
        time,
        totalSpd,
        isOverdrive
      );
      updateWireVisual(
        P.wireR,
        _origR,
        wireMeshR,
        wireMatR,
        anchorMeshR,
        muzzleFlashR,
        muzzleFlashMatR,
        time,
        totalSpd,
        isOverdrive
      );
    } else {
      wireMeshL.visible = false;
      wireMeshR.visible = false;
      anchorMeshL.visible = false;
      anchorMeshR.visible = false;
      if (muzzleFlashL) muzzleFlashL.visible = false;
      if (muzzleFlashR) muzzleFlashR.visible = false;
    }
  }

  return {
    root,
    setWeapon,
    triggerSlashPose,
    update,
    getWireOrigins,
  };
}
