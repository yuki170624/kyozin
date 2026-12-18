import * as THREE from 'three';
import { CITY_R } from '../core/config.js';

// Zero-allocation scratch vectors
const _pivot = new THREE.Vector3();
const _fwd = new THREE.Vector3();
const _right = new THREE.Vector3();
const _desiredPos = new THREE.Vector3();
const _rayDir = new THREE.Vector3();
const _lookTarget = new THREE.Vector3();
const _lockPartPos = new THREE.Vector3();
const _worldUp = new THREE.Vector3(0, 1, 0);

let smoothBoomDist = 6.8;

/**
 * Computes titan part world position for camera lock-on framing.
 */
function getLockedPartPos(t, partKey, out) {
  if (t.rig && partKey === 'nape' && t.rig.napeMesh) {
    t.rig.napeMesh.getWorldPosition(out);
    if (out.lengthSq() > 0.01) return out;
  }
  const sc = t.sc || 1.0;
  const kneelMul = t.state === 'kneel' ? 0.56 : 1.0;
  const yaw = t.yaw || 0;
  const fwdX = Math.sin(yaw);
  const fwdZ = Math.cos(yaw);
  const baseY = t.y || 0;

  if (partKey === 'legs') return out.set(t.x - fwdX * 0.45 * sc, baseY + 2.2 * sc, t.z - fwdZ * 0.45 * sc);
  if (partKey === 'arms') return out.set(t.x + fwdX * 0.85 * sc, baseY + 7.2 * sc * kneelMul, t.z + fwdZ * 0.85 * sc);
  if (partKey === 'armor') return out.set(t.x, baseY + 8.6 * sc * kneelMul, t.z);
  return out.set(t.x - fwdX * 0.85 * sc, baseY + 10.7 * sc * kneelMul, t.z - fwdZ * 0.85 * sc);
}

/**
 * Ray-vs-Expanded-AABB intersection for smooth camera wall collision prevention.
 */
function rayVsExpandedAABB(origin, dir, b, maxDist, pad) {
  const minX = b.minX - pad;
  const maxX = b.maxX + pad;
  const minY = (b.minY !== undefined ? b.minY : 0) - pad;
  const maxY = (b.maxY !== undefined ? b.maxY : (b.roofY !== undefined ? b.roofY : (b.height || 10))) + pad;
  const minZ = b.minZ - pad;
  const maxZ = b.maxZ + pad;

  let tmin = -Infinity;
  let tmax = Infinity;

  // X
  if (Math.abs(dir.x) < 1e-7) {
    if (origin.x < minX || origin.x > maxX) return -1;
  } else {
    const inv = 1 / dir.x;
    let t1 = (minX - origin.x) * inv;
    let t2 = (maxX - origin.x) * inv;
    if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
    if (t1 > tmin) tmin = t1;
    if (t2 < tmax) tmax = t2;
    if (tmin > tmax) return -1;
  }

  // Y
  if (Math.abs(dir.y) < 1e-7) {
    if (origin.y < minY || origin.y > maxY) return -1;
  } else {
    const inv = 1 / dir.y;
    let t1 = (minY - origin.y) * inv;
    let t2 = (maxY - origin.y) * inv;
    if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
    if (t1 > tmin) tmin = t1;
    if (t2 < tmax) tmax = t2;
    if (tmin > tmax) return -1;
  }

  // Z
  if (Math.abs(dir.z) < 1e-7) {
    if (origin.z < minZ || origin.z > maxZ) return -1;
  } else {
    const inv = 1 / dir.z;
    let t1 = (minZ - origin.z) * inv;
    let t2 = (maxZ - origin.z) * inv;
    if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
    if (t1 > tmin) tmin = t1;
    if (t2 < tmax) tmax = t2;
    if (tmin > tmax) return -1;
  }

  if (tmax < 0 || tmin > maxDist) return -1;
  const hitT = tmin >= 0 ? tmin : tmax;
  return hitT >= 0 && hitT <= maxDist ? hitT : -1;
}

/**
 * Updates the AAA third-person action camera (or cinematic title aerial camera).
 */
export function updateCamera(rawDt, state, camera) {
  if (!camera || !state) return;
  const dt = Math.min(0.05, Math.max(0.0001, rawDt));

  // =========================================================================
  // 1. TITLE SCREEN — Heroic Low-Angle Rooftop Framing (Scout + Armored Colossus + Sunset Wall)
  // =========================================================================
  if (state.appState === 'title') {
    state.titleOrbitAngle += dt * 0.24;
    const a = state.titleOrbitAngle;

    // Frame behind & slightly to the right-low of the perched Scout (7.5, 14.5, 26.0)
    // looking heroically upward across the golden-hour plaza toward the Armored Colossus (-2, 12, -32),
    // the Gothic Cathedral spire, 56m Wall Maria, and alpine sunset sky!
    const swayX = Math.sin(a) * 2.4;
    const swayY = Math.sin(a * 0.7) * 0.55;
    const camX = 11.4 + swayX;
    const camY = 16.0 + swayY;
    const camZ = 31.8 + Math.cos(a * 0.6) * 1.4;

    camera.position.set(camX, camY, camZ);
    camera.up.set(0, 1, 0);
    _lookTarget.set(
      1.2 + Math.sin(a * 0.5) * 1.4,
      27.5 + Math.cos(a * 0.4) * 0.8,
      -42.0
    );
    camera.lookAt(_lookTarget);

    if (Math.abs(camera.fov - 56) > 0.05) {
      camera.fov = THREE.MathUtils.lerp(camera.fov, 56, 1 - Math.exp(-4 * dt));
      camera.updateProjectionMatrix();
    }
    return;
  }

  // =========================================================================
  // 2. IN-GAME — Dynamic Third-Person ODM Action Camera
  // =========================================================================
  const P = state.player;
  const spd = Math.hypot(P.vx, P.vy, P.vz);
  const spdKmh = spd * 3.6;

  // 2a. Smooth Lock-On Tracking (frames both scout and towering titan dramatically)
  const lock = state.lockState;
  if (state.appState === 'playing' && lock && lock.active && lock.titan && lock.titan.alive) {
    getLockedPartPos(lock.titan, lock.partKey || 'nape', _lockPartPos);
    const dx = _lockPartPos.x - P.x;
    const dy = _lockPartPos.y - (P.y + 1.8);
    const dz = _lockPartPos.z - P.z;
    const hDist = Math.hypot(dx, dz);

    if (hDist > 2.2) {
      const targetYaw = Math.atan2(-dx, -dz);
      const yawDiff = Math.atan2(Math.sin(targetYaw - state.camYaw), Math.cos(targetYaw - state.camYaw));
      const lockStrength = 1 - Math.exp(-4.6 * dt);
      state.camYaw += yawDiff * lockStrength;

      // Slight vertical pitch bias so both scout silhouette and titan nape stay framed
      const rawPitch = -Math.atan2(dy, hDist);
      const targetPitch = THREE.MathUtils.clamp(rawPitch + 0.05, -0.72, 0.78);
      state.camPitch = THREE.MathUtils.lerp(state.camPitch, targetPitch, 1 - Math.exp(-3.8 * dt));
    }
  }

  // 2b. Speed-Responsive Dynamic FOV (72° at rest -> 104°+ during Overdrive!)
  const speedNorm = THREE.MathUtils.clamp((spdKmh - 18) / 165, 0, 1);
  let targetFov = 72 + speedNorm * 26;
  if (state.keys['Space'] && P.gas > 0.5 && !P.onGround) targetFov += 3.5;
  if (P.ultTimer > 0) targetFov += 6.0;
  if (P.spiralTimer > 0) targetFov += 5.0;
  if (P.dodgeTimer > 0) targetFov += 3.0;
  if (state.slowMoTimer > 0) targetFov -= 5.0;
  targetFov = THREE.MathUtils.clamp(targetFov, 64, 108);

  state.camFov = THREE.MathUtils.lerp(state.camFov, targetFov, 1 - Math.exp(-7.2 * dt));

  // 2c. Zoom Punch Decay (crits / cleaves / just evade)
  state.camZoomOffset *= Math.exp(-7.5 * dt);

  // 2d. Compute Forward & Right Basis from (camYaw, camPitch)
  const cosP = Math.cos(state.camPitch);
  const sinP = Math.sin(state.camPitch);
  const sinY = Math.sin(state.camYaw);
  const cosY = Math.cos(state.camYaw);

  _fwd.set(-sinY * cosP, -sinP, -cosY * cosP).normalize();
  _right.set(cosY, 0, -sinY).normalize();

  // 2e. Centrifugal Swing Roll (up to ±8° = ±0.14 rad)
  const latVel = P.vx * _right.x + P.vz * _right.z;
  const swinging = P.wireL.active || P.wireR.active;
  let targetRoll = 0;
  if (!P.onGround) {
    const rollGain = swinging ? 0.0046 : 0.0026;
    targetRoll = THREE.MathUtils.clamp(-latVel * rollGain, -0.14, 0.14);
  }
  if (P.wallRunning) {
    const wallDot = P.wallNormal.x * _right.x + P.wallNormal.z * _right.z;
    targetRoll = wallDot >= 0 ? -0.12 : 0.12;
  }
  if (P.dodgeTimer > 0 && P.dodgeRollDir) {
    targetRoll += -P.dodgeRollDir * 0.13;
  }
  // Cinematic slow-orbit sweep during Final Boss Kill Finish!
  if (state.finishCamTimer > 0) {
    state.camYaw += dt * 0.72;
  }
  state.camRoll = THREE.MathUtils.lerp(state.camRoll, targetRoll, 1 - Math.exp(-6.8 * dt));

  // 2f. Pivot & Desired Boom Position
  _pivot.set(P.x, P.y + 1.85, P.z);
  // Subtle over-the-shoulder offset for clear sightline to crosshair
  _pivot.addScaledVector(_right, 0.48);

  const idealBoom = 6.5 + speedNorm * 1.45 + state.camZoomOffset;
  _desiredPos
    .copy(_pivot)
    .addScaledVector(_fwd, -idealBoom);
  _desiredPos.y += 0.58;

  // Prevent dipping below street level
  if (_desiredPos.y < 0.85) _desiredPos.y = 0.85;

  // 2g. Camera Wall Collision Prevention (Buildings AABBs + Outer Mega-Wall)
  _rayDir.copy(_desiredPos).sub(_pivot);
  const rawBoomLen = _rayDir.length();
  let allowedDist = rawBoomLen;

  if (rawBoomLen > 0.1) {
    _rayDir.divideScalar(rawBoomLen);
    const buildings = state.buildings;
    for (let i = 0; i < buildings.length; i++) {
      const hitT = rayVsExpandedAABB(_pivot, _rayDir, buildings[i], allowedDist, 0.35);
      if (hitT > 0 && hitT < allowedDist) {
        allowedDist = Math.max(1.35, hitT - 0.25);
      }
    }

    // Clamp inside colossal outer wall cylinder
    const testX = _pivot.x + _rayDir.x * allowedDist;
    const testZ = _pivot.z + _rayDir.z * allowedDist;
    const rWall = Math.hypot(testX, testZ);
    const maxCamR = CITY_R - 1.6;
    if (rWall > maxCamR) {
      const over = rWall - maxCamR;
      allowedDist = Math.max(1.4, allowedDist - over);
    }
  }

  // Pull in immediately when obstructed, ease out smoothly when clearing corners
  if (allowedDist < smoothBoomDist) {
    smoothBoomDist = THREE.MathUtils.lerp(smoothBoomDist, allowedDist, 1 - Math.exp(-28 * dt));
  } else {
    smoothBoomDist = THREE.MathUtils.lerp(smoothBoomDist, allowedDist, 1 - Math.exp(-9 * dt));
  }

  camera.position.copy(_pivot).addScaledVector(_rayDir, smoothBoomDist);
  if (camera.position.y < 0.7) camera.position.y = 0.7;

  // 2h. Micro-Screen Shake Decay
  let shakeRoll = 0;
  if (state.screenShake > 0.001) {
    const t = state.elapsedTime * 58;
    const mag = state.screenShake * state.screenShake * 0.72;
    camera.position.x += Math.sin(t * 1.13) * mag;
    camera.position.y += Math.cos(t * 1.47) * mag * 0.85;
    camera.position.z += Math.sin(t * 0.89 + 1.4) * mag * 0.65;
    shakeRoll = Math.sin(t * 1.7) * state.screenShake * 0.025;
    state.screenShake = Math.max(0, state.screenShake - dt * 2.9);
  } else {
    state.screenShake = 0;
  }

  // 2i. Apply LookAt & Centrifugal Swing Roll cleanly
  _lookTarget.copy(_pivot).addScaledVector(_fwd, 26);
  camera.up.copy(_worldUp);
  camera.lookAt(_lookTarget);

  const totalRoll = state.camRoll + shakeRoll;
  if (Math.abs(totalRoll) > 0.0001) {
    camera.rotateZ(totalRoll);
  }

  if (Math.abs(camera.fov - state.camFov) > 0.02) {
    camera.fov = state.camFov;
    camera.updateProjectionMatrix();
  }
}
