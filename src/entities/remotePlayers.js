import * as THREE from 'three';

let _shared = null;
const _orig = new THREE.Vector3();
const _dest = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
const _quat = new THREE.Quaternion();

function getSharedRemoteAssets() {
  if (_shared) return _shared;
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
    color: 0xe6f2ff,
    transparent: true,
    opacity: 0.86,
  });
  const beaconBeamMat = new THREE.MeshBasicMaterial({
    color: 0x30e88e,
    transparent: true,
    opacity: 0.34,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const beaconCrossMat = new THREE.MeshBasicMaterial({ color: 0xffeb7a });

  const wireGeo = new THREE.CylinderGeometry(0.024, 0.024, 1.0, 4, 1);
  wireGeo.translate(0, 0.5, 0);

  _shared = {
    mats: { skinMat, jacketMat, pantsMat, bootMat, capeMat, odmMat, bladeMat, wireMat, beaconBeamMat, beaconCrossMat },
    geos: {
      head: new THREE.BoxGeometry(0.30, 0.30, 0.30),
      hair: new THREE.BoxGeometry(0.34, 0.14, 0.34),
      torso: new THREE.BoxGeometry(0.42, 0.50, 0.26),
      scarf: new THREE.BoxGeometry(0.48, 0.13, 0.32),
      cape: new THREE.BoxGeometry(0.56, 0.74, 0.06),
      arm: new THREE.BoxGeometry(0.14, 0.52, 0.14),
      leg: new THREE.BoxGeometry(0.16, 0.44, 0.16),
      boot: new THREE.BoxGeometry(0.17, 0.38, 0.20),
      odm: new THREE.BoxGeometry(0.12, 0.16, 0.66),
      blade: new THREE.BoxGeometry(0.03, 0.07, 1.1),
      spear: new THREE.BoxGeometry(0.12, 0.12, 1.15),
      great: new THREE.BoxGeometry(0.05, 0.14, 1.8),
      wire: wireGeo,
      beaconBeam: new THREE.BoxGeometry(0.95, 26, 0.95),
      beaconCrossV: new THREE.BoxGeometry(0.36, 1.2, 0.36),
      beaconCrossH: new THREE.BoxGeometry(1.2, 0.36, 0.36),
    },
  };
  return _shared;
}

/**
 * Manages smooth 60FPS rendering + velocity-assisted interpolation of up to 7 remote human Voxel Scouts!
 */
export function createRemotePlayerSystem(scene) {
  const rigs = new Map(); // peerId -> rig bundle

  function createRig(colorHex) {
    const { mats, geos } = getSharedRemoteAssets();
    const root = new THREE.Group();
    const body = new THREE.Group();
    root.add(body);

    const accentMat = new THREE.MeshStandardMaterial({
      color: colorHex || 0xf7c948,
      emissive: colorHex || 0xf7c948,
      emissiveIntensity: 0.55,
      roughness: 0.4,
    });
    const hairMat = new THREE.MeshStandardMaterial({ color: 0x1a1e28, roughness: 0.72 });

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
    cape.position.set(0, -0.35, 0.03);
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

    // 3 toggleable voxel weapons
    const wDual = new THREE.Group();
    const bL = new THREE.Mesh(geos.blade, mats.bladeMat);
    bL.position.set(-0.30, 1.08, -0.56);
    const bR = new THREE.Mesh(geos.blade, mats.bladeMat);
    bR.position.set(0.30, 1.08, -0.56);
    wDual.add(bL, bR);

    const wSpear = new THREE.Group();
    const sL = new THREE.Mesh(geos.spear, accentMat);
    sL.position.set(-0.29, 1.12, -0.58);
    const sR = new THREE.Mesh(geos.spear, accentMat);
    sR.position.set(0.29, 1.12, -0.58);
    wSpear.add(sL, sR);
    wSpear.visible = false;

    const wGreat = new THREE.Mesh(geos.great, mats.bladeMat);
    wGreat.position.set(0.32, 1.06, -0.82);
    wGreat.visible = false;
    body.add(wDual, wSpear, wGreat);

    const legL = new THREE.Mesh(geos.leg, mats.pantsMat);
    legL.position.set(-0.11, 0.62, 0.04);
    legL.rotation.x = 0.4;
    const legR = new THREE.Mesh(geos.leg, mats.pantsMat);
    legR.position.set(0.11, 0.62, -0.06);
    legR.rotation.x = -0.2;
    const bootL = new THREE.Mesh(geos.boot, mats.bootMat);
    bootL.position.set(-0.11, 0.28, 0.14);
    const bootR = new THREE.Mesh(geos.boot, mats.bootMat);
    bootR.position.set(0.11, 0.26, -0.04);
    body.add(legL, legR, bootL, bootR);

    const marker = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.26, 0.26), accentMat);
    marker.position.set(0, 2.32, 0);
    root.add(marker);

    // Downed Revive Beacon
    const beaconGroup = new THREE.Group();
    const beam = new THREE.Mesh(geos.beaconBeam, mats.beaconBeamMat);
    beam.position.y = 13;
    const crossGroup = new THREE.Group();
    crossGroup.position.y = 3.4;
    crossGroup.add(
      new THREE.Mesh(geos.beaconCrossV, mats.beaconCrossMat),
      new THREE.Mesh(geos.beaconCrossH, mats.beaconCrossMat)
    );
    beaconGroup.add(beam, crossGroup);
    beaconGroup.visible = false;
    root.add(beaconGroup);

    const wireL = new THREE.Mesh(geos.wire, mats.wireMat);
    wireL.frustumCulled = false;
    wireL.visible = false;
    const wireR = new THREE.Mesh(geos.wire, mats.wireMat);
    wireR.frustumCulled = false;
    wireR.visible = false;

    if (scene) {
      scene.add(root, wireL, wireR);
    }

    return { root, body, capePivot, marker, beaconGroup, crossGroup, wDual, wSpear, wGreat, wireL, wireR, accentMat, hairMat };
  }

  function removePlayer(peerId) {
    const r = rigs.get(peerId);
    if (!r) return;
    if (scene) {
      scene.remove(r.root, r.wireL, r.wireR);
    }
    r.accentMat?.dispose?.();
    r.hairMat?.dispose?.();
    rigs.delete(peerId);
  }

  function updateWire(mesh, ox, oy, oz, destArr) {
    if (!destArr || destArr.length < 3) {
      mesh.visible = false;
      return;
    }
    _orig.set(ox, oy, oz);
    _dest.set(destArr[0], destArr[1], destArr[2]);
    _dir.subVectors(_dest, _orig);
    const len = _dir.length();
    if (len < 0.4 || len > 160) {
      mesh.visible = false;
      return;
    }
    mesh.visible = true;
    mesh.position.copy(_orig);
    _dir.divideScalar(len);
    _quat.setFromUnitVectors(_up, _dir);
    mesh.quaternion.copy(_quat);
    mesh.scale.set(1.25, len, 1.25);
  }

  function update(dt, state, netMgr, vfx) {
    const safeDt = Math.min(0.05, Math.max(0.0001, dt || 0.016));
    const time = state.elapsedTime || 0;
    const P = state.player;
    const remotes = state.remotePlayers;

    // Remove orphaned rigs
    for (const id of rigs.keys()) {
      if (!remotes.has(id)) removePlayer(id);
    }

    if (!state.net.active || remotes.size === 0) return;

    const blend = 1 - Math.exp(-16 * safeDt); // Silky 60FPS smoothing with zero stutter!

    remotes.forEach((rp, id) => {
      let rig = rigs.get(id);
      if (!rig) {
        rig = createRig(rp.color);
        rigs.set(id, rig);
      }

      // Velocity-assisted extrapolation between 35Hz packets!
      const packetAge = Math.min(0.09, Math.max(0, (performance.now() - rp.lastRecvMs) * 0.001));
      const predX = rp.tx + rp.vx * packetAge;
      const predY = rp.ty + rp.vy * packetAge;
      const predZ = rp.tz + rp.vz * packetAge;

      // Snap if teleported far (> 35m), otherwise interpolate smoothly
      if (Math.hypot(predX - rp.x, predY - rp.y, predZ - rp.z) > 35) {
        rp.x = predX;
        rp.y = predY;
        rp.z = predZ;
      } else {
        rp.x += (predX - rp.x) * blend;
        rp.y += (predY - rp.y) * blend;
        rp.z += (predZ - rp.z) * blend;
      }

      let yawDiff = rp.tyaw - rp.yaw;
      while (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
      while (yawDiff < -Math.PI) yawDiff += Math.PI * 2;
      rp.yaw += yawDiff * blend;

      rig.root.position.set(rp.x, rp.y, rp.z);
      rig.root.rotation.y = rp.yaw;

      if (rp.downed) {
        rig.body.rotation.set(Math.PI * 0.5, 0, 0.2);
        rig.marker.visible = false;
        rig.beaconGroup.visible = true;
        rig.crossGroup.rotation.y = time * 2.8;
        rig.wireL.visible = false;
        rig.wireR.visible = false;

        // Player-to-Player Proximity Revive!
        if (state.appState === 'playing' && !P.downed && !P.hazard?.type) {
          const d = Math.hypot(P.x - rp.x, P.y - rp.y, P.z - rp.z);
          if (d <= 8.2) {
            netMgr?.sendRevivePulse?.(id, safeDt * 52);
            state.reviveState.active = true;
            state.reviveState.ally = { name: rp.name };
            state.reviveState.progress = Math.min(100, (rp.reviveProgress || 0) + safeDt * 52);
          }
        }
      } else {
        const spd = Math.hypot(rp.vx, rp.vy, rp.vz);
        const dodgeRoll = rp.dodging ? -Math.sign(rp.dodging) * time * 18 : rp.roll || 0;
        rig.body.rotation.set(-0.22 - Math.min(0.4, spd * 0.009), rp.spinning ? time * 22 : 0, dodgeRoll);
        rig.capePivot.rotation.x = 0.25 + Math.min(0.9, spd * 0.022) + Math.sin(time * 12) * 0.14;
        rig.marker.visible = true;
        rig.marker.rotation.y = time * 2.4;
        rig.beaconGroup.visible = false;

        rig.wDual.visible = rp.weapon === 0;
        rig.wSpear.visible = rp.weapon === 1;
        rig.wGreat.visible = rp.weapon === 2;

        updateWire(rig.wireL, rp.x, rp.y + 0.9, rp.z, rp.wireL);
        updateWire(rig.wireR, rp.x, rp.y + 0.9, rp.z, rp.wireR);

        if (rp.boosting && vfx && Math.random() < 0.28) {
          vfx.spawnGasTrail(
            new THREE.Vector3(rp.x, rp.y + 0.9, rp.z),
            new THREE.Vector3(-rp.vx, -rp.vy, -rp.vz).normalize()
          );
        }
      }
    });
  }

  return {
    removePlayer,
    update,
  };
}
