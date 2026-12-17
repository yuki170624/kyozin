import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const _m4 = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const _e = new THREE.Euler();

function bakeBox(w, h, d, px = 0, py = 0, pz = 0, rx = 0, ry = 0, rz = 0) {
  const raw = new THREE.BoxGeometry(w, h, d);
  const g = raw.toNonIndexed();
  raw.dispose();
  _p.set(px, py, pz);
  _e.set(rx, ry, rz);
  _q.setFromEuler(_e);
  _s.set(1, 1, 1);
  _m4.compose(_p, _q, _s);
  g.applyMatrix4(_m4);
  return g;
}

function mergeParts(parts) {
  const merged = mergeGeometries(parts, false);
  for (let i = 0; i < parts.length; i++) parts[i].dispose();
  return merged;
}

const _voxelTitanCache = new Map();

function getVoxelTitanGeoBundle(kind) {
  if (_voxelTitanCache.has(kind)) return _voxelTitanCache.get(kind);

  const isArmored = kind === 'armored';
  const isAbnormal = kind === 'abnormal';
  const isThrower = kind === 'thrower';
  const armLenScale = isThrower ? 1.24 : isAbnormal ? 1.08 : 1.0;

  // 1. Chunky Layered Voxel Pelvis
  const pelvis = mergeParts([
    bakeBox(2.85, 1.45, 1.95, 0, 0, 0),
    bakeBox(2.35, 0.55, 2.15, 0, 0.22, 0.05),
  ]);

  // 2. Sculpted Layered Voxel Torso (Ribcage, Pecs, 6-pack Abs, Dorsal Spine Ridge!)
  const torsoParts = [
    // Main upper chest block
    bakeBox(isThrower ? 3.55 : 3.25, 1.85, isThrower ? 2.45 : 2.05, 0, 2.75, 0),
    // Lower tapered waist/abdomen
    bakeBox(2.55, 1.85, 1.78, 0, 1.12, 0),
    // Broad shoulder traps
    bakeBox(3.75, 0.72, 1.85, 0, 3.52, -0.04),
    // Front sculpted pectoral voxel slabs (+Z)
    bakeBox(1.32, 0.88, 0.42, -0.78, 2.86, 1.06),
    bakeBox(1.32, 0.88, 0.42, 0.78, 2.86, 1.06),
    // Sculpted 6-pack abs voxel blocks (+Z)
    bakeBox(0.74, 0.42, 0.30, -0.44, 1.95, 0.92),
    bakeBox(0.74, 0.42, 0.30, 0.44, 1.95, 0.92),
    bakeBox(0.70, 0.40, 0.28, -0.42, 1.42, 0.90),
    bakeBox(0.70, 0.40, 0.28, 0.42, 1.42, 0.90),
    bakeBox(0.64, 0.38, 0.26, -0.38, 0.92, 0.86),
    bakeBox(0.64, 0.38, 0.26, 0.38, 0.92, 0.86),
    // Dorsal scapula slabs + protruding spine blocks (-Z)
    bakeBox(1.12, 1.24, 0.32, -0.82, 2.84, -1.04),
    bakeBox(1.12, 1.24, 0.32, 0.82, 2.84, -1.04),
    bakeBox(0.46, 0.38, 0.36, 0, 3.10, -1.10),
    bakeBox(0.42, 0.38, 0.34, 0, 2.45, -1.06),
    bakeBox(0.38, 0.38, 0.32, 0, 1.80, -1.00),
    bakeBox(0.36, 0.38, 0.30, 0, 1.15, -0.96),
  ];
  const torso = mergeParts(torsoParts);

  // 3. Thrower (Beast Colossus) Stepped Voxel Fur Mantle
  let throwerFurGeo = null;
  if (isThrower) {
    const fParts = [
      bakeBox(4.05, 0.92, 2.85, 0, 3.50, -0.06),
      bakeBox(3.45, 0.72, 2.55, 0, 2.95, -0.18),
    ];
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      fParts.push(
        bakeBox(0.64, 1.15 + (i % 2) * 0.35, 0.56, Math.sin(a) * 1.92, 3.10, Math.cos(a) * 1.32, 0, a, 0)
      );
    }
    throwerFurGeo = mergeParts(fParts);
  }

  // 4. Voxel Neck + Trapezoid Struts
  const neck = mergeParts([
    bakeBox(1.38, 1.02, 1.38, 0, 0.36, 0),
    bakeBox(0.55, 0.72, 0.55, -0.78, 0.10, -0.22, 0, 0, -0.45),
    bakeBox(0.55, 0.72, 0.55, 0.78, 0.10, -0.22, 0, 0, 0.45),
  ]);

  // 5. Crisp Glowing Voxel Nape Weakpoint Block (z < 0, exact weakpoint surface)
  const nape = bakeBox(1.06, 0.92, 0.38, 0, 0, 0);

  // 6. Terrifying Sculpted Voxel Skull / Cranium (+Z face)
  const cranium = mergeParts([
    bakeBox(1.76, 1.56, 1.84, 0, 0.12, 0),
    // Overhanging brow ridge
    bakeBox(1.78, 0.38, 0.44, 0, 0.36, 0.86),
    // Cheekbone slabs
    bakeBox(0.46, 0.56, 0.44, -0.68, -0.16, 0.74),
    bakeBox(0.46, 0.56, 0.44, 0.68, -0.16, 0.74),
    // Nose bridge block
    bakeBox(0.32, 0.48, 0.36, 0, -0.02, 0.96),
    // Upper lip maxilla
    bakeBox(1.34, 0.28, 0.52, 0, -0.34, 0.78),
    // Voxel ears
    bakeBox(0.24, 0.48, 0.34, -0.96, 0.02, -0.04),
    bakeBox(0.24, 0.48, 0.34, 0.96, 0.02, -0.04),
  ]);

  const mouthCavity = bakeBox(1.16, 0.68, 0.88, 0, -0.42, 0.48);

  const socketsGeo = mergeParts([
    bakeBox(0.46, 0.36, 0.24, -0.40, 0.06, 0.86),
    bakeBox(0.46, 0.36, 0.24, 0.40, 0.06, 0.86),
  ]);
  const eyeballsGeo = mergeParts([
    bakeBox(0.30, 0.24, 0.18, -0.40, 0.06, 0.94),
    bakeBox(0.30, 0.24, 0.18, 0.40, 0.06, 0.94),
  ]);
  const pupilsGeo = mergeParts([
    bakeBox(0.11, 0.11, 0.08, -0.40, 0.06, 1.02),
    bakeBox(0.11, 0.11, 0.08, 0.40, 0.06, 1.02),
  ]);

  // Grinning Voxel Teeth Rows (Upper & Lower)
  const uTeeth = [];
  const lTeeth = [];
  for (let i = -3; i <= 3; i++) {
    const tx = i * 0.175;
    const tz = 0.94 - Math.abs(i) * 0.045;
    uTeeth.push(bakeBox(0.125, 0.18, 0.10, tx, -0.50, tz));
    lTeeth.push(bakeBox(0.115, 0.17, 0.10, tx * 0.94, -0.22, tz - 0.10));
  }
  const upperTeethGeo = mergeParts(uTeeth);
  const lowerTeethGeo = mergeParts(lTeeth);

  // Hinged Voxel Jaw
  const mandible = mergeParts([
    bakeBox(1.36, 0.46, 1.18, 0, -0.34, 0.36),
    bakeBox(1.06, 0.34, 0.42, 0, -0.48, 0.84),
  ]);

  // Distinct Stepped Voxel Hair / Spiked Crest / Beast Mane
  const hairParts = [
    bakeBox(1.94, 0.48, 2.02, 0, 0.92, -0.04),
    bakeBox(1.96, 1.38, 0.46, 0, 0.32, -0.92),
    bakeBox(0.32, 1.15, 1.48, -0.94, 0.42, -0.24),
    bakeBox(0.32, 1.15, 1.48, 0.94, 0.42, -0.24),
  ];
  if (isArmored) {
    // Sharp blond voxel hair spikes swept back
    for (let i = -2; i <= 2; i++) {
      hairParts.push(bakeBox(0.34, 0.65 + (2 - Math.abs(i)) * 0.16, 0.42, i * 0.36, 1.24, -0.18 - Math.abs(i) * 0.1, -0.55, 0, -i * 0.14));
    }
  } else {
    // Shaggy stepped hanging voxel hair blocks
    for (let i = -2; i <= 2; i++) {
      hairParts.push(bakeBox(0.42, isAbnormal ? 1.18 : 0.88, 0.38, i * 0.38, -0.25, -1.04, 0.18, 0, 0));
    }
    if (isAbnormal) {
      hairParts.push(bakeBox(0.55, 0.42, 0.34, -0.52, 0.64, 0.92));
      hairParts.push(bakeBox(0.48, 0.38, 0.34, 0.45, 0.66, 0.92));
    }
  }
  const hairGeo = mergeParts(hairParts);
  const beardGeo = isThrower ? bakeBox(1.24, 0.68, 0.56, 0, -0.68, 0.66) : null;

  // 7. Voxel Arms, Hands & Fingers
  const upperLen = 2.38 * armLenScale;
  const lowerLen = 2.28 * armLenScale;
  const deltoid = bakeBox(1.48, 1.38, 1.38, 0, 0, 0);
  const upperArm = mergeParts([
    bakeBox(1.12, upperLen, 1.16, 0, -upperLen * 0.52, 0),
    bakeBox(1.26, upperLen * 0.48, 1.28, 0, -upperLen * 0.44, 0.04),
  ]);
  const forearm = mergeParts([
    bakeBox(0.92, lowerLen, 0.96, 0, -lowerLen * 0.5, 0),
    bakeBox(1.06, lowerLen * 0.42, 1.08, 0, -lowerLen * 0.28, 0.02),
  ]);
  const stump = bakeBox(0.86, 0.48, 0.86, 0, 0, 0);

  function buildVoxelHand(side) {
    const parts = [bakeBox(0.56, 0.88, 0.86, 0, -0.32, 0)];
    for (let f = 0; f < 4; f++) {
      const fz = -0.27 + f * 0.18;
      parts.push(bakeBox(0.16, 0.56, 0.14, -side * 0.10, -0.94, fz, 0, 0, -side * 0.32));
    }
    parts.push(bakeBox(0.20, 0.46, 0.18, -side * 0.16, -0.44, 0.44, 0.45, 0, -side * 0.35));
    return mergeParts(parts);
  }
  const handLGeo = buildVoxelHand(-1);
  const handRGeo = buildVoxelHand(1);

  // 8. Voxel Legs, Knees, Achilles Tendons & Chunky Feet
  const thighLen = 2.95;
  const calfLen = 2.82;
  const thigh = mergeParts([
    bakeBox(1.38, thighLen, 1.48, 0, -thighLen * 0.5, 0),
    bakeBox(1.50, thighLen * 0.48, 1.60, 0, -thighLen * 0.38, 0.06),
  ]);
  const kneeCap = bakeBox(1.06, 0.82, 1.08, 0, 0, 0.10);
  const calf = mergeParts([
    bakeBox(1.08, calfLen, 1.14, 0, -calfLen * 0.5, 0),
    bakeBox(1.22, calfLen * 0.44, 1.28, 0, -calfLen * 0.32, -0.06),
  ]);
  const tendon = bakeBox(0.46, 1.38, 0.32, 0, 0, 0);

  function buildVoxelFoot(side) {
    const parts = [bakeBox(1.06, 0.62, 1.88, 0, -0.10, 0.24)];
    for (let t = 0; t < 4; t++) {
      parts.push(bakeBox(0.22, 0.34, 0.36, -side * (-0.34 + t * 0.22), -0.22, 1.24));
    }
    return mergeParts(parts);
  }
  const footLGeo = buildVoxelFoot(-1);
  const footRGeo = buildVoxelFoot(1);

  const bundle = {
    pelvis,
    torso,
    throwerFurGeo,
    neck,
    nape,
    cranium,
    mouthCavity,
    socketsGeo,
    eyeballsGeo,
    pupilsGeo,
    upperTeethGeo,
    lowerTeethGeo,
    mandible,
    hairGeo,
    beardGeo,
    deltoid,
    upperArm,
    forearm,
    stump,
    handLGeo,
    handRGeo,
    thigh,
    kneeCap,
    calf,
    tendon,
    footLGeo,
    footRGeo,
    upperLen,
    lowerLen,
    thighLen,
    calfLen,
  };
  _voxelTitanCache.set(kind, bundle);
  return bundle;
}

/**
 * High-Craft Voxel Titan / Colossus Rig!
 * Zero visual stutter, ultra-low triangle count, unmistakable voxel blocks,
 * and 100% API + weakpoint-position compatibility with combat.js & physics.js.
 */
export function createTitanRig(kind = 'normal', sc = 1.0, texLib = {}, shaders = null) {
  const root = new THREE.Group();
  root.name = `VoxelTitan_${kind}`;

  const isArmored = kind === 'armored';
  const isAbnormal = kind === 'abnormal';
  const isThrower = kind === 'thrower';
  const geos = getVoxelTitanGeoBundle(kind);

  const bodyMat = new THREE.MeshStandardMaterial({
    color: isArmored ? 0xb5291e : isThrower ? 0x6b4b38 : isAbnormal ? 0xd9a896 : 0xdeaf8e,
    roughness: isArmored ? 0.56 : 0.84,
    metalness: isArmored ? 0.08 : 0.01,
    envMapIntensity: isArmored ? 0.72 : 0.42,
    emissive: isArmored ? 0x450904 : 0x0d0403,
    emissiveIntensity: isArmored ? 0.48 : 0.05,
  });

  const armorMat = new THREE.MeshStandardMaterial({
    color: 0xe6dcc8,
    roughness: 0.62,
    metalness: 0.12,
  });

  const hairMat = new THREE.MeshStandardMaterial({
    color: isArmored ? 0xede2c4 : isThrower ? 0x3b2619 : isAbnormal ? 0x451517 : 0x261d19,
    roughness: 0.86,
  });

  const socketMat = new THREE.MeshStandardMaterial({ color: 0x100707, roughness: 0.92 });
  const mouthInteriorMat = new THREE.MeshStandardMaterial({ color: 0x380b0b, roughness: 0.68 });
  const toothMat = new THREE.MeshStandardMaterial({ color: 0xf2ebda, roughness: 0.38 });

  const eyeGlowColor = isArmored ? 0xffaa1a : isAbnormal ? 0xff2a1f : isThrower ? 0xffb82e : 0xe3eccd;
  const eyeMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: eyeGlowColor,
    emissiveIntensity: isArmored || isAbnormal || isThrower ? 2.4 : 0.9,
    roughness: 0.18,
  });
  const pupilMat = new THREE.MeshBasicMaterial({ color: 0x090505 });

  const tendonMatL = new THREE.MeshStandardMaterial({
    color: 0xeb4b42,
    emissive: 0x991612,
    emissiveIntensity: 0.95,
    roughness: 0.52,
  });
  const tendonMatR = tendonMatL.clone();
  const stumpMat = new THREE.MeshStandardMaterial({
    color: 0x8a1010,
    emissive: 0x3b0404,
    emissiveIntensity: 0.65,
    roughness: 0.45,
  });

  let napeMat;
  if (shaders && typeof shaders.createNapePulseMaterial === 'function') {
    napeMat = shaders.createNapePulseMaterial();
  } else {
    napeMat = new THREE.MeshStandardMaterial({
      color: 0xff3b2f,
      emissive: 0xff2218,
      emissiveIntensity: 1.5,
      roughness: 0.4,
    });
  }

  // Scaled body pivot
  const bodyPivot = new THREE.Group();
  bodyPivot.position.y = 5.95 * sc;
  bodyPivot.scale.setScalar(sc);
  root.add(bodyPivot);

  const armorPieces = [];
  function addArmorBlock(w, h, d, parent, px, py, pz, rx = 0, ry = 0, rz = 0) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), armorMat);
    m.position.set(px, py, pz);
    m.rotation.set(rx, ry, rz);
    m.castShadow = true;
    m.receiveShadow = true;
    parent.add(m);
    armorPieces.push(m);
    return m;
  }

  // PELVIS & TORSO
  const pelvisMesh = new THREE.Mesh(geos.pelvis, bodyMat);
  pelvisMesh.castShadow = true;
  pelvisMesh.receiveShadow = true;
  bodyPivot.add(pelvisMesh);

  const torsoPivot = new THREE.Group();
  torsoPivot.position.set(0, 0.45, 0);
  bodyPivot.add(torsoPivot);

  const torsoMesh = new THREE.Mesh(geos.torso, bodyMat);
  torsoMesh.castShadow = true;
  torsoMesh.receiveShadow = true;
  torsoPivot.add(torsoMesh);

  if (isThrower && geos.throwerFurGeo) {
    const furMesh = new THREE.Mesh(geos.throwerFurGeo, hairMat);
    furMesh.castShadow = true;
    torsoPivot.add(furMesh);
  }

  // Chunky Voxel Bone-Armor Plates for Armored Colossus!
  if (isArmored) {
    for (const side of [-1, 1]) {
      addArmorBlock(1.48, 1.12, 0.34, torsoPivot, side * 0.84, 2.86, 1.18, 0, side * 0.14, 0);
      addArmorBlock(1.26, 0.46, 0.30, torsoPivot, side * 0.96, 3.68, 0.44, -0.35, side * 0.15, -side * 0.18);
      addArmorBlock(1.36, 1.38, 0.32, torsoPivot, side * 0.82, 2.78, -1.14, 0, -side * 0.12, 0);
      addArmorBlock(0.32, 1.24, 1.12, torsoPivot, side * 1.64, 1.85, 0.04);
    }
    for (let row = 0; row < 3; row++) {
      addArmorBlock(1.56 - row * 0.14, 0.44, 0.28, torsoPivot, 0, 1.98 - row * 0.54, 1.08);
    }
    addArmorBlock(2.25, 0.62, 0.32, bodyPivot, 0, 0.02, 1.08);
  }

  // NECK & VOXEL NAPE WEAKPOINT
  const neckPivot = new THREE.Group();
  neckPivot.position.set(0, 3.82, 0.08);
  torsoPivot.add(neckPivot);

  const neckMesh = new THREE.Mesh(geos.neck, bodyMat);
  neckMesh.castShadow = true;
  neckPivot.add(neckMesh);

  const napeMesh = new THREE.Mesh(geos.nape, napeMat);
  napeMesh.name = 'TitanNapeWeakpoint';
  napeMesh.position.set(0, 0.34, -0.82);
  neckPivot.add(napeMesh);

  // HEAD, GLOWING VOXEL EYES, HINGED JAW & HAIR
  const headPivot = new THREE.Group();
  headPivot.position.set(0, 1.18, 0.14);
  neckPivot.add(headPivot);

  const craniumMesh = new THREE.Mesh(geos.cranium, bodyMat);
  craniumMesh.castShadow = true;
  craniumMesh.receiveShadow = true;
  headPivot.add(craniumMesh);

  headPivot.add(
    new THREE.Mesh(geos.mouthCavity, mouthInteriorMat),
    new THREE.Mesh(geos.socketsGeo, socketMat),
    new THREE.Mesh(geos.eyeballsGeo, eyeMat),
    new THREE.Mesh(geos.pupilsGeo, pupilMat),
    new THREE.Mesh(geos.upperTeethGeo, toothMat),
    new THREE.Mesh(geos.hairGeo, hairMat)
  );

  const jawPivot = new THREE.Group();
  jawPivot.position.set(0, -0.34, 0.08);
  headPivot.add(jawPivot);

  const mandible = new THREE.Mesh(geos.mandible, bodyMat);
  mandible.castShadow = true;
  jawPivot.add(mandible);
  jawPivot.add(new THREE.Mesh(geos.lowerTeethGeo, toothMat));
  if (geos.beardGeo) jawPivot.add(new THREE.Mesh(geos.beardGeo, hairMat));

  if (isArmored) {
    addArmorBlock(1.88, 0.56, 0.42, headPivot, 0, 0.48, 0.88);
    addArmorBlock(0.32, 0.72, 0.74, headPivot, -0.88, -0.06, 0.54);
    addArmorBlock(0.32, 0.72, 0.74, headPivot, 0.88, -0.06, 0.54);
    addArmorBlock(1.24, 0.48, 0.36, jawPivot, 0, -0.36, 0.92);
  }

  const handHazardMat = new THREE.MeshBasicMaterial({
    color: 0xff2838,
    transparent: true,
    opacity: 0.0,
    wireframe: false,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });

  // ARTICULATED VOXEL ARMS
  function buildArm(side) {
    const shoulderPivot = new THREE.Group();
    shoulderPivot.position.set(side * (isThrower ? 2.24 : 2.02), 3.45, 0.05);

    const deltoid = new THREE.Mesh(geos.deltoid, bodyMat);
    deltoid.castShadow = true;
    shoulderPivot.add(deltoid);

    if (isArmored) {
      addArmorBlock(0.42, 1.32, 1.48, shoulderPivot, side * 0.76, 0.14, 0);
    }

    const upperArm = new THREE.Mesh(geos.upperArm, bodyMat);
    upperArm.castShadow = true;
    upperArm.receiveShadow = true;
    shoulderPivot.add(upperArm);

    const elbowPivot = new THREE.Group();
    elbowPivot.position.y = -geos.upperLen * 0.98;
    shoulderPivot.add(elbowPivot);

    const stump = new THREE.Mesh(geos.stump, stumpMat);
    stump.visible = false;
    elbowPivot.add(stump);

    const forearmGroup = new THREE.Group();
    elbowPivot.add(forearmGroup);

    const forearm = new THREE.Mesh(geos.forearm, bodyMat);
    forearm.castShadow = true;
    forearm.receiveShadow = true;
    forearmGroup.add(forearm);

    if (isArmored) {
      addArmorBlock(0.32, geos.lowerLen * 0.76, 0.96, forearmGroup, side * 0.52, -geos.lowerLen * 0.48, 0.06);
    }

    const handGroup = new THREE.Group();
    handGroup.position.y = -geos.lowerLen * 0.98;
    forearmGroup.add(handGroup);

    const mergedHand = new THREE.Mesh(side < 0 ? geos.handLGeo : geos.handRGeo, bodyMat);
    mergedHand.castShadow = true;
    handGroup.add(mergedHand);

    // 3D Voxel Danger Glow around each Titan Hand so players can read & dodge the actual hand!
    const handDangerBox = new THREE.Mesh(new THREE.BoxGeometry(1.45, 1.65, 1.45), handHazardMat);
    handDangerBox.position.set(0, -0.55, 0);
    handDangerBox.visible = false;
    handGroup.add(handDangerBox);

    return { shoulderPivot, elbowPivot, forearmGroup, handGroup, handDangerBox, stump };
  }

  const armL = buildArm(-1);
  const armR = buildArm(1);
  torsoPivot.add(armL.shoulderPivot, armR.shoulderPivot);

  // ARTICULATED VOXEL LEGS & ACHILLES TENDONS
  function buildLeg(side, tendonMat) {
    const hipPivot = new THREE.Group();
    hipPivot.position.set(side * 0.94, -0.25, 0);

    const thigh = new THREE.Mesh(geos.thigh, bodyMat);
    thigh.castShadow = true;
    thigh.receiveShadow = true;
    hipPivot.add(thigh);

    if (isArmored) {
      addArmorBlock(1.26, 2.02, 0.34, hipPivot, side * 0.10, -1.42, 0.76);
    }

    const kneePivot = new THREE.Group();
    kneePivot.position.y = -geos.thighLen * 0.96;
    hipPivot.add(kneePivot);

    kneePivot.add(new THREE.Mesh(geos.kneeCap, bodyMat));

    const calf = new THREE.Mesh(geos.calf, bodyMat);
    calf.castShadow = true;
    calf.receiveShadow = true;
    kneePivot.add(calf);

    if (isArmored) {
      addArmorBlock(1.06, 2.02, 0.32, kneePivot, 0, -1.25, 0.62);
    }

    const tendonMesh = new THREE.Mesh(geos.tendon, tendonMat);
    tendonMesh.name = side < 0 ? 'TendonL' : 'TendonR';
    tendonMesh.position.set(0, -1.55, -0.58);
    kneePivot.add(tendonMesh);

    const footGroup = new THREE.Group();
    footGroup.position.set(0, -geos.calfLen * 0.98, 0.24);
    kneePivot.add(footGroup);

    const mergedFoot = new THREE.Mesh(side < 0 ? geos.footLGeo : geos.footRGeo, bodyMat);
    mergedFoot.castShadow = true;
    mergedFoot.receiveShadow = true;
    footGroup.add(mergedFoot);

    return { hipPivot, kneePivot, tendonMesh, footGroup };
  }

  const legL = buildLeg(-1, tendonMatL);
  const legR = buildLeg(1, tendonMatR);
  bodyPivot.add(legL.hipPivot, legR.hipPivot);

  // GROUND TELEGRAPH VOXEL DANGER FRAME (`warnRing`)
  const warnOuterMat = new THREE.MeshBasicMaterial({
    color: 0xff2233,
    transparent: true,
    opacity: 0.74,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const warnRadius = (isArmored ? 7.8 : isThrower ? 6.8 : 5.8) * sc;
  const warnRing = new THREE.Mesh(new THREE.RingGeometry(warnRadius * 0.84, warnRadius, 8), warnOuterMat);
  warnRing.rotation.x = -Math.PI * 0.5;
  warnRing.position.y = 0.20;
  warnRing.visible = false;
  root.add(warnRing);

  const warnInnerMat = new THREE.MeshBasicMaterial({
    color: 0xff4422,
    transparent: true,
    opacity: 0.26,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  warnRing.add(new THREE.Mesh(new THREE.RingGeometry(warnRadius * 0.15, warnRadius * 0.82, 8), warnInnerMat));

  // PART DESTRUCTION VISUALS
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
      }
    } else if (key === 'arms') {
      armsBroken = true;
      armL.forearmGroup.visible = false;
      armR.forearmGroup.visible = false;
      armL.stump.visible = true;
      armR.stump.visible = true;
    } else if (key === 'armor') {
      armorBroken = true;
      for (let i = 0; i < armorPieces.length; i++) {
        armorPieces[i].visible = false;
      }
      bodyMat.emissive.setHex(0x6e1008);
      bodyMat.emissiveIntensity = 0.85;
    }
  }

  function restorePartVisual(key) {
    if (key === 'legs') {
      legsBroken = false;
      for (const m of [tendonMatL, tendonMatR]) {
        m.color.setHex(0xeb4b42);
        m.emissive.setHex(0x991612);
        m.emissiveIntensity = 0.95;
      }
    } else if (key === 'arms') {
      armsBroken = false;
      armL.forearmGroup.visible = true;
      armR.forearmGroup.visible = true;
      armL.stump.visible = false;
      armR.stump.visible = false;
    } else if (key === 'armor') {
      armorBroken = false;
      for (let i = 0; i < armorPieces.length; i++) {
        armorPieces[i].visible = true;
      }
      bodyMat.emissive.copy(baseBodyEmissive);
      bodyMat.emissiveIntensity = baseBodyEmissiveInt;
    }
  }

  let flashTimer = 0;
  const baseBodyEmissive = bodyMat.emissive.clone();
  const baseBodyEmissiveInt = bodyMat.emissiveIntensity;
  const baseArmorEmissive = armorMat.emissive.clone();

  function setHitFlash(val = 1.0) {
    flashTimer = Math.max(flashTimer, val);
  }

  // PROCEDURAL TITAN ANIMATION LOOP
  let animPhase = Math.random() * Math.PI * 2;
  let curBodyY = 5.95 * sc;
  let curRootTiltX = 0;
  let curRootTiltZ = 0;
  let curTorsoX = 0;
  let curTorsoY = 0;
  let curTorsoZ = 0;
  let curHeadX = 0;
  let curHeadY = 0;
  let curHeadZ = 0;
  let curJawX = 0.08;

  function updateAnim(dt, titanData = {}, time = 0) {
    const safeDt = Math.min(0.05, Math.max(0.0001, dt || 0.016));
    const tState = titanData.state || 'chase';
    const alive = titanData.alive !== false;
    const isKneel = tState === 'kneel' || (legsBroken && tState !== 'dying');
    const isStun = tState === 'stun' || tState === 'stunned';
    const isWindup = tState === 'windup' || tState === 'telegraph';
    const isAttack = tState === 'attack' || tState === 'slam' || tState === 'swipe';
    const isDevour = tState === 'devour';
    const isWireGrab = tState === 'wire_grab';
    const isThrow = tState === 'throw' || tState === 'throwWindup' || tState === 'throw_windup';
    const isDying = !alive || tState === 'dying' || tState === 'dead';
    const isMoving =
      !isKneel && !isStun && !isDying && !isWindup && !isAttack && !isDevour && !isWireGrab &&
      (titanData.moving !== false && ((titanData.speed || 0) > 0.1 || tState === 'chase' || tState === 'patrol' || tState === 'walk' || tState === 'run'));

    if (typeof titanData.x === 'number') root.position.x = titanData.x;
    if (typeof titanData.y === 'number') root.position.y = titanData.y;
    if (typeof titanData.z === 'number') root.position.z = titanData.z;
    if (typeof titanData.yaw === 'number') root.rotation.y = titanData.yaw;

    if (napeMat && napeMat.uniforms && napeMat.uniforms.uTime) {
      napeMat.uniforms.uTime.value = time;
    }

    if (flashTimer > 0) {
      flashTimer = Math.max(0, flashTimer - safeDt * 6.5);
      bodyMat.emissive.setRGB(
        THREE.MathUtils.lerp(baseBodyEmissive.r, 1.0, flashTimer * 0.85),
        THREE.MathUtils.lerp(baseBodyEmissive.g, 0.72, flashTimer * 0.85),
        THREE.MathUtils.lerp(baseBodyEmissive.b, 0.55, flashTimer * 0.85)
      );
      bodyMat.emissiveIntensity = baseBodyEmissiveInt + flashTimer * 1.75;
      if (isArmored && !armorBroken) {
        armorMat.emissive.setRGB(flashTimer * 0.8, flashTimer * 0.65, flashTimer * 0.35);
        armorMat.emissiveIntensity = flashTimer * 1.4;
      }
    } else {
      bodyMat.emissive.copy(baseBodyEmissive);
      bodyMat.emissiveIntensity = armorBroken ? 0.85 : baseBodyEmissiveInt;
      if (isArmored) armorMat.emissive.copy(baseArmorEmissive);
    }

    const isStomp = titanData.attackType === 'stomp';
    const isHandStrike =
      (isWindup || isAttack) &&
      !isDying &&
      !armsBroken &&
      (titanData.attackType === 'swipe' ||
        titanData.attackType === 'air_swat' ||
        titanData.attackType === 'grab');

    // Ground telegraph ring ONLY shows for ground Stomp (so players know aerial hand attacks must be dodged by avoiding the 3D hands!)
    if (isWindup && !isDying && isStomp) {
      warnRing.visible = true;
      const pulse = 0.82 + 0.18 * Math.sin(time * 18.0);
      warnOuterMat.opacity = 0.58 + 0.34 * pulse;
      warnInnerMat.opacity = 0.18 + 0.16 * pulse;
      warnRing.rotation.z = time * 1.4;
    } else {
      warnRing.visible = false;
    }

    // 3D Hand Danger Aura glows brightly during hand windup & active swing!
    if (isHandStrike) {
      const pulse = 0.5 + 0.5 * Math.sin(time * 24.0);
      handHazardMat.color.setHex(titanData.attackType === 'grab' ? 0xff9911 : 0xff2438);
      handHazardMat.opacity = isAttack ? 0.55 : 0.22 + pulse * 0.24;
      armR.handDangerBox.visible = true;
      armL.handDangerBox.visible = titanData.attackType !== 'grab';
    } else {
      armR.handDangerBox.visible = false;
      armL.handDangerBox.visible = false;
    }

    const strideRate = isAbnormal ? 7.4 : isArmored ? 4.4 : isThrower ? 3.8 : 4.2;
    if (isMoving) animPhase += safeDt * strideRate;
    else if (!isDying) animPhase += safeDt * 1.4;

    const s = Math.sin(animPhase);
    const c = Math.cos(animPhase);

    let targetBodyY = 5.95 * sc;
    let targetRootTiltX = 0;
    let targetRootTiltZ = 0;
    let targetTorsoX = 0.06;
    let targetTorsoY = 0;
    let targetTorsoZ = 0;
    let targetHeadX = 0;
    let targetHeadY = 0;
    let targetHeadZ = 0;
    let targetJawX = 0.08 + Math.max(0, Math.sin(time * 2.2)) * 0.06;

    let lHipX = 0, lKneeX = 0.06;
    let rHipX = 0, rKneeX = 0.06;
    let lShX = 0.08, lShZ = -0.18, lElbX = -0.25;
    let rShX = 0.08, rShZ = 0.18, rElbX = -0.25;

    if (isDying) {
      const dissolve = THREE.MathUtils.clamp(titanData.dissolve || 0, 0, 1);
      const fallEase = 1.0 - Math.pow(1.0 - Math.min(1, dissolve * 2.4), 2.2);
      targetRootTiltX = fallEase * 1.48;
      targetRootTiltZ = fallEase * 0.16;
      targetBodyY = THREE.MathUtils.lerp(5.95 * sc, 1.55 * sc, fallEase);
      targetJawX = 0.55;
      lShX = -0.6 * fallEase; lShZ = -0.85 * fallEase;
      rShX = -0.4 * fallEase; rShZ = 0.92 * fallEase;
      lHipX = 0.25 * fallEase; lKneeX = 0.4 * fallEase;
      rHipX = -0.15 * fallEase; rKneeX = 0.55 * fallEase;
      const shrink = dissolve > 0.35 ? Math.max(0.05, 1.0 - (dissolve - 0.35) / 0.65) : 1.0;
      bodyPivot.scale.setScalar(sc * shrink);
    } else if (isKneel) {
      targetBodyY = 3.28 * sc;
      targetTorsoX = 0.42;
      targetHeadX = -0.25 + Math.sin(time * 3.5) * 0.08;
      targetJawX = 0.42 + Math.sin(time * 7.0) * 0.12;
      lHipX = -1.22; lKneeX = 2.08;
      rHipX = -0.95; rKneeX = 1.72;
      lShX = -0.45; lShZ = -0.42; lElbX = -0.55;
      rShX = -0.35; rShZ = 0.42; rElbX = -0.55;
    } else if (isStun) {
      const wobble = Math.sin(time * 9.5);
      targetBodyY = 5.65 * sc;
      targetTorsoX = -0.12;
      targetTorsoZ = wobble * 0.16;
      targetHeadY = Math.sin(time * 6.5) * 0.35;
      targetJawX = 0.52;
      lShX = -1.95; lShZ = -0.35; lElbX = -1.35;
      rShX = -1.95; rShZ = 0.35; rElbX = -1.35;
    } else if (isDevour) {
      // Terrifying Predator Devour Pose: head tilted back, jaws gaping WIDE, right hand lifting prey to mouth!
      targetBodyY = 5.95 * sc;
      targetTorsoX = -0.14;
      targetHeadX = -0.32;
      targetJawX = 0.92 + Math.sin(time * 12.0) * 0.08;
      rShX = -2.05; rShZ = -0.22; rElbX = -1.45;
      lShX = -0.45; lShZ = -0.55; lElbX = -0.45;
    } else if (isWireGrab) {
      // Snatched Player Wire Pose: right arm yanking hard overhead preparing to slam prey into ground!
      targetBodyY = 5.85 * sc;
      targetTorsoX = -0.18;
      targetTorsoY = -0.35;
      targetJawX = 0.55;
      rShX = -2.65; rShZ = 0.35; rElbX = -0.35;
      lShX = -1.45; lShZ = -0.45; lElbX = -0.65;
    } else if (isWindup) {
      // Aim arm elevation dynamically toward target height so hands visibly telegraph where they'll swat!
      const tgtNormY =
        typeof titanData.attackTargetY === 'number'
          ? THREE.MathUtils.clamp((titanData.attackTargetY - (titanData.y || 0)) / (12.5 * sc), 0.1, 1.35)
          : 0.7;
      targetBodyY = 5.75 * sc;
      targetTorsoX = isStomp ? -0.10 : -0.22;
      targetTorsoY = isStomp ? -0.18 : titanData.attackType === 'air_swat' ? -0.88 : -0.58;
      targetJawX = titanData.attackType === 'grab' ? 0.85 : 0.66;
      targetHeadX = -0.18;
      if (isStomp) {
        // Lift right leg high for unmistakable ground stomp telegraph!
        lHipX = 0.12; lKneeX = 0.22;
        rHipX = -1.25; rKneeX = 1.45;
        lShX = -0.55; lShZ = -0.65; lElbX = -0.45;
        rShX = -0.55; rShZ = 0.65; rElbX = -0.45;
      } else if (titanData.attackType === 'air_swat') {
        // Cock right arm wide and high to swat airborne scouts out of the sky!
        const aimLift = 1.35 + tgtNormY * 1.05;
        lShX = -1.45; lShZ = -1.15; lElbX = -0.22;
        rShX = -aimLift; rShZ = 1.32; rElbX = -0.18;
        lHipX = -0.22; lKneeX = 0.35;
        rHipX = 0.18; rKneeX = 0.22;
      } else if (titanData.attackType === 'grab') {
        const aimLift = 1.15 + tgtNormY * 0.85;
        lShX = -0.95; lShZ = -0.55; lElbX = -0.45;
        rShX = -aimLift; rShZ = 0.52; rElbX = -0.25;
        lHipX = -0.22; lKneeX = 0.35;
        rHipX = 0.18; rKneeX = 0.22;
      } else {
        // Wide horizontal swipe windup
        const aimLift = 1.10 + tgtNormY * 0.9;
        lShX = -aimLift; lShZ = -1.05; lElbX = -0.22;
        rShX = -aimLift; rShZ = 1.10; rElbX = -0.22;
        lHipX = -0.22; lKneeX = 0.35;
        rHipX = 0.18; rKneeX = 0.22;
      }
    } else if (isAttack) {
      const tgtNormY =
        typeof titanData.attackTargetY === 'number'
          ? THREE.MathUtils.clamp((titanData.attackTargetY - (titanData.y || 0)) / (12.5 * sc), 0.1, 1.35)
          : 0.7;
      targetBodyY = isStomp ? 5.15 * sc : 5.45 * sc;
      targetJawX = 0.58;
      if (isStomp) {
        // Slam right foot violently into the street!
        targetTorsoX = 0.38;
        targetTorsoY = 0.24;
        lHipX = -0.25; lKneeX = 0.45;
        rHipX = 0.32; rKneeX = 0.12;
        lShX = -0.35; lShZ = -0.55; lElbX = -0.4;
        rShX = -0.35; rShZ = 0.55; rElbX = -0.4;
      } else if (titanData.attackType === 'air_swat') {
        // Sweeping diagonal hand swat across target altitude!
        const sweepX = -0.45 - tgtNormY * 0.95;
        targetTorsoX = 0.16;
        targetTorsoY = 1.05;
        lShX = sweepX; lShZ = -0.35; lElbX = -0.15;
        rShX = sweepX; rShZ = -0.82; rElbX = -0.12;
        lHipX = -0.30; lKneeX = 0.45;
        rHipX = 0.22; rKneeX = 0.25;
      } else if (titanData.attackType === 'grab') {
        // Lunge right hand straight forward toward scout!
        const reachX = -1.05 - tgtNormY * 0.85;
        targetTorsoX = 0.34;
        targetTorsoY = 0.45;
        lShX = -0.45; lShZ = -0.42; lElbX = -0.45;
        rShX = reachX; rShZ = -0.18; rElbX = -0.10;
        lHipX = -0.32; lKneeX = 0.48;
        rHipX = 0.24; rKneeX = 0.26;
      } else {
        // Sweeping forward horizontal hand swipe!
        const sweepX = -0.75 - tgtNormY * 0.75;
        targetTorsoX = 0.35;
        targetTorsoY = 0.82;
        lShX = sweepX; lShZ = 0.45; lElbX = -0.18;
        rShX = sweepX; rShZ = -0.55; rElbX = -0.18;
        lHipX = -0.32; lKneeX = 0.48;
        rHipX = 0.24; rKneeX = 0.26;
      }
    } else if (isThrow) {
      const pitchBack = Math.sin(time * 5.0) * 0.5 + 0.5;
      targetTorsoY = -0.75 + pitchBack * 1.15;
      targetTorsoX = -0.18 + pitchBack * 0.32;
      targetJawX = 0.48;
      rShX = -2.65 + pitchBack * 1.85; rShZ = 0.65; rElbX = -0.45;
      lShX = -0.95; lShZ = -0.55; lElbX = -0.65;
    } else if (isMoving) {
      if (isAbnormal) {
        const bounce = Math.abs(s) * 0.65 * sc;
        targetBodyY = 5.55 * sc + bounce;
        targetTorsoX = 0.34;
        targetTorsoZ = s * 0.26;
        targetTorsoY = c * 0.24;
        targetHeadZ = -s * 0.32;
        targetHeadY = Math.sin(animPhase * 0.5) * 0.38;
        targetJawX = 0.52 + Math.abs(s) * 0.20;
        lHipX = s * 0.92; lKneeX = Math.max(0.08, -c * 1.05 + 0.35);
        rHipX = -s * 0.92; rKneeX = Math.max(0.08, c * 1.05 + 0.35);
        lShX = -0.65 - c * 0.85; lShZ = -1.25 - Math.abs(s) * 0.35; lElbX = -0.22;
        rShX = -0.65 + c * 0.85; rShZ = 1.25 + Math.abs(s) * 0.35; rElbX = -0.22;
      } else if (isArmored) {
        const stomp = Math.abs(s) * 0.32 * sc;
        targetBodyY = 5.65 * sc + stomp;
        targetTorsoX = 0.32;
        targetTorsoY = s * 0.22;
        targetHeadX = -0.20;
        targetJawX = 0.22;
        lHipX = s * 0.72; lKneeX = Math.max(0.1, -c * 0.78 + 0.32);
        rHipX = -s * 0.72; rKneeX = Math.max(0.1, c * 0.78 + 0.32);
        lShX = -s * 0.82 - 0.28; lShZ = -0.32; lElbX = -0.95;
        rShX = s * 0.82 - 0.28; rShZ = 0.32; rElbX = -0.95;
      } else {
        const stepBob = Math.abs(s) * 0.26 * sc;
        targetBodyY = 5.82 * sc + stepBob;
        targetTorsoX = isThrower ? 0.22 : 0.16;
        targetTorsoZ = s * 0.09;
        targetTorsoY = s * 0.14;
        targetHeadZ = -s * 0.12;
        targetJawX = 0.18 + Math.max(0, s) * 0.12;
        lHipX = s * 0.62; lKneeX = Math.max(0.06, -c * 0.68 + 0.24);
        rHipX = -s * 0.62; rKneeX = Math.max(0.06, c * 0.68 + 0.24);
        lShX = -s * 0.48 + 0.12; lShZ = -0.24; lElbX = -0.32;
        rShX = s * 0.48 + 0.12; rShZ = 0.24; rElbX = -0.32;
      }
    } else {
      const breath = Math.sin(time * 2.1);
      targetBodyY = 5.92 * sc + breath * 0.08 * sc;
      targetTorsoX = 0.08 + breath * 0.03;
      targetHeadY = Math.sin(time * 0.9) * 0.20;
      lShX = 0.12 + breath * 0.04; lShZ = -0.22; lElbX = -0.28;
      rShX = 0.12 - breath * 0.04; rShZ = 0.22; rElbX = -0.28;
    }

    const k = 1 - Math.exp(-10 * safeDt);
    curBodyY += (targetBodyY - curBodyY) * k;
    curRootTiltX += (targetRootTiltX - curRootTiltX) * k;
    curRootTiltZ += (targetRootTiltZ - curRootTiltZ) * k;
    curTorsoX += (targetTorsoX - curTorsoX) * k;
    curTorsoY += (targetTorsoY - curTorsoY) * k;
    curTorsoZ += (targetTorsoZ - curTorsoZ) * k;
    curHeadX += (targetHeadX - curHeadX) * k;
    curHeadY += (targetHeadY - curHeadY) * k;
    curHeadZ += (targetHeadZ - curHeadZ) * k;
    curJawX += (targetJawX - curJawX) * k;

    bodyPivot.position.y = curBodyY;
    bodyPivot.rotation.set(curRootTiltX, 0, curRootTiltZ);
    torsoPivot.rotation.set(curTorsoX, curTorsoY, curTorsoZ);
    headPivot.rotation.set(curHeadX, curHeadY, curHeadZ);
    jawPivot.rotation.x = curJawX;

    legL.hipPivot.rotation.x += (lHipX - legL.hipPivot.rotation.x) * k;
    legL.kneePivot.rotation.x += (lKneeX - legL.kneePivot.rotation.x) * k;
    legR.hipPivot.rotation.x += (rHipX - legR.hipPivot.rotation.x) * k;
    legR.kneePivot.rotation.x += (rKneeX - legR.kneePivot.rotation.x) * k;

    armL.shoulderPivot.rotation.x += (lShX - armL.shoulderPivot.rotation.x) * k;
    armL.shoulderPivot.rotation.z += (lShZ - armL.shoulderPivot.rotation.z) * k;
    armL.elbowPivot.rotation.x += (lElbX - armL.elbowPivot.rotation.x) * k;
    armR.shoulderPivot.rotation.x += (rShX - armR.shoulderPivot.rotation.x) * k;
    armR.shoulderPivot.rotation.z += (rShZ - armR.shoulderPivot.rotation.z) * k;
    armR.elbowPivot.rotation.x += (rElbX - armR.elbowPivot.rotation.x) * k;
  }

  function dispose() {
    [
      bodyMat, armorMat, hairMat, socketMat, mouthInteriorMat, toothMat,
      eyeMat, pupilMat, tendonMatL, tendonMatR, stumpMat, napeMat,
      warnOuterMat, warnInnerMat, handHazardMat,
    ].forEach((m) => m && m.dispose && m.dispose());
  }

  return {
    root,
    napeMesh,
    tendL: legL.tendonMesh,
    tendR: legR.tendonMesh,
    armLMesh: armL.forearmGroup,
    armRMesh: armR.forearmGroup,
    handL: armL.handGroup,
    handR: armR.handGroup,
    elbowL: armL.elbowPivot,
    elbowR: armR.elbowPivot,
    footL: legL.footGroup,
    footR: legR.footGroup,
    warnRing,
    armorPieces,
    updateAnim,
    breakPartVisual,
    restorePartVisual,
    setHitFlash,
    dispose,
  };
}
