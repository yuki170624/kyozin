import * as THREE from 'three';
import { createTitanRig } from '../entities/titanModel.js';
import { PART_KEYS, CITY_R, STAGE_DEFS, WEAPON_SPECS } from '../core/config.js';
import {
  getPlayerAtkMul,
  getPlayerDefRed,
  getWeaponMul,
  grantTitanMaterials,
} from './progression.js';

// Reusable scratch vectors (zero per-frame GC spikes)
const _vA = new THREE.Vector3();
const _vB = new THREE.Vector3();
const _vC = new THREE.Vector3();
const _partScratchA = new THREE.Vector3();
const _partScratchB = new THREE.Vector3();
const _rayOrigin = new THREE.Vector3();
const _rayDir = new THREE.Vector3();
const _fwd = new THREE.Vector3();
const _right = new THREE.Vector3();
const _worldUp = new THREE.Vector3(0, 1, 0);

// Shared geometries & materials for boulders and Thunder Spears (low draw-call / zero alloc)
let sharedBoulderGeo = null;
let sharedBoulderMat = null;
let sharedSpearBodyGeo = null;
let sharedSpearTipGeo = null;
let sharedSpearFinGeo = null;
let sharedSpearBodyMat = null;
let sharedSpearTipMat = null;
let sharedSpearGlowMat = null;

// Wave transition timer (cleanly cleared on mission reset)
let nextWaveTimer = 0;

function ensureProjectileAssets() {
  if (!sharedBoulderGeo) {
    sharedBoulderGeo = new THREE.DodecahedronGeometry(1.45, 1);
    // Subtle jagged rock sculpting
    const pos = sharedBoulderGeo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      const n = 0.85 + 0.28 * Math.abs(Math.sin(x * 3.1 + y * 2.7 + z * 4.3));
      pos.setXYZ(i, x * n, y * n, z * n);
    }
    sharedBoulderGeo.computeVertexNormals();
    sharedBoulderMat = new THREE.MeshStandardMaterial({
      color: 0x6f655c,
      roughness: 0.92,
      metalness: 0.06,
      emissive: 0x331408,
      emissiveIntensity: 0.35,
    });
  }

  if (!sharedSpearBodyGeo) {
    sharedSpearBodyGeo = new THREE.CylinderGeometry(0.085, 0.11, 2.35, 8);
    sharedSpearBodyGeo.rotateX(Math.PI * 0.5);
    sharedSpearTipGeo = new THREE.ConeGeometry(0.145, 0.65, 8);
    sharedSpearTipGeo.rotateX(Math.PI * 0.5);
    sharedSpearFinGeo = new THREE.BoxGeometry(0.42, 0.04, 0.45);

    sharedSpearBodyMat = new THREE.MeshStandardMaterial({
      color: 0x2a313b,
      roughness: 0.38,
      metalness: 0.85,
    });
    sharedSpearTipMat = new THREE.MeshStandardMaterial({
      color: 0xd8e4f0,
      roughness: 0.22,
      metalness: 0.95,
    });
    sharedSpearGlowMat = new THREE.MeshStandardMaterial({
      color: 0xffaa22,
      emissive: 0xff6600,
      emissiveIntensity: 2.2,
      roughness: 0.3,
    });
  }
}

function createThunderSpearMesh() {
  ensureProjectileAssets();
  const group = new THREE.Group();
  const body = new THREE.Mesh(sharedSpearBodyGeo, sharedSpearBodyMat);
  const tip = new THREE.Mesh(sharedSpearTipGeo, sharedSpearTipMat);
  tip.position.z = 1.45;

  const finH = new THREE.Mesh(sharedSpearFinGeo, sharedSpearBodyMat);
  finH.position.z = -0.95;
  const finV = new THREE.Mesh(sharedSpearFinGeo, sharedSpearBodyMat);
  finV.rotation.z = Math.PI * 0.5;
  finV.position.z = -0.95;

  const coreMat = sharedSpearGlowMat.clone();
  const coreRing = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.42, 8).rotateX(Math.PI * 0.5), coreMat);
  coreRing.position.z = 0.72;

  group.add(body, tip, finH, finV, coreRing);
  return { group, coreMat };
}

function playSound(audio, ...names) {
  if (!audio) return;
  for (let i = 0; i < names.length; i++) {
    const fn = audio[names[i]];
    if (typeof fn === 'function') {
      fn.call(audio);
      return;
    }
  }
}

// ============================================================================
// Part Helpers (shared cleanly with HUD lock-on & ODM wires)
// ============================================================================
export function getPartWorldPos(t, partKey = 'nape', out = null) {
  const res = out || new THREE.Vector3();
  if (!t) return res.set(0, 0, 0);

  // Use exact 3D sculpted rig weakpoint meshes when available for millimeter precision!
  if (t.rig) {
    if (partKey === 'nape' && t.rig.napeMesh) {
      t.rig.napeMesh.getWorldPosition(res);
      if (res.lengthSq() > 0.01) return res;
    } else if (partKey === 'legs' && t.rig.tendL && t.rig.tendR) {
      t.rig.tendL.getWorldPosition(_partScratchA);
      t.rig.tendR.getWorldPosition(_partScratchB);
      res.copy(_partScratchA).add(_partScratchB).multiplyScalar(0.5);
      if (res.lengthSq() > 0.01) return res;
    } else if (partKey === 'arms' && t.rig.armLMesh && t.rig.armRMesh) {
      t.rig.armLMesh.getWorldPosition(_partScratchA);
      t.rig.armRMesh.getWorldPosition(_partScratchB);
      res.copy(_partScratchA).add(_partScratchB).multiplyScalar(0.5);
      if (res.lengthSq() > 0.01) return res;
    }
  }

  const sc = t.sc || 1.0;
  const kneelMul = t.state === 'kneel' ? 0.56 : 1.0;
  const fallDrop = t.state === 'dying' ? Math.max(0.15, 1.0 - (t.dissolve || 0) * 0.85) : 1.0;
  const hMul = kneelMul * fallDrop;
  const yaw = t.yaw || 0;
  const fwdX = Math.sin(yaw);
  const fwdZ = Math.cos(yaw);
  const baseY = t.y || 0;

  switch (partKey) {
    case 'legs':
      return res.set(t.x - fwdX * 0.45 * sc, baseY + 2.2 * sc * fallDrop, t.z - fwdZ * 0.45 * sc);
    case 'arms':
      return res.set(
        t.x + fwdX * 0.85 * sc,
        baseY + 7.2 * sc * hMul,
        t.z + fwdZ * 0.85 * sc
      );
    case 'armor':
      return res.set(t.x, baseY + 8.6 * sc * hMul, t.z);
    case 'nape':
    default:
      return res.set(
        t.x - fwdX * 0.85 * sc,
        baseY + 10.7 * sc * hMul,
        t.z - fwdZ * 0.85 * sc
      );
  }
}

export function getPartLabel(t, partKey = 'nape') {
  if (partKey === 'legs') return t?.parts?.legs?.broken ? '脚部 [破壊済]' : '脚部';
  if (partKey === 'arms') return t?.parts?.arms?.broken ? '腕部 [破壊済]' : '腕部';
  if (partKey === 'armor') return t?.parts?.armor?.broken ? '装甲 [破壊済]' : '硬質装甲';
  if (t?.parts?.armor && !t.parts.armor.broken) return 'うなじ [要装甲破壊]';
  return 'うなじ (弱点)';
}

// ============================================================================
// Line-of-Sight & Building Occlusion Stealth (Segment vs AABB)
// ============================================================================
function segmentIntersectsAABB(ax, ay, az, bx, by, bz, b) {
  const dx = bx - ax;
  const dy = by - ay;
  const dz = bz - az;
  const minY = b.minY !== undefined ? b.minY : 0;
  const maxY = b.maxY !== undefined ? b.maxY : (b.roofY !== undefined ? b.roofY : (b.height || 10));

  let tmin = 0.0;
  let tmax = 1.0;

  // X slab
  if (Math.abs(dx) < 1e-7) {
    if (ax < b.minX || ax > b.maxX) return false;
  } else {
    const inv = 1 / dx;
    let t1 = (b.minX - ax) * inv;
    let t2 = (b.maxX - ax) * inv;
    if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
    if (t1 > tmin) tmin = t1;
    if (t2 < tmax) tmax = t2;
    if (tmin > tmax) return false;
  }

  // Y slab
  if (Math.abs(dy) < 1e-7) {
    if (ay < minY || ay > maxY) return false;
  } else {
    const inv = 1 / dy;
    let t1 = (minY - ay) * inv;
    let t2 = (maxY - ay) * inv;
    if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
    if (t1 > tmin) tmin = t1;
    if (t2 < tmax) tmax = t2;
    if (tmin > tmax) return false;
  }

  // Z slab
  if (Math.abs(dz) < 1e-7) {
    if (az < b.minZ || az > b.maxZ) return false;
  } else {
    const inv = 1 / dz;
    let t1 = (b.minZ - az) * inv;
    let t2 = (b.maxZ - az) * inv;
    if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
    if (t1 > tmin) tmin = t1;
    if (t2 < tmax) tmax = t2;
    if (tmin > tmax) return false;
  }

  return tmax >= tmin && tmin <= 1.0 && tmax >= 0.0;
}

function hasTitanSight(t, P, buildings) {
  const sc = t.sc || 1.0;
  const maxSight = t.kind === 'thrower' || t.kind === 'armored' ? 128 : 96;
  const dx = P.x - t.x;
  const dz = P.z - t.z;
  const distXZ = Math.hypot(dx, dz);
  if (distXZ > maxSight) return false;

  // Close-range acoustic detection (within 18m unless blind/stunned)
  const eyeY = (t.y || 0) + 12.8 * sc * (t.state === 'kneel' ? 0.56 : 1.0);
  const targetY = P.y + 1.25;

  if (distXZ > 18 && !t.seenPlayer) {
    const fwdX = Math.sin(t.yaw);
    const fwdZ = Math.cos(t.yaw);
    const dirDot = (dx * fwdX + dz * fwdZ) / (distXZ || 1);
    // ~115 degree forward vision cone when patrolling
    if (dirDot < -0.15) return false;
  }

  // Check building occlusion between Titan eyes and Player
  for (let i = 0; i < buildings.length; i++) {
    const b = buildings[i];
    if (b.isWall) continue;
    if (segmentIntersectsAABB(t.x, eyeY, t.z, P.x, targetY, P.z, b)) {
      return false;
    }
  }
  return true;
}

// ============================================================================
// Spawning & Wave Management
// ============================================================================
function findSafeTitanSpawn(x, z, radius, buildings) {
  let sx = x;
  let sz = z;
  const maxR = CITY_R - 14;
  const curR = Math.hypot(sx, sz);
  if (curR > maxR) {
    const k = maxR / curR;
    sx *= k;
    sz *= k;
  }

  // Push cleanly outside any overlapping building footprint
  for (let pass = 0; pass < 4; pass++) {
    let pushed = false;
    for (let i = 0; i < buildings.length; i++) {
      const b = buildings[i];
      if (b.isWall) continue;
      const minX = b.minX - radius;
      const maxX = b.maxX + radius;
      const minZ = b.minZ - radius;
      const maxZ = b.maxZ + radius;
      if (sx > minX && sx < maxX && sz > minZ && sz < maxZ) {
        const dl = sx - minX;
        const dr = maxX - sx;
        const db = sz - minZ;
        const df = maxZ - sz;
        const m = Math.min(dl, dr, db, df);
        if (m === dl) sx = minX - 0.5;
        else if (m === dr) sx = maxX + 0.5;
        else if (m === db) sz = minZ - 0.5;
        else sz = maxZ + 0.5;
        pushed = true;
      }
    }
    if (!pushed) break;
  }
  return { x: sx, z: sz };
}

export function spawnTitan(kind, x, z, state, deps = {}, opts = null) {
  let sc = 1.05;
  let maxHp = 230;
  let speed = 6.2;
  let turnRate = 0.85;
  let atkDmg = 18;
  let name = '15m級 巨人';
  let isBoss = false;

  if (kind === 'abnormal') {
    sc = 0.96 + Math.random() * 0.12;
    maxHp = 220;
    speed = 11.4;
    turnRate = 1.12;
    atkDmg = 22;
    name = '奇行種 // ABNORMAL';
  } else if (kind === 'thrower') {
    sc = 1.25 + Math.random() * 0.08;
    maxHp = 360;
    speed = 4.9;
    turnRate = 0.78;
    atkDmg = 28;
    name = '獣の巨像 // BEAST COLOSSUS';
  } else if (kind === 'armored') {
    sc = 3.85;
    maxHp = 8200;
    speed = 7.4;
    turnRate = 0.62;
    atkDmg = 42;
    name = '超大型巨人 // COLOSSAL TITAN';
    isBoss = true;
  } else {
    sc = 1.0 + Math.random() * 0.14;
    maxHp = 235;
    speed = 6.2;
    turnRate = 0.86;
    atkDmg = 18;
    name = '15m級 巨人';
  }

  if (opts) {
    if (typeof opts.sc === 'number') sc = opts.sc;
    if (typeof opts.hp === 'number') maxHp = opts.hp;
    if (typeof opts.atkDmg === 'number') atkDmg = opts.atkDmg;
    if (typeof opts.speed === 'number') speed = opts.speed;
    if (typeof opts.turnRate === 'number') turnRate = opts.turnRate;
    if (typeof opts.name === 'string') name = opts.name;
    if (opts.isBoss !== undefined) isBoss = Boolean(opts.isBoss);
  }

  // Keep building-avoidance radius compact enough for a 60m Colossal Titan to stride down grand boulevards cleanly
  const radius = Math.min(7.0, 2.2 * sc);
  const safePos = findSafeTitanSpawn(x, z, radius + 0.8, state.buildings || []);

  const rig = createTitanRig(kind, sc, deps.texLib, deps.shaders);
  if (rig && rig.root && deps.scene) {
    rig.root.position.set(safePos.x, 0, safePos.z);
    deps.scene.add(rig.root);
  }

  const legHp = Math.round(maxHp * (isBoss ? 0.24 : 0.34));
  const armHp = Math.round(maxHp * (isBoss ? 0.22 : 0.30));
  const armorMaxHp = opts && typeof opts.armorHp === 'number'
    ? opts.armorHp
    : kind === 'armored'
    ? 580
    : 0;

  const titan = {
    id: `${kind}_${Date.now()}_${Math.floor(Math.random() * 9999)}`,
    kind,
    name,
    isBoss,
    alive: true,
    sc,
    radius,
    height: 14.5 * sc,
    x: safePos.x,
    y: 0,
    z: safePos.z,
    vx: 0,
    vz: 0,
    yaw: Math.atan2((state.player?.x || 0) - safePos.x, (state.player?.z || 0) - safePos.z),
    hp: maxHp,
    maxHp,
    armorHp: armorMaxHp,
    maxArmorHp: armorMaxHp,
    armored: armorMaxHp > 0,
    phase: 1,
    enraged: false,
    speed,
    turnRate,
    atkDmg,
    atkRange: Math.min(25, 6.8 * sc),
    stride: Math.random() * Math.PI * 2,
    lastStepSign: 1,
    steamTimer: Math.random() * 1.2,
    state: 'patrol',
    stateTimer: 0,
    kneelTimer: 0,
    attackCd: 1.2 + Math.random() * 1.0,
    throwCd: 3.4 + Math.random() * 1.6,
    grabCd: 5.0 + Math.random() * 3.0,
    wireGrabCd: 3.2 + Math.random() * 2.5,
    partRegenTimer: 0,
    attackType: 'swipe',
    attackHitDone: false,
    seenPlayer: isBoss,
    lostTimer: isBoss ? 12.0 : 0,
    patrolAngle: Math.random() * Math.PI * 2,
    patrolTimer: 3 + Math.random() * 4,
    dissolve: 0,
    parts: {
      legs: { hp: legHp, maxHp: legHp, broken: false },
      arms: { hp: armHp, maxHp: armHp, broken: false },
      ...(armorMaxHp > 0
        ? { armor: { hp: armorMaxHp, maxHp: armorMaxHp, broken: false } }
        : {}),
    },
    rig,
    getPartWorldPos(partKey, outVec) {
      return getPartWorldPos(this, partKey, outVec);
    },
  };

  if (rig && rig.root) {
    rig.root.rotation.y = titan.yaw;
    rig.root.updateMatrixWorld(true);
  }

  state.titans.push(titan);

  if (isBoss && state.appState === 'playing') {
    if (deps.audio) deps.audio.bossActive = true;
    deps.ui?.updateBossHUD?.(state.titans);
  }

  return titan;
}

export function spawnWave(waveNum, state, deps = {}) {
  state.wave = waveNum;
  nextWaveTimer = 0;

  const stageIdx = Math.max(0, Math.min(STAGE_DEFS.length - 1, (state.selectedStage || 1) - 1));
  const stageDef = STAGE_DEFS[stageIdx];

  const bosses = stageDef.bosses || [];
  for (let i = 0; i < bosses.length; i++) {
    const b = bosses[i];
    spawnTitan(b.kind, b.x, b.z, state, deps, {
      sc: b.sc,
      hp: b.hp,
      armorHp: b.armorHp,
      atkDmg: b.atkDmg,
      speed: b.speed,
      turnRate: b.turnRate,
      name: b.name,
      isBoss: true,
    });
  }

  const escorts = stageDef.escorts || [];
  for (let i = 0; i < escorts.length; i++) {
    const e = escorts[i];
    spawnTitan(e.kind, e.x, e.z, state, deps, {
      isBoss: false,
      hp: e.hp,
      atkDmg: e.atkDmg,
    });
  }

  playSound(deps.audio, 'titanRoar', 'roar');
  deps.ui?.updateBossHUD?.(state.titans);
  deps.ui?.showCutIn?.(`${stageDef.code} // ${stageDef.name}`, stageDef.sub, 2200);
  deps.ui?.addKillfeed?.(`⚔ 調査兵団4名で出撃！${stageDef.name} 開始！`);
  state.screenShake = Math.max(state.screenShake, 0.65);
}

export function clearCombatEntities(state, scene) {
  nextWaveTimer = 0;

  for (let i = 0; i < state.titans.length; i++) {
    const t = state.titans[i];
    if (t.rig && t.rig.root && scene) {
      scene.remove(t.rig.root);
    }
    t.rig?.dispose?.();
  }
  state.titans.length = 0;

  for (let i = 0; i < state.boulders.length; i++) {
    const b = state.boulders[i];
    if (b.mesh && scene) scene.remove(b.mesh);
  }
  state.boulders.length = 0;

  for (let i = 0; i < state.spears3D.length; i++) {
    const sp = state.spears3D[i];
    if (sp.mesh && scene) scene.remove(sp.mesh);
    sp.coreMat?.dispose?.();
  }
  state.spears3D.length = 0;

  state.lockState = { active: false, titan: null, partKey: 'nape' };
  state.sweetSpot = { visible: false, inSweet: false, dist: 999, ratio: 1, behind: false };
  state.nearDanger = false;
  state.dangerText = '';
  if (state.player?.hazard) {
    state.player.hazard.type = null;
    state.player.hazard.titan = null;
    state.player.hazard.timer = 0;
    state.player.hazard.struggle = 0;
  }
}

// ============================================================================
// Damage, Part Breakage, Titan Death & Thunder Spear Explosions
// ============================================================================
function killTitan(t, hitPos, state, deps) {
  if (!t.alive) return;
  t.alive = false;
  t.hp = 0;
  t.state = 'dying';
  t.dissolve = 0;
  state.kills++;

  // Release wires anchored to this titan
  const P = state.player;
  if (P.wireL.titan === t) { P.wireL.active = false; P.wireL.titan = null; P.wireL.partKey = null; }
  if (P.wireR.titan === t) { P.wireR.active = false; P.wireR.titan = null; P.wireR.partKey = null; }

  // Release player hazard cleanly if this titan was holding or yanking the player
  if (state.player?.hazard?.titan === t) {
    state.player.hazard.type = null;
    state.player.hazard.titan = null;
    state.player.hazard.timer = 0;
    state.player.hazard.struggle = 0;
  }

  // Clear lock-on if locked to this titan
  if (state.lockState.titan === t) {
    state.lockState.active = false;
    state.lockState.titan = null;
  }

  // Boss HUD update (keep active if another boss remains in Twin Colossi Raid!)
  if (t.isBoss) {
    const anyBossLeft = state.titans.some((other) => other.alive && other.isBoss);
    if (anyBossLeft) {
      deps.ui?.updateBossHUD?.(state.titans);
    } else {
      deps.ui?.hideBossHUD?.();
      if (deps.audio) deps.audio.bossActive = false;
    }
  }

  const deathPos = hitPos ? hitPos.clone() : getPartWorldPos(t, 'nape');
  deps.vfx?.spawnTitanDeathBurst?.(deathPos, t.sc);
  deps.vfx?.spawnTitanSteam?.(new THREE.Vector3(t.x, 7 * t.sc, t.z), t.sc * 2.2);
  playSound(deps.audio, 'critCleave', 'spearBoom');

  deps.ui?.addKillfeed?.(`☠ ${t.name} 討伐完了!!`);
  deps.ui?.spawnOno?.('討伐!!', 'gold', 50, 30);

  grantTitanMaterials(t, deathPos, state, deps);
}

function applyPartBreak(t, partKey, pos, state, deps) {
  const part = t.parts[partKey];
  if (!part || part.broken) return;
  part.hp = 0;
  part.broken = true;

  if (partKey === 'armor') {
    t.armorHp = 0;
    t.armored = false;
    if (t.isBoss) deps.ui?.updateBossHUD?.(t);
    deps.ui?.showBanner?.('硬質装甲 破壊!!', 'うなじが露出した!! 今だ、仕留めろ!!', 1900);
    deps.ui?.addKillfeed?.(`💥 ${t.name} の硬質装甲を完全粉砕!!`);
    deps.ui?.spawnOno?.('粉砕!!', 'gold', 52, 34);
  } else if (partKey === 'legs') {
    t.state = 'kneel';
    t.stateTimer = 6.8;
    t.kneelTimer = 6.8;
    deps.ui?.addKillfeed?.(`⚔ ${t.name} 脚部破壊!! 膝をつかせた!`);
    deps.ui?.spawnOno?.('バキィッ!!', 'gold', 56, 44);
  } else if (partKey === 'arms') {
    t.state = 'stunned';
    t.stateTimer = 2.4;
    deps.ui?.addKillfeed?.(`⚔ ${t.name} 腕部破壊!! 攻撃力が低下!`);
    deps.ui?.spawnOno?.('両断!!', 'cyan', 44, 42);
  }

  t.rig?.breakPartVisual?.(partKey);
  deps.vfx?.spawnHitSparks?.(pos, 0xffd600, 26);
  deps.vfx?.spawnTitanSteam?.(pos, t.sc * 1.5);
  playSound(deps.audio, 'legCut', 'critCleave', 'spearBoom');

  state.hitstop = Math.max(state.hitstop, 0.05);
  state.screenShake = Math.max(state.screenShake, 0.55);
  state.player.ult = Math.min(100, state.player.ult + 15);
}

function detonateThunderSpear(sp, state, deps) {
  const pos = sp.mesh.position.clone();
  const P = state.player;
  const dmgMul = getPlayerAtkMul(state) * getWeaponMul(state, 1);
  const blastRadius = 11.5;

  deps.vfx?.spawnExplosion?.(pos, 1.45);
  playSound(deps.audio, 'spearBoom', 'explosion');
  state.screenShake = Math.max(state.screenShake, 0.85);
  state.hitstop = Math.max(state.hitstop, 0.055);
  deps.ui?.triggerImpactFrame?.(65, state);
  deps.ui?.spawnOno?.('ドゴォン!!', 'red', 54, 34);

  let hitAny = false;
  for (let i = 0; i < state.titans.length; i++) {
    const t = state.titans[i];
    if (!t.alive) continue;

    // Check distance to closest point along Titan vertical column
    const clampedY = THREE.MathUtils.clamp(pos.y, 0, t.height);
    const d = Math.hypot(pos.x - t.x, pos.y - clampedY, pos.z - t.z);
    if (d > blastRadius + t.radius) continue;

    hitAny = true;
    const falloff = THREE.MathUtils.clamp(1.15 - d / (blastRadius + t.radius + 2), 0.4, 1.0);

    // Armored Colossus: Thunder Spear SHATTERS hardened armor!
    if (t.parts.armor && !t.parts.armor.broken) {
      const armorDmg = Math.round(185 * dmgMul * falloff);
      t.parts.armor.hp = Math.max(0, t.parts.armor.hp - armorDmg);
      t.armorHp = t.parts.armor.hp;
      deps.ui?.popDmg?.(pos, `装甲 -${armorDmg}`, 'gold', deps.camera);
      if (t.parts.armor.hp <= 0) {
        applyPartBreak(t, 'armor', pos, state, deps);
      }
    }

    // Massive blast damage to Titan HP + nearby limbs
    const hpDmg = Math.round(165 * dmgMul * falloff);
    t.hp -= hpDmg;
    deps.ui?.popDmg?.(pos, `${hpDmg}`, 'red', deps.camera);

    // Damage legs/arms if blast hit near them
    const legsPos = getPartWorldPos(t, 'legs', _vA);
    if (pos.distanceTo(legsPos) < 7.5 * t.sc && !t.parts.legs.broken) {
      t.parts.legs.hp -= hpDmg * 0.85;
      if (t.parts.legs.hp <= 0) applyPartBreak(t, 'legs', legsPos.clone(), state, deps);
    }
    const armsPos = getPartWorldPos(t, 'arms', _vB);
    if (pos.distanceTo(armsPos) < 7.5 * t.sc && !t.parts.arms.broken) {
      t.parts.arms.hp -= hpDmg * 0.85;
      if (t.parts.arms.hp <= 0) applyPartBreak(t, 'arms', armsPos.clone(), state, deps);
    }

    // Stagger titan on direct spear hit
    if (t.alive && t.state !== 'kneel') {
      t.state = 'stunned';
      t.stateTimer = Math.max(t.stateTimer, 1.8);
      t.seenPlayer = true;
      t.lostTimer = 7.0;
    }

    if (t.isBoss) deps.ui?.updateBossHUD?.(t);
    if (t.hp <= 0) {
      killTitan(t, pos, state, deps);
    }
  }

  if (hitAny) {
    P.ult = Math.min(100, P.ult + 14);
  }
}

function fireThunderSpear(state, camera, deps) {
  const P = state.player;
  if (P.spears <= 0) {
    playSound(deps.audio, 'empty', 'ui');
    deps.ui?.showBanner?.('雷槍 残弾ゼロ!!', '補給拠点（緑のビーコン）で補給しろ!', 1300);
    return false;
  }

  P.spears--;
  P.slashCd = WEAPON_SPECS[1].cd;
  P.slashAnim = 0.24;
  deps.scout?.triggerSlashPose?.(0, 1);
  deps.ui?.syncWeaponDock?.(state);
  playSound(deps.audio, 'spearFire', 'wireFire', 'slash');

  // Aim direction: snap gently toward locked target if in front, else camera forward
  camera.getWorldDirection(_rayDir);
  const startPos = new THREE.Vector3(P.x, P.y + 1.45, P.z).addScaledVector(_rayDir, 1.2);
  const dir = _rayDir.clone();

  if (state.lockState.active && state.lockState.titan?.alive) {
    const lkPos = getPartWorldPos(state.lockState.titan, state.lockState.partKey || 'nape', _vA);
    const toLk = _vB.copy(lkPos).sub(startPos).normalize();
    if (toLk.dot(_rayDir) > 0.65) {
      dir.copy(toLk);
    }
  }

  const { group, coreMat } = createThunderSpearMesh();
  group.position.copy(startPos);
  group.lookAt(_vC.copy(startPos).add(dir));
  deps.scene?.add(group);

  state.spears3D.push({
    mesh: group,
    coreMat,
    vx: dir.x * 92,
    vy: dir.y * 92,
    vz: dir.z * 92,
    stuck: false,
    stuckTitan: null,
    stuckPart: null,
    stuckOffset: new THREE.Vector3(),
    fuse: 0.55,
    life: 4.0,
    trailAccum: 0,
  });

  state.screenShake = Math.max(state.screenShake, 0.2);
  deps.vfx?.spawnGasTrail?.(startPos, dir.clone().negate());
  return true;
}

// ============================================================================
// Core Blade Combat: Strict Behind-Only Nape Cleave + Sweet-Spot Timing
// ============================================================================
function strikeTitanPart(t, partKey, hitPos, state, deps, options = {}) {
  const P = state.player;
  const isSpiral = !!options.isSpiral;
  const isUlt = !!options.isUlt;
  const weaponIdx = isUlt ? 2 : P.weapon;
  const spec = WEAPON_SPECS[weaponIdx] || WEAPON_SPECS[0];

  const spdKmh = Math.hypot(P.vx, P.vy, P.vz) * 3.6;
  const speedMul = isUlt
    ? 2.4
    : isSpiral
      ? 1.95
      : 0.78 + THREE.MathUtils.clamp(spdKmh / 85, 0, 2.6);
  const dullMul = !isUlt && P.bladeDur <= 0 ? 0.22 : 1.0;
  const slowCounterMul = state.slowMoTimer > 0 ? 1.45 : 1.0;
  const atkMul = getPlayerAtkMul(state) * getWeaponMul(state, weaponIdx);

  // Slash direction for 3D anime ribbon VFX
  const slashDir = _vC.set(P.vx, P.vy, P.vz);
  if (slashDir.lengthSq() < 1) {
    slashDir.set(-Math.sin(state.camYaw), 0, -Math.cos(state.camYaw));
  } else {
    slashDir.normalize();
  }

  // ---- NAPE HIT ----
  if (partKey === 'nape') {
    // Check Armored Colossus intact armor (Ult pierces partially, blades deflect!)
    if (t.parts.armor && !t.parts.armor.broken && !isUlt) {
      const chip = Math.max(8, Math.round(14 * atkMul * dullMul));
      t.hp -= chip;
      if (t.isBoss) deps.ui?.updateBossHUD?.(t);
      deps.vfx?.spawnHitSparks?.(hitPos, 0xffcc44, 22);
      playSound(deps.audio, 'wireAnchor', 'slash');
      deps.ui?.popDmg?.(hitPos, `弾かれた! ${chip}`, 'white', deps.camera);
      deps.ui?.spawnOno?.('ガキン!!', 'white', 54, 38);
      deps.ui?.addKillfeed?.('⚠ 弾かれた!! 脚か雷槍[2]で装甲を砕け!!');
      P.bladeDur = Math.max(0, P.bladeDur - 10);
      state.screenShake = Math.max(state.screenShake, 0.28);
      if (t.hp <= 0) killTitan(t, hitPos, state, deps);
      return true;
    }

    // Strict Behind-Only Check: dot(titanForward, dirFromNapeToPlayer) < 0.25
    const fwdX = Math.sin(t.yaw);
    const fwdZ = Math.cos(t.yaw);
    const dx = P.x - hitPos.x;
    const dz = P.z - hitPos.z;
    const dXZ = Math.hypot(dx, dz) || 1;
    const frontDot = (fwdX * dx + fwdZ * dz) / dXZ;

    const isBehind =
      isUlt ||
      isSpiral ||
      frontDot < 0.25 ||
      t.state === 'kneel' ||
      t.state === 'stunned';

    if (!isBehind) {
      // Attacking front of neck -> deflected / shallow slash!
      const shallow = Math.max(12, Math.round(28 * atkMul * dullMul));
      t.hp -= shallow;
      t.seenPlayer = true;
      t.lostTimer = 7.0;
      if (t.isBoss) deps.ui?.updateBossHUD?.(t);

      deps.vfx?.spawnSlashArc?.(hitPos, slashDir, 0xaaddff, 2.8, 'single');
      deps.vfx?.spawnHitSparks?.(hitPos, 0xffaa44, 14);
      playSound(deps.audio, 'wireAnchor', 'slash');
      deps.ui?.popDmg?.(hitPos, `浅い ${shallow}`, 'white', deps.camera);
      deps.ui?.spawnOno?.('浅い!!', 'white', 54, 42);
      deps.ui?.addKillfeed?.('⚠ 前方防御!! 背後へ回れ!');
      if (t.hp <= 0) killTitan(t, hitPos, state, deps);
      return true;
    }

    // COMPLETE CLEAVE (完全切断)!!
    const isCompleteCleave =
      isUlt || isSpiral || spdKmh >= 50 || weaponIdx === 2 || state.slowMoTimer > 0;

    const baseDmg = weaponIdx === 2 ? 150 : 112;
    const cleaveMul = isCompleteCleave ? (weaponIdx === 2 ? 1.55 : 1.38) : 0.85;
    const finalDmg = Math.max(
      18,
      Math.round(baseDmg * atkMul * speedMul * cleaveMul * dullMul * slowCounterMul)
    );

    t.hp -= finalDmg;
    t.seenPlayer = true;
    t.lostTimer = 7.5;
    if (t.isBoss) deps.ui?.updateBossHUD?.(t);

    if (isCompleteCleave) {
      state.crits++;
      state.hitstop = Math.max(state.hitstop, isUlt ? 0.032 : 0.065);
      state.screenShake = Math.max(state.screenShake, 0.65);
      state.camZoomOffset = -1.2;
      P.gas = Math.min(P.maxGas, P.gas + (isUlt ? 6 : 24));
      if (!isUlt) P.ult = Math.min(100, P.ult + 18);

      const arcColor = weaponIdx === 2 ? 0xff2a4b : 0xffd600;
      deps.vfx?.spawnSlashArc?.(hitPos, slashDir, arcColor, weaponIdx === 2 ? 5.8 : 4.9, 'cross');
      deps.vfx?.spawnHitSparks?.(hitPos, 0xff3b2f, 30);
      deps.vfx?.spawnTitanSteam?.(hitPos, t.sc * 1.6);
      playSound(deps.audio, 'critCleave', 'slash');

      deps.ui?.triggerImpactFrame?.(isUlt ? 45 : 75, state);
      deps.ui?.flashOverlay?.('fx-crit', 280, 0.72);
      deps.ui?.popDmg?.(hitPos, `完全切断 ${finalDmg}!!`, 'gold', deps.camera);
      deps.ui?.spawnOno?.('ズバッ!!', 'red', 54 + Math.random() * 14, 30 + Math.random() * 12);
      if (!isUlt) {
        deps.ui?.addKillfeed?.(`⚡ 完全切断!! ${finalDmg} DMG (ガス+24)`);
      }
    } else {
      P.gas = Math.min(P.maxGas, P.gas + 10);
      if (!isUlt) P.ult = Math.min(100, P.ult + 9);
      deps.vfx?.spawnSlashArc?.(hitPos, slashDir, 0x38e8ff, 3.6, 'single');
      deps.vfx?.spawnHitSparks?.(hitPos, 0xffd600, 16);
      playSound(deps.audio, 'hit', 'slash');
      deps.ui?.popDmg?.(hitPos, `${finalDmg}`, 'cyan', deps.camera);
      deps.ui?.spawnOno?.('斬!!', 'cyan', 52, 38);
    }

    if (t.hp <= 0) {
      killTitan(t, hitPos, state, deps);
    }
    return true;
  }

  // ---- LIMB HIT (LEGS / ARMS) ----
  const part = t.parts[partKey];
  if (!part) return false;

  const baseLimbDmg = weaponIdx === 2 ? 98 : 74;
  const finalDmg = Math.max(
    14,
    Math.round(baseLimbDmg * atkMul * speedMul * dullMul * slowCounterMul)
  );

  part.hp = Math.max(0, part.hp - finalDmg);
  t.hp -= Math.round(finalDmg * 0.42);
  t.seenPlayer = true;
  t.lostTimer = 7.0;
  if (t.isBoss) deps.ui?.updateBossHUD?.(t);

  P.gas = Math.min(P.maxGas, P.gas + 10);
  if (!isUlt) P.ult = Math.min(100, P.ult + 10);

  deps.vfx?.spawnSlashArc?.(
    hitPos,
    slashDir,
    weaponIdx === 2 ? 0xff4455 : 0x00e5ff,
    weaponIdx === 2 ? 4.4 : 3.5,
    isSpiral ? 'spiral' : 'single'
  );
  deps.vfx?.spawnHitSparks?.(hitPos, 0xffaa33, 18);
  playSound(deps.audio, 'legCut', 'slash');
  deps.ui?.popDmg?.(hitPos, `${getPartLabel(t, partKey)} ${finalDmg}`, 'white', deps.camera);

  if (part.hp <= 0 && !part.broken) {
    applyPartBreak(t, partKey, hitPos, state, deps);
  }
  if (t.hp <= 0) {
    killTitan(t, hitPos, state, deps);
  }
  return true;
}

export function performAttack(state, camera, deps = {}) {
  const P = state.player;
  // Left-Click mashes struggle to escape Titan Grab or Wire Snatch!
  if (P.hazard?.type === 'grabbed' || P.hazard?.type === 'wire_grabbed') {
    return handleStruggleInput(state, deps);
  }
  if (P.slashCd > 0) return false;

  // Thunder Spear Launcher (Weapon 1)
  if (P.weapon === 1) {
    return fireThunderSpear(state, camera, deps);
  }

  const spec = WEAPON_SPECS[P.weapon] || WEAPON_SPECS[0];
  P.slashCd = spec.cd;
  P.slashAnim = 0.28;
  P.slashCombo = (P.slashCombo + 1) % 3;

  deps.scout?.triggerSlashPose?.(P.slashCombo, P.weapon);
  playSound(deps.audio, 'slash');

  camera.getWorldDirection(_rayDir);
  const pPos = _vA.set(P.x, P.y + 1.3, P.z);

  // Subtle forward combat lunge toward nearby/locked target for crisp melee feel
  let lungeTarget = null;
  if (state.lockState.active && state.lockState.titan?.alive) {
    const lkPt = getPartWorldPos(state.lockState.titan, state.lockState.partKey || 'nape', _vB);
    const d = pPos.distanceTo(lkPt);
    if (d < 15.5 && d > 2.0) lungeTarget = lkPt.clone();
  }
  if (lungeTarget) {
    const toT = lungeTarget.sub(pPos).normalize();
    P.vx += toT.x * 9.5;
    P.vy += toT.y * 7.0;
    P.vz += toT.z * 9.5;
  } else {
    P.vx += _rayDir.x * 5.0;
    P.vy += _rayDir.y * 3.0;
    P.vz += _rayDir.z * 5.0;
  }

  // Spawn visual slash arc in front of player even on whiff
  const whiffPos = new THREE.Vector3(P.x, P.y + 1.4, P.z).addScaledVector(_rayDir, 2.2);
  let hitAny = false;

  // Evaluate hit candidates across all alive titans
  const titans = state.titans;
  for (let i = 0; i < titans.length; i++) {
    const t = titans[i];
    if (!t.alive) continue;

    const reach = 8.2 * t.sc * spec.reachMul;
    let bestKey = null;
    let bestDist = reach;
    let bestPos = null;

    // Prioritize locked part if locked onto this titan
    const checkOrder =
      state.lockState.active && state.lockState.titan === t
        ? [state.lockState.partKey || 'nape', 'nape', 'legs', 'arms']
        : ['nape', 'legs', 'arms'];

    const checked = new Set();
    for (let k = 0; k < checkOrder.length; k++) {
      const pk = checkOrder[k];
      if (checked.has(pk)) continue;
      checked.add(pk);
      const pt = getPartWorldPos(t, pk);
      const d = pPos.distanceTo(pt);
      // Slight priority bonus for nape & locked part
      const effDist = pk === state.lockState.partKey && state.lockState.titan === t ? d * 0.85 : d;
      if (d <= reach && effDist <= bestDist) {
        bestDist = effDist;
        bestKey = pk;
        bestPos = pt;
      }
    }

    if (bestKey && bestPos) {
      if (strikeTitanPart(t, bestKey, bestPos, state, deps)) {
        hitAny = true;
      }
    }
  }

  if (hitAny) {
    const durCost = P.weapon === 2 ? 9 : 6;
    P.bladeDur = Math.max(0, P.bladeDur - durCost);
    if (P.bladeDur <= 0 && P.spareBlades > 0) {
      deps.ui?.addKillfeed?.('⚠ ブレード破損!! [R] キーで即換装しろ!');
    }
  } else {
    deps.vfx?.spawnSlashArc?.(
      whiffPos,
      _rayDir,
      P.weapon === 2 ? 0xff5566 : 0x66e8ff,
      P.weapon === 2 ? 3.8 : 2.6,
      P.weapon === 2 ? 'heavy' : 'single'
    );
  }

  return hitAny;
}

// ============================================================================
// Skills: Spiral Slash [F], Flash Signal [C], Ultimate [V], Evade [SHIFT], Swap [R], Lock [TAB]
// ============================================================================
export function triggerSpiralSlash(state, camera, deps = {}) {
  const P = state.player;
  if (P.spiralCd > 0) return false;
  if (P.gas < 10) {
    deps.ui?.addKillfeed?.('⚠ ガス不足!! 回転突撃発動不可');
    return false;
  }

  P.gas = Math.max(0, P.gas - 12);
  P.spiralCd = 5.5;
  P.spiralTimer = 0.46;
  P.spiralHits.clear();
  P.invuln = Math.max(P.invuln, 0.52);
  P.slashAnim = 0.46;

  camera.getWorldDirection(_rayDir);
  P.spiralDir.copy(_rayDir);

  // Snap spiral flight vector cleanly toward locked target if in front!
  if (state.lockState.active && state.lockState.titan?.alive) {
    const lkPt = getPartWorldPos(state.lockState.titan, state.lockState.partKey || 'nape', _vA);
    const toLk = _vB.set(lkPt.x - P.x, lkPt.y - (P.y + 1.2), lkPt.z - P.z).normalize();
    if (toLk.dot(_rayDir) > 0.55) {
      P.spiralDir.copy(toLk);
    }
  }

  deps.scout?.triggerSlashPose?.(2, P.weapon);
  playSound(deps.audio, 'spiralSlash', 'slash');
  deps.vfx?.spawnSlashArc?.(new THREE.Vector3(P.x, P.y + 1.2, P.z), P.spiralDir, 0x00e5ff, 4.8, 'spiral');
  deps.ui?.spawnOno?.('ギュルルルッ!!', 'cyan', 48, 36);
  state.camZoomOffset = -0.9;
  return true;
}

export function triggerFlashSignal(state, deps = {}) {
  const P = state.player;
  if (P.flashCd > 0) return false;

  P.flashCd = 10.0;
  const flashPos = new THREE.Vector3(P.x, P.y + 2.4, P.z);

  deps.vfx?.spawnFlashRing?.(flashPos);
  playSound(deps.audio, 'flashBang', 'ui');
  deps.ui?.flashOverlay?.('fx-flash', 420, 0.78);
  deps.ui?.spawnOno?.('閃光!!', 'cyan', 50, 28);

  let stunnedCount = 0;
  for (let i = 0; i < state.titans.length; i++) {
    const t = state.titans[i];
    if (!t.alive) continue;
    const d = Math.hypot(t.x - P.x, t.z - P.z);
    if (d <= 54) {
      t.state = 'stunned';
      t.stateTimer = 4.6;
      t.seenPlayer = false;
      t.lostTimer = 0;
      stunnedCount++;
    }
  }

  deps.ui?.addKillfeed?.(
    stunnedCount > 0
      ? `✦ 音響閃光弾!! 巨人 ${stunnedCount}体 を4.6秒間スタン!`
      : '✦ 音響閃光弾 炸裂!'
  );
  return true;
}

export function triggerUltimate(state, deps = {}) {
  const P = state.player;
  if (P.ult < 100 || P.ultTimer > 0) return false;

  P.ult = 0;
  P.ultTimer = 4.0;
  P.ultStepCd = 0.08;
  P.invuln = 4.5;
  P.gas = Math.min(P.maxGas, P.gas + 45);
  P.bladeDur = 100;

  playSound(deps.audio, 'ultActivate', 'critCleave');
  deps.ui?.showCutIn?.('奥義 // 蒼穹乱舞!!', 'SKY TEMPEST ACTIVATED', 1900);
  deps.ui?.spawnOno?.('蒼穹乱舞!!', 'gold', 50, 26);
  deps.ui?.addKillfeed?.('🔥 奥義【蒼穹乱舞】発動!! 全方位高速連撃!!');
  state.screenShake = Math.max(state.screenShake, 0.7);
  state.camZoomOffset = -1.4;
  return true;
}

export function handleStruggleInput(state, deps = {}) {
  const P = state.player;
  const hz = P?.hazard;
  if (!hz || (hz.type !== 'grabbed' && hz.type !== 'wire_grabbed')) return false;

  const gain = hz.type === 'wire_grabbed' ? 38 : 22;
  hz.struggle = Math.min(100, (hz.struggle || 0) + gain);
  playSound(deps.audio, 'slash', 'wireAnchor');
  deps.vfx?.spawnHitSparks?.(new THREE.Vector3(P.x, P.y + 1.0, P.z), 0xf7c948, 10);
  state.screenShake = Math.max(state.screenShake, 0.25);

  if (hz.struggle >= 100) {
    const t = hz.titan;
    const wasGrab = hz.type === 'grabbed';
    hz.type = null;
    hz.titan = null;
    hz.timer = 0;
    hz.struggle = 0;
    P.wireL.active = false;
    P.wireR.active = false;
    P.invuln = 1.4;

    if (t && t.alive) {
      const dx = P.x - t.x;
      const dz = P.z - t.z;
      const d = Math.hypot(dx, dz) || 1;
      P.vx = (dx / d) * 24;
      P.vy = 14;
      P.vz = (dz / d) * 24;
      if (wasGrab) {
        t.state = 'stunned';
        t.stateTimer = 2.2;
        t.grabCd = 10.0;
      } else {
        t.state = 'recover';
        t.stateTimer = 1.1;
        t.wireGrabCd = 8.0;
      }
      deps.vfx?.spawnSlashArc?.(
        new THREE.Vector3(P.x, P.y + 0.8, P.z),
        new THREE.Vector3(dx / d, 0.2, dz / d),
        0x2ad4ff,
        4.2,
        'cross'
      );
    }
    playSound(deps.audio, 'justEvade', 'slash');
    deps.ui?.showBanner?.(
      wasGrab ? '捕食脱出成功!!' : 'ワイヤー切断成功!!',
      wasGrab ? '巨人の指を斬り裂いて脱出した！' : '叩き落としを回避した！',
      1300
    );
    deps.ui?.spawnOno?.(wasGrab ? '脱出!!' : '切断!!', 'cyan', 50, 32);
    return true;
  }
  return true;
}

export function triggerEvade(state, camera, deps = {}) {
  const P = state.player;
  if (P.hazard?.type === 'wire_grabbed') {
    P.hazard.struggle = 100;
    return handleStruggleInput(state, deps);
  }
  if (P.hazard?.type === 'grabbed') {
    return handleStruggleInput(state, deps);
  }
  if (P.dodgeCd > 0) return false;

  P.dodgeCd = 1.35;
  P.gas = Math.max(0, P.gas - 6);

  camera.getWorldDirection(_fwd);
  _fwd.y = 0;
  if (_fwd.lengthSq() < 1e-5) _fwd.set(-Math.sin(state.camYaw), 0, -Math.cos(state.camYaw));
  else _fwd.normalize();
  _right.crossVectors(_fwd, _worldUp).normalize();

  const keys = state.keys;
  const inFwd = (keys['KeyW'] || keys['ArrowUp'] ? 1 : 0) - (keys['KeyS'] || keys['ArrowDown'] ? 1 : 0);
  const inRight = (keys['KeyD'] || keys['ArrowRight'] ? 1 : 0) - (keys['KeyA'] || keys['ArrowLeft'] ? 1 : 0);

  _vA.set(0, 0, 0).addScaledVector(_fwd, inFwd).addScaledVector(_right, inRight);
  if (_vA.lengthSq() < 0.01) {
    _vA.copy(_right); // Crisp side-step evasion by default
  } else {
    _vA.normalize();
  }

  P.vx = _vA.x * 28;
  P.vy = Math.max(P.vy, 7.5);
  P.vz = _vA.z * 28;
  P.onGround = false;

  deps.vfx?.spawnGasTrail?.(new THREE.Vector3(P.x, P.y + 1.0, P.z), _vA.clone().negate());

  // JUST EVADE (ジャスト回避) when dodging right before a Titan strike or Boulder!
  if (state.nearDanger) {
    state.justEvades++;
    state.slowMoTimer = 2.6;
    P.invuln = 1.25;
    P.gas = Math.min(P.maxGas, P.gas + 30);
    P.ult = Math.min(100, P.ult + 22);
    state.camZoomOffset = -1.1;

    playSound(deps.audio, 'justEvade', 'evade', 'ult');
    deps.ui?.flashOverlay?.('fx-flash', 260, 0.45);
    deps.ui?.showBanner?.('JUST EVADE!!', '見切った!! スローモーション反撃チャンス!!', 1400);
    deps.ui?.spawnOno?.('見切った!!', 'cyan', 50, 32);
    deps.ui?.addKillfeed?.('⚡ JUST EVADE!! ガス+30 / 奥義+22 / 攻撃力UP!');
  } else {
    P.invuln = Math.max(P.invuln, 0.46);
    playSound(deps.audio, 'evade', 'wireFire');
  }

  return true;
}

export function swapBlades(state, deps = {}) {
  const P = state.player;
  if (P.bladeDur >= 99) return false;
  if (P.spareBlades <= 0) {
    playSound(deps.audio, 'empty', 'ui');
    deps.ui?.showBanner?.('予備ブレード切れ!!', '補給拠点（緑ビーコン）で補給しろ!', 1300);
    return false;
  }

  P.spareBlades--;
  P.bladeDur = 100;
  playSound(deps.audio, 'bladeSwap', 'wireAnchor', 'ui');
  deps.vfx?.spawnHitSparks?.(new THREE.Vector3(P.x, P.y + 1.3, P.z), 0x00e5ff, 14);
  deps.ui?.addKillfeed?.(`✦ 超硬質ブレード換装完了!! (残存 ${P.spareBlades}セット)`);
  return true;
}

export function cycleLockOn(state, deps = {}) {
  const aliveTitans = state.titans.filter((t) => t.alive);
  if (aliveTitans.length === 0) {
    state.lockState = { active: false, titan: null, partKey: 'nape' };
    return false;
  }

  const P = state.player;
  const lk = state.lockState;

  // Helper: valid targetable parts on a titan
  const getCycleParts = (t) => {
    const list = ['nape'];
    if (t.parts?.legs && !t.parts.legs.broken) list.push('legs');
    if (t.parts?.arms && !t.parts.arms.broken) list.push('arms');
    return list;
  };

  if (!lk.active || !lk.titan || !lk.titan.alive) {
    // Pick nearest alive titan (biased slightly toward camera forward)
    let best = aliveTitans[0];
    let bestScore = Infinity;
    const camFx = -Math.sin(state.camYaw);
    const camFz = -Math.cos(state.camYaw);

    for (let i = 0; i < aliveTitans.length; i++) {
      const t = aliveTitans[i];
      const dx = t.x - P.x;
      const dz = t.z - P.z;
      const d = Math.hypot(dx, dz) || 1;
      const dot = (dx * camFx + dz * camFz) / d;
      const score = d * (1.35 - dot * 0.45);
      if (score < bestScore) {
        bestScore = score;
        best = t;
      }
    }

    state.lockState = { active: true, titan: best, partKey: 'nape' };
  } else {
    const parts = getCycleParts(lk.titan);
    const curIdx = parts.indexOf(lk.partKey);
    if (curIdx >= 0 && curIdx + 1 < parts.length) {
      lk.partKey = parts[curIdx + 1];
    } else {
      // Advance to next alive titan
      const tIdx = aliveTitans.indexOf(lk.titan);
      const nextTitan = aliveTitans[(tIdx + 1) % aliveTitans.length];
      if (nextTitan === lk.titan && parts.length === 1) {
        // Toggle off if only 1 titan & 1 part
        state.lockState = { active: false, titan: null, partKey: 'nape' };
        playSound(deps.audio, 'ui');
        return false;
      }
      state.lockState = { active: true, titan: nextTitan, partKey: 'nape' };
    }
  }

  playSound(deps.audio, 'ui');
  if (state.lockState.active && state.lockState.titan) {
    deps.ui?.addKillfeed?.(
      `🎯 ロックオン: ${state.lockState.titan.name} [${getPartLabel(state.lockState.titan, state.lockState.partKey)}]`
    );
  }
  return state.lockState.active;
}

export function damagePlayer(amt, state, deps = {}) {
  const P = state.player;
  if (state.appState !== 'playing' || P.invuln > 0) return false;

  const defRed = getPlayerDefRed(state);
  const taken = Math.max(1, Math.round(amt * (1 - defRed)));
  P.hp = Math.max(0, P.hp - taken);
  P.invuln = 0.85;

  state.damageFlash = 1.0;
  state.screenShake = Math.max(state.screenShake, 0.72);
  playSound(deps.audio, 'titanStomp', 'legCut');
  deps.ui?.flashOverlay?.('fx-damage', 340, 0.75);
  deps.ui?.spawnOno?.('ドォン!!', 'red', 48, 56);

  if (P.hp <= 0) {
    state.defeatReason = state.defeatReason || 'slain';
    deps.onMissionEnd?.(false);
  }
  return true;
}

// ============================================================================
// Main Combat Simulation Loop
// ============================================================================
function spawnBoulder(t, P, state, deps, spreadYaw = 0, spreadPitch = 0) {
  ensureProjectileAssets();
  const mesh = new THREE.Mesh(sharedBoulderGeo, sharedBoulderMat);
  const sc = t.sc || 1.0;
  const handPos = getPartWorldPos(t, 'arms', _vA);
  handPos.y += 2.2 * sc;
  mesh.position.copy(handPos);
  mesh.scale.setScalar(0.95 * sc);
  mesh.castShadow = true;
  deps.scene?.add(mesh);

  const dist = Math.hypot(P.x - handPos.x, P.z - handPos.z);
  const travelTime = THREE.MathUtils.clamp(dist / 48, 0.38, 2.0);
  const targetX = P.x + P.vx * travelTime * 0.45;
  const targetY = P.y + 1.4 + P.vy * travelTime * 0.25;
  const targetZ = P.z + P.vz * travelTime * 0.45;

  let vx = (targetX - handPos.x) / travelTime;
  let vz = (targetZ - handPos.z) / travelTime;
  let vy = (targetY - handPos.y + 0.5 * 14.5 * travelTime * travelTime) / travelTime + spreadPitch;

  if (spreadYaw !== 0) {
    const cs = Math.cos(spreadYaw);
    const sn = Math.sin(spreadYaw);
    const nvx = vx * cs - vz * sn;
    const nvz = vx * sn + vz * cs;
    vx = nvx;
    vz = nvz;
  }

  state.boulders.push({
    mesh,
    vx,
    vy,
    vz,
    r: 1.45 * sc,
    dmg: t.atkDmg,
    life: 5.5,
    trailAccum: 0,
  });

  playSound(deps.audio, 'titanStomp', 'slash');
  deps.vfx?.spawnStompDust?.(handPos, 0.8);
}

export function updateCombatEntities(dt, rawDt, state, camera, deps = {}) {
  const P = state.player;
  const buildings = state.buildings || [];
  const titans = state.titans;
  const simDt = Math.min(0.05, Math.max(0.0001, dt));
  const realDt = Math.min(0.05, Math.max(0.0001, rawDt));

  state.nearDanger = false;
  state.dangerText = '';
  if (P.hazard?.type === 'slammed') {
    P.hazard.timer -= realDt;
    if (P.hazard.timer <= 0) P.hazard.type = null;
  }

  // 1. Spiral Slash Continuous Hit Detection
  if (P.spiralTimer > 0) {
    const pPos = _vA.set(P.x, P.y + 1.2, P.z);
    for (let i = 0; i < titans.length; i++) {
      const t = titans[i];
      if (!t.alive || P.spiralHits.has(t.id)) continue;
      for (let k = 0; k < PART_KEYS.length; k++) {
        const pk = PART_KEYS[k];
        const pt = getPartWorldPos(t, pk, _vB);
        if (pPos.distanceTo(pt) <= 7.8 * t.sc) {
          P.spiralHits.add(t.id);
          strikeTitanPart(t, pk, pt.clone(), state, deps, { isSpiral: true });
          break;
        }
      }
    }
  }

  // 2. Ultimate "蒼穹乱舞" (Sky Tempest) Auto-Warp Multi-Cleave
  if (P.ultTimer > 0) {
    P.ultTimer = Math.max(0, P.ultTimer - realDt);
    P.ultStepCd -= realDt;
    if (P.ultStepCd <= 0) {
      P.ultStepCd = 0.25;
      // Pick closest alive titan within 82m
      let target = null;
      let bestD = 82;
      for (let i = 0; i < titans.length; i++) {
        const t = titans[i];
        if (!t.alive) continue;
        const d = Math.hypot(t.x - P.x, t.z - P.z);
        if (d < bestD) {
          bestD = d;
          target = t;
        }
      }
      if (target) {
        const nape = getPartWorldPos(target, 'nape');
        const fwdX = Math.sin(target.yaw);
        const fwdZ = Math.cos(target.yaw);
        // Warp behind nape cleanly
        P.x = nape.x - fwdX * 3.2;
        P.y = Math.max(2.0, nape.y + 0.5);
        P.z = nape.z - fwdZ * 3.2;
        P.vx = fwdX * 26;
        P.vy = 4;
        P.vz = fwdZ * 26;
        P.onGround = false;
        P.slashAnim = 0.22;
        deps.scout?.triggerSlashPose?.(Math.floor(Math.random() * 3), 2);
        strikeTitanPart(target, 'nape', nape, state, deps, { isUlt: true });
      }
    }
  }

  // 3. Titan AI, Stealth LOS, Movement, Separation, Attacks & Ambient FX
  let aliveCount = 0;
  for (let i = titans.length - 1; i >= 0; i--) {
    const t = titans[i];

    // 3a. Death dissolve & cleanup
    if (!t.alive) {
      t.dissolve += simDt * 0.45;
      t.rig?.updateAnim?.(simDt, t, state.elapsedTime);
      t.rig?.setDissolve?.(t.dissolve);
      if (Math.random() < 0.25) {
        deps.vfx?.spawnTitanSteam?.(
          new THREE.Vector3(
            t.x + (Math.random() - 0.5) * 4 * t.sc,
            Math.max(1.5, (1 - t.dissolve) * 7 * t.sc),
            t.z + (Math.random() - 0.5) * 4 * t.sc
          ),
          t.sc * 1.4
        );
      }
      if (t.dissolve >= 1.0) {
        if (t.rig?.root && deps.scene) deps.scene.remove(t.rig.root);
        t.rig?.dispose?.();
        titans.splice(i, 1);
      }
      continue;
    }

    aliveCount++;

    // Ambient Titan body heat steam emission
    t.steamTimer -= simDt;
    if (t.steamTimer <= 0) {
      t.steamTimer = 0.65 + Math.random() * 0.9;
      deps.vfx?.spawnTitanSteam?.(
        new THREE.Vector3(
          t.x + (Math.random() - 0.5) * 2.4 * t.sc,
          (6.5 + Math.random() * 5.0) * t.sc * (t.state === 'kneel' ? 0.56 : 1),
          t.z + (Math.random() - 0.5) * 2.4 * t.sc
        ),
        t.sc * 0.95
      );
    }

    const dxP = P.x - t.x;
    const dzP = P.z - t.z;
    const distXZ = Math.hypot(dxP, dzP);
    const dist3D = Math.hypot(dxP, P.y - 6 * t.sc, dzP);

    // Line-of-Sight Stealth Check
    const canSee = hasTitanSight(t, P, buildings);
    if (canSee) {
      t.seenPlayer = true;
      t.lostTimer = 4.6;
    } else if (t.seenPlayer) {
      t.lostTimer -= simDt;
      if (t.lostTimer <= 0) {
        t.seenPlayer = false;
      }
    }

    t.attackCd = Math.max(0, t.attackCd - simDt);
    t.throwCd = Math.max(0, t.throwCd - simDt);
    t.grabCd = Math.max(0, (t.grabCd || 0) - simDt);
    t.wireGrabCd = Math.max(0, (t.wireGrabCd || 0) - simDt);

    // MMO Boss Phase 2 Enrage at 50% HP!
    if (t.isBoss && !t.enraged && t.hp <= t.maxHp * 0.5) {
      t.enraged = true;
      t.phase = 2;
      t.speed *= 1.24;
      t.turnRate *= 1.24;
      t.atkDmg = Math.round(t.atkDmg * 1.25);
      // Armored Colossus hardens a fresh Phase 2 armor shell!
      if (t.kind === 'armored' && t.maxArmorHp > 0) {
        t.armorHp = Math.round(t.maxArmorHp * 0.65);
        t.armored = true;
        if (t.parts.armor) {
          t.parts.armor.hp = t.armorHp;
          t.parts.armor.broken = false;
        }
        t.rig?.restorePartVisual?.('armor');
      }
      playSound(deps.audio, 'titanRoar', 'roar');
      deps.vfx?.spawnTitanSteam?.(new THREE.Vector3(t.x, 10 * t.sc, t.z), t.sc * 2.5);
      deps.ui?.showCutIn?.(`PHASE 2 // ${t.name.split('//')[0].trim()} 狂乱覚醒!!`, '攻撃激化・捕食＆ワイヤー叩き落とし警戒!!', 2200);
      deps.ui?.addKillfeed?.(`🔥 ${t.name.split('//')[0].trim()} が狂乱状態に移行!!`);
      state.screenShake = Math.max(state.screenShake, 0.85);
    }

    // MMO Boss Part Regeneration (regenerates broken arms/legs after 22s!)
    if (t.isBoss && (t.parts.arms?.broken || t.parts.legs?.broken) && t.state !== 'kneel') {
      t.partRegenTimer = (t.partRegenTimer || 0) + simDt;
      if (t.partRegenTimer >= 22.0) {
        t.partRegenTimer = 0;
        if (t.parts.arms?.broken) {
          t.parts.arms.broken = false;
          t.parts.arms.hp = t.parts.arms.maxHp;
          t.rig?.restorePartVisual?.('arms');
        }
        if (t.parts.legs?.broken) {
          t.parts.legs.broken = false;
          t.parts.legs.hp = t.parts.legs.maxHp;
          t.rig?.restorePartVisual?.('legs');
        }
        deps.vfx?.spawnTitanSteam?.(new THREE.Vector3(t.x, 7 * t.sc, t.z), t.sc * 2.0);
        deps.ui?.addKillfeed?.(`♨ ${t.name.split('//')[0].trim()} の破壊部位が蒸気と共に再生した！`);
      }
    }

    // Titan Counter-Attack: Snatch Player's ODM Wire if hooked onto Titan too long!
    const playerHookedThis = (P.wireL.active && P.wireL.titan === t) || (P.wireR.active && P.wireR.titan === t);
    if (
      playerHookedThis &&
      !t.parts.arms?.broken &&
      !P.hazard?.type &&
      t.wireGrabCd <= 0 &&
      P.wireOnTitanTime > (t.enraged ? 0.55 : 0.82) &&
      (t.state === 'chase' || t.state === 'recover' || t.state === 'patrol')
    ) {
      t.state = 'wire_grab';
      t.stateTimer = 1.35;
      t.wireGrabCd = t.enraged ? 6.5 : 9.5;
      P.hazard = {
        type: 'wire_grabbed',
        titan: t,
        timer: 1.25,
        maxTimer: 1.25,
        struggle: 0,
      };
      state.dangerText = '⚠ ワイヤーを掴まれた!! [SHIFT / SPACE連打] で切断!';
      playSound(deps.audio, 'titanRoar', 'wireAnchor');
      deps.ui?.showBanner?.('ワイヤーを掴まれた!!', '[SHIFT] または [SPACE / クリック連打] で切断しろ!', 1200);
      deps.ui?.spawnOno?.('ワイヤー掴み!!', 'red', 50, 28);
    }

    let moveSpeed = 0;
    let desiredYaw = t.yaw;

    // State machine
    if (t.state === 'devour') {
      // Holding Player inside clenched fist and lifting directly into gaping voxel jaws!
      const hz = P.hazard;
      if (!hz || hz.type !== 'grabbed' || hz.titan !== t) {
        t.state = 'recover';
        t.stateTimer = 1.1;
      } else {
        hz.timer -= realDt;
        const pLift = THREE.MathUtils.clamp(1.0 - hz.timer / Math.max(0.1, hz.maxTimer), 0, 1);
        const fx = Math.sin(t.yaw);
        const fz = Math.cos(t.yaw);
        const handX = t.x + fx * (2.6 - pLift * 1.45) * t.sc + Math.cos(t.yaw) * (1.2 - pLift * 1.1) * t.sc;
        const handY = (t.y || 0) + (8.4 + pLift * 3.1) * t.sc;
        const handZ = t.z + fz * (2.6 - pLift * 1.45) * t.sc - Math.sin(t.yaw) * (1.2 - pLift * 1.1) * t.sc;
        P.x = handX;
        P.y = handY;
        P.z = handZ;
        state.nearDanger = true;
        state.dangerText = '⚠ 捕食される!! [SPACE / 左クリック 連打] で脱出!';
        state.screenShake = Math.max(state.screenShake, 0.28 + pLift * 0.35);

        if (hz.timer <= 0) {
          // CRUNCH! Player devoured by Titan!
          hz.type = null;
          hz.titan = null;
          state.defeatReason = 'devoured';
          P.hp = 0;
          state.damageFlash = 1.0;
          state.screenShake = 1.4;
          playSound(deps.audio, 'titanRoar', 'titanStomp');
          deps.ui?.flashOverlay?.('fx-damage', 750, 0.96);
          deps.vfx?.spawnHitSparks?.(new THREE.Vector3(P.x, P.y, P.z), 0xd9142b, 38);
          deps.ui?.showCutIn?.('DEVOURED // 巨人に捕食された...', '仲間と共に再挑戦せよ', 2400);
          deps.onMissionEnd?.(false);
        }
      }
    } else if (t.state === 'wire_grab') {
      const hz = P.hazard;
      desiredYaw = Math.atan2(dxP, dzP);
      if (!hz || hz.type !== 'wire_grabbed' || hz.titan !== t) {
        t.state = 'recover';
        t.stateTimer = 0.8;
      } else {
        hz.timer -= realDt;
        state.nearDanger = true;
        state.dangerText = '⚠ ワイヤーを掴まれた!! [SHIFT / SPACE連打] で切断!';
        if (hz.timer <= 0) {
          // SLAM PLAYER VIOLENTLY INTO THE COBBLESTONE STREET!
          hz.type = 'slammed';
          hz.titan = null;
          hz.timer = 0.7;
          hz.struggle = 0;
          P.wireL.active = false;
          P.wireR.active = false;
          const inv = 1 / (distXZ || 1);
          P.vx = dxP * inv * 24;
          P.vy = -48;
          P.vz = dzP * inv * 24;
          damagePlayer(t.atkDmg * 1.42, state, deps);
          deps.ui?.showBanner?.('地面に叩き落とされた!!', 'ワイヤーを掴まれたら即座に [SHIFT] で切断しろ!', 1500);
          deps.ui?.spawnOno?.('叩き落とし!!', 'red', 50, 34);
          t.state = 'recover';
          t.stateTimer = 1.0;
        }
      }
    } else if (t.state === 'kneel' || t.state === 'stunned') {
      t.stateTimer -= simDt;
      if (t.state === 'kneel') t.kneelTimer = Math.max(0, t.stateTimer);
      if (t.stateTimer <= 0) {
        t.kneelTimer = 0;
        t.state = t.seenPlayer ? 'chase' : 'patrol';
      }
    } else if (t.state === 'windup') {
      t.stateTimer -= simDt;
      desiredYaw = Math.atan2(dxP, dzP);
      const warnY = t.attackType === 'air_swat' ? 16.5 * t.sc : 14.5 * t.sc;
      if (distXZ < t.atkRange * 1.95 && P.y < warnY) {
        state.nearDanger = true;
        state.dangerText =
          t.attackType === 'grab'
            ? '⚠ 捕食掴み攻撃!! [SHIFT] ジャスト回避!'
            : t.attackType === 'air_swat'
            ? '⚠ 空中叩き落とし!! [SHIFT] ジャスト回避!'
            : '⚠ 危険!! [SHIFT] ジャスト回避!';
      }
      if (t.stateTimer <= 0) {
        t.state = 'attack';
        t.stateTimer = 0.38;
        t.attackHitDone = false;
        playSound(deps.audio, 'titanStomp', 'slash');
      }
    } else if (t.state === 'attack') {
      t.stateTimer -= simDt;
      const warnY = t.attackType === 'air_swat' ? 16.5 * t.sc : 14.5 * t.sc;
      if (distXZ < t.atkRange * 1.85 && P.y < warnY) {
        state.nearDanger = true;
      }
      if (!t.attackHitDone && t.stateTimer <= 0.22) {
        t.attackHitDone = true;
        const armMul = t.parts.arms?.broken ? 0.55 : 1.0;
        const strikeRange =
          t.atkRange *
          (t.parts.arms?.broken ? 0.78 : t.attackType === 'air_swat' ? 1.32 : 1.15);
        const strikeY =
          t.attackType === 'stomp'
            ? 5.8 * t.sc
            : t.attackType === 'air_swat'
            ? 16.5 * t.sc
            : 13.8 * t.sc;

        if (t.attackType === 'stomp') {
          deps.vfx?.spawnStompDust?.(new THREE.Vector3(t.x, 0.2, t.z), t.sc * 1.55);
          playSound(deps.audio, 'titanStomp');
          if (distXZ < 48) state.screenShake = Math.max(state.screenShake, 0.48 * (1 - distXZ / 48));
        }

        // Also swipe & damage nearby AI Squadmates so allies can be downed & revived!
        const allies = state.allies || [];
        for (let ai = 0; ai < allies.length; ai++) {
          const al = allies[ai];
          if (al.downed) continue;
          const aDist = Math.hypot(al.x - t.x, al.z - t.z);
          if (aDist <= strikeRange * 1.25 && al.y <= strikeY + 4) {
            al.takeDamage?.(t.atkDmg * 1.35 * armMul, state, deps);
          }
        }

        if (distXZ <= strikeRange && P.y <= strikeY && P.invuln <= 0) {
          if (t.attackType === 'grab' && !t.parts.arms?.broken && !P.hazard?.type) {
            // CAUGHT IN TITAN'S GRASP -> DEVOUR SEQUENCE!
            P.wireL.active = false;
            P.wireR.active = false;
            P.hazard = {
              type: 'grabbed',
              titan: t,
              timer: 3.0,
              maxTimer: 3.0,
              struggle: 0,
            };
            t.state = 'devour';
            t.stateTimer = 3.2;
            t.grabCd = t.enraged ? 7.5 : 11.0;
            playSound(deps.audio, 'titanRoar', 'titanStomp');
            deps.ui?.flashOverlay?.('fx-damage', 350, 0.72);
            deps.ui?.showBanner?.('巨人に捕まった!!', '[SPACE / 左クリック 連打] で指を斬って脱出せよ!!', 2200);
            deps.ui?.spawnOno?.('捕食危機!!', 'red', 50, 26);
          } else if (t.attackType === 'air_swat') {
            // SWATTED OUT OF THE SKY STRAIGHT INTO THE GROUND!
            P.wireL.active = false;
            P.wireR.active = false;
            P.hazard = { type: 'slammed', titan: null, timer: 0.75, maxTimer: 0.75, struggle: 0 };
            damagePlayer(t.atkDmg * 1.22 * armMul, state, deps);
            const inv = 1 / (distXZ || 1);
            P.vx = dxP * inv * 24;
            P.vy = -42;
            P.vz = dzP * inv * 24;
            deps.ui?.spawnOno?.('叩き落とし!!', 'red', 50, 34);
          } else {
            damagePlayer(t.atkDmg * armMul, state, deps);
            const inv = 1 / (distXZ || 1);
            P.vx += dxP * inv * 20;
            P.vy = Math.max(P.vy, 10);
            P.vz += dzP * inv * 20;
          }
        }
      }
      if (t.state === 'attack' && t.stateTimer <= 0) {
        t.state = 'recover';
        t.stateTimer = t.enraged ? 0.55 : 0.78;
        const baseCd = t.kind === 'abnormal' ? 1.35 : 1.9;
        t.attackCd = t.enraged ? baseCd * 0.72 : baseCd;
      }
    } else if (t.state === 'throw_windup') {
      t.stateTimer -= simDt;
      desiredYaw = Math.atan2(dxP, dzP);
      if (distXZ < 120) {
        state.nearDanger = true;
        state.dangerText = '⚠ 投石弾幕!! [SHIFT] 回避!';
      }
      if (t.stateTimer <= 0) {
        // Beast Colossus Boss launches devastating 3-boulder (or 5-boulder Phase 2!) shotgun barrage!
        if (t.isBoss) {
          const spreads = t.enraged ? [-0.20, -0.10, 0, 0.10, 0.20] : [-0.13, 0, 0.13];
          for (let bi = 0; bi < spreads.length; bi++) {
            spawnBoulder(t, P, state, deps, spreads[bi], (bi % 2 === 0 ? 1.5 : -1.2));
          }
        } else {
          spawnBoulder(t, P, state, deps, 0, 0);
        }
        t.state = 'recover';
        t.stateTimer = t.enraged ? 0.65 : 0.85;
        t.throwCd = (t.enraged ? 3.4 : 4.6) + Math.random() * 1.4;
      }
    } else if (t.state === 'recover') {
      t.stateTimer -= simDt;
      if (t.stateTimer <= 0) {
        t.state = t.seenPlayer ? 'chase' : 'patrol';
      }
    } else if (t.seenPlayer) {
      t.state = 'chase';
      desiredYaw = Math.atan2(dxP, dzP);

      // Melee / Mid-Air Swat / Predator Grab trigger
      const canMidAirSwat = !t.parts.arms?.broken && P.y >= 4.2 && P.y <= 15.8 * t.sc && distXZ <= t.atkRange * 1.30;
      const canCloseMelee = distXZ <= t.atkRange * 1.08 && P.y < 14.0 * t.sc;

      if ((canMidAirSwat || canCloseMelee) && t.attackCd <= 0 && !P.hazard?.type) {
        t.state = 'windup';
        const rRoll = Math.random();
        if (!t.parts.arms?.broken && t.grabCd <= 0 && distXZ <= t.atkRange * 0.98 && P.y < 12.2 * t.sc && rRoll < (t.enraged ? 0.44 : 0.34)) {
          t.attackType = 'grab';
          t.stateTimer = t.enraged ? 0.68 : 0.86;
        } else if (canMidAirSwat && rRoll < 0.78) {
          t.attackType = 'air_swat';
          t.stateTimer = t.enraged ? 0.58 : 0.76;
        } else {
          t.attackType = P.y < 4.5 ? 'stomp' : 'swipe';
          t.stateTimer = t.enraged ? 0.62 : (t.kind === 'abnormal' ? 0.70 : 0.88);
        }
      } else if (
        t.kind === 'thrower' &&
        !t.parts.arms?.broken &&
        distXZ > 22 &&
        distXZ < 125 &&
        t.throwCd <= 0
      ) {
        t.state = 'throw_windup';
        t.stateTimer = t.enraged ? 0.82 : 1.02;
      } else {
        const legMul = t.parts.legs?.broken ? 0.45 : 1.0;
        moveSpeed = t.speed * legMul;
      }
    } else {
      // Patrol peacefully along city avenues until spotting the scout
      t.state = 'patrol';
      t.patrolTimer -= simDt;
      if (t.patrolTimer <= 0) {
        t.patrolTimer = 3.5 + Math.random() * 4.0;
        // Turn gently back toward central plaza if drifting near outer wall
        const distFromOrigin = Math.hypot(t.x, t.z);
        if (distFromOrigin > CITY_R - 45) {
          t.patrolAngle = Math.atan2(-t.x, -t.z) + (Math.random() - 0.5) * 0.8;
        } else {
          t.patrolAngle += (Math.random() - 0.5) * 1.6;
        }
      }
      desiredYaw = t.patrolAngle;
      moveSpeed = t.speed * 0.42;
    }

    // Weighty Titan Turn Rate (0.68–1.15 rad/s -> makes A/D ODM flanking feel awesome!)
    const yawDiff = Math.atan2(Math.sin(desiredYaw - t.yaw), Math.cos(desiredYaw - t.yaw));
    const maxTurn = t.turnRate * simDt;
    t.yaw += THREE.MathUtils.clamp(yawDiff, -maxTurn, maxTurn);

    // Forward stride movement
    if (moveSpeed > 0.1) {
      const fx = Math.sin(t.yaw);
      const fz = Math.cos(t.yaw);
      t.vx = fx * moveSpeed;
      t.vz = fz * moveSpeed;
      t.x += t.vx * simDt;
      t.z += t.vz * simDt;

      // Advance walk stride & trigger heavy footstep dust + camera thump!
      const strideRate = (moveSpeed / (4.2 * t.sc)) * 2.2;
      t.stride += simDt * strideRate;
      const stepSign = Math.sin(t.stride) >= 0 ? 1 : -1;
      if (stepSign !== t.lastStepSign) {
        t.lastStepSign = stepSign;
        if (distXZ < 75) {
          deps.vfx?.spawnStompDust?.(new THREE.Vector3(t.x, 0.15, t.z), t.sc * 0.68);
          if (distXZ < 34) {
            const thump = (1 - distXZ / 34) * 0.18 * t.sc;
            state.screenShake = Math.max(state.screenShake, thump);
            playSound(deps.audio, 'titanStomp');
          }
        }
      }
    } else {
      t.vx *= 0.8;
      t.vz *= 0.8;
    }

    // Solid Building Avoidance for Titans
    const tRad = t.radius;
    for (let bIdx = 0; bIdx < buildings.length; bIdx++) {
      const b = buildings[bIdx];
      if (b.isWall) continue;
      const minX = b.minX - tRad;
      const maxX = b.maxX + tRad;
      const minZ = b.minZ - tRad;
      const maxZ = b.maxZ + tRad;
      if (t.x > minX && t.x < maxX && t.z > minZ && t.z < maxZ) {
        const dl = t.x - minX;
        const dr = maxX - t.x;
        const db = t.z - minZ;
        const df = maxZ - t.z;
        const m = Math.min(dl, dr, db, df);
        if (m === dl) t.x = minX;
        else if (m === dr) t.x = maxX;
        else if (m === db) t.z = minZ;
        else t.z = maxZ;
        // Nudge patrol angle slightly to navigate around corners
        if (t.state === 'patrol') t.patrolAngle += 0.6 * simDt;
      }
    }

    // Arena boundary clamp
    const rFromCenter = Math.hypot(t.x, t.z);
    const maxTitanR = CITY_R - 9.0;
    if (rFromCenter > maxTitanR) {
      const inv = maxTitanR / (rFromCenter || 1);
      t.x *= inv;
      t.z *= inv;
    }

    // Player-vs-Titan Torso Pushback (prevents clipping inside Titan body!)
    const bodyR = 2.05 * t.sc;
    const bodyTop = 11.8 * t.sc * (t.state === 'kneel' ? 0.56 : 1.0);
    if (P.y < bodyTop && distXZ < bodyR + 0.65 && distXZ > 0.001) {
      const pushDist = bodyR + 0.65 - distXZ;
      const nx = dxP / distXZ;
      const nz = dzP / distXZ;
      P.x += nx * pushDist;
      P.z += nz * pushDist;
      const vn = P.vx * nx + P.vz * nz;
      if (vn < 0) {
        P.vx -= vn * nx * 1.1;
        P.vz -= vn * nz * 1.1;
      }
    }

    // Sync 3D Rig transform & procedural animation
    if (t.rig && t.rig.root) {
      t.rig.root.position.set(t.x, t.y || 0, t.z);
      t.rig.root.rotation.y = t.yaw;
      t.rig.updateAnim?.(simDt, t, state.elapsedTime);
    }

    if (t.isBoss) {
      deps.ui?.updateBossHUD?.(t);
    }
  }

  // 4. Pairwise Titan-vs-Titan Separation (never overlap into each other!)
  for (let i = 0; i < titans.length; i++) {
    const a = titans[i];
    if (!a.alive) continue;
    for (let j = i + 1; j < titans.length; j++) {
      const b = titans[j];
      if (!b.alive) continue;
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const minDist = (a.radius + b.radius) * 1.12;
      const dSq = dx * dx + dz * dz;
      if (dSq < minDist * minDist && dSq > 0.0001) {
        const d = Math.sqrt(dSq);
        const overlap = (minDist - d) * 0.5;
        const nx = dx / d;
        const nz = dz / d;
        a.x -= nx * overlap;
        a.z -= nz * overlap;
        b.x += nx * overlap;
        b.z += nz * overlap;
      }
    }
  }

  // 5. Update Thrown Boulders
  for (let i = state.boulders.length - 1; i >= 0; i--) {
    const b = state.boulders[i];
    b.life -= simDt;
    b.vy -= 14.5 * simDt;
    b.mesh.position.x += b.vx * simDt;
    b.mesh.position.y += b.vy * simDt;
    b.mesh.position.z += b.vz * simDt;
    b.mesh.rotation.x += 5.2 * simDt;
    b.mesh.rotation.z += 3.8 * simDt;

    b.trailAccum += simDt;
    if (b.trailAccum >= 0.06) {
      b.trailAccum = 0;
      deps.vfx?.spawnTitanSteam?.(b.mesh.position, 0.45);
    }

    // Danger proximity for Just Evade!
    const dPlayer = Math.hypot(
      b.mesh.position.x - P.x,
      b.mesh.position.y - (P.y + 1.2),
      b.mesh.position.z - P.z
    );
    if (dPlayer < 16) state.nearDanger = true;

    let hit = false;
    if (dPlayer <= b.r + 0.9) {
      damagePlayer(b.dmg, state, deps);
      hit = true;
    } else if (b.mesh.position.y <= 0.5) {
      hit = true;
    } else {
      // Check building impact
      const bx = b.mesh.position.x;
      const by = b.mesh.position.y;
      const bz = b.mesh.position.z;
      for (let bi = 0; bi < buildings.length; bi++) {
        const bd = buildings[bi];
        const maxY = bd.maxY !== undefined ? bd.maxY : (bd.height || 10);
        if (bx >= bd.minX && bx <= bd.maxX && bz >= bd.minZ && bz <= bd.maxZ && by <= maxY) {
          hit = true;
          break;
        }
      }
    }

    if (hit || b.life <= 0) {
      deps.vfx?.spawnStompDust?.(b.mesh.position, 1.15);
      deps.vfx?.spawnHitSparks?.(b.mesh.position, 0xffaa66, 12);
      playSound(deps.audio, 'titanStomp');
      if (b.mesh && deps.scene) deps.scene.remove(b.mesh);
      state.boulders.splice(i, 1);
    }
  }

  // 6. Update Rocket Thunder Spears (Flight -> 0.55s Fuse -> Armor-Shattering Detonation)
  for (let i = state.spears3D.length - 1; i >= 0; i--) {
    const sp = state.spears3D[i];
    sp.life -= realDt;

    if (sp.stuck) {
      if (sp.stuckTitan && sp.stuckTitan.alive) {
        const base = getPartWorldPos(sp.stuckTitan, sp.stuckPart || 'armor', _vA);
        sp.mesh.position.copy(base).add(sp.stuckOffset);
      }
      // Pulsing orange warning strobe right before blast
      sp.fuse -= realDt;
      if (sp.coreMat) {
        sp.coreMat.emissiveIntensity = 2.0 + Math.sin(state.elapsedTime * 52) * 1.8;
      }
      if (Math.random() < 0.35) {
        deps.vfx?.spawnHitSparks?.(sp.mesh.position, 0xffaa22, 4);
      }
      if (sp.fuse <= 0) {
        detonateThunderSpear(sp, state, deps);
        if (sp.mesh && deps.scene) deps.scene.remove(sp.mesh);
        sp.coreMat?.dispose?.();
        state.spears3D.splice(i, 1);
      }
      continue;
    }

    // Flight integration
    sp.mesh.position.x += sp.vx * simDt;
    sp.mesh.position.y += sp.vy * simDt;
    sp.mesh.position.z += sp.vz * simDt;

    sp.trailAccum += simDt;
    if (sp.trailAccum >= 0.028) {
      sp.trailAccum = 0;
      _vC.set(-sp.vx, -sp.vy, -sp.vz).normalize();
      deps.vfx?.spawnGasTrail?.(sp.mesh.position, _vC);
    }

    // Check Titan collision -> Stick cleanly!
    const px = sp.mesh.position.x;
    const py = sp.mesh.position.y;
    const pz = sp.mesh.position.z;
    for (let ti = 0; ti < titans.length; ti++) {
      const t = titans[ti];
      if (!t.alive) continue;
      if (py >= 0 && py <= t.height + 1.5 && Math.hypot(px - t.x, pz - t.z) <= t.radius + 1.8) {
        sp.stuck = true;
        sp.stuckTitan = t;
        sp.stuckPart = py > 10.5 * t.sc ? 'nape' : py < 4.5 * t.sc ? 'legs' : 'armor';
        const anchor = getPartWorldPos(t, sp.stuckPart, _vA);
        sp.stuckOffset.set(px - anchor.x, py - anchor.y, pz - anchor.z);
        sp.fuse = 0.55;
        deps.vfx?.spawnHitSparks?.(sp.mesh.position, 0xffd600, 14);
        playSound(deps.audio, 'wireAnchor', 'clang');
        break;
      }
    }

    // Check Ground or Building impact -> Stick!
    if (!sp.stuck) {
      if (py <= 0.3 || Math.hypot(px, pz) >= CITY_R - 1.5) {
        sp.stuck = true;
        sp.fuse = 0.45;
      } else {
        for (let bi = 0; bi < buildings.length; bi++) {
          const bd = buildings[bi];
          const maxY = bd.maxY !== undefined ? bd.maxY : (bd.height || 10);
          if (px >= bd.minX && px <= bd.maxX && pz >= bd.minZ && pz <= bd.maxZ && py <= maxY) {
            sp.stuck = true;
            sp.fuse = 0.45;
            break;
          }
        }
      }
    }

    if (sp.life <= 0) {
      if (sp.mesh && deps.scene) deps.scene.remove(sp.mesh);
      sp.coreMat?.dispose?.();
      state.spears3D.splice(i, 1);
    }
  }

  // 7. Populate Sweet-Spot Timing Ring Telemetry (state.sweetSpot) for HUD
  const spec = WEAPON_SPECS[P.weapon] || WEAPON_SPECS[0];
  let bestSweetT = null;
  let bestSweetDist = 64;
  let bestSweetBehind = false;
  let bestSweetReach = 8.2;

  const pHip = _vA.set(P.x, P.y + 1.3, P.z);
  const candidates =
    state.lockState.active && state.lockState.titan?.alive
      ? [state.lockState.titan]
      : titans;

  for (let i = 0; i < candidates.length; i++) {
    const t = candidates[i];
    if (!t.alive) continue;
    const nape = getPartWorldPos(t, 'nape', _vB);
    const d = pHip.distanceTo(nape);
    if (d < bestSweetDist) {
      const fwdX = Math.sin(t.yaw);
      const fwdZ = Math.cos(t.yaw);
      const dx = P.x - nape.x;
      const dz = P.z - nape.z;
      const dXZ = Math.hypot(dx, dz) || 1;
      const frontDot = (fwdX * dx + fwdZ * dz) / dXZ;
      bestSweetT = t;
      bestSweetDist = d;
      bestSweetReach = 8.2 * t.sc * spec.reachMul;
      bestSweetBehind = frontDot < 0.25 || t.state === 'kneel' || t.state === 'stunned';
    }
  }

  if (bestSweetT && P.weapon !== 1) {
    const ratio = THREE.MathUtils.clamp(bestSweetDist / Math.max(1, bestSweetReach), 0.72, 2.0);
    state.sweetSpot.visible = true;
    state.sweetSpot.inSweet = bestSweetDist <= bestSweetReach;
    state.sweetSpot.dist = bestSweetDist;
    state.sweetSpot.ratio = ratio;
    state.sweetSpot.behind = bestSweetBehind;
  } else {
    state.sweetSpot.visible = false;
    state.sweetSpot.inSweet = false;
    state.sweetSpot.dist = 999;
    state.sweetSpot.ratio = 1;
    state.sweetSpot.behind = false;
  }

  // 8. Raid Boss Victory Detection (Victory once all towering Boss Colossi are defeated!)
  let aliveBosses = 0;
  for (let i = 0; i < titans.length; i++) {
    if (titans[i].alive && titans[i].isBoss) aliveBosses++;
  }
  if (state.appState === 'playing' && aliveBosses === 0 && titans.length > 0) {
    nextWaveTimer += realDt;
    if (nextWaveTimer >= 1.5) {
      nextWaveTimer = 0;
      deps.onMissionEnd?.(true);
    }
  } else {
    nextWaveTimer = 0;
  }
}
