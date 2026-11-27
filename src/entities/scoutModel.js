import * as THREE from 'three';

/**
 * Resolve a texture entry from texLib whether it is a THREE.Texture directly
 * or a PBR map bundle { map, normalMap, roughnessMap, bumpMap }.
 */
function resolveTex(entry) {
  if (!entry) return { map: null, normalMap: null, roughnessMap: null, bumpMap: null };
  if (entry.isTexture) return { map: entry, normalMap: null, roughnessMap: null, bumpMap: null };
  return {
    map: entry.map || null,
    normalMap: entry.normalMap || null,
    roughnessMap: entry.roughnessMap || null,
    bumpMap: entry.bumpMap || null,
  };
}

/**
 * Procedural fallback Survey Corps Wings of Freedom emerald cape texture
 * used only if texLib.scoutCape is not provided.
 */
function createFallbackCapeTexture() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 640;
  const ctx = c.getContext('2d');

  // Rich emerald wool weave gradient
  const grad = ctx.createLinearGradient(0, 0, 0, 640);
  grad.addColorStop(0, '#164b33');
  grad.addColorStop(0.65, '#13422c');
  grad.addColorStop(1, '#0c2d1e');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 640);

  // Subtle woven fabric grain
  ctx.strokeStyle = 'rgba(255,255,255,0.035)';
  ctx.lineWidth = 1;
  for (let y = 0; y < 640; y += 6) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(512, y);
    ctx.stroke();
  }
  for (let x = 0; x < 512; x += 8) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, 640);
    ctx.stroke();
  }

  // Dark stitched hem border
  ctx.strokeStyle = 'rgba(8, 22, 14, 0.75)';
  ctx.lineWidth = 14;
  ctx.strokeRect(10, 10, 492, 620);

  // Iconic Survey Corps Crest (Shield + Overlapping Blue & White Wings of Freedom)
  ctx.save();
  ctx.translate(256, 265);

  // Shield silhouette
  ctx.beginPath();
  ctx.moveTo(-105, -135);
  ctx.lineTo(105, -135);
  ctx.lineTo(105, 10);
  ctx.quadraticCurveTo(105, 118, 0, 168);
  ctx.quadraticCurveTo(-105, 118, -105, 10);
  ctx.closePath();
  ctx.fillStyle = '#0e161d';
  ctx.fill();
  ctx.lineWidth = 8;
  ctx.strokeStyle = '#cfd8df';
  ctx.stroke();

  // Blue wing (back/left)
  ctx.fillStyle = '#1b5fa8';
  for (let i = 0; i < 6; i++) {
    ctx.save();
    ctx.translate(-12 - i * 4, -75 + i * 26);
    ctx.rotate(-0.42 - i * 0.08);
    ctx.beginPath();
    ctx.ellipse(-34, 0, 56 - i * 4, 13, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // White wing (front/right overlapping)
  ctx.fillStyle = '#f3f6fa';
  for (let i = 0; i < 6; i++) {
    ctx.save();
    ctx.translate(10 + i * 4, -82 + i * 26);
    ctx.rotate(0.42 + i * 0.08);
    ctx.beginPath();
    ctx.ellipse(34, 0, 58 - i * 4, 13.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Center wing spine highlight
  ctx.strokeStyle = '#112233';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(0, -108);
  ctx.lineTo(0, 108);
  ctx.stroke();
  ctx.restore();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/**
 * Sculpt an anime-realistic head geometry from a subdivided sphere:
 * tapered jawline, gentle chin, subtle cheekbone planes, back cranium fullness.
 * Faces -Z in local scout space.
 */
function createSculptedHeadGeo() {
  const geo = new THREE.SphereGeometry(0.112, 24, 20);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);

    // Slightly taller oval skull
    y *= 1.12;
    // Slight narrowing of temples
    x *= 0.92;

    // Taper lower jaw & chin (y < 0, z < 0 is front face)
    if (y < 0) {
      const t = Math.min(1, -y / 0.125);
      const jawTaper = 1.0 - t * 0.36;
      x *= jawTaper;
      if (z < 0) {
        // Subtle chin projection forward (-Z)
        z -= Math.sin(t * Math.PI) * 0.014 * (1 - Math.min(1, Math.abs(x) * 9));
      } else {
        // Tuck underside of skull toward neck
        z *= 1.0 - t * 0.28;
      }
    }

    // Subtle nose bridge on front centerline
    if (z < -0.075 && Math.abs(x) < 0.026 && y > -0.045 && y < 0.032) {
      const noseProfile = 1 - Math.abs(x) / 0.026;
      const vert = 1 - Math.abs(y + 0.008) / 0.04;
      z -= Math.max(0, noseProfile * vert) * 0.018;
    }

    pos.setXYZ(i, x, y, z);
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Sculpted athletic torso (white tunic under cropped jacket)
 * tapers cleanly from broad heroic shoulders down to narrow waist.
 */
function createSculptedTorsoGeo(topR, midR, botR, height, depthScale = 0.72) {
  const geo = new THREE.CylinderGeometry(topR, botR, height, 20, 12, false);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);

    const v = (y + height * 0.5) / height; // 0 = waist, 1 = shoulders
    // Athletic V-taper curve
    const chestCurve = Math.sin(v * Math.PI) * 0.12 + (v > 0.65 ? (v - 0.65) * 0.22 : 0);
    const radialBoost = 1.0 + chestCurve * (midR / Math.max(0.01, botR) - 0.85);
    x *= radialBoost;
    z *= radialBoost * depthScale;

    // Subtle pectoral projection on front (-Z) and upper back contour (+Z)
    if (v > 0.45 && v < 0.88) {
      const chestMask = Math.sin(((v - 0.45) / 0.43) * Math.PI);
      if (z < 0) z -= chestMask * 0.018;
      if (z > 0) z += chestMask * 0.012;
    }

    pos.setXYZ(i, x, y, z);
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Create a curved tapered hair lock geometry for crisp anime hair silhouette.
 */
function createHairLockGeo(length, radius, curveZ = 0.035, curveX = 0) {
  const geo = new THREE.ConeGeometry(radius, length, 6, 5);
  // Move base to y = 0, tip to y = -length
  geo.translate(0, -length * 0.5, 0);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    const y = pos.getY(i);
    let z = pos.getZ(i);
    const t = Math.min(1, Math.max(0, -y / length));
    // Flatten slightly into a sharp anime ribbon lock
    z *= 0.58;
    z += t * t * curveZ;
    x += t * t * curveX;
    pos.setXYZ(i, x, y, z);
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Build an iconic 4-pronged metallic ODM grapple anchor claw.
 */
function createGrappleAnchor(metalMat, tipMat, glowMat) {
  const anchor = new THREE.Group();

  // Machined collar body
  const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.075, 0.22, 8), metalMat);
  collar.rotation.x = Math.PI * 0.5;
  anchor.add(collar);

  // Armor-piercing spear tip (faces +Z in anchor local space)
  const tip = new THREE.Mesh(new THREE.ConeGeometry(0.062, 0.24, 8), tipMat);
  tip.rotation.x = Math.PI * 0.5;
  tip.position.z = 0.21;
  anchor.add(tip);

  // 4 radial spring-loaded grappling claws
  const prongGeo = new THREE.ConeGeometry(0.024, 0.26, 5);
  prongGeo.translate(0, 0.13, 0);
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) * 0.5 + Math.PI * 0.25;
    const pivot = new THREE.Group();
    pivot.rotation.z = a;
    pivot.position.z = 0.08;

    const prong = new THREE.Mesh(prongGeo, metalMat);
    prong.rotation.x = -2.18; // Swept back like barbed grapple claws
    prong.position.y = 0.04;
    pivot.add(prong);
    anchor.add(pivot);
  }

  // Impact spark halo ring (flashes briefly when wire latches)
  const sparkRing = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.018, 6, 16), glowMat);
  sparkRing.position.z = 0.06;
  sparkRing.visible = false;
  anchor.add(sparkRing);
  anchor.userData.sparkRing = sparkRing;

  return anchor;
}

/**
 * Create a reusable 3D steel wire mesh (12 segments along +Y from 0 to 1)
 * so we can apply realistic whip-tension oscillation on fire without GC spikes.
 */
function createSteelWireMesh(wireMat) {
  const segs = 12;
  const geo = new THREE.CylinderGeometry(0.032, 0.032, 1.0, 6, segs, true);
  geo.translate(0, 0.5, 0);
  // Save base rest positions for whip oscillation
  const basePos = new Float32Array(geo.attributes.position.array);
  geo.userData.basePos = basePos;

  const mesh = new THREE.Mesh(geo, wireMat);
  mesh.frustumCulled = false;
  mesh.castShadow = false;
  mesh.visible = false;
  return mesh;
}

export function createScoutModel(scene, texLib = {}) {
  const root = new THREE.Group();
  root.name = 'ScoutRoot';
  scene.add(root);

  // =========================================================================
  // PBR MATERIAL PALETTE (Shared across meshes for optimal draw performance)
  // =========================================================================
  const capeTexInfo = resolveTex(texLib?.scoutCape);
  const capeMap = capeTexInfo.map || createFallbackCapeTexture();
  const bladeTexInfo = resolveTex(texLib?.bladeSteel);
  const leatherTexInfo = resolveTex(texLib?.leather || texLib?.scoutLeather);

  const skinMat = new THREE.MeshStandardMaterial({
    color: 0xeec8ab,
    roughness: 0.58,
    metalness: 0.02,
  });

  const hairMat = new THREE.MeshStandardMaterial({
    color: 0x161922,
    roughness: 0.36,
    metalness: 0.14,
  });

  const tunicMat = new THREE.MeshStandardMaterial({
    color: 0xe9e6df,
    roughness: 0.78,
    metalness: 0.02,
  });

  const jacketMat = new THREE.MeshStandardMaterial({
    color: 0x7d5432,
    map: leatherTexInfo.map,
    normalMap: leatherTexInfo.normalMap,
    roughnessMap: leatherTexInfo.roughnessMap,
    roughness: 0.65,
    metalness: 0.06,
    side: THREE.DoubleSide,
  });

  const harnessMat = new THREE.MeshStandardMaterial({
    color: 0x261a12,
    normalMap: leatherTexInfo.normalMap,
    roughness: 0.54,
    metalness: 0.1,
  });

  const skirtMat = new THREE.MeshStandardMaterial({
    color: 0x5c3c24,
    roughness: 0.72,
    metalness: 0.04,
    side: THREE.DoubleSide,
  });

  const breechesMat = new THREE.MeshStandardMaterial({
    color: 0xe6e2d8,
    roughness: 0.8,
    metalness: 0.02,
  });

  const bootMat = new THREE.MeshStandardMaterial({
    color: 0x2a1b12,
    normalMap: leatherTexInfo.normalMap,
    roughness: 0.46,
    metalness: 0.12,
  });

  const gloveMat = new THREE.MeshStandardMaterial({
    color: 0x221b18,
    roughness: 0.52,
    metalness: 0.08,
  });

  const capeMat = new THREE.MeshStandardMaterial({
    color: capeTexInfo.map ? 0xffffff : 0xdfe8e2,
    map: capeMap,
    normalMap: capeTexInfo.normalMap,
    roughnessMap: capeTexInfo.roughnessMap,
    roughness: 0.74,
    metalness: 0.04,
    side: THREE.DoubleSide,
  });

  const mantleMat = new THREE.MeshStandardMaterial({
    color: 0x154730,
    roughness: 0.76,
    metalness: 0.04,
    side: THREE.DoubleSide,
  });

  const odmBoxMat = new THREE.MeshStandardMaterial({
    color: 0x3a4350,
    roughness: 0.35,
    metalness: 0.65,
  });

  const odmDarkMat = new THREE.MeshStandardMaterial({
    color: 0x20262f,
    roughness: 0.4,
    metalness: 0.72,
  });

  const steelMat = new THREE.MeshStandardMaterial({
    color: 0xc9d3df,
    roughness: 0.24,
    metalness: 0.86,
  });

  const brassMat = new THREE.MeshStandardMaterial({
    color: 0xc99c4a,
    roughness: 0.32,
    metalness: 0.82,
  });

  const bladeMat = new THREE.MeshStandardMaterial({
    color: 0xe2eaf2,
    map: bladeTexInfo.map,
    normalMap: bladeTexInfo.normalMap,
    roughnessMap: bladeTexInfo.roughnessMap,
    roughness: 0.18,
    metalness: 0.88,
    emissive: 0x0b1d2e,
    emissiveIntensity: 0.18,
  });

  const bladeGlintMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0x70e5ff,
    emissiveIntensity: 0.45,
    roughness: 0.1,
    metalness: 0.9,
  });

  const spearTubeMat = new THREE.MeshStandardMaterial({
    color: 0x282f3a,
    roughness: 0.32,
    metalness: 0.78,
  });

  const spearWarheadMat = new THREE.MeshStandardMaterial({
    color: 0xc93524,
    roughness: 0.3,
    metalness: 0.55,
    emissive: 0x380904,
    emissiveIntensity: 0.35,
  });

  const spearGlowMat = new THREE.MeshStandardMaterial({
    color: 0xffd56b,
    emissive: 0xff6a00,
    emissiveIntensity: 1.5,
    roughness: 0.2,
    metalness: 0.4,
  });

  const greatbladeEdgeMat = new THREE.MeshStandardMaterial({
    color: 0xffe07d,
    emissive: 0xff9d1a,
    emissiveIntensity: 0.95,
    roughness: 0.16,
    metalness: 0.92,
  });

  const wireMat = new THREE.MeshStandardMaterial({
    color: 0xe6f0fa,
    roughness: 0.22,
    metalness: 0.88,
    emissive: 0x74c2ff,
    emissiveIntensity: 0.42,
  });

  const anchorGlowMat = new THREE.MeshBasicMaterial({
    color: 0x99ecff,
    transparent: true,
    opacity: 0.9,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  // =========================================================================
  // BODY HIERARCHY (Facing -Z, Feet at y = 0, Total Height = 1.80m)
  // =========================================================================
  const bodyTilt = new THREE.Group();
  root.add(bodyTilt);

  const spinGroup = new THREE.Group();
  bodyTilt.add(spinGroup);

  const pelvisGroup = new THREE.Group();
  pelvisGroup.position.set(0, 0.96, 0);
  spinGroup.add(pelvisGroup);

  // Pelvis core
  const pelvisMesh = new THREE.Mesh(
    new THREE.CylinderGeometry(0.145, 0.155, 0.18, 16),
    breechesMat
  );
  pelvisMesh.scale.set(1.04, 1, 0.76);
  pelvisMesh.castShadow = true;
  pelvisGroup.add(pelvisMesh);

  // Waist leather belt & metallic buckle
  const waistBelt = new THREE.Mesh(
    new THREE.TorusGeometry(0.148, 0.022, 8, 22),
    harnessMat
  );
  waistBelt.rotation.x = Math.PI * 0.5;
  waistBelt.scale.set(1.06, 0.78, 1);
  waistBelt.position.y = 0.065;
  pelvisGroup.add(waistBelt);

  const beltBuckle = new THREE.Mesh(
    new THREE.BoxGeometry(0.055, 0.042, 0.022),
    steelMat
  );
  beltBuckle.position.set(0, 0.065, -0.125);
  pelvisGroup.add(beltBuckle);

  // Survey Corps brown half-skirt / waist wrap (open at front so legs stride cleanly!)
  const skirtWrapGeo = new THREE.CylinderGeometry(0.16, 0.22, 0.34, 18, 4, true, -Math.PI * 0.32, Math.PI * 1.64);
  const skirtWrap = new THREE.Mesh(skirtWrapGeo, skirtMat);
  skirtWrap.scale.set(1.04, 1, 0.84);
  skirtWrap.position.y = -0.11;
  skirtWrap.rotation.y = Math.PI; // Opening toward -Z (front), wrapping around back & hips
  skirtWrap.castShadow = true;
  pelvisGroup.add(skirtWrap);

  // =========================================================================
  // TORSO, CROPPED SURVEY CORPS JACKET & LEATHER HARNESS
  // =========================================================================
  const torsoGroup = new THREE.Group();
  torsoGroup.position.set(0, 0.08, 0);
  pelvisGroup.add(torsoGroup);

  // Inner white Survey Corps tunic (visible at lower waist and collar)
  const tunicMesh = new THREE.Mesh(
    createSculptedTorsoGeo(0.175, 0.182, 0.132, 0.44, 0.72),
    tunicMat
  );
  tunicMesh.position.y = 0.21;
  tunicMesh.castShadow = true;
  torsoGroup.add(tunicMesh);

  // Cropped tan leather Survey Corps jacket (stops cleanly above waist)
  const jacketMesh = new THREE.Mesh(
    createSculptedTorsoGeo(0.188, 0.194, 0.155, 0.32, 0.74),
    jacketMat
  );
  jacketMesh.position.y = 0.275;
  jacketMesh.castShadow = true;
  torsoGroup.add(jacketMesh);

  // Jacket upturned collar & lapels framing the white cravat
  const collarRing = new THREE.Mesh(
    new THREE.CylinderGeometry(0.095, 0.108, 0.075, 14, 1, true, Math.PI * 0.2, Math.PI * 1.6),
    jacketMat
  );
  collarRing.position.set(0, 0.445, 0.006);
  collarRing.rotation.y = Math.PI;
  torsoGroup.add(collarRing);

  for (const side of [-1, 1]) {
    // Front jacket lapel
    const lapel = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.14, 0.018), jacketMat);
    lapel.position.set(side * 0.055, 0.365, -0.132);
    lapel.rotation.z = side * 0.26;
    lapel.rotation.y = -side * 0.24;
    torsoGroup.add(lapel);

    // Shoulder epaulette strap + brass button
    const ep = new THREE.Mesh(new THREE.BoxGeometry(0.105, 0.018, 0.042), jacketMat);
    ep.position.set(side * 0.155, 0.435, 0);
    ep.rotation.z = -side * 0.18;
    torsoGroup.add(ep);

    const btn = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.012, 8), brassMat);
    btn.position.set(side * 0.115, 0.448, 0);
    torsoGroup.add(btn);

    // Dark leather vertical chest harness straps
    const chestStrap = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.44, 0.018), harnessMat);
    chestStrap.position.set(side * 0.088, 0.22, -0.134);
    chestStrap.rotation.z = -side * 0.07;
    torsoGroup.add(chestStrap);

    // Back leather vertical harness straps
    const backStrap = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.44, 0.018), harnessMat);
    backStrap.position.set(side * 0.092, 0.22, 0.134);
    backStrap.rotation.z = side * 0.06;
    torsoGroup.add(backStrap);

    // Metallic chest harness ring
    const dRing = new THREE.Mesh(new THREE.TorusGeometry(0.016, 0.004, 6, 12), steelMat);
    dRing.position.set(side * 0.085, 0.14, -0.145);
    torsoGroup.add(dRing);
  }

  // Horizontal mid-rib leather harness belt
  const ribBelt = new THREE.Mesh(
    new THREE.TorusGeometry(0.162, 0.016, 6, 20),
    harnessMat
  );
  ribBelt.rotation.x = Math.PI * 0.5;
  ribBelt.scale.set(1.06, 0.78, 1);
  ribBelt.position.y = 0.13;
  torsoGroup.add(ribBelt);

  // =========================================================================
  // NECK, HEAD & LAYERED SWEPT ANIME HAIR
  // =========================================================================
  const neckGroup = new THREE.Group();
  neckGroup.position.set(0, 0.45, 0);
  torsoGroup.add(neckGroup);

  const neckMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.056, 0.10, 12), skinMat);
  neckMesh.position.y = 0.03;
  neckGroup.add(neckMesh);

  // Iconic Survey Corps white cravat at front of throat
  const cravat = new THREE.Mesh(new THREE.ConeGeometry(0.042, 0.12, 8), tunicMat);
  cravat.position.set(0, -0.015, -0.068);
  cravat.rotation.x = Math.PI + 0.24;
  neckGroup.add(cravat);

  const headGroup = new THREE.Group();
  headGroup.position.set(0, 0.155, -0.006);
  neckGroup.add(headGroup);

  const skullMesh = new THREE.Mesh(createSculptedHeadGeo(), skinMat);
  skullMesh.castShadow = true;
  headGroup.add(skullMesh);

  // Ears
  for (const side of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.SphereGeometry(0.022, 8, 8), skinMat);
    ear.scale.set(0.45, 1.15, 0.72);
    ear.position.set(side * 0.102, -0.008, 0.01);
    headGroup.add(ear);
  }

  // Subtle determined anime eyes & brows facing -Z (visible in front/side camera angles)
  const eyeWhiteMat = new THREE.MeshBasicMaterial({ color: 0xf6f8fa });
  const irisMat = new THREE.MeshBasicMaterial({ color: 0x2a4558 });
  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.016, 8, 8), eyeWhiteMat);
    eye.scale.set(1.2, 0.75, 0.45);
    eye.position.set(side * 0.036, 0.004, -0.098);
    headGroup.add(eye);

    const iris = new THREE.Mesh(new THREE.SphereGeometry(0.009, 8, 8), irisMat);
    iris.scale.set(1, 1, 0.45);
    iris.position.set(side * 0.036, 0.003, -0.104);
    headGroup.add(iris);

    const brow = new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.007, 0.008), hairMat);
    brow.position.set(side * 0.037, 0.025, -0.102);
    brow.rotation.z = -side * 0.14;
    headGroup.add(brow);
  }

  // Sculpted Layered Swept Anime Hair (sharp undercut & windswept locks from behind!)
  const hairGroup = new THREE.Group();
  headGroup.add(hairGroup);

  const hairCap = new THREE.Mesh(
    new THREE.SphereGeometry(0.119, 18, 14, 0, Math.PI * 2, 0, Math.PI * 0.62),
    hairMat
  );
  hairCap.scale.set(0.98, 1.12, 1.05);
  hairCap.position.set(0, 0.012, 0.008);
  hairCap.castShadow = true;
  hairGroup.add(hairCap);

  // Back nape swept locks (what the player sees most closely in 3rd-person!)
  const backLockSpecs = [
    { x: 0.0, y: 0.055, z: 0.106, len: 0.165, r: 0.036, cz: 0.052, cx: 0.0, rx: 0.25, rz: 0.0 },
    { x: -0.044, y: 0.052, z: 0.098, len: 0.158, r: 0.033, cz: 0.046, cx: -0.022, rx: 0.22, rz: -0.16 },
    { x: 0.044, y: 0.052, z: 0.098, len: 0.158, r: 0.033, cz: 0.046, cx: 0.022, rx: 0.22, rz: 0.16 },
    { x: -0.082, y: 0.042, z: 0.074, len: 0.145, r: 0.029, cz: 0.036, cx: -0.032, rx: 0.16, rz: -0.28 },
    { x: 0.082, y: 0.042, z: 0.074, len: 0.145, r: 0.029, cz: 0.036, cx: 0.032, rx: 0.16, rz: 0.28 },
    // Upper crown windswept spikes
    { x: -0.026, y: 0.118, z: 0.048, len: 0.15, r: 0.034, cz: 0.075, cx: -0.018, rx: 0.62, rz: -0.12 },
    { x: 0.028, y: 0.12, z: 0.045, len: 0.155, r: 0.034, cz: 0.078, cx: 0.02, rx: 0.65, rz: 0.14 },
    { x: 0.0, y: 0.132, z: 0.01, len: 0.145, r: 0.032, cz: 0.082, cx: 0.008, rx: 0.85, rz: 0.04 },
    // Side locks & sharp sideburns framing jaw
    { x: -0.104, y: 0.048, z: 0.012, len: 0.145, r: 0.028, cz: 0.012, cx: -0.015, rx: 0.04, rz: -0.12 },
    { x: 0.104, y: 0.048, z: 0.012, len: 0.145, r: 0.028, cz: 0.012, cx: 0.015, rx: 0.04, rz: 0.12 },
    { x: -0.098, y: 0.056, z: -0.042, len: 0.132, r: 0.024, cz: -0.016, cx: -0.012, rx: -0.08, rz: -0.08 },
    { x: 0.098, y: 0.056, z: -0.042, len: 0.132, r: 0.024, cz: -0.016, cx: 0.012, rx: -0.08, rz: 0.08 },
    // Front parted bangs
    { x: -0.052, y: 0.088, z: -0.082, len: 0.115, r: 0.026, cz: -0.024, cx: -0.028, rx: -0.22, rz: -0.18 },
    { x: 0.052, y: 0.088, z: -0.082, len: 0.115, r: 0.026, cz: -0.024, cx: 0.028, rx: -0.22, rz: 0.18 },
    { x: -0.014, y: 0.095, z: -0.092, len: 0.098, r: 0.022, cz: -0.022, cx: -0.022, rx: -0.25, rz: -0.14 },
    { x: 0.024, y: 0.094, z: -0.092, len: 0.102, r: 0.023, cz: -0.022, cx: 0.024, rx: -0.24, rz: 0.16 },
  ];
  for (const s of backLockSpecs) {
    const lock = new THREE.Mesh(createHairLockGeo(s.len, s.r, s.cz, s.cx), hairMat);
    lock.position.set(s.x, s.y, s.z);
    lock.rotation.set(s.rx, 0, s.rz);
    hairGroup.add(lock);
  }

  // =========================================================================
  // GORGEOUS MULTI-SEGMENT PHYSICS-FLUTTERING EMERALD SURVEY CORPS CAPE
  // =========================================================================
  // Shoulder mantle / cowl wrapping cleanly over the shoulders
  const shoulderMantle = new THREE.Mesh(
    new THREE.CylinderGeometry(0.115, 0.255, 0.17, 18, 3, true),
    mantleMat
  );
  shoulderMantle.scale.set(1.06, 1, 0.84);
  shoulderMantle.position.set(0, 0.39, 0.015);
  shoulderMantle.castShadow = true;
  torsoGroup.add(shoulderMantle);

  // Brass cape clasp at collarbone
  const capeClasp = new THREE.Mesh(new THREE.SphereGeometry(0.02, 10, 10), brassMat);
  capeClasp.position.set(0, 0.425, -0.13);
  torsoGroup.add(capeClasp);

  // High-resolution articulated cloth cape (14 x 16 grid = 255 verts)
  // Oriented with front face toward +Z (toward 3rd-person camera!), UVs upright for Wings of Freedom crest!
  const CAPE_COLS = 14;
  const CAPE_ROWS = 16;
  const CAPE_WIDTH = 0.88;
  const CAPE_LEN = 1.16;
  const capeGeo = new THREE.PlaneGeometry(CAPE_WIDTH, CAPE_LEN, CAPE_COLS, CAPE_ROWS);
  // Shift so top edge (row 0) sits at local y = 0 and drapes downward to -CAPE_LEN
  capeGeo.translate(0, -CAPE_LEN * 0.5, 0);

  const capeMesh = new THREE.Mesh(capeGeo, capeMat);
  capeMesh.position.set(0, 0.43, 0.135);
  capeMesh.castShadow = true;
  capeMesh.receiveShadow = true;
  torsoGroup.add(capeMesh);

  // =========================================================================
  // REAR CENTRAL ODM GAS TURBINE EXHAUST UNIT + DYNAMIC JET PLUME
  // =========================================================================
  const turbineGroup = new THREE.Group();
  turbineGroup.position.set(0, 0.05, 0.175);
  torsoGroup.add(turbineGroup);

  // Central machined cylindrical turbine chassis
  const turbineBody = new THREE.Mesh(
    new THREE.CylinderGeometry(0.088, 0.105, 0.14, 14),
    odmBoxMat
  );
  turbineBody.rotation.x = Math.PI * 0.5;
  turbineBody.castShadow = true;
  turbineGroup.add(turbineBody);

  // Rear nozzle shroud
  const nozzleShroud = new THREE.Mesh(
    new THREE.CylinderGeometry(0.072, 0.095, 0.085, 14, 1, true),
    odmDarkMat
  );
  nozzleShroud.rotation.x = Math.PI * 0.5;
  nozzleShroud.position.z = 0.085;
  turbineGroup.add(nozzleShroud);

  // Spinning internal turbine exhaust fan blades
  const turbineFan = new THREE.Group();
  turbineFan.position.z = 0.075;
  turbineGroup.add(turbineFan);
  const fanHub = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.03, 10), steelMat);
  fanHub.rotation.x = Math.PI * 0.5;
  turbineFan.add(fanHub);
  for (let i = 0; i < 6; i++) {
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.068, 0.008), steelMat);
    const a = (i / 6) * Math.PI * 2;
    blade.position.set(Math.cos(a) * 0.038, Math.sin(a) * 0.038, 0);
    blade.rotation.z = a;
    blade.rotation.y = 0.42;
    turbineFan.add(blade);
  }

  // Side pressure manifolds + hoses curving toward hip scabbards
  for (const side of [-1, 1]) {
    const manifold = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.11, 10), brassMat);
    manifold.rotation.z = Math.PI * 0.5;
    manifold.position.set(side * 0.105, 0.01, -0.01);
    turbineGroup.add(manifold);

    const hoseCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(side * 0.13, 0.01, -0.01),
      new THREE.Vector3(side * 0.21, -0.04, -0.04),
      new THREE.Vector3(side * 0.23, -0.14, -0.10),
    ]);
    const hose = new THREE.Mesh(new THREE.TubeGeometry(hoseCurve, 8, 0.013, 6, false), odmDarkMat);
    turbineGroup.add(hose);
  }

  // Glowing turbine nozzle core ring
  const jetNozzleGlowMat = new THREE.MeshBasicMaterial({
    color: 0x8beeff,
    transparent: true,
    opacity: 0.35,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const nozzleGlow = new THREE.Mesh(new THREE.CircleGeometry(0.065, 14), jetNozzleGlowMat);
  nozzleGlow.position.z = 0.115;
  turbineGroup.add(nozzleGlow);

  // Dynamic Gas Boost Jet Plume (scales smoothly when boosting!)
  const gasJetGroup = new THREE.Group();
  gasJetGroup.position.set(0, 0, 0.12);
  gasJetGroup.visible = false;
  turbineGroup.add(gasJetGroup);

  const jetOuterMat = new THREE.MeshBasicMaterial({
    color: 0x3bd4ff,
    transparent: true,
    opacity: 0.58,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const jetOuterCone = new THREE.Mesh(new THREE.ConeGeometry(0.14, 1.35, 12, 1, true), jetOuterMat);
  jetOuterCone.rotation.x = Math.PI * 0.5;
  jetOuterCone.position.z = 0.675;
  gasJetGroup.add(jetOuterCone);

  const jetInnerMat = new THREE.MeshBasicMaterial({
    color: 0xeefbff,
    transparent: true,
    opacity: 0.88,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const jetInnerCone = new THREE.Mesh(new THREE.ConeGeometry(0.072, 0.78, 10, 1, true), jetInnerMat);
  jetInnerCone.rotation.x = Math.PI * 0.5;
  jetInnerCone.position.z = 0.39;
  gasJetGroup.add(jetInnerCone);

  // =========================================================================
  // ICONIC HIP ODM SCABBARD BOXES, SPARE BLADE STACKS, GAS CYLINDERS & WINCHES
  // =========================================================================
  const winchL = new THREE.Object3D();
  const winchR = new THREE.Object3D();

  function buildHipScabbard(side) {
    const scabbardPivot = new THREE.Group();
    scabbardPivot.position.set(side * 0.235, -0.14, -0.02);
    // Iconic sleek swept-back diagonal hip angle
    scabbardPivot.rotation.set(0.38, -side * 0.12, -side * 0.16);

    // Main beveled gunmetal scabbard box
    const mainBox = new THREE.Mesh(new THREE.BoxGeometry(0.088, 0.165, 0.62), odmBoxMat);
    mainBox.castShadow = true;
    scabbardPivot.add(mainBox);

    // Reinforced dark trim bands & front slot plate
    for (const zOff of [-0.24, 0.0, 0.24]) {
      const band = new THREE.Mesh(new THREE.BoxGeometry(0.096, 0.174, 0.042), odmDarkMat);
      band.position.z = zOff;
      scabbardPivot.add(band);
    }

    // 6 VISIBLE SPARE ULTRAHARD BLADE HILTS protruding from the front mouth!
    for (let b = 0; b < 6; b++) {
      const bladeSlot = new THREE.Mesh(new THREE.BoxGeometry(0.011, 0.115, 0.10), steelMat);
      bladeSlot.position.set(-0.028 + b * 0.0112, 0.012, -0.34);
      scabbardPivot.add(bladeSlot);
    }

    // Pressurized silver gas cylinder slung underneath scabbard
    const gasTank = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.044, 0.56, 12), steelMat);
    gasTank.rotation.x = Math.PI * 0.5;
    gasTank.position.set(0, -0.115, 0.02);
    gasTank.castShadow = true;
    scabbardPivot.add(gasTank);

    const tankCapF = new THREE.Mesh(new THREE.SphereGeometry(0.044, 10, 8), steelMat);
    tankCapF.position.set(0, -0.115, -0.26);
    scabbardPivot.add(tankCapF);

    const tankCapB = new THREE.Mesh(new THREE.SphereGeometry(0.044, 10, 8), brassMat);
    tankCapB.position.set(0, -0.115, 0.30);
    scabbardPivot.add(tankCapB);

    // Hip Wire Winch Reel & Anchor Launcher Nozzle on outer side
    const reel = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.052, 0.055, 12), odmDarkMat);
    reel.rotation.z = Math.PI * 0.5;
    reel.position.set(side * 0.062, 0.045, -0.12);
    scabbardPivot.add(reel);

    const launcherBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.028, 0.16, 8), steelMat);
    launcherBarrel.rotation.x = Math.PI * 0.5;
    launcherBarrel.position.set(side * 0.068, 0.045, -0.22);
    scabbardPivot.add(launcherBarrel);

    const winchMarker = side < 0 ? winchL : winchR;
    winchMarker.position.set(side * 0.068, 0.045, -0.30);
    scabbardPivot.add(winchMarker);

    return scabbardPivot;
  }

  const scabbardL = buildHipScabbard(-1);
  const scabbardR = buildHipScabbard(1);
  pelvisGroup.add(scabbardL, scabbardR);

  // =========================================================================
  // ARTICULATED ARMS & 3 SWITCHABLE DETAILED WEAPONS
  // =========================================================================
  function createDualBladeMesh(side) {
    const group = new THREE.Group();

    // Mechanical ODM trigger handle grip
    const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.019, 0.021, 0.18, 8), odmDarkMat);
    grip.rotation.x = Math.PI * 0.5;
    group.add(grip);

    // Trigger guard & brake lever
    const guard = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.075, 0.13), odmBoxMat);
    guard.position.set(0, -0.036, -0.02);
    group.add(guard);

    const collar = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.052, 0.065), steelMat);
    collar.position.set(0, 0.008, -0.11);
    group.add(collar);

    // Sleek tapered ultrahard steel snap-blade (length 1.12m, extending along -Z)
    const bladeGeo = new THREE.BoxGeometry(0.012, 0.056, 1.12);
    const bPos = bladeGeo.attributes.position;
    for (let i = 0; i < bPos.count; i++) {
      const z = bPos.getZ(i);
      const y = bPos.getY(i);
      // Clip tip diagonally like box-cutter / katana kissaki
      if (z < -0.5) {
        bPos.setZ(i, y > 0 ? -0.56 : -0.48);
      }
      // Razor edge bevel on bottom edge
      if (y < 0) {
        bPos.setX(i, bPos.getX(i) * 0.25);
      }
    }
    bladeGeo.computeVertexNormals();

    const blade = new THREE.Mesh(bladeGeo, bladeMat);
    blade.position.set(0, 0.012, -0.68);
    blade.castShadow = true;
    group.add(blade);

    // 6 iconic snap-blade diagonal score segments
    for (let s = 0; s < 6; s++) {
      const groove = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.054, 0.005), odmDarkMat);
      groove.position.set(0, 0.012, -0.24 - s * 0.155);
      groove.rotation.x = 0.32;
      group.add(groove);
    }

    // Dynamic glowing cutting-edge glint strip
    const glint = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.012, 1.06), bladeGlintMat);
    glint.position.set(0, -0.016, -0.67);
    group.add(glint);

    // Angle subtly outward for heroic twin-blade silhouette
    group.rotation.z = side * 0.08;
    return group;
  }

  function createThunderSpearMesh(side) {
    const group = new THREE.Group();

    // Forearm mounting rail cradle
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.042, 0.34), odmDarkMat);
    rail.position.set(side * 0.052, 0.01, 0.04);
    group.add(rail);

    // Main gunmetal launch tube strapped to outer forearm
    const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.046, 0.88, 12), spearTubeMat);
    tube.rotation.x = Math.PI * 0.5;
    tube.position.set(side * 0.072, 0.02, -0.24);
    tube.castShadow = true;
    group.add(tube);

    // Conical explosive warhead
    const warhead = new THREE.Mesh(new THREE.ConeGeometry(0.052, 0.32, 12), spearWarheadMat);
    warhead.rotation.x = -Math.PI * 0.5;
    warhead.position.set(side * 0.072, 0.02, -0.82);
    warhead.castShadow = true;
    group.add(warhead);

    // Brass arming collar + glowing ignition ring
    const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.049, 0.049, 0.06, 12), brassMat);
    collar.rotation.x = Math.PI * 0.5;
    collar.position.set(side * 0.072, 0.02, -0.64);
    group.add(collar);

    const glowRing = new THREE.Mesh(new THREE.TorusGeometry(0.051, 0.011, 8, 16), spearGlowMat);
    glowRing.position.set(side * 0.072, 0.02, -0.67);
    group.add(glowRing);

    // 4 swept metallic stabilizer fins at rear of launch tube
    for (let f = 0; f < 4; f++) {
      const fin = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.085, 0.14), steelMat);
      const a = (f * Math.PI) * 0.5 + Math.PI * 0.25;
      fin.position.set(
        side * 0.072 + Math.cos(a) * 0.055,
        0.02 + Math.sin(a) * 0.055,
        0.12
      );
      fin.rotation.z = a;
      group.add(fin);
    }

    return group;
  }

  function createGreatbladeMesh() {
    const group = new THREE.Group();

    // Extended two-handed wrapped hilt + weighted pommel
    const hilt = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.025, 0.36, 10), harnessMat);
    hilt.rotation.x = Math.PI * 0.5;
    hilt.position.z = 0.05;
    group.add(hilt);

    const pommel = new THREE.Mesh(new THREE.OctahedronGeometry(0.042, 0), brassMat);
    pommel.position.z = 0.25;
    group.add(pommel);

    // Winged sculpted golden crossguard
    const guard = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.055, 0.075), brassMat);
    guard.position.z = -0.14;
    group.add(guard);

    for (const s of [-1, 1]) {
      const wing = new THREE.Mesh(new THREE.ConeGeometry(0.036, 0.14, 5), brassMat);
      wing.position.set(s * 0.17, 0.015, -0.18);
      wing.rotation.z = -s * 1.15;
      wing.rotation.x = -0.45;
      group.add(wing);
    }

    // Massive 1.88m twin-edged core blade
    const core = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.028, 1.72), bladeMat);
    core.position.z = -1.04;
    core.castShadow = true;
    group.add(core);

    // Tapered broad greatsword tip
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.092, 0.32, 4), greatbladeEdgeMat);
    tip.rotation.x = -Math.PI * 0.5;
    tip.rotation.z = Math.PI * 0.25;
    tip.scale.set(1.1, 0.25, 1);
    tip.position.z = -2.04;
    group.add(tip);

    // Twin glowing gold-tempered plasma cutting edges along both sides
    for (const s of [-1, 1]) {
      const edge = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.014, 1.72), greatbladeEdgeMat);
      edge.position.set(s * 0.062, 0, -1.04);
      group.add(edge);
    }

    return group;
  }

  function buildArm(side) {
    const shoulderPivot = new THREE.Group();
    shoulderPivot.position.set(side * 0.215, 0.405, 0);

    // Rounded jacket shoulder deltoid cap
    const shoulderCap = new THREE.Mesh(new THREE.SphereGeometry(0.068, 12, 10), jacketMat);
    shoulderCap.scale.set(1.0, 0.95, 0.92);
    shoulderCap.castShadow = true;
    shoulderPivot.add(shoulderCap);

    // Upper arm sleeve
    const upperArm = new THREE.Mesh(new THREE.CapsuleGeometry(0.048, 0.19, 6, 10), jacketMat);
    upperArm.position.y = -0.14;
    upperArm.castShadow = true;
    shoulderPivot.add(upperArm);

    const elbowPivot = new THREE.Group();
    elbowPivot.position.y = -0.275;
    shoulderPivot.add(elbowPivot);

    // Lower arm sleeve + dark leather wrist cuff
    const forearm = new THREE.Mesh(new THREE.CapsuleGeometry(0.041, 0.18, 6, 10), jacketMat);
    forearm.position.y = -0.125;
    forearm.castShadow = true;
    elbowPivot.add(forearm);

    const wristCuff = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.042, 0.075, 10), harnessMat);
    wristCuff.position.y = -0.215;
    elbowPivot.add(wristCuff);

    // Gloved hand gripping triggers
    const handPivot = new THREE.Group();
    handPivot.position.y = -0.265;
    elbowPivot.add(handPivot);

    const glove = new THREE.Mesh(new THREE.SphereGeometry(0.042, 10, 8), gloveMat);
    glove.scale.set(0.85, 1.12, 1.05);
    handPivot.add(glove);

    // Attach 3 switchable weapon variants
    const wBlade = createDualBladeMesh(side);
    const wSpear = createThunderSpearMesh(side);
    handPivot.add(wBlade, wSpear);

    let wGreat = null;
    if (side > 0) {
      wGreat = createGreatbladeMesh();
      handPivot.add(wGreat);
    }

    return { shoulderPivot, elbowPivot, handPivot, wBlade, wSpear, wGreat };
  }

  const armL = buildArm(-1);
  const armR = buildArm(1);
  torsoGroup.add(armL.shoulderPivot, armR.shoulderPivot);

  // =========================================================================
  // ARTICULATED LEGS, RIDING BREECHES & KNEE-HIGH LEATHER BOOTS
  // =========================================================================
  function buildLeg(side) {
    const hipPivot = new THREE.Group();
    hipPivot.position.set(side * 0.105, -0.04, 0);

    // Sculpted thigh in white breeches
    const thigh = new THREE.Mesh(new THREE.CapsuleGeometry(0.074, 0.30, 8, 12), breechesMat);
    thigh.position.y = -0.21;
    thigh.castShadow = true;
    hipPivot.add(thigh);

    // Dark leather ODM thigh retention harness straps
    for (const yOff of [-0.14, -0.28]) {
      const strap = new THREE.Mesh(new THREE.TorusGeometry(0.076, 0.011, 6, 14), harnessMat);
      strap.rotation.x = Math.PI * 0.5;
      strap.position.y = yOff;
      hipPivot.add(strap);
    }

    const kneePivot = new THREE.Group();
    kneePivot.position.y = -0.43;
    hipPivot.add(kneePivot);

    // Folded knee-high leather boot cuff
    const bootCuff = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.062, 0.08, 12), bootMat);
    bootCuff.position.y = -0.025;
    kneePivot.add(bootCuff);

    // Contoured tall leather riding boot shaft
    const shin = new THREE.Mesh(new THREE.CylinderGeometry(0.061, 0.046, 0.38, 12), bootMat);
    shin.position.y = -0.22;
    shin.castShadow = true;
    kneePivot.add(shin);

    // Twin metallic boot buckles
    for (const yB of [-0.08, -0.34]) {
      const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.024, 0.024), steelMat);
      buckle.position.set(side * 0.056, yB, -0.01);
      kneePivot.add(buckle);
    }

    // Sculpted riding boot foot + treaded sole
    const foot = new THREE.Mesh(new THREE.CapsuleGeometry(0.046, 0.125, 6, 10), bootMat);
    foot.rotation.x = Math.PI * 0.5;
    foot.scale.set(0.95, 1.0, 0.72);
    foot.position.set(0, -0.445, -0.048);
    foot.castShadow = true;
    kneePivot.add(foot);

    return { hipPivot, kneePivot };
  }

  const legL = buildLeg(-1);
  const legR = buildLeg(1);
  pelvisGroup.add(legL.hipPivot, legR.hipPivot);

  // =========================================================================
  // 3D STEEL WIRES & 4-PRONGED METALLIC GRAPPLE ANCHORS (World Space)
  // =========================================================================
  const wireWorldGroup = new THREE.Group();
  wireWorldGroup.name = 'ScoutSteelWires';
  scene.add(wireWorldGroup);

  const wireMeshL = createSteelWireMesh(wireMat);
  const wireMeshR = createSteelWireMesh(wireMat);
  const anchorMeshL = createGrappleAnchor(odmDarkMat, steelMat, anchorGlowMat);
  const anchorMeshR = createGrappleAnchor(odmDarkMat, steelMat, anchorGlowMat);
  anchorMeshL.visible = false;
  anchorMeshR.visible = false;

  wireWorldGroup.add(wireMeshL, wireMeshR, anchorMeshL, anchorMeshR);

  // =========================================================================
  // WEAPON SWITCHING & ANIMATION STATE
  // =========================================================================
  let activeWeapon = 0;
  let slashTimer = 0;
  let slashDuration = 0.28;
  let slashComboIdx = 0;
  let slashWeaponIdx = 0;

  let smoothYaw = 0;
  let smoothPitch = 0;
  let smoothRoll = 0;
  let runPhase = 0;
  let spinAngle = 0;
  let boostBlend = 0;
  let prevYaw = 0;

  // Reusable zero-GC math temporaries
  const _origL = new THREE.Vector3();
  const _origR = new THREE.Vector3();
  const _anchorPos = new THREE.Vector3();
  const _wireDir = new THREE.Vector3();
  const _upAxis = new THREE.Vector3(0, 1, 0);
  const _quat = new THREE.Quaternion();
  const _rightVec = new THREE.Vector3();
  const _fwdVec = new THREE.Vector3();

  function setWeapon(idx) {
    activeWeapon = ((idx % 3) + 3) % 3;
    armL.wBlade.visible = activeWeapon === 0;
    armR.wBlade.visible = activeWeapon === 0;
    armL.wSpear.visible = activeWeapon === 1;
    armR.wSpear.visible = activeWeapon === 1;
    if (armR.wGreat) armR.wGreat.visible = activeWeapon === 2;
    // Left arm keeps a subtle reverse-grip parrying blade when wielding Greatblade? No, clean empty offhand support!
  }
  setWeapon(0);

  function triggerSlashPose(weaponIdx = activeWeapon, combo = 0) {
    slashWeaponIdx = weaponIdx;
    slashComboIdx = combo % 3;
    slashDuration = weaponIdx === 2 ? 0.38 : weaponIdx === 1 ? 0.24 : 0.28;
    slashTimer = slashDuration;
  }

  function getWireOrigins() {
    root.updateMatrixWorld(true);
    winchL.getWorldPosition(_origL);
    winchR.getWorldPosition(_origR);
    return {
      left: _origL,
      right: _origR,
      L: _origL,
      R: _origR,
    };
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

    // Position and orient 3D steel cylinder along exact origin -> anchor vector
    wireMesh.position.copy(origin);
    _wireDir.divideScalar(dist);
    _quat.setFromUnitVectors(_upAxis, _wireDir);
    wireMesh.quaternion.copy(_quat);

    // Subtle distance thickness compensation so steel cables stay razor-clear even at 80m
    const thicknessBoost = 1.0 + Math.min(1.15, dist * 0.012);
    wireMesh.scale.set(thicknessBoost, dist, thicknessBoost);

    // Whip-tension oscillation right after firing
    const fireAge = wireState.fireTime ? Math.max(0, time - wireState.fireTime) : 1.0;
    const whipAmp = fireAge < 0.42 ? Math.exp(-fireAge * 8.5) * Math.min(0.45, dist * 0.022) : 0.0;

    const posAttr = wireMesh.geometry.attributes.position;
    const basePos = wireMesh.geometry.userData.basePos;
    if (whipAmp > 0.002) {
      const invThickness = 1.0 / thicknessBoost;
      for (let i = 0; i < posAttr.count; i++) {
        const bx = basePos[i * 3];
        const by = basePos[i * 3 + 1]; // 0..1 along wire
        const bz = basePos[i * 3 + 2];
        const env = Math.sin(by * Math.PI);
        const wave = Math.sin(by * Math.PI * 3.0 - fireAge * 48.0) * env * whipAmp * invThickness;
        const waveZ = Math.cos(by * Math.PI * 2.0 - fireAge * 38.0) * env * whipAmp * 0.45 * invThickness;
        posAttr.setXYZ(i, bx + wave, by, bz + waveZ);
      }
      posAttr.needsUpdate = true;
    } else if (wireMesh.userData.wasWhipping) {
      posAttr.array.set(basePos);
      posAttr.needsUpdate = true;
    }
    wireMesh.userData.wasWhipping = whipAmp > 0.002;

    // Orient 4-pronged grapple claw embedded into anchor point
    anchorMesh.position.copy(_anchorPos);
    anchorMesh.lookAt(
      _anchorPos.x + _wireDir.x,
      _anchorPos.y + _wireDir.y,
      _anchorPos.z + _wireDir.z
    );

    const sparkRing = anchorMesh.userData.sparkRing;
    if (sparkRing) {
      if (fireAge < 0.24) {
        sparkRing.visible = true;
        const s = 0.7 + fireAge * 5.2;
        sparkRing.scale.setScalar(s);
        anchorGlowMat.opacity = Math.max(0, 1.0 - fireAge / 0.24);
      } else {
        sparkRing.visible = false;
      }
    }
  }

  function updateCapePhysics(dt, speed, vy, yawRate, rollVal, isSpinning, time) {
    const pos = capeGeo.attributes.position;
    const spdNorm = Math.min(1.0, speed / 42.0);
    const freq = 5.5 + spdNorm * 16.5;
    const flutterAmp = 0.035 + spdNorm * 0.14;

    // Cape lifts smoothly behind the scout (+Z) with airspeed, and reacts to vertical climb/dive
    const liftAngle = 0.14 + spdNorm * 1.18 + THREE.MathUtils.clamp(-vy * 0.022, -0.32, 0.35);
    const sideSweep = THREE.MathUtils.clamp(yawRate * 0.16 - rollVal * 0.55 + (isSpinning ? 0.55 : 0), -0.65, 0.65);

    for (let r = 0; r <= CAPE_ROWS; r++) {
      const v = r / CAPE_ROWS; // 0 = pinned at shoulders, 1 = trailing hem
      const v2 = v * v;

      // Natural shoulder-to-hem width flare
      const widthScale = 0.54 + v * 0.58;
      // Forward/back arc as cape streams into slipstream
      const baseDropY = -Math.cos(liftAngle * (0.25 + 0.75 * v)) * (v * CAPE_LEN);
      const baseTrailZ = Math.sin(liftAngle * (0.25 + 0.75 * v)) * (v * CAPE_LEN) + 0.02 * (1 - v);

      for (let c = 0; c <= CAPE_COLS; c++) {
        const u = c / CAPE_COLS - 0.5; // -0.5 .. +0.5
        const idx = r * (CAPE_COLS + 1) + c;

        // Curved shoulder wrap at top (u-drape hugs shoulders cleanly)
        const shoulderWrapZ = -Math.pow(Math.abs(u) * 2.0, 2.0) * 0.095 * (1.0 - v * 0.7);
        const edgeFlutter = 0.45 + Math.abs(u) * 1.1;

        const wave1 = Math.sin(v * 5.2 - time * freq + u * 3.1) * flutterAmp * v2 * edgeFlutter;
        const wave2 = Math.cos(v * 9.5 - time * (freq * 1.47) - u * 4.8) * (flutterAmp * 0.38) * v2;

        const x = u * CAPE_WIDTH * widthScale + sideSweep * v2 * 0.55 + wave2 * 0.45;
        const y = baseDropY + wave1 * 0.42;
        const z = baseTrailZ + shoulderWrapZ + wave1 + wave2;

        pos.setXYZ(idx, x, y, z);
      }
    }

    pos.needsUpdate = true;
    capeGeo.computeVertexNormals();
  }

  function dampAngle(current, target, lambda, dt) {
    let diff = ((target - current + Math.PI) % (Math.PI * 2)) - Math.PI;
    if (diff < -Math.PI) diff += Math.PI * 2;
    return current + diff * (1 - Math.exp(-lambda * dt));
  }

  function update(dt, state, time) {
    const P = state.player;
    const safeDt = Math.min(0.05, Math.max(0.001, dt));

    // Keep weapon visuals synchronized with state
    if (P.weapon !== activeWeapon) setWeapon(P.weapon);

    // Root position follows player feet position
    root.position.set(P.x, P.y, P.z);

    // Speed & heading metrics
    const hSpd = Math.hypot(P.vx, P.vz);
    const totalSpd = Math.hypot(P.vx, P.vy, P.vz);
    const isWireActive = !!(P.wireL?.active || P.wireR?.active);
    const isAir = !P.onGround;
    const isSpinning = (P.spiralTimer > 0) || (P.ultTimer > 0);
    const isSlashing = slashTimer > 0 || (P.slashAnim > 0);

    // Determine facing yaw:
    // - During slash or near-idle: face camera look direction
    // - Moving at speed: face velocity direction smoothly
    let targetYaw = state.camYaw;
    if (!isSlashing && hSpd > 2.2) {
      targetYaw = Math.atan2(-P.vx, -P.vz);
    }
    smoothYaw = dampAngle(smoothYaw, targetYaw, isSlashing ? 22 : 12, safeDt);
    root.rotation.y = smoothYaw;

    const yawRate = THREE.MathUtils.clamp((smoothYaw - prevYaw) / safeDt, -6, 6);
    prevYaw = smoothYaw;

    // Compute lateral velocity relative to facing for dynamic centrifugal banking roll
    _fwdVec.set(-Math.sin(smoothYaw), 0, -Math.cos(smoothYaw));
    _rightVec.set(Math.cos(smoothYaw), 0, -Math.sin(smoothYaw));
    const latVel = P.vx * _rightVec.x + P.vz * _rightVec.z;

    // Aerodynamic forward lean & centrifugal banking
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

    // 360-degree Levi-style spin during Spiral Slash or Sky Tempest Ultimate!
    if (isSpinning) {
      spinAngle += safeDt * (P.ultTimer > 0 ? 30.0 : 25.0);
      spinGroup.rotation.y = spinAngle;
      spinGroup.rotation.z = Math.sin(spinAngle * 0.5) * 0.22;
    } else {
      spinAngle = dampAngle(spinAngle, 0, 14, safeDt);
      spinGroup.rotation.y = spinAngle;
      spinGroup.rotation.z *= Math.exp(-14 * safeDt);
    }

    // Advance slash timer
    if (slashTimer > 0) {
      slashTimer = Math.max(0, slashTimer - safeDt);
    }

    // =========================================================================
    // PROCEDURAL LIMB POSES (Run / Idle / ODM Glide / Levi Spin / Slash Combo)
    // =========================================================================
    let pelvisBob = 0;
    let torsoTwistY = 0;
    let torsoLeanX = 0;

    let armLX = 0, armLY = 0, armLZ = -0.22, elbowLX = 0.38;
    let armRX = 0, armRY = 0, armRZ = 0.22, elbowRX = 0.38;
    let legLX = 0, kneeLX = -0.08;
    let legRX = 0, kneeRX = -0.08;

    if (isSpinning) {
      // Iconic horizontal Levi whirlwind pose: twin blades extended wide!
      torsoLeanX = -0.32;
      armLX = 0.15; armLZ = -1.42; elbowLX = 0.18;
      armRX = 0.15; armRZ = 1.42; elbowRX = 0.18;
      legLX = 0.65; kneeLX = -1.15;
      legRX = -0.25; kneeRX = -0.95;
    } else if (isAir) {
      // High-speed ODM aerial glide: legs aerodynamically tucked, arms swept back!
      const airSway = Math.sin(time * 5.2) * 0.06;
      pelvisBob = Math.sin(time * 4.0) * 0.025;
      torsoLeanX = -0.16;

      if (P.wallRunning) {
        runPhase += safeDt * 14.0;
        const s = Math.sin(runPhase);
        legLX = s * 0.85;
        legRX = -s * 0.85;
        kneeLX = -Math.max(0.15, -Math.cos(runPhase) * 0.95 + 0.55);
        kneeRX = -Math.max(0.15, Math.cos(runPhase) * 0.95 + 0.55);
      } else {
        // Asymmetric heroic ODM knee tuck
        legLX = 0.52 + airSway;
        kneeLX = -(1.18 + airSway * 0.5);
        legRX = -0.18 - airSway;
        kneeRX = -(0.62 - airSway * 0.5);
      }

      if (activeWeapon === 1) {
        // Thunder Spears: arms aimed forward-outward ready to launch!
        armLX = 0.72; armLZ = -0.28; elbowLX = 0.58;
        armRX = 0.72; armRZ = 0.28; elbowRX = 0.58;
      } else if (activeWeapon === 2) {
        // Titan Greatblade: carried dramatically swept back on right side
        armRX = -0.68; armRZ = 0.35; elbowRX = 0.25;
        armLX = -0.45; armLZ = -0.42; elbowLX = 0.42;
      } else {
        // Dual Ultrahard Blades: swept back aerodynamically like wings!
        armLX = -0.78 + airSway; armLZ = -0.48; elbowLX = 0.28;
        armRX = -0.78 - airSway; armRZ = 0.48; elbowRX = 0.28;
      }
    } else if (hSpd > 0.85) {
      // Grounded athletic Survey Corps sprint!
      runPhase += safeDt * (6.8 + hSpd * 0.62);
      const s = Math.sin(runPhase);
      const c = Math.cos(runPhase);
      pelvisBob = Math.abs(c) * 0.058 - 0.025;
      torsoTwistY = s * 0.18;
      torsoLeanX = -0.18;

      legLX = s * 0.88;
      legRX = -s * 0.88;
      kneeLX = -Math.max(0.08, (-c * 0.65 + 0.55) * (s < 0.2 ? 1.1 : 0.45));
      kneeRX = -Math.max(0.08, (c * 0.65 + 0.55) * (s > -0.2 ? 1.1 : 0.45));

      // Survey Corps blades swept back slightly while sprinting
      armLX = -0.38 - s * 0.46; armLZ = -0.28; elbowLX = 0.52;
      armRX = -0.38 + s * 0.46; armRZ = 0.28; elbowRX = 0.52;
    } else {
      // Heroic combat idle stance with subtle breathing
      const breath = Math.sin(time * 2.4);
      pelvisBob = breath * 0.014;
      torsoLeanX = -0.04;
      legLX = 0.08; kneeLX = -0.14;
      legRX = -0.10; kneeRX = -0.16;
      armLX = -0.16 + breath * 0.03; armLZ = -0.28; elbowLX = 0.45;
      armRX = -0.16 - breath * 0.03; armRZ = 0.28; elbowRX = 0.45;
    }

    // Explosive Sweeping Slash Pose Overlay
    if (slashTimer > 0) {
      const p = 1.0 - slashTimer / slashDuration; // 0 -> 1
      const swing = Math.sin(p * Math.PI);
      const sweep = (p - 0.5) * 2.0; // -1 -> +1

      if (slashWeaponIdx === 1) {
        // Thunder Spear dual-arm recoil thrust
        torsoLeanX = -0.12 + swing * 0.22;
        armLX = 1.35 - swing * 0.35; armLZ = -0.14; elbowLX = 0.18;
        armRX = 1.35 - swing * 0.35; armRZ = 0.14; elbowRX = 0.18;
      } else if (slashWeaponIdx === 2) {
        // Massive Titan Greatblade diagonal cleave
        torsoTwistY = -sweep * 1.15;
        torsoLeanX = -0.25 - swing * 0.25;
        armRX = 1.65 - p * 2.35;
        armRY = -0.55 + p * 1.15;
        armRZ = 0.55 + swing * 0.45;
        elbowRX = 0.15;
        armLX = 0.55; armLZ = -0.45; elbowLX = 0.65;
      } else if (slashComboIdx === 0) {
        // Combo 0: Fierce inward X-cleave
        torsoTwistY = sweep * 0.95;
        torsoLeanX = -0.28;
        armRX = 1.45 - p * 2.1; armRY = -sweep * 0.7; armRZ = 0.92; elbowRX = 0.12;
        armLX = 1.15 - p * 1.8; armLY = sweep * 0.5; armLZ = -0.95; elbowLX = 0.15;
      } else if (slashComboIdx === 1) {
        // Combo 1: Reverse outward scissor slash!
        torsoTwistY = -sweep * 0.95;
        torsoLeanX = -0.22;
        armRX = -0.45 + p * 1.95; armRZ = 1.25; elbowRX = 0.1;
        armLX = -0.45 + p * 1.95; armLZ = -1.25; elbowLX = 0.1;
      } else {
        // Combo 2: Full wide twin-wing spinning cleave!
        torsoTwistY = sweep * 1.45;
        armRX = 0.45; armRZ = 1.48; elbowRX = 0.08;
        armLX = 0.45; armLZ = -1.48; elbowLX = 0.08;
      }
    }

    // Apply limb rotations smoothly
    const poseLerp = 1 - Math.exp(-18 * safeDt);
    pelvisGroup.position.y = 0.96 + pelvisBob;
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

    // Dynamic weapon blade energy glint during slashes, spins, and high speed
    const glintTarget = isSpinning
      ? 2.8
      : slashTimer > 0
      ? 2.2
      : 0.35 + Math.min(0.65, totalSpd * 0.015);
    bladeGlintMat.emissiveIntensity += (glintTarget - bladeGlintMat.emissiveIntensity) * poseLerp;

    // Dynamic ODM Gas Boost Jet & Turbine Fan Spin
    const isBoosting = !!(
      (state.keys && state.keys['Space'] && P.gas > 0.5 && (isAir || isWireActive)) ||
      isSpinning ||
      (isAir && totalSpd > 38)
    );
    const targetBoost = isBoosting ? 1.0 : 0.0;
    boostBlend += (targetBoost - boostBlend) * (1 - Math.exp(-14 * safeDt));

    turbineFan.rotation.z += safeDt * (4.0 + boostBlend * 42.0);
    if (boostBlend > 0.04) {
      gasJetGroup.visible = true;
      const flicker = 0.86 + Math.sin(time * 58.0) * 0.14;
      gasJetGroup.scale.set(
        0.65 + boostBlend * 0.55,
        0.65 + boostBlend * 0.55,
        boostBlend * (0.95 + Math.min(0.65, totalSpd * 0.014)) * flicker
      );
      jetOuterMat.opacity = 0.58 * boostBlend;
      jetInnerMat.opacity = 0.92 * boostBlend;
      jetNozzleGlowMat.opacity = 0.35 + boostBlend * 0.65;
    } else {
      gasJetGroup.visible = false;
      jetNozzleGlowMat.opacity = 0.22;
    }

    // Update fluttering Survey Corps emerald cape cloth vertices
    updateCapePhysics(safeDt, totalSpd, P.vy, yawRate, smoothRoll, isSpinning, time);

    // Update world-space 3D steel wires & 4-pronged grapple anchors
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
