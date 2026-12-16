import * as THREE from 'three';
import { SQUAD_ROSTER, CITY_R } from '../core/config.js';
import { getPartWorldPos } from '../gameplay/combat.js';

let _sharedAssets = null;
const _tmpTarget = new THREE.Vector3();
const _tmpAnchor = new THREE.Vector3();
const _tmpDir = new THREE.Vector3();
const _tmpPos = new THREE.Vector3();
const _tmpBack = new THREE.Vector3();
const _upAxis = new THREE.Vector3(0, 1, 0);
const _quat = new THREE.Quaternion();

function getSharedAllyAssets() {
  if (_sharedAssets) return _sharedAssets;

  const skinMat = new THREE.MeshStandardMaterial({ color: 0xf1c7a5, roughness: 0.78 });
  const jacketMat = new THREE.MeshStandardMaterial({ color: 0x8f6644, roughness: 0.84 });
  const pantsMat = new THREE.MeshStandardMaterial({ color: 0xebe6db, roughness: 0.88 });
  const bootMat = new THREE.MeshStandardMaterial({ color: 0x2f1e14, roughness: 0.68 });
  const capeMat = new THREE.MeshStandardMaterial({ color: 0x155236, roughness: 0.86 });
  const odmMat = new THREE.MeshStandardMaterial({ color: 0xa6b2bd, roughness: 0.34, metalness: 0.82 });
  const bladeMat = new THREE.MeshStandardMaterial({
    color: 0xf4fbff,
    emissive: 0x62d9ff,
    emissiveIntensity: 0.85,
    roughness: 0.16,
    metalness: 0.92,
  });
  const wireMat = new THREE.MeshBasicMaterial({
    color: 0xd8e8f8,
    transparent: true,
    opacity: 0.78,
  });
  const beaconBeamMat = new THREE.MeshBasicMaterial({
    color: 0x30e88e,
    transparent: true,
    opacity: 0.32,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const beaconCrossMat = new THREE.MeshBasicMaterial({
    color: 0xffeb7a,
    transparent: true,
    opacity: 0.92,
  });
  const beaconRingMat = new THREE.MeshBasicMaterial({
    color: 0x30e88e,
    transparent: true,
    opacity: 0.55,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });

  const wireGeo = new THREE.CylinderGeometry(0.022, 0.022, 1.0, 4, 1);
  wireGeo.translate(0, 0.5, 0);

  _sharedAssets = {
    mats: {
      skinMat,
      jacketMat,
      pantsMat,
      bootMat,
      capeMat,
      odmMat,
      bladeMat,
      wireMat,
      beaconBeamMat,
      beaconCrossMat,
      beaconRingMat,
    },
    geos: {
      head: new THREE.BoxGeometry(0.30, 0.30, 0.30),
      hair: new THREE.BoxGeometry(0.34, 0.14, 0.34),
      torso: new THREE.BoxGeometry(0.42, 0.50, 0.26),
      scarf: new THREE.BoxGeometry(0.46, 0.12, 0.30),
      cape: new THREE.BoxGeometry(0.54, 0.72, 0.06),
      arm: new THREE.BoxGeometry(0.14, 0.52, 0.14),
      leg: new THREE.BoxGeometry(0.16, 0.44, 0.16),
      boot: new THREE.BoxGeometry(0.17, 0.38, 0.20),
      odm: new THREE.BoxGeometry(0.12, 0.16, 0.66),
      blade: new THREE.BoxGeometry(0.03, 0.07, 1.08),
      spear: new THREE.BoxGeometry(0.12, 0.12, 1.15),
      great: new THREE.BoxGeometry(0.05, 0.14, 1.75),
      wire: wireGeo,
      beaconBeam: new THREE.BoxGeometry(0.9, 26, 0.9),
      beaconCrossV: new THREE.BoxGeometry(0.36, 1.2, 0.36),
      beaconCrossH: new THREE.BoxGeometry(1.2, 0.36, 0.36),
      beaconRing: new THREE.RingGeometry(5.8, 6.6, 8),
    },
  };
  return _sharedAssets;
}

function buildVoxelAllyMesh(spec, scene) {
  const { mats, geos } = getSharedAllyAssets();
  const root = new THREE.Group();
  root.name = `VoxelAlly_${spec.id}`;

  const hairMat = new THREE.MeshStandardMaterial({ color: spec.hair, roughness: 0.72 });
  const accentMat = new THREE.MeshStandardMaterial({
    color: spec.accent,
    emissive: spec.accent,
    emissiveIntensity: 0.45,
    roughness: 0.45,
  });

  const body = new THREE.Group();
  root.add(body);

  const torso = new THREE.Mesh(geos.torso, mats.jacketMat);
  torso.position.y = 1.12;
  torso.castShadow = true;
  body.add(torso);

  const scarf = new THREE.Mesh(geos.scarf, accentMat);
  scarf.position.set(0, 1.40, 0);
  body.add(scarf);

  const head = new THREE.Mesh(geos.head, mats.skinMat);
  head.position.y = 1.60;
  head.castShadow = true;
  body.add(head);

  const hair = new THREE.Mesh(geos.hair, hairMat);
  hair.position.set(0, 1.72, 0.02);
  body.add(hair);

  const capePivot = new THREE.Group();
  capePivot.position.set(0, 1.38, 0.15);
  const cape = new THREE.Mesh(geos.cape, mats.capeMat);
  cape.position.set(0, -0.34, 0.03);
  capePivot.add(cape);
  body.add(capePivot);

  const odmL = new THREE.Mesh(geos.odm, mats.odmMat);
  odmL.position.set(-0.27, 0.88, 0.04);
  const odmR = new THREE.Mesh(geos.odm, mats.odmMat);
  odmR.position.set(0.27, 0.88, 0.04);
  body.add(odmL, odmR);

  const armL = new THREE.Mesh(geos.arm, mats.jacketMat);
  armL.position.set(-0.29, 1.14, -0.06);
  armL.rotation.x = 0.65;
  const armR = new THREE.Mesh(geos.arm, mats.jacketMat);
  armR.position.set(0.29, 1.14, -0.06);
  armR.rotation.x = 0.65;
  body.add(armL, armR);

  if (spec.weapon === 1) {
    const spL = new THREE.Mesh(geos.spear, accentMat);
    spL.position.set(-0.29, 1.12, -0.58);
    const spR = new THREE.Mesh(geos.spear, accentMat);
    spR.position.set(0.29, 1.12, -0.58);
    body.add(spL, spR);
  } else if (spec.weapon === 2) {
    const gb = new THREE.Mesh(geos.great, mats.bladeMat);
    gb.position.set(0.32, 1.06, -0.82);
    body.add(gb);
  } else {
    const bL = new THREE.Mesh(geos.blade, mats.bladeMat);
    bL.position.set(-0.30, 1.08, -0.56);
    const bR = new THREE.Mesh(geos.blade, mats.bladeMat);
    bR.position.set(0.30, 1.08, -0.56);
    body.add(bL, bR);
  }

  const legL = new THREE.Mesh(geos.leg, mats.pantsMat);
  legL.position.set(-0.11, 0.62, 0.04);
  legL.rotation.x = 0.45;
  const legR = new THREE.Mesh(geos.leg, mats.pantsMat);
  legR.position.set(0.11, 0.62, -0.06);
  legR.rotation.x = -0.25;
  const bootL = new THREE.Mesh(geos.boot, mats.bootMat);
  bootL.position.set(-0.11, 0.28, 0.14);
  const bootR = new THREE.Mesh(geos.boot, mats.bootMat);
  bootR.position.set(0.11, 0.26, -0.04);
  body.add(legL, legR, bootL, bootR);

  // Floating role cube overhead while alive
  const marker = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.22, 0.22), accentMat);
  marker.position.set(0, 2.25, 0);
  root.add(marker);

  // Voxel Revive Beacon (shown when ally is DOWNED on the ground!)
  const beaconGroup = new THREE.Group();
  const beam = new THREE.Mesh(geos.beaconBeam, mats.beaconBeamMat);
  beam.position.y = 13;
  const crossGroup = new THREE.Group();
  crossGroup.position.y = 3.4;
  crossGroup.add(
    new THREE.Mesh(geos.beaconCrossV, mats.beaconCrossMat),
    new THREE.Mesh(geos.beaconCrossH, mats.beaconCrossMat)
  );
  const ring = new THREE.Mesh(geos.beaconRing, mats.beaconRingMat);
  ring.rotation.x = -Math.PI * 0.5;
  ring.position.y = 0.16;
  beaconGroup.add(beam, crossGroup, ring);
  beaconGroup.visible = false;
  root.add(beaconGroup);

  const wireMesh = new THREE.Mesh(geos.wire, mats.wireMat);
  wireMesh.frustumCulled = false;
  wireMesh.visible = false;

  if (scene) {
    scene.add(root);
    scene.add(wireMesh);
  }

  return { root, body, capePivot, marker, beaconGroup, crossGroup, wireMesh, hairMat, accentMat };
}

function pickBestTargetTitan(state, allyIndex) {
  const titans = state.titans;
  const bosses = [];
  let firstAlive = null;
  for (let i = 0; i < titans.length; i++) {
    const t = titans[i];
    if (!t.alive) continue;
    if (!firstAlive) firstAlive = t;
    if (t.isBoss) bosses.push(t);
  }
  if (bosses.length > 0) {
    return bosses[allyIndex % bosses.length];
  }
  return firstAlive;
}

export function clearAllySquad(state, scene) {
  if (!state.allies) return;
  for (let i = 0; i < state.allies.length; i++) {
    const a = state.allies[i];
    if (a.rig) {
      if (scene) {
        scene.remove(a.rig.root);
        scene.remove(a.rig.wireMesh);
      }
      a.rig.hairMat?.dispose?.();
      a.rig.accentMat?.dispose?.();
    }
  }
  state.allies.length = 0;
}

export function spawnAllySquad(state, scene) {
  clearAllySquad(state, scene);
  const startOffsets = [
    [-12, 18, 96],
    [12, 22, 94],
    [0, 16, 102],
  ];

  for (let i = 0; i < SQUAD_ROSTER.length; i++) {
    const spec = SQUAD_ROSTER[i];
    const [ox, oy, oz] = startOffsets[i] || [i * 10 - 10, 18, 96];
    const rig = buildVoxelAllyMesh(spec, scene);
    const sx = state.appState === 'title' ? (i === 0 ? 15 : i === 1 ? -14 : 20) : ox;
    const sy = state.appState === 'title' ? 16 + i * 3 : oy;
    const sz = state.appState === 'title' ? 12 - i * 8 : oz;

    rig.root.position.set(sx, sy, sz);

    const ally = {
      id: spec.id,
      name: spec.name,
      role: spec.role,
      weapon: spec.weapon,
      accent: spec.accent,
      hp: 200,
      maxHp: 200,
      downed: false,
      reviveProgress: 0,
      invuln: 0,
      x: sx,
      y: sy,
      z: sz,
      vx: 0,
      vy: 0,
      vz: 0,
      yaw: 0,
      orbitAngle: i * 2.1 + 0.4,
      orbitDir: i % 2 === 0 ? 1 : -1,
      mode: 'orbit',
      statusLabel: '飛翔展開',
      attackCd: 2.8 + i * 1.4,
      wireTimer: 0.6 + i * 0.4,
      wireActive: false,
      wireX: sx,
      wireY: sy + 12,
      wireZ: sz - 18,
      calloutCd: 5 + i * 3,
      gasTimer: 0,
      spinTimer: 0,
      sparkTimer: 0,
      rig,
      takeDamage(dmg, st, deps) {
        if (this.downed || this.invuln > 0 || st.appState !== 'playing') return;
        this.hp = Math.max(0, this.hp - Math.round(dmg));
        this.invuln = 1.1;
        deps?.vfx?.spawnHitSparks?.(new THREE.Vector3(this.x, this.y + 1.0, this.z), 0xff4d6d, 12);
        if (this.hp <= 0) {
          this.downed = true;
          this.reviveProgress = 0;
          this.wireActive = false;
          this.vx = 0;
          this.vy = -26;
          this.vz = 0;
          this.statusLabel = '戦闘不能(要蘇生)';
          if (this.rig) {
            this.rig.wireMesh.visible = false;
            this.rig.marker.visible = false;
            this.rig.beaconGroup.visible = true;
          }
          deps?.audio?.titanStomp?.();
          deps?.ui?.showBanner?.(`${this.name} 戦闘不能!!`, '倒れた仲間の光柱に近づいて蘇生しろ!', 2000);
          deps?.ui?.addKillfeed?.(`☠ ${this.name} が叩き落とされた！近づいて蘇生しろ！`);
        }
      },
    };

    state.allies.push(ally);
  }
}

/**
 * Updates AI Voxel Squadmates: high-speed aerial boss raid attacks, taking real damage,
 * downed state on street with glowing Voxel Revive Beacons, Player Proximity Revive,
 * AND Co-op Rescue when the player is grabbed by a Titan!
 */
export function updateAllySquad(dt, state, deps = {}) {
  const allies = state.allies;
  if (!allies || allies.length === 0) return;

  const safeDt = Math.min(0.05, Math.max(0.0001, dt || 0.016));
  const time = state.elapsedTime || 0;
  const isPlaying = state.appState === 'playing';
  const P = state.player;

  // Reset proximity revive telemetry each frame
  state.reviveState.active = false;
  state.reviveState.ally = null;
  state.reviveState.progress = 0;

  for (let i = 0; i < allies.length; i++) {
    const a = allies[i];
    a.invuln = Math.max(0, (a.invuln || 0) - safeDt);

    // =========================================================================
    // 1. DOWNED / FALLEN ALLY — Crashes to ground, shines Revive Beacon,
    //    and auto-revives when player stays within 8m!
    // =========================================================================
    if (a.downed) {
      if (a.y > 0.28) {
        a.vy -= 36 * safeDt;
        a.y = Math.max(0.28, a.y + a.vy * safeDt);
        if (a.y <= 0.28) {
          a.vy = 0;
          deps.vfx?.spawnStompDust?.(new THREE.Vector3(a.x, 0.2, a.z), 0.75);
        }
      }

      if (a.rig) {
        a.rig.root.position.set(a.x, a.y, a.z);
        a.rig.body.rotation.set(Math.PI * 0.5, 0, 0.2);
        a.rig.wireMesh.visible = false;
        a.rig.marker.visible = false;
        a.rig.beaconGroup.visible = true;
        a.rig.crossGroup.rotation.y = time * 2.8;
        a.rig.crossGroup.position.y = 3.2 + Math.sin(time * 4.0) * 0.4;
      }

      if (isPlaying && !P.hazard?.type) {
        const distToPlayer = Math.hypot(P.x - a.x, P.y - a.y, P.z - a.z);
        if (distToPlayer <= 8.2) {
          a.reviveProgress = Math.min(100, a.reviveProgress + safeDt * 48);
          a.statusLabel = `蘇生中 ${Math.round(a.reviveProgress)}%`;
          state.reviveState.active = true;
          state.reviveState.ally = a;
          state.reviveState.progress = a.reviveProgress;

          a.sparkTimer = (a.sparkTimer || 0) - safeDt;
          if (a.sparkTimer <= 0 && deps.vfx) {
            a.sparkTimer = 0.14;
            deps.vfx.spawnHitSparks(new THREE.Vector3(a.x, a.y + 1.0, a.z), 0x30e88e, 6);
          }

          if (a.reviveProgress >= 100) {
            // REVIVED!!
            a.downed = false;
            a.hp = a.maxHp;
            a.invuln = 3.2;
            a.reviveProgress = 0;
            a.y = 2.6;
            a.vy = 18;
            a.mode = 'orbit';
            a.statusLabel = '戦線復帰!!';
            if (a.rig) {
              a.rig.body.rotation.set(0, 0, 0);
              a.rig.marker.visible = true;
              a.rig.beaconGroup.visible = false;
            }
            state.revives = (state.revives || 0) + 1;
            // Squad Synergy Reward for reviving fallen teammate!
            P.gas = Math.min(P.maxGas, P.gas + 45);
            P.hp = Math.min(P.maxHp, P.hp + 30);
            P.ult = Math.min(100, P.ult + 22);

            deps.audio?.resupply?.() || deps.audio?.ui?.();
            deps.vfx?.spawnFlashRing?.(new THREE.Vector3(a.x, a.y + 1.0, a.z));
            deps.ui?.showBanner?.(`✚ ${a.name} 蘇生完了!!`, '分隊連携ボーナス: ガス+45% / HP+30 / 奥義+22%', 1800);
            deps.ui?.spawnOno?.('蘇生完了!!', 'cyan', 50, 34);
            deps.ui?.addKillfeed?.(`✚ ${a.name}: 助かった!! 恩は巨像のうなじで返すぞ!!`);
          }
        } else {
          a.reviveProgress = Math.max(0, a.reviveProgress - safeDt * 10);
          a.statusLabel = '戦闘不能(要蘇生)';
        }
      }
      continue;
    }

    // =========================================================================
    // 2. ALIVE ALLY — CO-OP RESCUE IF PLAYER IS GRABBED BY TITAN!
    // =========================================================================
    a.attackCd = Math.max(0, a.attackCd - safeDt);
    a.calloutCd = Math.max(0, a.calloutCd - safeDt);
    a.wireTimer = Math.max(0, a.wireTimer - safeDt);
    a.spinTimer = Math.max(0, a.spinTimer - safeDt);

    let desiredX = a.x;
    let desiredY = 16;
    let desiredZ = a.z;
    const isRescuing = Boolean(isPlaying && P.hazard?.type === 'grabbed' && P.hazard.titan?.alive);

    if (isRescuing) {
      const grabTitan = P.hazard.titan;
      a.mode = 'rescue';
      a.statusLabel = '味方救出急行!!';
      desiredX = P.x;
      desiredY = P.y + 1.2;
      desiredZ = P.z;
      a.wireActive = true;
      a.wireX = P.x;
      a.wireY = P.y + 1.0;
      a.wireZ = P.z;

      if (a.calloutCd <= 0) {
        a.calloutCd = 6.0;
        deps.ui?.addKillfeed?.(`⚡ ${a.name}: 今助けるぞ!! 離せ化け物!!`);
      }

      const dToPlayer = Math.hypot(P.x - a.x, P.y - a.y, P.z - a.z);
      if (dToPlayer <= 11.5) {
        // HEROIC SQUAD RESCUE!! Slashes the Titan's wrist to free the player!
        P.hazard.type = null;
        P.hazard.titan = null;
        P.hazard.timer = 0;
        P.hazard.struggle = 0;
        P.invuln = 1.6;
        const dxOut = P.x - grabTitan.x;
        const dzOut = P.z - grabTitan.z;
        const dOut = Math.hypot(dxOut, dzOut) || 1;
        P.vx = (dxOut / dOut) * 24;
        P.vy = 14;
        P.vz = (dzOut / dOut) * 24;

        grabTitan.state = 'stunned';
        grabTitan.stateTimer = 2.4;
        grabTitan.grabCd = 10.0;

        deps.vfx?.spawnSlashArc?.(
          new THREE.Vector3(P.x, P.y + 0.5, P.z),
          new THREE.Vector3(dxOut / dOut, 0.2, dzOut / dOut),
          a.accent,
          4.8,
          'cross'
        );
        deps.vfx?.spawnHitSparks?.(new THREE.Vector3(P.x, P.y, P.z), 0xf7c948, 24);
        deps.audio?.critCleave?.();
        deps.ui?.showBanner?.(`${a.name} が捕食から救出!!`, '巨像の腕を斬り裂いた！反撃しろ!', 1800);
        deps.ui?.spawnOno?.('救出成功!!', 'gold', 50, 30);
        a.mode = 'orbit';
        a.spinTimer = 0.6;
      }
    } else {
      const target = pickBestTargetTitan(state, i);
      if (target) {
        const sc = target.sc || 1.0;
        const orbitSpeed = a.mode === 'strike' ? 2.1 : 1.15 + i * 0.14;
        a.orbitAngle += safeDt * orbitSpeed * a.orbitDir;

        const baseR = a.weapon === 1 ? 26 + sc * 6.5 : a.weapon === 2 ? 16 + sc * 4.2 : 20 + sc * 5.2;
        const baseH = a.weapon === 1 ? 18 + sc * 9.5 : a.weapon === 2 ? 6.0 + sc * 3.0 : 12 + sc * 8.2;

        if (isPlaying && a.attackCd <= 0 && a.mode !== 'strike') {
          a.mode = 'strike';
          a.statusLabel = a.weapon === 1 ? '雷槍照準' : a.weapon === 2 ? '脚部突撃' : 'うなじ強襲';
        }

        if (a.mode === 'strike') {
          const partKey = a.weapon === 1 ? 'armor' : a.weapon === 2 ? 'legs' : 'nape';
          getPartWorldPos(target, partKey, _tmpTarget);
          const approachDist = a.weapon === 1 ? 18.0 : 5.8;
          desiredX = _tmpTarget.x - Math.sin(target.yaw) * (a.weapon === 0 ? 4.5 : 0) + Math.cos(a.orbitAngle) * approachDist;
          desiredY = Math.max(4.5, _tmpTarget.y + (a.weapon === 1 ? 3.5 : 0.8));
          desiredZ = _tmpTarget.z - Math.cos(target.yaw) * (a.weapon === 0 ? 4.5 : 0) + Math.sin(a.orbitAngle) * approachDist;

          a.wireActive = true;
          a.wireX = _tmpTarget.x;
          a.wireY = _tmpTarget.y;
          a.wireZ = _tmpTarget.z;

          const distToStrike = Math.hypot(_tmpTarget.x - a.x, _tmpTarget.y - a.y, _tmpTarget.z - a.z);
          if (distToStrike <= (a.weapon === 1 ? 26 : 10.0)) {
            executeAllyAttack(a, target, _tmpTarget, state, deps);
            a.mode = 'orbit';
            a.orbitDir *= -1;
            a.attackCd = a.weapon === 1 ? 7.2 : a.weapon === 2 ? 5.4 : 4.8;
            a.spinTimer = 0.55;
            a.statusLabel = '離脱スイング';
          }
        } else {
          desiredX = target.x + Math.cos(a.orbitAngle) * baseR;
          desiredY = baseH + Math.sin(time * 2.2 + i * 1.9) * 3.8;
          desiredZ = target.z + Math.sin(a.orbitAngle) * baseR;
          const hpPct = Math.round((a.hp / a.maxHp) * 100);
          a.statusLabel = hpPct < 55 ? `負傷 ${hpPct}%` : a.weapon === 1 ? '高空展開' : a.weapon === 2 ? '側面陽動' : '立体機動中';

          if (a.wireTimer <= 0) {
            a.wireTimer = 1.4 + Math.random() * 1.0;
            a.wireActive = true;
            a.wireX = target.x + Math.cos(a.orbitAngle + a.orbitDir * 0.6) * (baseR * 0.45);
            a.wireY = Math.min(68, desiredY + 8.5);
            a.wireZ = target.z + Math.sin(a.orbitAngle + a.orbitDir * 0.6) * (baseR * 0.45);
            if (deps.vfx && isPlaying) {
              _tmpAnchor.set(a.wireX, a.wireY, a.wireZ);
              deps.vfx.spawnAnchorSpark(_tmpAnchor);
            }
          }
        }
      } else {
        a.orbitAngle += safeDt * 0.9 * a.orbitDir;
        desiredX = P.x + Math.cos(a.orbitAngle) * 16;
        desiredY = Math.max(10, P.y + 5 + Math.sin(time * 2 + i) * 2.5);
        desiredZ = P.z + Math.sin(a.orbitAngle) * 16;
        a.wireActive = false;
        a.statusLabel = '待機編隊';
      }
    }

    // High-speed ODM flight acceleration
    const dx = desiredX - a.x;
    const dy = desiredY - a.y;
    const dz = desiredZ - a.z;
    const accel = isRescuing ? 78 : a.mode === 'strike' ? 58 : 34;
    const dist = Math.hypot(dx, dy, dz) || 1;
    const maxSpd = isRescuing ? 54 : a.mode === 'strike' ? 46 : 32;

    a.vx += (dx / dist) * accel * safeDt;
    a.vy += (dy / dist) * accel * safeDt;
    a.vz += (dz / dist) * accel * safeDt;

    const drag = Math.exp(-1.8 * safeDt);
    a.vx *= drag;
    a.vy *= drag;
    a.vz *= drag;

    const spd = Math.hypot(a.vx, a.vy, a.vz);
    if (spd > maxSpd) {
      const s = maxSpd / spd;
      a.vx *= s;
      a.vy *= s;
      a.vz *= s;
    }

    a.x += a.vx * safeDt;
    a.y = Math.max(3.5, Math.min(82, a.y + a.vy * safeDt));
    a.z += a.vz * safeDt;

    const rCenter = Math.hypot(a.x, a.z);
    if (rCenter > CITY_R - 14) {
      const inv = (CITY_R - 14) / rCenter;
      a.x *= inv;
      a.z *= inv;
    }

    a.gasTimer -= safeDt;
    if (a.gasTimer <= 0 && spd > 18 && deps.vfx) {
      a.gasTimer = 0.16;
      _tmpPos.set(a.x, a.y + 0.9, a.z);
      _tmpBack.set(-a.vx, -a.vy, -a.vz).normalize();
      deps.vfx.spawnGasTrail(_tmpPos, _tmpBack);
    }

    if (a.rig) {
      a.rig.root.position.set(a.x, a.y, a.z);
      if (spd > 1.5) {
        const targetYaw = Math.atan2(-a.vx, -a.vz);
        let diff = targetYaw - a.yaw;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        a.yaw += diff * Math.min(1, safeDt * 10);
      }
      a.rig.root.rotation.y = a.yaw;
      a.rig.body.rotation.x = -0.35 - Math.min(0.35, spd * 0.008);
      a.rig.body.rotation.y = a.spinTimer > 0 ? a.spinTimer * 24 : 0;
      a.rig.capePivot.rotation.x = 0.65 + Math.sin(time * 12 + i * 2) * 0.22;
      a.rig.marker.rotation.y = time * 2.5 + i;

      if (a.wireActive) {
        _tmpPos.set(a.x, a.y + 0.9, a.z);
        _tmpAnchor.set(a.wireX, a.wireY, a.wireZ);
        _tmpDir.subVectors(_tmpAnchor, _tmpPos);
        const wLen = _tmpDir.length();
        if (wLen > 0.5 && wLen < 110) {
          a.rig.wireMesh.visible = true;
          a.rig.wireMesh.position.copy(_tmpPos);
          _tmpDir.divideScalar(wLen);
          _quat.setFromUnitVectors(_upAxis, _tmpDir);
          a.rig.wireMesh.quaternion.copy(_quat);
          a.rig.wireMesh.scale.set(1.2, wLen, 1.2);
        } else {
          a.rig.wireMesh.visible = false;
        }
      } else {
        a.rig.wireMesh.visible = false;
      }
    }
  }
}

function executeAllyAttack(ally, target, hitPos, state, deps) {
  if (!target || !target.alive || ally.downed) return;

  // Risk during close boss dives: enraged or healthy boss can counter-swat the ally!
  if (target.isBoss && !target.parts.arms?.broken && target.state !== 'kneel' && target.state !== 'stunned') {
    const swatChance = target.enraged ? 0.42 : 0.24;
    if (Math.random() < swatChance) {
      ally.takeDamage(target.enraged ? 95 : 70, state, deps);
      if (ally.downed) return;
    }
  }

  let dmg = ally.weapon === 1 ? 180 : ally.weapon === 2 ? 135 : 115;
  const minBossHpFloor = target.isBoss ? Math.ceil(target.maxHp * 0.05) : 1;

  if (ally.weapon === 1) {
    deps.vfx?.spawnExplosion?.(hitPos, 0.95);
    deps.audio?.explosion?.();
    if (target.armored && target.armorHp > 0) {
      target.armorHp = Math.max(0, target.armorHp - 220);
      if (target.parts?.armor) target.parts.armor.hp = target.armorHp;
      if (target.armorHp <= 0) {
        target.armored = false;
        if (target.parts?.armor) target.parts.armor.broken = true;
        target.rig?.breakPartVisual?.('armor');
        deps.ui?.showBanner?.('分隊連携: 硬質装甲破壊!!', `${ally.name}の雷槍が装甲を砕いた！うなじを狙え！`, 1800);
        deps.ui?.spawnOno?.('粉砕!!', 'gold', 52, 30);
      } else if (ally.calloutCd <= 0) {
        ally.calloutCd = 8.5;
        deps.ui?.addKillfeed?.(`⚡ ${ally.name}: 雷槍命中！装甲を削ったぞ！`);
      }
    } else if (ally.calloutCd <= 0) {
      ally.calloutCd = 9.0;
      deps.ui?.addKillfeed?.(`⚡ ${ally.name}: 雷槍直撃！援護するぞ！`);
    }
  } else if (ally.weapon === 2) {
    _tmpDir.set(hitPos.x - ally.x, 0.2, hitPos.z - ally.z).normalize();
    deps.vfx?.spawnSlashArc?.(hitPos, _tmpDir, 0x30e88e, 4.2, 'single');
    deps.vfx?.spawnHitSparks?.(hitPos, 0x30e88e, 14);
    if (target.parts?.legs && !target.parts.legs.broken) {
      target.parts.legs.hp = Math.max(0, target.parts.legs.hp - 180);
      if (target.parts.legs.hp <= 0) {
        target.parts.legs.broken = true;
        target.state = 'kneel';
        target.stateTimer = 6.8;
        target.kneelTimer = 6.8;
        target.rig?.breakPartVisual?.('legs');
        deps.ui?.showBanner?.('分隊連携: 脚部切断!!', `${ally.name}が膝をつかせた！今だ、うなじを斬れ！`, 1800);
        deps.ui?.spawnOno?.('バキィッ!!', 'gold', 54, 34);
      } else if (ally.calloutCd <= 0) {
        ally.calloutCd = 9.0;
        deps.ui?.addKillfeed?.(`⚔ ${ally.name}: 脚の腱を削っている！`);
      }
    }
  } else {
    _tmpDir.set(hitPos.x - ally.x, 0.1, hitPos.z - ally.z).normalize();
    deps.vfx?.spawnSlashArc?.(hitPos, _tmpDir, 0xf7c948, 3.6, 'cross');
    deps.vfx?.spawnHitSparks?.(hitPos, 0xf7c948, 12);
    if (target.armored) dmg = Math.round(dmg * 0.42);
    if (ally.calloutCd <= 0) {
      ally.calloutCd = 8.5;
      if (target.hp <= minBossHpFloor + 260 && target.isBoss) {
        deps.ui?.addKillfeed?.(`★ ${ally.name}: 超巨像が限界だ！トドメを刺せ!!`);
      } else {
        deps.ui?.addKillfeed?.(`⚔ ${ally.name}: 側面から斬り込んだ！背後を取れ！`);
      }
    }
  }

  if (target.hp > minBossHpFloor) {
    const applied = Math.min(dmg, target.hp - minBossHpFloor);
    target.hp -= applied;
    state.squadDamage = (state.squadDamage || 0) + applied;
    target.rig?.setHitFlash?.(0.65);
    if (deps.ui && deps.camera) {
      deps.ui.popDmg(hitPos, `${ally.name} -${applied}`, 'cyan', deps.camera);
    }
    if (target.isBoss) {
      deps.ui?.updateBossHUD?.(state.titans);
    }
  }
}
