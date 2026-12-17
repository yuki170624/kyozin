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
  anchor.add(makeBox(0.11, 0.11, 0.22, metalMat, 0, 0, 0));
  anchor.add(makeBox(0.08, 0.08, 0.22, tipMat, 0, 0, 0.16));

  const prongGeo = new THREE.BoxGeometry(0.04, 0.04, 0.20);
  for (let i = 0; i < 4; i++) {
    const angle = (i / 4) * Math.PI * 2 + Math.PI * 0.25;
    const p = new THREE.Mesh(prongGeo, metalMat);
    p.position.set(Math.cos(angle) * 0.08, Math.sin(angle) * 0.08, -0.02);
    p.rotation.z = angle;
    p.rotation.x = 0.55;
    anchor.add(p);
  }

  const sparkRing = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.28, 0.06), glowMat);
  sparkRing.visible = false;
  anchor.add(sparkRing);
  anchor.userData.sparkRing = sparkRing;
  anchor.visible = false;
  return anchor;
}

function createSteelWireMesh(wireMat) {
  const segs = 12;
  const geo = new THREE.CylinderGeometry(0.024, 0.024, 1.0, 4, segs, false);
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

  const wireMat = new THREE.MeshStandardMaterial({
    color: 0xdce6f2,
    emissive: 0x456078,
    emissiveIntensity: 0.55,
    roughness: 0.22,
    metalness: 0.92,
  });
  const anchorGlowMat = new THREE.MeshBasicMaterial({
    color: 0xfff0b0,
    transparent: true,
    opacity: 0.9,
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

  for (const side of [-1, 1]) {
    const hipPack = new THREE.Group();
    hipPack.position.set(side * 0.28, -0.04, 0.05);
    hipPack.rotation.set(0.32, side * 0.08, side * 0.08);
    odmGroup.add(hipPack);

    // Blocky angular blade holster box
    hipPack.add(makeBox(0.11, 0.16, 0.72, odmBoxMat, 0, 0, 0.08, true));
    // Spare blade steel tips peeking out
    hipPack.add(makeBox(0.08, 0.11, 0.08, steelMat, 0, 0, -0.29));
    // Silver gas canister block mounted above holster
    hipPack.add(makeBox(0.09, 0.09, 0.52, steelMat, side * 0.04, 0.10, 0.10));
    // Winch barrel nozzle
    hipPack.add(makeBox(0.07, 0.07, 0.14, odmDarkMat, side * 0.05, 0.08, -0.20));

    const wNode = side < 0 ? winchL : winchR;
    wNode.position.set(side * 0.05, 0.08, -0.28);
    hipPack.add(wNode);
  }

  // Lower-Back ODM Turbine Housing + Spinning Voxel Rotor + Voxel Boost Plume
  const turbineGroup = new THREE.Group();
  turbineGroup.position.set(0, 0.04, 0.22);
  odmGroup.add(turbineGroup);

  turbineGroup.add(makeBox(0.24, 0.20, 0.18, odmDarkMat, 0, 0, 0, true));
  turbineGroup.add(makeBox(0.16, 0.16, 0.06, brassMat, 0, 0, 0.09));

  const turbineFan = new THREE.Group();
  turbineFan.position.set(0, 0, 0.13);
  turbineFan.add(makeBox(0.15, 0.04, 0.03, steelMat));
  turbineFan.add(makeBox(0.04, 0.15, 0.03, steelMat));
  turbineGroup.add(turbineFan);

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
  const jetOuter = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.18, 1.35), jetOuterMat);
  jetOuter.position.z = 0.68;
  const jetInner = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.09, 0.85), jetInnerMat);
  jetInner.position.z = 0.44;
  gasJetGroup.add(jetOuter, jetInner);
  turbineGroup.add(gasJetGroup);

  // =========================================================================
  // ARTICULATED VOXEL ARMS & 3 VOXEL WEAPON MODELS
  // =========================================================================
  function buildVoxelWeaponSet(isRight) {
    // 0: Ultrahard Voxel Blade
    const wBlade = new THREE.Group();
    wBlade.add(makeBox(0.05, 0.14, 0.06, odmDarkMat, 0, -0.02, 0));
    wBlade.add(makeBox(0.035, 0.05, 0.18, odmBoxMat, 0, 0.04, -0.06));
    wBlade.add(makeBox(0.024, 0.065, 1.06, bladeGlintMat, 0, 0.04, -0.66));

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
  // WORLD-SPACE 3D STEEL ODM WIRES & 4-PRONGED VOXEL ANCHORS
  // =========================================================================
  const wireMeshL = createSteelWireMesh(wireMat);
  const wireMeshR = createSteelWireMesh(wireMat);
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

  const _origL = new THREE.Vector3();
  const _origR = new THREE.Vector3();
  const _anchorPos = new THREE.Vector3();
  const _wireDir = new THREE.Vector3();
  const _upAxis = new THREE.Vector3(0, 1, 0);
  const _quat = new THREE.Quaternion();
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

  function triggerSlashPose(weaponIdx = activeWeapon, combo = 0) {
    slashWeaponIdx = weaponIdx;
    slashComboIdx = combo % 3;
    slashDuration = weaponIdx === 2 ? 0.36 : weaponIdx === 1 ? 0.24 : 0.26;
    slashTimer = slashDuration;
  }

  function getWireOrigins() {
    root.updateMatrixWorld(true);
    winchL.getWorldPosition(_origL);
    winchR.getWorldPosition(_origR);
    return { left: _origL, right: _origR, L: _origL, R: _origR };
  }

  function updateWireVisual(wireState, origin, wireMesh, anchorMesh, time) {
    if (!wireState || !wireState.active) {
      wireMesh.visible = false;
      anchorMesh.visible = false;
      return;
    }

    _anchorPos.set(wireState.x, wireState.y, wireState.z);
    _wireDir.subVectors(_anchorPos, origin);
    const dist = _wireDir.length();
    if (dist < 0.08) {
      wireMesh.visible = false;
      anchorMesh.visible = false;
      return;
    }

    wireMesh.visible = true;
    anchorMesh.visible = true;

    wireMesh.position.copy(origin);
    _wireDir.divideScalar(dist);
    _quat.setFromUnitVectors(_upAxis, _wireDir);
    wireMesh.quaternion.copy(_quat);

    const thicknessBoost = 1.0 + Math.min(1.15, dist * 0.012);
    wireMesh.scale.set(thicknessBoost, dist, thicknessBoost);

    const fireAge = wireState.fireTime ? Math.max(0, time - wireState.fireTime) : 1.0;
    const whipAmp = fireAge < 0.38 ? Math.exp(-fireAge * 9.0) * Math.min(0.42, dist * 0.02) : 0.0;

    const posAttr = wireMesh.geometry.attributes.position;
    const basePos = wireMesh.geometry.userData.basePos;
    if (whipAmp > 0.002) {
      const invT = 1.0 / thicknessBoost;
      for (let i = 0; i < posAttr.count; i++) {
        const bx = basePos[i * 3];
        const by = basePos[i * 3 + 1];
        const bz = basePos[i * 3 + 2];
        const env = Math.sin(by * Math.PI);
        const wave = Math.sin(by * Math.PI * 3.0 - fireAge * 48.0) * env * whipAmp * invT;
        posAttr.setXYZ(i, bx + wave, by, bz);
      }
      posAttr.needsUpdate = true;
    } else if (wireMesh.userData.wasWhipping) {
      posAttr.array.set(basePos);
      posAttr.needsUpdate = true;
    }
    wireMesh.userData.wasWhipping = whipAmp > 0.002;

    anchorMesh.position.copy(_anchorPos);
    anchorMesh.lookAt(
      _anchorPos.x + _wireDir.x,
      _anchorPos.y + _wireDir.y,
      _anchorPos.z + _wireDir.z
    );

    const sparkRing = anchorMesh.userData.sparkRing;
    if (sparkRing) {
      if (fireAge < 0.22) {
        sparkRing.visible = true;
        sparkRing.scale.setScalar(0.8 + fireAge * 4.6);
        anchorGlowMat.opacity = Math.max(0, 1.0 - fireAge / 0.22);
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

    let pelvisBob = 0;
    let torsoTwistY = 0;
    let torsoLeanX = 0;
    let armLX = 0, armLY = 0, armLZ = -0.22, elbowLX = 0.35;
    let armRX = 0, armRY = 0, armRZ = 0.22, elbowRX = 0.35;
    let legLX = 0, kneeLX = -0.06;
    let legRX = 0, kneeRX = -0.06;

    if (isDodging) {
      // Compact aerodynamic aerial tuck pose during barrel roll / flip!
      torsoLeanX = -0.52;
      armLX = 0.65; armLZ = -0.35; elbowLX = 1.25;
      armRX = 0.65; armRZ = 0.35; elbowRX = 1.25;
      legLX = 1.15; kneeLX = -1.75;
      legRX = 0.95; kneeRX = -1.65;
    } else if (isSpinning) {
      torsoLeanX = -0.32;
      armLX = 0.15; armLZ = -1.42; elbowLX = 0.15;
      armRX = 0.15; armRZ = 1.42; elbowRX = 0.15;
      legLX = 0.65; kneeLX = -1.12;
      legRX = -0.25; kneeRX = -0.92;
    } else if (isAir) {
      const airSway = Math.sin(time * 5.2) * 0.06;
      pelvisBob = Math.sin(time * 4.0) * 0.025;
      torsoLeanX = -0.16;
      if (P.wallRunning) {
        runPhase += safeDt * 14.0;
        const s = Math.sin(runPhase);
        legLX = s * 0.85; legRX = -s * 0.85;
        kneeLX = -Math.max(0.15, -Math.cos(runPhase) * 0.9 + 0.5);
        kneeRX = -Math.max(0.15, Math.cos(runPhase) * 0.9 + 0.5);
      } else {
        legLX = 0.52 + airSway; kneeLX = -(1.15 + airSway * 0.5);
        legRX = -0.18 - airSway; kneeRX = -(0.60 - airSway * 0.5);
      }
      if (activeWeapon === 1) {
        armLX = 0.72; armLZ = -0.26; elbowLX = 0.52;
        armRX = 0.72; armRZ = 0.26; elbowRX = 0.52;
      } else if (activeWeapon === 2) {
        armRX = -0.68; armRZ = 0.35; elbowRX = 0.24;
        armLX = -0.45; armLZ = -0.42; elbowLX = 0.40;
      } else {
        armLX = -0.78 + airSway; armLZ = -0.48; elbowLX = 0.25;
        armRX = -0.78 - airSway; armRZ = 0.48; elbowRX = 0.25;
      }
    } else if (hSpd > 0.85) {
      runPhase += safeDt * (6.8 + hSpd * 0.62);
      const s = Math.sin(runPhase);
      const c = Math.cos(runPhase);
      pelvisBob = Math.abs(c) * 0.055 - 0.025;
      torsoTwistY = s * 0.18;
      torsoLeanX = -0.18;
      legLX = s * 0.86; legRX = -s * 0.86;
      kneeLX = -Math.max(0.08, (-c * 0.6 + 0.5) * (s < 0.2 ? 1.1 : 0.45));
      kneeRX = -Math.max(0.08, (c * 0.6 + 0.5) * (s > -0.2 ? 1.1 : 0.45));
      armLX = -0.38 - s * 0.45; armLZ = -0.26; elbowLX = 0.48;
      armRX = -0.38 + s * 0.45; armRZ = 0.26; elbowRX = 0.48;
    } else {
      const breath = Math.sin(time * 2.4);
      pelvisBob = breath * 0.014;
      torsoLeanX = -0.04;
      legLX = 0.08; kneeLX = -0.12;
      legRX = -0.10; kneeRX = -0.14;
      armLX = -0.16 + breath * 0.03; armLZ = -0.26; elbowLX = 0.42;
      armRX = -0.16 - breath * 0.03; armRZ = 0.26; elbowRX = 0.42;
    }

    if (slashTimer > 0) {
      const p = 1.0 - slashTimer / slashDuration;
      const swing = Math.sin(p * Math.PI);
      const sweep = (p - 0.5) * 2.0;
      if (slashWeaponIdx === 1) {
        torsoLeanX = -0.12 + swing * 0.22;
        armLX = 1.35 - swing * 0.35; armLZ = -0.14; elbowLX = 0.18;
        armRX = 1.35 - swing * 0.35; armRZ = 0.14; elbowRX = 0.18;
      } else if (slashWeaponIdx === 2) {
        torsoTwistY = -sweep * 1.15;
        torsoLeanX = -0.25 - swing * 0.25;
        armRX = 1.65 - p * 2.35; armRY = -0.55 + p * 1.15; armRZ = 0.55 + swing * 0.45; elbowRX = 0.15;
        armLX = 0.55; armLZ = -0.45; elbowLX = 0.65;
      } else if (slashComboIdx === 0) {
        torsoTwistY = sweep * 0.95; torsoLeanX = -0.28;
        armRX = 1.45 - p * 2.1; armRY = -sweep * 0.7; armRZ = 0.92; elbowRX = 0.12;
        armLX = 1.15 - p * 1.8; armLY = sweep * 0.5; armLZ = -0.95; elbowLX = 0.15;
      } else {
        torsoTwistY = -sweep * 0.95; torsoLeanX = -0.22;
        armRX = -0.45 + p * 1.95; armRZ = 1.25; elbowRX = 0.1;
        armLX = -0.45 + p * 1.95; armLZ = -1.25; elbowLX = 0.1;
      }
    }

    const poseLerp = 1 - Math.exp(-18 * safeDt);
    pelvisGroup.position.y = 0.92 + pelvisBob;
    torsoGroup.rotation.y += (torsoTwistY - torsoGroup.rotation.y) * poseLerp;
    torsoGroup.rotation.x += (torsoLeanX - torsoGroup.rotation.x) * poseLerp;

    armL.shoulderPivot.rotation.x += (armLX - armL.shoulderPivot.rotation.x) * poseLerp;
    armL.shoulderPivot.rotation.y += (armLY - armL.shoulderPivot.rotation.y) * poseLerp;
    armL.shoulderPivot.rotation.z += (armLZ - armL.shoulderPivot.rotation.z) * poseLerp;
    armL.elbowPivot.rotation.x += (elbowLX - armL.elbowPivot.rotation.x) * poseLerp;

    armR.shoulderPivot.rotation.x += (armRX - armR.shoulderPivot.rotation.x) * poseLerp;
    armR.shoulderPivot.rotation.y += (armRY - armR.shoulderPivot.rotation.y) * poseLerp;
    armR.shoulderPivot.rotation.z += (armRZ - armR.shoulderPivot.rotation.z) * poseLerp;
    armR.elbowPivot.rotation.x += (elbowRX - armR.elbowPivot.rotation.x) * poseLerp;

    legL.hipPivot.rotation.x += (legLX - legL.hipPivot.rotation.x) * poseLerp;
    legL.kneePivot.rotation.x += (kneeLX - legL.kneePivot.rotation.x) * poseLerp;
    legR.hipPivot.rotation.x += (legRX - legR.hipPivot.rotation.x) * poseLerp;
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

    // Voxel Gas Boost Plume & Turbine Spin (Overdrive = supercharged golden-cyan flame!)
    const isBoosting = !!(
      (state.keys && state.keys['Space'] && P.gas > 0.5 && (isAir || isWireActive)) ||
      isSpinning ||
      isDodging ||
      isOverdrive ||
      (isAir && totalSpd > 38)
    );
    boostBlend += ((isBoosting ? 1.0 : 0.0) - boostBlend) * (1 - Math.exp(-14 * safeDt));
    turbineFan.rotation.z += safeDt * (4.0 + boostBlend * (isOverdrive ? 68.0 : 42.0));
    jetOuterMat.color.setHex(isOverdrive ? 0xffb830 : isDodging ? 0x5efce8 : 0x38d8ff);
    if (boostBlend > 0.04) {
      gasJetGroup.visible = true;
      const flicker = 0.85 + Math.sin(time * 55.0) * 0.15;
      const odScale = isOverdrive ? 1.45 : isDodging ? 1.35 : 1.0;
      gasJetGroup.scale.set(
        (0.7 + boostBlend * 0.45) * (isOverdrive ? 1.25 : 1.0),
        (0.7 + boostBlend * 0.45) * (isOverdrive ? 1.25 : 1.0),
        boostBlend * (0.9 + Math.min(0.65, totalSpd * 0.014)) * flicker * odScale
      );
      jetOuterMat.opacity = 0.62 * boostBlend;
      jetInnerMat.opacity = 0.94 * boostBlend;
    } else {
      gasJetGroup.visible = false;
    }

    if (root.visible) {
      root.updateMatrixWorld(true);
      winchL.getWorldPosition(_origL);
      winchR.getWorldPosition(_origR);
      updateWireVisual(P.wireL, _origL, wireMeshL, anchorMeshL, time);
      updateWireVisual(P.wireR, _origR, wireMeshR, anchorMeshR, time);
    } else {
      wireMeshL.visible = false;
      wireMeshR.visible = false;
      anchorMeshL.visible = false;
      anchorMeshR.visible = false;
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
