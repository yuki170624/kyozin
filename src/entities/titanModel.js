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
 * Sculpt an anatomically detailed Titan Torso geometry (NO boxes!):
 * - Broad ribcage & trapezius shoulders
 * - Prominent pectoral bulges on front (+Z)
 * - Sculpted 6-pack abdominal muscle ridges & obliques on front (+Z)
 * - Deep dorsal spinal furrow, protruding vertebrae & shoulder blades on back (-Z)
 *   so Front vs Back silhouette is unmistakably readable from 100m away!
 */
function createSculptedTitanTorsoGeo(kind) {
  const geo = new THREE.CylinderGeometry(1.52, 1.15, 3.65, 28, 22, false);
  const pos = geo.attributes.position;

  const isThrower = kind === 'thrower';
  const isArmored = kind === 'armored';
  const isAbnormal = kind === 'abnormal';

  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);

    const v = (y + 1.825) / 3.65; // 0 = pelvis waist, 1 = shoulder collar
    const angle = Math.atan2(x, z); // 0 = front (+Z), PI = back (-Z)
    const frontMask = Math.max(0, Math.cos(angle));
    const backMask = Math.max(0, -Math.cos(angle));
    const sideMask = Math.abs(Math.sin(angle));

    // Organic waist-to-latissimus-to-shoulder silhouette
    let widthScale = 0.88 + Math.sin(v * Math.PI * 0.92) * 0.36;
    if (v > 0.72) widthScale += (v - 0.72) * 0.55; // Broad deltoid/clavicle shelf
    if (v < 0.25) widthScale *= 0.92 + (0.25 - v) * 0.35; // Iliac hip flare
    if (isThrower) widthScale *= 1.16; // Massive ape-like barrel chest
    if (isArmored) widthScale *= 1.08;
    if (isAbnormal) widthScale *= 0.92;

    let depthScale = 0.68 + Math.sin(v * Math.PI) * 0.14;
    if (isThrower) depthScale *= 1.24;

    x *= widthScale;
    z *= depthScale;

    // Prominent Pectoral Chest Bulges on front (+Z, v = 0.58..0.88)
    if (frontMask > 0.15 && v > 0.56 && v < 0.9) {
      const pecV = Math.sin(((v - 0.56) / 0.34) * Math.PI);
      const pecPair = Math.sin(Math.min(Math.PI, Math.abs(angle) * 2.2));
      const pecBoost = (isArmored ? 0.42 : isThrower ? 0.34 : 0.28) * pecV * pecPair * frontMask;
      z += pecBoost;
    }

    // Sculpted 6-Pack Abdominal Muscle Ridges (front +Z, v = 0.12..0.55)
    if (frontMask > 0.35 && v > 0.12 && v < 0.56) {
      const abEnv = Math.sin(((v - 0.12) / 0.44) * Math.PI);
      const abCol = Math.sin(Math.min(Math.PI, Math.abs(angle) * 3.4));
      const abRow = Math.pow(Math.abs(Math.sin(((v - 0.12) / 0.44) * Math.PI * 3.0)), 0.7);
      const abBulge = (isArmored ? 0.24 : 0.14) * abEnv * abCol * abRow * frontMask;
      z += abBulge;

      // Subtle eerie titan pot-belly contour for normal & thrower titans
      if (!isArmored && v < 0.44) {
        const belly = Math.sin((v / 0.44) * Math.PI) * (isThrower ? 0.45 : isAbnormal ? 0.15 : 0.22);
        z += belly * frontMask * frontMask;
      }
    }

    // Lateral Oblique & Ribcage Serratus Contour
    if (sideMask > 0.55 && v > 0.35 && v < 0.78) {
      const ribRipple = Math.sin(v * Math.PI * 10.0) * 0.045 * sideMask;
      x += Math.sign(x) * ribRipple;
    }

    // Prominent Dorsal Spinal Furrow + Vertebrae Ridge + Scapulae (Back -Z)
    if (backMask > 0.2) {
      const centerSpine = Math.exp(-Math.pow(Math.PI - Math.abs(angle), 2) * 14.0);
      // Recessed spinal furrow
      z += centerSpine * 0.18 * backMask * Math.sin(v * Math.PI);
      // Bony dorsal vertebrae bumps along midline
      const vertebra = Math.pow(Math.max(0, Math.sin(v * Math.PI * 9.0)), 2.0);
      z -= centerSpine * vertebra * 0.14;

      // Sculpted Shoulder Blades (Scapulae) flanking upper back
      if (v > 0.54 && v < 0.88) {
        const scapV = Math.sin(((v - 0.54) / 0.34) * Math.PI);
        const scapPair = Math.exp(-Math.pow(Math.abs(Math.abs(angle) - 2.55), 2) * 8.0);
        z -= scapV * scapPair * 0.32;
      }
    }

    // Trapezius slope at very top (v > 0.86)
    if (v > 0.84) {
      const t = (v - 0.84) / 0.16;
      const trapPull = 1.0 - t * 0.28 * sideMask;
      x *= trapPull;
      y += (1.0 - sideMask) * t * 0.22;
    }

    pos.setXYZ(i, x, y, z);
  }

  geo.computeVertexNormals();
  return geo;
}

/**
 * Sculpt a terrifying Titan Upper Skull / Cranium (facing +Z):
 * Deep brow ridge, sunken orbital eye sockets, gaunt cheekbones, nose bridge, upper maxilla.
 */
function createSculptedTitanCraniumGeo(kind) {
  const geo = new THREE.SphereGeometry(0.92, 24, 20);
  const pos = geo.attributes.position;
  const isArmored = kind === 'armored';
  const isAbnormal = kind === 'abnormal';

  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);

    // Elongated menacing skull proportions
    y *= isAbnormal ? 1.18 : 1.12;
    x *= isArmored ? 0.94 : 0.88;
    z *= 1.06;

    // Heavy overhanging brow ridge (z > 0, y around 0.22..0.44)
    if (z > 0.35 && y > 0.16 && y < 0.46 && Math.abs(x) < 0.65) {
      const browV = Math.sin(((y - 0.16) / 0.3) * Math.PI);
      const browH = 1.0 - Math.pow(Math.abs(x) / 0.65, 2.0);
      z += browV * browH * (isArmored ? 0.22 : 0.17);
    }

    // Hollow sunken eye sockets beneath brow (z > 0.4, x ~ +-0.32, y ~ 0.04)
    if (z > 0.35) {
      for (const side of [-1, 1]) {
        const dx = (x - side * 0.31) / 0.23;
        const dy = (y - 0.03) / 0.18;
        const d2 = dx * dx + dy * dy;
        if (d2 < 1.0) {
          z -= (1.0 - d2) * 0.28;
        }
      }
    }

    // Prominent nasal bridge (centerline z > 0.5)
    if (z > 0.45 && Math.abs(x) < 0.15 && y > -0.26 && y < 0.14) {
      const nx = 1.0 - Math.abs(x) / 0.15;
      const ny = Math.sin(((y + 0.26) / 0.4) * Math.PI);
      z += nx * ny * 0.24;
    }

    // Gaunt sunken cheeks & sharp zygomatic cheekbones
    if (z > 0.15 && y < 0.0 && y > -0.45 && Math.abs(x) > 0.28) {
      const cheekHollow = Math.sin(((-y) / 0.45) * Math.PI);
      x -= Math.sign(x) * cheekHollow * 0.11;
    }

    // Flatten lower maxilla floor where hinged jaw attaches
    if (y < -0.42 && z > -0.1) {
      y = -0.42 - (y + 0.42) * 0.22;
      if (z > 0.32) z += 0.12; // Forward upper lip/tooth arch
    }

    pos.setXYZ(i, x, y, z);
  }

  geo.computeVertexNormals();
  return geo;
}

/**
 * Sculpt a curved muscular limb segment (bicep/quadricep/calf bulge) instead of raw cylinders.
 */
function createMuscularLimbGeo(topR, botR, length, bulgePos = 0.62, bulgeAmt = 0.22) {
  const geo = new THREE.CapsuleGeometry((topR + botR) * 0.5, Math.max(0.2, length - (topR + botR)), 8, 16);
  const pos = geo.attributes.position;
  const halfLen = length * 0.5;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);

    const v = THREE.MathUtils.clamp((y + halfLen) / length, 0, 1); // 0 = bottom, 1 = top
    const taper = THREE.MathUtils.lerp(botR, topR, v) / ((topR + botR) * 0.5);
    const muscleBell = Math.exp(-Math.pow((v - bulgePos) / 0.26, 2.0)) * bulgeAmt;
    const radial = taper + muscleBell;
    x *= radial * 0.94;
    z *= radial * 1.06;

    pos.setXYZ(i, x, y, z);
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Create a curved organic bone-chitin armor carapace plate using a deformed spherical shell patch.
 */
function createArmorPlateGeo(width, height, curveDepth, thickness = 0.16) {
  const geo = new THREE.BoxGeometry(width, height, thickness, 5, 5, 1);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);

    const nx = x / (width * 0.5);
    const ny = y / (height * 0.5);
    // Curve edges backward so plate hugs anatomical muscle contours seamlessly!
    z -= (nx * nx * 0.68 + ny * ny * 0.35) * curveDepth;
    // Chamfer outer armor edges for sharp interlocking chitin silhouette
    const edgeFactor = Math.max(Math.abs(nx), Math.abs(ny));
    if (edgeFactor > 0.82 && z > 0) {
      z -= (edgeFactor - 0.82) * 0.38;
    }

    pos.setXYZ(i, x, y, z);
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Create a curved tapered hair/fur tuft lock.
 */
function createTitanHairLockGeo(length, radius, curveZ = -0.35, curveX = 0) {
  const geo = new THREE.ConeGeometry(radius, length, 6, 4);
  geo.translate(0, -length * 0.5, 0);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    const y = pos.getY(i);
    let z = pos.getZ(i);
    const t = Math.min(1, Math.max(0, -y / length));
    z += t * t * curveZ;
    x += t * t * curveX;
    pos.setXYZ(i, x, y, z);
  }
  geo.computeVertexNormals();
  return geo;
}

export function createTitanRig(kind = 'normal', sc = 1.0, texLib = {}, shaders = null) {
  const root = new THREE.Group();
  root.name = `Titan_${kind}`;

  const isArmored = kind === 'armored';
  const isAbnormal = kind === 'abnormal';
  const isThrower = kind === 'thrower';

  // =========================================================================
  // PBR MATERIALS PER TITAN VARIANT
  // =========================================================================
  const skinTexInfo = resolveTex(texLib?.titanSkin);
  const muscleTexInfo = resolveTex(texLib?.titanMuscle);
  const armorTexInfo = resolveTex(texLib?.titanArmor);

  const skinColor = isArmored
    ? 0x9b221a
    : isThrower
    ? 0x996d54
    : isAbnormal
    ? 0xcf9b8c
    : 0xd9aa8b;

  const baseBodyTex = isArmored ? muscleTexInfo : skinTexInfo;
  const bodyMat = new THREE.MeshStandardMaterial({
    color: baseBodyTex.map ? (isArmored ? 0xd9483b : isThrower ? 0xbaa090 : 0xf4dfd2) : skinColor,
    map: baseBodyTex.map,
    normalMap: baseBodyTex.normalMap || skinTexInfo.normalMap,
    roughnessMap: baseBodyTex.roughnessMap,
    roughness: isArmored ? 0.42 : isThrower ? 0.78 : 0.66,
    metalness: isArmored ? 0.08 : 0.02,
    emissive: isArmored ? 0x3f0804 : 0x0e0403,
    emissiveIntensity: isArmored ? 0.45 : 0.08,
  });

  const armorMat = new THREE.MeshStandardMaterial({
    color: armorTexInfo.map ? 0xf2ebde : 0xd6cab4,
    map: armorTexInfo.map,
    normalMap: armorTexInfo.normalMap,
    roughnessMap: armorTexInfo.roughnessMap,
    roughness: 0.52,
    metalness: 0.14,
  });

  const hairColor = isArmored
    ? 0xe8dec2
    : isThrower
    ? 0x3b271c
    : isAbnormal
    ? 0x4a1618
    : 0x261d19;

  const hairMat = new THREE.MeshStandardMaterial({
    color: hairColor,
    roughness: isThrower ? 0.88 : 0.62,
    metalness: 0.04,
  });

  const socketMat = new THREE.MeshStandardMaterial({
    color: 0x120808,
    roughness: 0.9,
  });

  const mouthInteriorMat = new THREE.MeshStandardMaterial({
    color: 0x380b0b,
    roughness: 0.55,
  });

  const toothMat = new THREE.MeshStandardMaterial({
    color: 0xede6d5,
    roughness: 0.34,
    metalness: 0.05,
  });

  const eyeGlowColor = isArmored
    ? 0xffa61a
    : isAbnormal
    ? 0xff2a1f
    : isThrower
    ? 0xffb82e
    : 0xdbe5c5;

  const eyeMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: eyeGlowColor,
    emissiveIntensity: isArmored || isAbnormal ? 2.4 : isThrower ? 1.8 : 0.85,
    roughness: 0.15,
  });

  const pupilMat = new THREE.MeshBasicMaterial({ color: 0x090505 });

  // Highlighted anatomical Achilles/Knee Tendons (readable leg-cutting targets!)
  const tendonMatL = new THREE.MeshStandardMaterial({
    color: 0xe3554b,
    emissive: 0x991810,
    emissiveIntensity: 0.65,
    roughness: 0.42,
    metalness: 0.05,
  });
  const tendonMatR = tendonMatL.clone();

  // Severed crimson steaming stump material (shown when arms are broken!)
  const stumpMat = new THREE.MeshStandardMaterial({
    color: 0x8f1210,
    emissive: 0x6b0b04,
    emissiveIntensity: 0.85,
    roughness: 0.35,
  });

  // Anatomical Nape Weakpoint Material from shaders.createNapePulseMaterial()
  let napeMat;
  if (shaders && typeof shaders.createNapePulseMaterial === 'function') {
    napeMat = shaders.createNapePulseMaterial();
  } else {
    napeMat = new THREE.MeshStandardMaterial({
      color: 0xff3b2f,
      emissive: 0xff2211,
      emissiveIntensity: 1.75,
      roughness: 0.3,
    });
  }

  // =========================================================================
  // SCALED RIG CONTAINER (Base height ~12.5m at sc = 1.0 -> 12.5m..22m!)
  // =========================================================================
  const scaleGroup = new THREE.Group();
  scaleGroup.scale.setScalar(sc);
  root.add(scaleGroup);

  const bodyPivot = new THREE.Group();
  bodyPivot.position.set(0, 6.05, 0); // Pelvis center height at sc = 1.0
  scaleGroup.add(bodyPivot);

  const armorPlates = [];
  function registerArmor(mesh, parent) {
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    parent.add(mesh);
    armorPlates.push(mesh);
    return mesh;
  }

  // =========================================================================
  // PELVIS & ANATOMICAL SCULPTED TORSO
  // =========================================================================
  const pelvisGeo = new THREE.SphereGeometry(1.34, 18, 14);
  const pelvisMesh = new THREE.Mesh(pelvisGeo, bodyMat);
  pelvisMesh.scale.set(1.12, 0.82, 0.86);
  pelvisMesh.castShadow = true;
  pelvisMesh.receiveShadow = true;
  bodyPivot.add(pelvisMesh);

  const torsoPivot = new THREE.Group();
  torsoPivot.position.set(0, 0.45, 0);
  bodyPivot.add(torsoPivot);

  const torsoMesh = new THREE.Mesh(createSculptedTitanTorsoGeo(kind), bodyMat);
  torsoMesh.position.y = 1.95;
  torsoMesh.castShadow = true;
  torsoMesh.receiveShadow = true;
  torsoPivot.add(torsoMesh);

  // Thrower (Beast-style) Thick Shaggy Fur Ruff & Dorsal Mane
  if (isThrower) {
    const furMantle = new THREE.Mesh(
      new THREE.TorusGeometry(1.62, 0.56, 10, 20),
      hairMat
    );
    furMantle.rotation.x = Math.PI * 0.5;
    furMantle.scale.set(1.14, 0.88, 1.05);
    furMantle.position.set(0, 3.42, -0.08);
    furMantle.castShadow = true;
    torsoPivot.add(furMantle);

    // Thick layered fur spikes cascading over chest, shoulders & back
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * Math.PI * 2;
      const tuft = new THREE.Mesh(createTitanHairLockGeo(1.45, 0.34, Math.cos(a) * 0.18, Math.sin(a) * 0.18), hairMat);
      tuft.position.set(Math.sin(a) * 1.78, 3.55, Math.cos(a) * 1.25);
      tuft.rotation.z = -Math.sin(a) * 0.32;
      tuft.rotation.x = Math.cos(a) * 0.25;
      torsoPivot.add(tuft);
    }
  }

  // Armored Colossus: Sculpted Interlocking Bone-Chitin Armor Plates over Raw Crimson Muscle!
  if (isArmored) {
    // Left & Right Pectoral Cuirass Plates (gap in center exposes glowing molten crimson muscle seam!)
    for (const side of [-1, 1]) {
      const pecPlate = new THREE.Mesh(createArmorPlateGeo(1.48, 1.18, 0.42, 0.22), armorMat);
      pecPlate.position.set(side * 0.82, 2.86, 1.12);
      pecPlate.rotation.y = side * 0.28;
      pecPlate.rotation.x = -0.1;
      registerArmor(pecPlate, torsoPivot);

      // Collarbone/Trapezius armor crest
      const clavPlate = new THREE.Mesh(createArmorPlateGeo(1.25, 0.46, 0.24, 0.18), armorMat);
      clavPlate.position.set(side * 0.95, 3.68, 0.48);
      clavPlate.rotation.set(-0.55, side * 0.25, -side * 0.22);
      registerArmor(clavPlate, torsoPivot);

      // Dorsal Back Scapula Carapace Plates (framing the recessed glowing nape!)
      const backPlate = new THREE.Mesh(createArmorPlateGeo(1.38, 1.42, 0.38, 0.2), armorMat);
      backPlate.position.set(side * 0.78, 2.75, -1.08);
      backPlate.rotation.y = Math.PI - side * 0.26;
      registerArmor(backPlate, torsoPivot);

      // Lower Rib Flank Plates
      const flankPlate = new THREE.Mesh(createArmorPlateGeo(1.05, 1.15, 0.32, 0.18), armorMat);
      flankPlate.position.set(side * 1.48, 1.75, 0.06);
      flankPlate.rotation.y = side * Math.PI * 0.5;
      registerArmor(flankPlate, torsoPivot);
    }

    // 3-Tier Segmented Abdominal Armor Plates
    for (let row = 0; row < 3; row++) {
      const abPlate = new THREE.Mesh(
        createArmorPlateGeo(1.52 - row * 0.14, 0.46, 0.28, 0.18),
        armorMat
      );
      abPlate.position.set(0, 1.98 - row * 0.54, 1.04 - row * 0.04);
      registerArmor(abPlate, torsoPivot);
    }

    // Pelvic Waist Armor Belt Plate
    const hipPlate = new THREE.Mesh(createArmorPlateGeo(1.85, 0.65, 0.45, 0.2), armorMat);
    hipPlate.position.set(0, -0.05, 1.05);
    registerArmor(hipPlate, bodyPivot);

    // Lower Dorsal Spine Armor Segments
    for (let s = 0; s < 3; s++) {
      const sp = new THREE.Mesh(createArmorPlateGeo(1.12, 0.48, 0.22, 0.16), armorMat);
      sp.position.set(0, 1.52 - s * 0.52, -1.04);
      sp.rotation.y = Math.PI;
      registerArmor(sp, torsoPivot);
    }
  }

  // =========================================================================
  // NECK & ANATOMICAL NAPE WEAKPOINT (z < 0, Back of Neck!)
  // =========================================================================
  const neckPivot = new THREE.Group();
  neckPivot.position.set(0, 3.82, 0.08);
  torsoPivot.add(neckPivot);

  const neckMesh = new THREE.Mesh(
    new THREE.CylinderGeometry(0.62, 0.84, 0.96, 16),
    bodyMat
  );
  neckMesh.position.y = 0.36;
  neckMesh.castShadow = true;
  neckPivot.add(neckMesh);

  // Muscular sternocleidomastoid & trapezius neck tendons framing the nape
  for (const side of [-1, 1]) {
    const trap = new THREE.Mesh(new THREE.CapsuleGeometry(0.32, 0.82, 6, 10), bodyMat);
    trap.position.set(side * 0.68, 0.08, -0.22);
    trap.rotation.z = side * 0.68;
    trap.rotation.x = 0.22;
    neckPivot.add(trap);
  }

  // ANATOMICAL NAPE WEAKPOINT (`napeMesh`) — Curved recessed patch on back of neck (z < 0)!
  // Faces -Z cleanly so napeMesh.getWorldPosition() is razor-accurate for lock-on & slicing!
  const napeGeo = new THREE.CylinderGeometry(0.78, 0.91, 0.94, 14, 4, true, Math.PI * 0.72, Math.PI * 0.56);
  const napeMesh = new THREE.Mesh(napeGeo, napeMat);
  napeMesh.name = 'TitanNapeWeakpoint';
  // Shift napeMesh position to exact outer nape surface so getWorldPosition(out) hits dead-center!
  napeGeo.translate(0, 0, 0.84);
  napeMesh.position.set(0, 0.34, -0.84);
  neckPivot.add(napeMesh);

  // =========================================================================
  // TERRIFYING SCULPTED HEAD, GLOWING EYES, HINGED JAW & HAIR/MANE
  // =========================================================================
  const headPivot = new THREE.Group();
  headPivot.position.set(0, 1.18, 0.14);
  neckPivot.add(headPivot);

  const craniumMesh = new THREE.Mesh(createSculptedTitanCraniumGeo(kind), bodyMat);
  craniumMesh.castShadow = true;
  craniumMesh.receiveShadow = true;
  headPivot.add(craniumMesh);

  // Dark mouth interior throat cavity
  const mouthCavity = new THREE.Mesh(new THREE.SphereGeometry(0.56, 12, 10), mouthInteriorMat);
  mouthCavity.scale.set(0.95, 0.68, 0.85);
  mouthCavity.position.set(0, -0.44, 0.38);
  headPivot.add(mouthCavity);

  // Deep Dark Orbital Sockets + Unsettling Glowing Eyes (facing +Z)
  for (const side of [-1, 1]) {
    const socket = new THREE.Mesh(new THREE.SphereGeometry(0.22, 10, 8), socketMat);
    socket.scale.set(1.12, 0.82, 0.55);
    socket.position.set(side * 0.31, 0.04, 0.76);
    headPivot.add(socket);

    const eyeball = new THREE.Mesh(new THREE.SphereGeometry(0.145, 12, 10), eyeMat);
    eyeball.position.set(side * 0.31, 0.04, 0.82);
    headPivot.add(eyeball);

    const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.052, 8, 8), pupilMat);
    pupil.position.set(side * 0.31, 0.04, 0.945);
    headPivot.add(pupil);

    // Sculpted ears
    const ear = new THREE.Mesh(new THREE.SphereGeometry(0.18, 8, 8), bodyMat);
    ear.scale.set(0.38, 1.25, 0.78);
    ear.position.set(side * 0.84, -0.02, -0.04);
    headPivot.add(ear);
  }

  // Upper Jaw Tooth Row (visible grinning ivory teeth!)
  for (let i = -3; i <= 3; i++) {
    const a = i * 0.24;
    const tooth = new THREE.Mesh(new THREE.BoxGeometry(0.105, 0.16, 0.07), toothMat);
    tooth.position.set(Math.sin(a) * 0.44, -0.48, 0.46 + Math.cos(a) * 0.42);
    tooth.rotation.y = a;
    headPivot.add(tooth);
  }

  // HINGED LOWER JAW (`jawPivot`) with Lower Tooth Row — Unhinges Wide When Roaring/Attacking!
  const jawPivot = new THREE.Group();
  jawPivot.position.set(0, -0.34, 0.08);
  headPivot.add(jawPivot);

  const mandible = new THREE.Mesh(
    new THREE.CylinderGeometry(0.58, 0.42, 0.52, 14, 2, false, -Math.PI * 0.55, Math.PI * 1.1),
    bodyMat
  );
  mandible.scale.set(1.02, 1.0, 1.22);
  mandible.position.set(0, -0.26, 0.24);
  mandible.castShadow = true;
  jawPivot.add(mandible);

  const chinCap = new THREE.Mesh(new THREE.SphereGeometry(0.42, 12, 10), bodyMat);
  chinCap.scale.set(1.08, 0.62, 1.15);
  chinCap.position.set(0, -0.46, 0.48);
  jawPivot.add(chinCap);

  // Lower Tooth Row
  for (let i = -3; i <= 3; i++) {
    const a = i * 0.24;
    const lTooth = new THREE.Mesh(new THREE.BoxGeometry(0.098, 0.15, 0.068), toothMat);
    lTooth.position.set(Math.sin(a) * 0.41, -0.22, 0.36 + Math.cos(a) * 0.40);
    lTooth.rotation.y = a;
    jawPivot.add(lTooth);
  }

  // Armored Titan Helmet Brow, Cheek Plates & Rigid Armored Jaw!
  if (isArmored) {
    const browArmor = new THREE.Mesh(createArmorPlateGeo(1.48, 0.58, 0.44, 0.18), armorMat);
    browArmor.position.set(0, 0.46, 0.72);
    browArmor.rotation.x = -0.18;
    registerArmor(browArmor, headPivot);

    for (const side of [-1, 1]) {
      const cheekArmor = new THREE.Mesh(createArmorPlateGeo(0.68, 0.72, 0.24, 0.16), armorMat);
      cheekArmor.position.set(side * 0.68, -0.12, 0.45);
      cheekArmor.rotation.y = side * 0.88;
      registerArmor(cheekArmor, headPivot);
    }

    const jawArmor = new THREE.Mesh(createArmorPlateGeo(1.08, 0.48, 0.42, 0.18), armorMat);
    jawArmor.position.set(0, -0.34, 0.78);
    registerArmor(jawArmor, jawPivot);
  }

  // Distinct Hairstyles / Beast Mane per Kind
  const hairCap = new THREE.Mesh(
    new THREE.SphereGeometry(0.95, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.56),
    hairMat
  );
  hairCap.scale.set(0.94, 1.14, 1.08);
  hairCap.position.set(0, 0.12, -0.06);
  headPivot.add(hairCap);

  const lockCount = isArmored ? 12 : isThrower ? 16 : isAbnormal ? 18 : 14;
  for (let i = 0; i < lockCount; i++) {
    const t = i / lockCount;
    const angle = -Math.PI * 0.85 + t * Math.PI * 1.7; // Sides & back primarily
    const isBack = Math.abs(angle) > Math.PI * 0.45;
    if (isArmored) {
      // Sharp white-blond spiked swept hair crest!
      const spike = new THREE.Mesh(
        createTitanHairLockGeo(0.95 + (i % 3) * 0.25, 0.22, -0.45, Math.sin(angle) * 0.15),
        hairMat
      );
      spike.position.set(Math.sin(angle) * 0.55, 0.88, Math.cos(angle) * 0.52 - 0.15);
      spike.rotation.set(-0.95 - (i % 2) * 0.25, 0, -Math.sin(angle) * 0.52);
      headPivot.add(spike);
    } else {
      // Shaggy / wild windswept hair locks
      const len = (isAbnormal ? 1.48 : isThrower ? 1.18 : 1.25) * (isBack ? 1.12 : 0.85);
      const rad = isThrower ? 0.28 : 0.22;
      const lock = new THREE.Mesh(
        createTitanHairLockGeo(len, rad, isAbnormal ? -0.52 : -0.28, Math.sin(i * 2.1) * 0.22),
        hairMat
      );
      lock.position.set(
        Math.sin(angle) * 0.82,
        0.55 + Math.cos(i * 1.7) * 0.16,
        -Math.cos(angle) * 0.82
      );
      lock.rotation.z = -Math.sin(angle) * (isAbnormal ? 0.42 : 0.22);
      lock.rotation.x = Math.cos(angle) * 0.26;
      headPivot.add(lock);
    }
  }

  // Thrower Beast Beard
  if (isThrower) {
    const beard = new THREE.Mesh(new THREE.ConeGeometry(0.55, 0.95, 8), hairMat);
    beard.position.set(0, -0.68, 0.56);
    beard.rotation.x = Math.PI + 0.18;
    jawPivot.add(beard);
  }

  // =========================================================================
  // ARTICULATED MUSCULAR ARMS, HANDS WITH GRASPING FINGERS & ARMOR BRACERS
  // =========================================================================
  const armLenScale = isThrower ? 1.24 : isAbnormal ? 1.08 : 1.0;

  function buildTitanArm(side) {
    const shoulderPivot = new THREE.Group();
    shoulderPivot.position.set(side * (isThrower ? 2.18 : 1.98), 3.45, 0.05);

    // Sculpted rounded deltoid shoulder muscle
    const deltoid = new THREE.Mesh(new THREE.SphereGeometry(0.76, 14, 12), bodyMat);
    deltoid.scale.set(1.06, 1.12, 0.96);
    deltoid.castShadow = true;
    shoulderPivot.add(deltoid);

    // Armored massive layered shoulder pauldron
    if (isArmored) {
      const pauldron = new THREE.Mesh(createArmorPlateGeo(1.42, 1.32, 0.52, 0.22), armorMat);
      pauldron.position.set(side * 0.48, 0.18, 0);
      pauldron.rotation.y = side * Math.PI * 0.5;
      pauldron.rotation.x = -0.18;
      registerArmor(pauldron, shoulderPivot);
    }

    // Upper Arm (bicep / tricep sculpted muscle)
    const upperLen = 2.38 * armLenScale;
    const upperArm = new THREE.Mesh(
      createMuscularLimbGeo(0.58, 0.46, upperLen, 0.58, 0.24),
      bodyMat
    );
    upperArm.position.y = -upperLen * 0.52;
    upperArm.castShadow = true;
    upperArm.receiveShadow = true;
    shoulderPivot.add(upperArm);

    const elbowPivot = new THREE.Group();
    elbowPivot.position.y = -upperLen * 0.98;
    shoulderPivot.add(elbowPivot);

    // Severed crimson stump cap (hidden until breakPartVisual('arms')!)
    const stump = new THREE.Mesh(new THREE.SphereGeometry(0.45, 10, 8), stumpMat);
    stump.scale.set(1, 0.6, 1);
    stump.visible = false;
    elbowPivot.add(stump);

    // Forearm + Sculpted Grasping Hand Group (`armLMesh` / `armRMesh`)
    const forearmGroup = new THREE.Group();
    elbowPivot.add(forearmGroup);

    const lowerLen = 2.28 * armLenScale;
    const forearm = new THREE.Mesh(
      createMuscularLimbGeo(0.47, 0.33, lowerLen, 0.72, 0.22),
      bodyMat
    );
    forearm.position.y = -lowerLen * 0.5;
    forearm.castShadow = true;
    forearm.receiveShadow = true;
    forearmGroup.add(forearm);

    if (isThrower) {
      // Shaggy beast forearm fur wraps
      const furWrap = new THREE.Mesh(
        new THREE.CylinderGeometry(0.56, 0.44, lowerLen * 0.72, 10),
        hairMat
      );
      furWrap.position.y = -lowerLen * 0.45;
      forearmGroup.add(furWrap);
    }

    if (isArmored) {
      // Heavy forearm armor bracer
      const bracer = new THREE.Mesh(createArmorPlateGeo(0.84, lowerLen * 0.76, 0.34, 0.18), armorMat);
      bracer.position.set(side * 0.24, -lowerLen * 0.48, 0.12);
      bracer.rotation.y = side * 1.15;
      registerArmor(bracer, forearmGroup);
    }

    // Sculpted Palm & 5 Curved Grasping Fingers!
    const handGroup = new THREE.Group();
    handGroup.position.y = -lowerLen * 0.98;
    forearmGroup.add(handGroup);

    const palm = new THREE.Mesh(new THREE.SphereGeometry(0.42, 10, 8), bodyMat);
    palm.scale.set(0.62, 1.18, 0.96);
    palm.position.y = -0.28;
    palm.castShadow = true;
    handGroup.add(palm);

    if (isArmored) {
      const knucklePlate = new THREE.Mesh(createArmorPlateGeo(0.56, 0.62, 0.18, 0.14), armorMat);
      knucklePlate.position.set(side * 0.22, -0.28, 0.08);
      knucklePlate.rotation.y = side * Math.PI * 0.5;
      registerArmor(knucklePlate, handGroup);
    }

    // 4 curved grasping fingers
    for (let f = 0; f < 4; f++) {
      const fz = -0.24 + f * 0.16;
      const fingerBase = new THREE.Group();
      fingerBase.position.set(0, -0.62, fz);
      fingerBase.rotation.z = -side * 0.34; // Curled inward menacingly

      const phalanx1 = new THREE.Mesh(new THREE.CapsuleGeometry(0.072, 0.34, 4, 6), bodyMat);
      phalanx1.position.y = -0.2;
      fingerBase.add(phalanx1);

      const phalanx2 = new THREE.Mesh(new THREE.CapsuleGeometry(0.06, 0.26, 4, 6), bodyMat);
      phalanx2.position.set(-side * 0.12, -0.48, 0);
      phalanx2.rotation.z = -side * 0.48;
      fingerBase.add(phalanx2);

      handGroup.add(fingerBase);
    }

    // Opposable Thumb
    const thumb = new THREE.Mesh(new THREE.CapsuleGeometry(0.088, 0.36, 4, 6), bodyMat);
    thumb.position.set(-side * 0.14, -0.36, 0.34);
    thumb.rotation.set(0.65, 0, -side * 0.42);
    handGroup.add(thumb);

    return { shoulderPivot, elbowPivot, forearmGroup, stump };
  }

  const armL = buildTitanArm(-1);
  const armR = buildTitanArm(1);
  torsoPivot.add(armL.shoulderPivot, armR.shoulderPivot);

  // =========================================================================
  // ARTICULATED MUSCULAR LEGS, ACHILLES/KNEE TENDONS & HEAVY FEET
  // =========================================================================
  function buildTitanLeg(side, tendonMat) {
    const hipPivot = new THREE.Group();
    hipPivot.position.set(side * 0.92, -0.25, 0);

    // Muscular Thigh (quadriceps bulge)
    const thighLen = 2.95;
    const thigh = new THREE.Mesh(
      createMuscularLimbGeo(0.76, 0.56, thighLen, 0.64, 0.24),
      bodyMat
    );
    thigh.position.y = -thighLen * 0.5;
    thigh.castShadow = true;
    thigh.receiveShadow = true;
    hipPivot.add(thigh);

    if (isArmored) {
      const thighPlate = new THREE.Mesh(createArmorPlateGeo(1.18, 2.05, 0.44, 0.2), armorMat);
      thighPlate.position.set(side * 0.14, -1.42, 0.58);
      thighPlate.rotation.y = side * 0.24;
      registerArmor(thighPlate, hipPivot);
    }

    const kneePivot = new THREE.Group();
    kneePivot.position.y = -thighLen * 0.96;
    hipPivot.add(kneePivot);

    // Kneecap patella
    const kneeCap = new THREE.Mesh(new THREE.SphereGeometry(0.54, 12, 10), bodyMat);
    kneeCap.position.set(0, 0, 0.14);
    kneePivot.add(kneeCap);

    // Sculpted Calf (gastrocnemius bulge)
    const calfLen = 2.82;
    const calf = new THREE.Mesh(
      createMuscularLimbGeo(0.56, 0.38, calfLen, 0.72, 0.28),
      bodyMat
    );
    calf.position.y = -calfLen * 0.5;
    calf.castShadow = true;
    calf.receiveShadow = true;
    kneePivot.add(calf);

    if (isArmored) {
      const shinPlate = new THREE.Mesh(createArmorPlateGeo(0.96, 2.05, 0.38, 0.18), armorMat);
      shinPlate.position.set(0, -1.25, 0.48);
      registerArmor(shinPlate, kneePivot);
    }

    // Highlighted Achilles / Back-of-Knee Tendon Weakpoint (`tendL`, `tendR`, z < 0!)
    // Clearly visible from behind when swooping low to sever titan legs!
    const tendonMesh = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.24, 1.15, 6, 10),
      tendonMat
    );
    tendonMesh.name = side < 0 ? 'TendonL' : 'TendonR';
    tendonMesh.scale.set(0.95, 1.0, 0.65);
    tendonMesh.position.set(0, -1.55, -0.44);
    kneePivot.add(tendonMesh);

    // Large Heavy Sculpted Foot with Toes
    const footGroup = new THREE.Group();
    footGroup.position.set(0, -calfLen * 0.98, 0.26);
    kneePivot.add(footGroup);

    const footMain = new THREE.Mesh(new THREE.CapsuleGeometry(0.46, 0.95, 6, 10), bodyMat);
    footMain.rotation.x = Math.PI * 0.5;
    footMain.scale.set(1.08, 1.0, 0.64);
    footMain.position.set(0, -0.05, 0.18);
    footMain.castShadow = true;
    footMain.receiveShadow = true;
    footGroup.add(footMain);

    // Sculpted toes for unmistakable front foot silhouette
    for (let t = 0; t < 4; t++) {
      const toe = new THREE.Mesh(new THREE.SphereGeometry(0.145 - t * 0.014, 8, 6), bodyMat);
      toe.scale.set(0.85, 0.72, 1.35);
      toe.position.set(-side * (-0.30 + t * 0.20), -0.14, 0.88 - t * 0.04);
      footGroup.add(toe);
    }

    return { hipPivot, kneePivot, tendonMesh };
  }

  const legL = buildTitanLeg(-1, tendonMatL);
  const legR = buildTitanLeg(1, tendonMatR);
  bodyPivot.add(legL.hipPivot, legR.hipPivot);

  // =========================================================================
  // GROUND TELEGRAPH DANGER RING (`warnRing`, y = 0.18)
  // =========================================================================
  const warnOuterMat = new THREE.MeshBasicMaterial({
    color: 0xff2233,
    transparent: true,
    opacity: 0.72,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });

  const warnRadius = (isArmored ? 7.8 : isThrower ? 6.8 : 5.8) * sc;
  const warnRing = new THREE.Mesh(
    new THREE.RingGeometry(warnRadius * 0.84, warnRadius, 36),
    warnOuterMat
  );
  warnRing.rotation.x = -Math.PI * 0.5;
  warnRing.position.y = 0.18;
  warnRing.visible = false;
  root.add(warnRing);

  // Inner pulsing shockwave danger disc attached to warnRing
  const warnInnerMat = new THREE.MeshBasicMaterial({
    color: 0xff4422,
    transparent: true,
    opacity: 0.28,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const warnInnerRing = new THREE.Mesh(
    new THREE.RingGeometry(warnRadius * 0.15, warnRadius * 0.82, 32),
    warnInnerMat
  );
  warnRing.add(warnInnerRing);

  // =========================================================================
  // PART DESTRUCTION VISUALS (`breakPartVisual`)
  // =========================================================================
  let legsBroken = false;
  let armsBroken = false;
  let armorBroken = false;

  function breakPartVisual(key) {
    if (key === 'legs') {
      legsBroken = true;
      for (const m of [tendonMatL, tendonMatR]) {
        m.color.setHex(0x1f0b0b);
        m.emissive.setHex(0x300503);
        m.emissiveIntensity = 0.25;
        m.roughness = 0.92;
      }
    } else if (key === 'arms') {
      armsBroken = true;
      armL.forearmGroup.visible = false;
      armR.forearmGroup.visible = false;
      armL.stump.visible = true;
      armR.stump.visible = true;
    } else if (key === 'armor') {
      armorBroken = true;
      for (const plate of armorPlates) {
        plate.visible = false;
      }
      // Expose hot steaming crimson muscle underneath!
      bodyMat.emissive.setHex(0x6e1008);
      bodyMat.emissiveIntensity = 0.78;
    }
  }

  // =========================================================================
  // PROCEDURAL TITAN ANIMATION STATE MACHINE (`updateAnim`)
  // =========================================================================
  let deathBlend = 0;
  let fallSide = Math.random() < 0.5 ? 1 : -1;
  let deathPitchDir = Math.random() < 0.65 ? 1 : -0.75; // Topple forward or backward

  function lerpRot(obj, tx, ty, tz, k) {
    obj.rotation.x += (tx - obj.rotation.x) * k;
    obj.rotation.y += (ty - obj.rotation.y) * k;
    obj.rotation.z += (tz - obj.rotation.z) * k;
  }

  function updateAnim(dt, t, time) {
    const safeDt = Math.min(0.05, Math.max(0.001, dt));
    const k = 1 - Math.exp(-9.5 * safeDt);

    // Sync world transform from titan entity `t`
    if (t) {
      if (typeof t.x === 'number') root.position.x = t.x;
      if (typeof t.y === 'number') root.position.y = t.y;
      if (typeof t.z === 'number') root.position.z = t.z;
      if (typeof t.yaw === 'number') root.rotation.y = t.yaw;
    }

    // Pulse anatomical nape weakpoint shader/material
    if (napeMat) {
      if (napeMat.uniforms) {
        if (napeMat.uniforms.uTime) napeMat.uniforms.uTime.value = time;
        if (napeMat.uniforms.u_time) napeMat.uniforms.u_time.value = time;
        if (napeMat.uniforms.time) napeMat.uniforms.time.value = time;
      } else if (typeof napeMat.emissiveIntensity === 'number') {
        napeMat.emissiveIntensity = 1.45 + Math.sin(time * 5.2) * 0.55;
      }
    }

    // Subtle muscle heat pulse on exposed armored titan
    if (isArmored && !armorBroken) {
      bodyMat.emissiveIntensity = 0.38 + Math.sin(time * 3.1) * 0.14;
    }

    // =========================================================================
    // 1. DEATH COLLAPSE ANIMATION (!t.alive)
    // =========================================================================
    if (t && t.alive === false) {
      warnRing.visible = false;
      deathBlend = Math.min(1.0, deathBlend + safeDt * 1.15);
      const ease = 1.0 - Math.pow(1.0 - deathBlend, 3.0);

      // Knees buckle and massive body crashes to the ground!
      bodyPivot.position.y = THREE.MathUtils.lerp(6.05, 1.45, ease);
      bodyPivot.rotation.x = THREE.MathUtils.lerp(bodyPivot.rotation.x, deathPitchDir * 1.48, k * 1.2);
      bodyPivot.rotation.z = THREE.MathUtils.lerp(bodyPivot.rotation.z, fallSide * 0.42, k);
      lerpRot(torsoPivot, 0.25 * ease, 0, 0, k);
      lerpRot(headPivot, -0.35 * ease, fallSide * 0.4, 0, k);
      jawPivot.rotation.x += (0.55 - jawPivot.rotation.x) * k;

      // Limp collapsing limbs
      lerpRot(armL.shoulderPivot, -0.65 * ease, 0, -0.55 * ease, k);
      lerpRot(armR.shoulderPivot, -0.55 * ease, 0, 0.65 * ease, k);
      lerpRot(armL.elbowPivot, -0.35, 0, 0, k);
      lerpRot(armR.elbowPivot, -0.45, 0, 0, k);

      lerpRot(legL.hipPivot, -0.55 * ease, 0, -0.15, k);
      lerpRot(legR.hipPivot, -0.35 * ease, 0, 0.15, k);
      lerpRot(legL.kneePivot, 1.15 * ease, 0, 0, k);
      lerpRot(legR.kneePivot, 0.95 * ease, 0, 0, k);
      return;
    }

    deathBlend = 0;

    // Determine current behavioral state gracefully across any combat.js conventions
    const st = (t && t.state) || 'walk';
    const isKneeling =
      st === 'kneel' ||
      st === 'kneeled' ||
      (t && (t.kneelTimer > 0 || t.kneeled === true)) ||
      (legsBroken && t && t.kneelTimer !== 0);
    const isStunned = st === 'stun' || st === 'stunned' || (t && t.stunTimer > 0);
    const isWindup = st === 'windup' || st === 'charge' || st === 'telegraph';
    const isSwipe = st === 'swipe' || st === 'attack' || st === 'smash' || st === 'stomp';
    const isThrow = st === 'throw' || st === 'throw_windup';

    const stride = (t && typeof t.stride === 'number') ? t.stride : time * 2.4;
    const breath = Math.sin(time * 2.2 + (t ? t.x * 0.1 : 0));

    // Target pose variables
    let bodyY = 6.05;
    let bodyRotX = 0;
    let bodyRotZ = 0;
    let torsoX = 0, torsoY = 0, torsoZ = 0;
    let headX = 0, headY = 0, headZ = 0;
    let jawOpen = 0.08 + Math.max(0, breath) * 0.08;

    let armLX = 0, armLY = 0, armLZ = -0.18, elbowLX = -0.25;
    let armRX = 0, armRY = 0, armRZ = 0.18, elbowRX = -0.25;
    let legLX = 0, kneeLX = 0.08;
    let legRX = 0, kneeRX = 0.08;

    if (isKneeling) {
      // =======================================================================
      // 2. KNEELED (Legs severed — collapses onto knees, nape drops low!)
      // =======================================================================
      bodyY = 3.55 + breath * 0.08;
      bodyRotX = 0.18;
      torsoX = 0.58 + breath * 0.05; // Hunched far forward exposing nape!
      headX = 0.36;
      headY = Math.sin(time * 2.5) * 0.12;
      jawOpen = 0.52 + Math.sin(time * 5.0) * 0.12;

      // Arms bracing weakly toward ground
      armLX = -0.72; armLZ = -0.28; elbowLX = -0.45;
      armRX = -0.68; armRZ = 0.28; elbowRX = -0.45;

      // Knees bent deep on the ground
      legLX = -1.28; kneeLX = 2.18;
      legRX = -1.18; kneeRX = 2.12;
    } else if (isStunned) {
      // =======================================================================
      // 3. STUNNED (Staggers clutching/shaking head in agony)
      // =======================================================================
      const shake = Math.sin(time * 13.5);
      bodyY = 5.82 + Math.abs(shake) * 0.12;
      bodyRotX = -0.14;
      bodyRotZ = shake * 0.12;
      torsoX = -0.18;
      torsoY = shake * 0.24;
      headX = -0.28;
      headY = shake * 0.42;
      headZ = shake * 0.18;
      jawOpen = 0.72 + Math.abs(shake) * 0.15;

      // Hands clutching/shielding head
      armLX = -2.15; armLZ = -0.32; elbowLX = -1.35;
      armRX = -2.05; armRZ = 0.32; elbowRX = -1.42;

      legLX = -0.24; kneeLX = 0.45;
      legRX = 0.28; kneeRX = 0.38;
    } else if (isWindup) {
      // =======================================================================
      // 4. WINDUP / TELEGRAPH (Massive arm raised high, terrifying jaw roar!)
      // =======================================================================
      const pulse = Math.sin(time * 14.0);
      bodyY = 5.95;
      torsoX = -0.24;
      torsoY = -0.58; // Coiled back for huge sweeping strike!
      headX = -0.34;
      jawOpen = 0.78 + pulse * 0.08;

      if (isThrower) {
        // Beast pitch windup
        armRX = -2.75; armRZ = 0.55; elbowRX = -0.45;
        armLX = -0.85; armLZ = -0.65; elbowLX = -0.55;
      } else {
        // Colossal sweeping backhand/overhead smash windup
        armRX = -2.55; armRZ = 0.78; elbowRX = -0.62;
        armLX = -1.15; armLZ = -0.68; elbowLX = -0.55;
      }

      legLX = -0.28; kneeLX = 0.36;
      legRX = 0.32; kneeRX = 0.24;
    } else if (isSwipe || isThrow) {
      // =======================================================================
      // 5. VIOLENT SWIPE / THROW FOLLOW-THROUGH
      // =======================================================================
      bodyY = 5.75;
      torsoX = 0.44;
      torsoY = 0.78; // Explosive torso whip across!
      headX = 0.14;
      jawOpen = 0.68;

      if (isThrow) {
        armRX = -0.45; armRY = -0.35; armRZ = -0.25; elbowRX = -0.15;
        armLX = 0.65; armLZ = -0.55; elbowLX = -0.45;
      } else {
        armRX = -1.25; armRY = -1.15; armRZ = -0.45; elbowRX = -0.22;
        armLX = 0.55; armLZ = -0.48; elbowLX = -0.55;
      }

      legLX = -0.38; kneeLX = 0.52;
      legRX = 0.42; kneeRX = 0.22;
    } else {
      // =======================================================================
      // 6. BIPEDAL LOCOMOTION (Weighty Stride vs Creepy Abnormal Flailing Sprint)
      // =======================================================================
      const s = Math.sin(stride);
      const c = Math.cos(stride);

      if (isAbnormal) {
        // Creepy hunched-forward erratic flailing sprint!
        const erratic = Math.sin(stride * 2.3);
        bodyY = 5.55 + Math.abs(c) * 0.48;
        bodyRotX = 0.36;
        bodyRotZ = s * 0.18;
        torsoX = 0.34 + erratic * 0.08;
        torsoY = -s * 0.38;
        headX = -0.32 + erratic * 0.22;
        headY = s * 0.35;
        headZ = c * 0.28; // Unsettling lolling head!
        jawOpen = 0.52 + Math.abs(erratic) * 0.26; // Unhinged wide manic grin!

        // Wildly flailing arms splayed outward
        armLX = -0.55 + s * 1.15; armLZ = -0.88 - Math.abs(c) * 0.45; elbowLX = -0.32;
        armRX = -0.55 - s * 1.15; armRZ = 0.88 + Math.abs(c) * 0.45; elbowRX = -0.32;

        // High frantic pumping legs
        legLX = s * 0.88 - 0.18;
        legRX = -s * 0.88 - 0.18;
        kneeLX = Math.max(0.14, -c * 0.95 + 0.62);
        kneeRX = Math.max(0.14, c * 0.95 + 0.62);
      } else {
        // Heavy weighty giant stride (Normal / Thrower / Armored Colossus)
        const strideAmp = isArmored ? 0.68 : isThrower ? 0.54 : 0.60;
        bodyY = 5.95 + Math.abs(c) * 0.32;
        bodyRotZ = s * (isThrower ? 0.11 : 0.075);
        torsoX = (isArmored ? 0.16 : isThrower ? 0.24 : 0.08) + breath * 0.03;
        torsoY = -s * 0.22; // Heavy shoulder counter-rotation
        torsoZ = -s * 0.05;

        headX = -torsoX * 0.55 + breath * 0.04;
        headY = s * 0.08;
        jawOpen = isArmored ? 0.14 + Math.max(0, breath) * 0.12 : 0.22 + Math.max(0, breath) * 0.18;

        // Heavy swinging arms
        armLX = s * strideAmp * 0.92 - (isThrower ? 0.24 : 0.06);
        armRX = -s * strideAmp * 0.92 - (isThrower ? 0.24 : 0.06);
        armLZ = isThrower ? -0.32 : -0.18;
        armRZ = isThrower ? 0.32 : 0.18;
        elbowLX = -0.36 - Math.max(0, -s) * 0.35;
        elbowRX = -0.36 - Math.max(0, s) * 0.35;

        // Weighty bipedal knee lift & foot plant
        legLX = -s * strideAmp;
        legRX = s * strideAmp;
        kneeLX = Math.max(0.08, c * 0.72 + 0.32);
        kneeRX = Math.max(0.08, -c * 0.72 + 0.32);
      }
    }

    // Apply smooth damped animation transforms
    bodyPivot.position.y += (bodyY - bodyPivot.position.y) * k;
    lerpRot(bodyPivot, bodyRotX, 0, bodyRotZ, k);
    lerpRot(torsoPivot, torsoX, torsoY, torsoZ, k);
    lerpRot(headPivot, headX, headY, headZ, k);
    jawPivot.rotation.x += (jawOpen - jawPivot.rotation.x) * (1 - Math.exp(-14 * safeDt));

    lerpRot(armL.shoulderPivot, armLX, armLY, armLZ, k);
    lerpRot(armL.elbowPivot, elbowLX, 0, 0, k);
    lerpRot(armR.shoulderPivot, armRX, armRY, armRZ, k);
    lerpRot(armR.elbowPivot, elbowRX, 0, 0, k);

    lerpRot(legL.hipPivot, legLX, 0, 0, k);
    lerpRot(legL.kneePivot, kneeLX, 0, 0, k);
    lerpRot(legR.hipPivot, legRX, 0, 0, k);
    lerpRot(legR.kneePivot, kneeRX, 0, 0, k);

    // Update Ground Telegraph Ring pulsing during Windup/Attack
    if (isWindup || isSwipe || isThrow) {
      warnRing.visible = true;
      const pulse = (time * 2.4) % 1.0;
      warnInnerRing.scale.setScalar(0.25 + pulse * 0.85);
      warnInnerMat.opacity = (1.0 - pulse) * 0.45;
      warnOuterMat.opacity = 0.62 + Math.sin(time * 16.0) * 0.22;
    } else if (warnRing.visible && !(t && t.forceWarnRing)) {
      // Keep clean unless explicitly pulsing
      warnRing.visible = false;
    }
  }

  return {
    root,
    bodyPivot,
    napeMesh,
    tendL: legL.tendonMesh,
    tendR: legR.tendonMesh,
    armLMesh: armL.forearmGroup,
    armRMesh: armR.forearmGroup,
    armorPlates,
    warnRing,
    napeMat,
    updateAnim,
    breakPartVisual,
  };
}
