import * as THREE from 'three';
import { PHYSICS, CITY_R, WALL_H } from '../core/config.js';

// Reusable scratch vectors (zero per-frame GC spikes)
const _rayOrigin = new THREE.Vector3();
const _rayDir = new THREE.Vector3();
const _camFwd = new THREE.Vector3();
const _camRight = new THREE.Vector3();
const _fwdXZ = new THREE.Vector3();
const _rightXZ = new THREE.Vector3();
const _hipPos = new THREE.Vector3();
const _partPos = new THREE.Vector3();
const _toPart = new THREE.Vector3();
const _hitPt = new THREE.Vector3();
const _hitNormal = new THREE.Vector3();
const _anchorPos = new THREE.Vector3();
const _toAnchor = new THREE.Vector3();
const _anchorDir = new THREE.Vector3();
const _orbitRight = new THREE.Vector3();
const _moveWish = new THREE.Vector3();
const _gasBack = new THREE.Vector3();
const _spreadOrigin = new THREE.Vector3();
const _spreadDir = new THREE.Vector3();
const _tmpPtA = new THREE.Vector3();
const _tmpPtB = new THREE.Vector3();
const _partTmpA = new THREE.Vector3();
const _partTmpB = new THREE.Vector3();
const _worldUp = new THREE.Vector3(0, 1, 0);

const PLAYER_RADIUS = 0.56;
const PLAYER_HEIGHT = 1.85;
const CONE_COS = Math.cos(THREE.MathUtils.degToRad(7.5));

let gasTrailAccum = 0;

/**
 * Computes titan part world coordinates cleanly without circular imports.
 */
function getTitanPartPosInto(t, partKey, out) {
  if (t.rig) {
    if (partKey === 'nape' && t.rig.napeMesh) {
      t.rig.napeMesh.getWorldPosition(out);
      if (out.lengthSq() > 0.01) return out;
    } else if (partKey === 'legs' && t.rig.tendL && t.rig.tendR) {
      t.rig.tendL.getWorldPosition(_partTmpA);
      t.rig.tendR.getWorldPosition(_partTmpB);
      out.copy(_partTmpA).add(_partTmpB).multiplyScalar(0.5);
      if (out.lengthSq() > 0.01) return out;
    } else if (partKey === 'arms' && t.rig.armLMesh && t.rig.armRMesh) {
      t.rig.armLMesh.getWorldPosition(_partTmpA);
      t.rig.armRMesh.getWorldPosition(_partTmpB);
      out.copy(_partTmpA).add(_partTmpB).multiplyScalar(0.5);
      if (out.lengthSq() > 0.01) return out;
    }
  }

  const sc = t.sc || 1.0;
  const kneelMul = t.state === 'kneel' ? 0.56 : 1.0;
  const yaw = t.yaw || 0;
  const fwdX = Math.sin(yaw);
  const fwdZ = Math.cos(yaw);
  const baseY = t.y || 0;

  switch (partKey) {
    case 'legs':
      return out.set(t.x - fwdX * 0.45 * sc, baseY + 2.2 * sc, t.z - fwdZ * 0.45 * sc);
    case 'arms':
      return out.set(t.x + fwdX * 0.85 * sc, baseY + 7.2 * sc * kneelMul, t.z + fwdZ * 0.85 * sc);
    case 'armor':
      return out.set(t.x, baseY + 8.6 * sc * kneelMul, t.z);
    case 'torso':
      return out.set(t.x, baseY + 7.4 * sc * kneelMul, t.z);
    case 'nape':
    default:
      return out.set(t.x - fwdX * 0.85 * sc, baseY + 10.7 * sc * kneelMul, t.z - fwdZ * 0.85 * sc);
  }
}

/**
 * Exact slab Ray-vs-AABB intersection. Returns hit distance t >= 0 or -1 on miss.
 */
function rayIntersectAABB(origin, dir, b, maxT, outNormal) {
  const minY = b.minY !== undefined ? b.minY : 0;
  const maxY = b.maxY !== undefined ? b.maxY : (b.roofY !== undefined ? b.roofY : (b.height || 10));

  let tmin = -Infinity;
  let tmax = Infinity;
  let nx = 0, ny = 0, nz = 0;

  // X slab
  if (Math.abs(dir.x) < 1e-7) {
    if (origin.x < b.minX || origin.x > b.maxX) return -1;
  } else {
    const inv = 1 / dir.x;
    let t1 = (b.minX - origin.x) * inv;
    let t2 = (b.maxX - origin.x) * inv;
    let n = -1;
    if (t1 > t2) {
      const tmp = t1; t1 = t2; t2 = tmp;
      n = 1;
    }
    if (t1 > tmin) { tmin = t1; nx = n; ny = 0; nz = 0; }
    if (t2 < tmax) tmax = t2;
    if (tmin > tmax) return -1;
  }

  // Y slab
  if (Math.abs(dir.y) < 1e-7) {
    if (origin.y < minY || origin.y > maxY) return -1;
  } else {
    const inv = 1 / dir.y;
    let t1 = (minY - origin.y) * inv;
    let t2 = (maxY - origin.y) * inv;
    let n = -1;
    if (t1 > t2) {
      const tmp = t1; t1 = t2; t2 = tmp;
      n = 1;
    }
    if (t1 > tmin) { tmin = t1; nx = 0; ny = n; nz = 0; }
    if (t2 < tmax) tmax = t2;
    if (tmin > tmax) return -1;
  }

  // Z slab
  if (Math.abs(dir.z) < 1e-7) {
    if (origin.z < b.minZ || origin.z > b.maxZ) return -1;
  } else {
    const inv = 1 / dir.z;
    let t1 = (b.minZ - origin.z) * inv;
    let t2 = (b.maxZ - origin.z) * inv;
    let n = -1;
    if (t1 > t2) {
      const tmp = t1; t1 = t2; t2 = tmp;
      n = 1;
    }
    if (t1 > tmin) { tmin = t1; nx = 0; ny = 0; nz = n; }
    if (t2 < tmax) tmax = t2;
    if (tmin > tmax) return -1;
  }

  if (tmax < 0 || tmin > maxT) return -1;
  const hitT = tmin >= 0 ? tmin : tmax;
  if (hitT < 0 || hitT > maxT) return -1;
  if (outNormal) outNormal.set(nx, ny, nz);
  return hitT;
}

/**
 * Ray-vs-Sphere intersection. Returns closest hit distance t >= 0 or -1.
 */
function rayIntersectSphere(origin, dir, cx, cy, cz, r, maxT) {
  const ox = origin.x - cx;
  const oy = origin.y - cy;
  const oz = origin.z - cz;
  const b = ox * dir.x + oy * dir.y + oz * dir.z;
  const c = ox * ox + oy * oy + oz * oz - r * r;
  const disc = b * b - c;
  if (disc < 0) return -1;
  const sq = Math.sqrt(disc);
  let t = -b - sq;
  if (t < 0) t = -b + sq;
  if (t < 0 || t > maxT) return -1;
  return t;
}

/**
 * Ray-vs-Outer-Wall interior cylinder intersection at radius CITY_R (0 <= y <= WALL_H).
 */
function rayIntersectOuterWall(origin, dir, maxT) {
  const a = dir.x * dir.x + dir.z * dir.z;
  if (a < 1e-6) return -1;
  const b = 2 * (origin.x * dir.x + origin.z * dir.z);
  const c = origin.x * origin.x + origin.z * origin.z - CITY_R * CITY_R;
  const disc = b * b - 4 * a * c;
  if (disc < 0) return -1;
  const sq = Math.sqrt(disc);
  const t1 = (-b - sq) / (2 * a);
  const t2 = (-b + sq) / (2 * a);
  const t = t1 > 2.0 ? t1 : (t2 > 2.0 ? t2 : -1);
  if (t < 0 || t > maxT) return -1;
  const hitY = origin.y + dir.y * t;
  if (hitY < 1.5 || hitY > WALL_H + 2.0) return -1;
  return t;
}

/**
 * Casts a ray against all city buildings + outer wall.
 */
function raycastWorldSurfaces(origin, dir, buildings, maxT, outPt, outNormal) {
  let bestT = maxT;
  let hit = false;

  for (let i = 0; i < buildings.length; i++) {
    const b = buildings[i];
    const t = rayIntersectAABB(origin, dir, b, bestT, _hitNormal);
    if (t > 1.8 && t < bestT) {
      bestT = t;
      hit = true;
      if (outNormal) outNormal.copy(_hitNormal);
    }
  }

  const wallT = rayIntersectOuterWall(origin, dir, bestT);
  if (wallT > 1.8 && wallT < bestT) {
    bestT = wallT;
    hit = true;
    if (outNormal) {
      const hx = origin.x + dir.x * wallT;
      const hz = origin.z + dir.z * wallT;
      const len = Math.hypot(hx, hz) || 1;
      outNormal.set(-hx / len, 0, -hz / len);
    }
  }

  if (hit && outPt) {
    outPt.copy(origin).addScaledVector(dir, bestT);
  }
  return hit ? bestT : -1;
}

/**
 * Finds the best ODM grapple target along the crosshair with Lock-On snap
 * and subtle 7.5° smart-cone assist for silky high-speed aerial grappling.
 */
export function findHookTarget(state, camera) {
  if (!camera || !state) return null;
  const P = state.player;
  const maxRange = PHYSICS.WIRE_MAX_RANGE;

  _hipPos.set(P.x, P.y + 1.15, P.z);
  _rayOrigin.copy(camera.position);
  camera.getWorldDirection(_rayDir);

  // 1. Active Lock-On priority snap (within range and roughly in front of camera)
  const lock = state.lockState;
  if (lock && lock.active && lock.titan && lock.titan.alive) {
    const partKey = lock.partKey || 'nape';
    getTitanPartPosInto(lock.titan, partKey, _partPos);
    const distFromPlayer = _partPos.distanceTo(_hipPos);
    if (distFromPlayer <= maxRange * 1.06 && distFromPlayer >= 2.2) {
      _toPart.copy(_partPos).sub(_rayOrigin).normalize();
      if (_toPart.dot(_rayDir) > 0.55) {
        return {
          point: _partPos.clone(),
          titan: lock.titan,
          partKey,
          dist: distFromPlayer,
        };
      }
    }
  }

  // Camera sits ~6-8m behind the scout, so allow ray length = maxRange + camDist
  const camToPlayer = _rayOrigin.distanceTo(_hipPos);
  const rayMaxT = maxRange + camToPlayer;
  const minRayT = Math.max(1.5, camToPlayer * 0.55);

  let bestT = rayMaxT;
  let bestTitan = null;
  let bestPartKey = null;
  let foundDirect = false;

  // 2. Direct Raycast against all alive Titans (parts + torso spheres)
  const titans = state.titans;
  const partChecks = ['nape', 'arms', 'legs', 'torso'];
  for (let i = 0; i < titans.length; i++) {
    const t = titans[i];
    if (!t.alive) continue;
    const sc = t.sc || 1.0;

    // Quick bounding sphere pre-check
    const centerY = (t.y || 0) + 7.2 * sc;
    if (rayIntersectSphere(_rayOrigin, _rayDir, t.x, centerY, t.z, 8.2 * sc, bestT) < 0) {
      continue;
    }

    for (let p = 0; p < partChecks.length; p++) {
      const pk = partChecks[p];
      getTitanPartPosInto(t, pk, _partPos);
      const r = pk === 'nape' ? 2.5 * sc : pk === 'torso' ? 3.2 * sc : 2.3 * sc;
      const hitT = rayIntersectSphere(_rayOrigin, _rayDir, _partPos.x, _partPos.y, _partPos.z, r, bestT);
      if (hitT >= minRayT && hitT < bestT) {
        _tmpPtA.copy(_rayOrigin).addScaledVector(_rayDir, hitT);
        const pDist = _tmpPtA.distanceTo(_hipPos);
        if (pDist <= maxRange) {
          bestT = hitT;
          bestTitan = t;
          bestPartKey = pk === 'torso' ? 'nape' : pk;
          _hitPt.copy(_tmpPtA);
          foundDirect = true;
        }
      }
    }
  }

  // 3. Direct Raycast against Buildings AABBs & Outer Wall
  const buildings = state.buildings;
  for (let i = 0; i < buildings.length; i++) {
    const b = buildings[i];
    const hitT = rayIntersectAABB(_rayOrigin, _rayDir, b, bestT, null);
    if (hitT >= minRayT && hitT < bestT) {
      _tmpPtA.copy(_rayOrigin).addScaledVector(_rayDir, hitT);
      const pDist = _tmpPtA.distanceTo(_hipPos);
      if (pDist <= maxRange) {
        bestT = hitT;
        bestTitan = null;
        bestPartKey = null;
        _hitPt.copy(_tmpPtA);
        foundDirect = true;
      }
    }
  }

  const wallT = rayIntersectOuterWall(_rayOrigin, _rayDir, bestT);
  if (wallT >= minRayT && wallT < bestT) {
    _tmpPtA.copy(_rayOrigin).addScaledVector(_rayDir, wallT);
    const pDist = _tmpPtA.distanceTo(_hipPos);
    if (pDist <= maxRange) {
      bestT = wallT;
      bestTitan = null;
      bestPartKey = null;
      _hitPt.copy(_tmpPtA);
      foundDirect = true;
    }
  }

  if (foundDirect) {
    const pDist = _hitPt.distanceTo(_hipPos);
    return {
      point: _hitPt.clone(),
      titan: bestTitan,
      partKey: bestPartKey,
      dist: pDist,
    };
  }

  // 4. Subtle Smart-Cone Assist (~7.5 degrees around crosshair)
  // Makes mid-air rooftop/chimney/titan grappling feel effortless at 180 km/h!
  let bestScore = -Infinity;
  let assistTitan = null;
  let assistPartKey = null;
  let foundAssist = false;

  // 4a. Check Titan parts inside smart cone
  for (let i = 0; i < titans.length; i++) {
    const t = titans[i];
    if (!t.alive) continue;
    const keys = ['nape', 'arms', 'legs'];
    for (let k = 0; k < keys.length; k++) {
      const pk = keys[k];
      getTitanPartPosInto(t, pk, _partPos);
      const pDist = _partPos.distanceTo(_hipPos);
      if (pDist < 3.0 || pDist > maxRange) continue;

      _toPart.copy(_partPos).sub(_rayOrigin);
      const camDist = _toPart.length();
      if (camDist < minRayT) continue;
      _toPart.divideScalar(camDist);

      const dot = _toPart.dot(_rayDir);
      if (dot >= CONE_COS) {
        const score = dot * 100 - pDist * 0.04 + (pk === 'nape' ? 0.65 : 0.35);
        if (score > bestScore) {
          bestScore = score;
          _hitPt.copy(_partPos);
          assistTitan = t;
          assistPartKey = pk;
          foundAssist = true;
        }
      }
    }
  }

  // 4b. Check Building roofline closest-point-to-ray inside smart cone
  for (let i = 0; i < buildings.length; i++) {
    const b = buildings[i];
    const minY = b.minY !== undefined ? b.minY : 0;
    const maxY = b.maxY !== undefined ? b.maxY : (b.roofY !== undefined ? b.roofY : (b.height || 10));
    const cx = (b.minX + b.maxX) * 0.5;
    const cz = (b.minZ + b.maxZ) * 0.5;

    // Quick range reject
    const approxDist = Math.hypot(cx - _hipPos.x, cz - _hipPos.z);
    if (approxDist > maxRange + 30) continue;

    // Project building center onto ray to find closest point on the AABB
    const projT = Math.max(
      minRayT,
      Math.min(
        rayMaxT,
        (cx - _rayOrigin.x) * _rayDir.x +
          (maxY - _rayOrigin.y) * _rayDir.y +
          (cz - _rayOrigin.z) * _rayDir.z
      )
    );
    const rx = _rayOrigin.x + _rayDir.x * projT;
    const ry = _rayOrigin.y + _rayDir.y * projT;
    const rz = _rayOrigin.z + _rayDir.z * projT;

    // Clamp projected ray point onto building AABB surface (favoring upper roof rim for swing height!)
    const px = THREE.MathUtils.clamp(rx, b.minX, b.maxX);
    const py = THREE.MathUtils.clamp(ry, Math.max(minY + 2.0, maxY - 4.0), maxY);
    const pz = THREE.MathUtils.clamp(rz, b.minZ, b.maxZ);

    const pDist = Math.hypot(px - _hipPos.x, py - _hipPos.y, pz - _hipPos.z);
    if (pDist < 3.5 || pDist > maxRange) continue;

    _toPart.set(px - _rayOrigin.x, py - _rayOrigin.y, pz - _rayOrigin.z);
    const camDist = _toPart.length();
    if (camDist < minRayT) continue;
    _toPart.divideScalar(camDist);

    const dot = _toPart.dot(_rayDir);
    if (dot >= CONE_COS) {
      const score = dot * 100 - pDist * 0.045;
      if (score > bestScore) {
        bestScore = score;
        _hitPt.set(px, py, pz);
        assistTitan = null;
        assistPartKey = null;
        foundAssist = true;
      }
    }
  }

  if (foundAssist) {
    return {
      point: _hitPt.clone(),
      titan: assistTitan,
      partKey: assistPartKey,
      dist: _hitPt.distanceTo(_hipPos),
    };
  }

  return null;
}

/**
 * Helper to bind a single wire state cleanly.
 */
function bindWire(wire, pt, titan, partKey, hipPos, elapsedTime) {
  wire.active = true;
  wire.x = pt.x;
  wire.y = pt.y;
  wire.z = pt.z;
  wire.titan = titan || null;
  wire.partKey = partKey || null;
  wire.fireTime = elapsedTime;
  wire.restLen = Math.max(3.5, hipPos.distanceTo(pt));

  if (titan) {
    getTitanPartPosInto(titan, partKey || 'nape', _partPos);
    wire.offset.copy(pt).sub(_partPos);
  } else {
    wire.offset.set(0, 0, 0);
  }
}

/**
 * Fires left ('L'), right ('R'), or dual ('BOTH') ODM grapple wires.
 */
export function fireWire(side, state, camera, audio, vfx) {
  if (state.player?.hazard?.type === 'grabbed' || state.player?.hazard?.type === 'wire_grabbed') {
    return false;
  }
  const hit = findHookTarget(state, camera);
  if (!hit) return false;

  const P = state.player;
  _hipPos.set(P.x, P.y + 1.15, P.z);
  camera.getWorldDirection(_camFwd);
  _camRight.crossVectors(_camFwd, _worldUp);
  if (_camRight.lengthSq() < 1e-5) _camRight.set(1, 0, 0);
  else _camRight.normalize();

  if (side === 'BOTH') {
    _tmpPtA.copy(hit.point);
    _tmpPtB.copy(hit.point);

    if (hit.titan) {
      // Heroic slight flank spread on titan body/neck
      const spread = 0.85 * (hit.titan.sc || 1.0);
      _tmpPtA.addScaledVector(_camRight, -spread);
      _tmpPtB.addScaledVector(_camRight, spread);
    } else {
      // Try heroic V-shape spread on wide buildings/walls; verify real surface hit
      const spread = THREE.MathUtils.clamp(hit.dist * 0.085, 1.5, 4.4);
      const maxT = hit.dist + 16;

      // Left probe
      _spreadOrigin.copy(camera.position);
      _spreadDir.copy(hit.point).addScaledVector(_camRight, -spread).sub(_spreadOrigin).normalize();
      const tL = raycastWorldSurfaces(_spreadOrigin, _spreadDir, state.buildings, maxT, _hitPt, null);
      if (tL > 0 && _hitPt.distanceTo(hit.point) < spread * 2.2 && _hitPt.distanceTo(_hipPos) <= PHYSICS.WIRE_MAX_RANGE) {
        _tmpPtA.copy(_hitPt);
      }

      // Right probe
      _spreadDir.copy(hit.point).addScaledVector(_camRight, spread).sub(_spreadOrigin).normalize();
      const tR = raycastWorldSurfaces(_spreadOrigin, _spreadDir, state.buildings, maxT, _hitPt, null);
      if (tR > 0 && _hitPt.distanceTo(hit.point) < spread * 2.2 && _hitPt.distanceTo(_hipPos) <= PHYSICS.WIRE_MAX_RANGE) {
        _tmpPtB.copy(_hitPt);
      }
    }

    bindWire(P.wireL, _tmpPtA, hit.titan, hit.partKey, _hipPos, state.elapsedTime);
    bindWire(P.wireR, _tmpPtB, hit.titan, hit.partKey, _hipPos, state.elapsedTime);

    audio?.wireFire?.();
    audio?.wireAnchor?.();
    vfx?.spawnAnchorSpark?.(_tmpPtA.clone());
    if (_tmpPtA.distanceToSquared(_tmpPtB) > 0.25) {
      vfx?.spawnAnchorSpark?.(_tmpPtB.clone());
    }
  } else {
    const wire = side === 'L' ? P.wireL : P.wireR;
    bindWire(wire, hit.point, hit.titan, hit.partKey, _hipPos, state.elapsedTime);
    audio?.wireFire?.();
    audio?.wireAnchor?.();
    vfx?.spawnAnchorSpark?.(hit.point.clone());
  }

  // Crisp initial winch snap impulse + hip launch gas puff for instant tactile feedback!
  _toAnchor.copy(hit.point).sub(_hipPos);
  const d = _toAnchor.length();
  if (d > 1.0) {
    _toAnchor.divideScalar(d);
    const impulse = side === 'BOTH' ? 5.5 : 3.6;
    P.vx += _toAnchor.x * impulse;
    P.vy += _toAnchor.y * impulse + (P.onGround ? 3.2 : 0.8);
    P.vz += _toAnchor.z * impulse;
    if (P.onGround && _toAnchor.y > -0.1) P.onGround = false;
    // Small pressurized winch exhaust puff at the scout's hips on wire launch
    _gasBack.set(-_toAnchor.x, -_toAnchor.y, -_toAnchor.z);
    vfx?.spawnGasTrail?.(new THREE.Vector3(P.x, P.y + 1.0, P.z), _gasBack.clone());
  }

  return true;
}

/**
 * Releases left ('L'), right ('R'), or both ('BOTH') grapple wires.
 */
export function releaseWire(side, state) {
  const P = state.player;
  if (side === 'L' || side === 'BOTH') {
    P.wireL.active = false;
    P.wireL.titan = null;
    P.wireL.partKey = null;
  }
  if (side === 'R' || side === 'BOTH') {
    P.wireR.active = false;
    P.wireR.titan = null;
    P.wireR.partKey = null;
  }
}

/**
 * Resolves player capsule against a single building AABB and detects wall-running.
 */
function resolvePlayerBuildingAABB(P, b, prevY, inFwd, wallState) {
  const minY = b.minY !== undefined ? b.minY : 0;
  const maxY = b.maxY !== undefined ? b.maxY : (b.roofY !== undefined ? b.roofY : (b.height || 10));

  // Vertical overlap check
  if (P.y >= maxY || P.y + PLAYER_HEIGHT <= minY) return;

  // Horizontal overlap check (expanded by PLAYER_RADIUS)
  const exMinX = b.minX - PLAYER_RADIUS;
  const exMaxX = b.maxX + PLAYER_RADIUS;
  const exMinZ = b.minZ - PLAYER_RADIUS;
  const exMaxZ = b.maxZ + PLAYER_RADIUS;

  if (P.x <= exMinX || P.x >= exMaxX || P.z <= exMinZ || P.z >= exMaxZ) return;

  // Check rooftop landing cleanly first
  const penRoof = maxY - P.y;
  if (prevY >= maxY - 0.95 && P.vy <= 3.0 && penRoof <= 1.25) {
    P.y = maxY;
    if (P.vy < 0) P.vy = 0;
    P.onGround = true;
    return;
  }

  // Check underside bump (e.g. under arch/overhang)
  const penBottom = P.y + PLAYER_HEIGHT - minY;
  if (minY > 0.5 && penBottom < 0.7 && P.vy > 0) {
    P.y = minY - PLAYER_HEIGHT;
    P.vy = Math.min(0, P.vy);
    return;
  }

  // Horizontal push-out along minimum penetration axis (anti-stuck)
  const penLeft = P.x - exMinX;
  const penRight = exMaxX - P.x;
  const penBack = P.z - exMinZ;
  const penFront = exMaxZ - P.z;

  const minPen = Math.min(penLeft, penRight, penBack, penFront);
  let nx = 0;
  let nz = 0;

  if (minPen === penLeft) {
    P.x = exMinX;
    nx = -1;
  } else if (minPen === penRight) {
    P.x = exMaxX;
    nx = 1;
  } else if (minPen === penBack) {
    P.z = exMinZ;
    nz = -1;
  } else {
    P.z = exMaxZ;
    nz = 1;
  }

  // Remove inward velocity so player slides silkily along walls
  const vn = P.vx * nx + P.vz * nz;
  if (vn < 0) {
    P.vx -= vn * nx;
    P.vz -= vn * nz;
  }

  // Wall-running detection: fast horizontal slide along vertical wall while holding W
  if (!P.onGround && inFwd > 0 && P.y > 1.2 && P.y < maxY - 0.5) {
    const tanVx = P.vx - (P.vx * nx + P.vz * nz) * nx;
    const tanVz = P.vz - (P.vx * nx + P.vz * nz) * nz;
    const tanSpeed = Math.hypot(tanVx, tanVz);
    if (tanSpeed >= PHYSICS.WALL_RUN_MIN_SPEED) {
      wallState.running = true;
      wallState.nx = nx;
      wallState.nz = nz;
    }
  }
}

/**
 * Updates ODM pendulum swing physics, winch reel-in, A/D lateral orbiting,
 * gas boost, wall running, solid AABB building collisions, and resupply outposts.
 */
export function updatePlayerPhysics(dt, rawDt, state, camera, audio, vfx) {
  const P = state.player;
  const keys = state.keys;
  // Use rawDt (pDt from main.js) for responsive player feel even during slow-mo
  const stepDt = Math.min(0.05, Math.max(0.0001, rawDt || dt));

  // Cooldown timers
  P.invuln = Math.max(0, P.invuln - stepDt);
  P.slashCd = Math.max(0, P.slashCd - stepDt);
  P.slashAnim = Math.max(0, P.slashAnim - stepDt);
  P.dodgeCd = Math.max(0, P.dodgeCd - stepDt);
  P.dodgeTimer = Math.max(0, (P.dodgeTimer || 0) - stepDt);
  P.spiralCd = Math.max(0, P.spiralCd - stepDt);
  P.flashCd = Math.max(0, P.flashCd - stepDt);
  const overdrive = P.ultTimer > 0;

  // Track how long player stays wired directly onto a Titan (enables Titan wire-snatch counter!)
  const hookedTitan = (P.wireL.active && P.wireL.titan) || (P.wireR.active && P.wireR.titan);
  if (hookedTitan && hookedTitan.alive && !P.hazard?.type) {
    P.wireOnTitanTime = (P.wireOnTitanTime || 0) + stepDt;
  } else {
    P.wireOnTitanTime = 0;
  }

  // Suspend normal flight while player is DOWNED (waiting for online teammate revive) or GRABBED
  if (P.downed) {
    P.wireL.active = false;
    P.wireR.active = false;
    P.vx = 0;
    P.vz = 0;
    if (P.y > 0) {
      P.vy -= 28 * stepDt;
      P.y = Math.max(0, P.y + P.vy * stepDt);
    } else {
      P.vy = 0;
      P.onGround = true;
    }
    return;
  }
  if (P.hazard && P.hazard.type === 'grabbed') {
    P.wireL.active = false;
    P.wireR.active = false;
    P.vx = 0;
    P.vy = 0;
    P.vz = 0;
    P.onGround = false;
    return;
  }
  if (P.hazard && P.hazard.type === 'wire_grabbed' && P.hazard.titan && P.hazard.titan.alive) {
    const gt = P.hazard.titan;
    const sc = gt.sc || 1.0;
    const fx = Math.sin(gt.yaw);
    const fz = Math.cos(gt.yaw);
    const fistX = gt.x + fx * 2.2 * sc + Math.cos(gt.yaw) * 1.4 * sc;
    const fistY = (gt.y || 0) + 11.2 * sc;
    const fistZ = gt.z + fz * 2.2 * sc - Math.sin(gt.yaw) * 1.4 * sc;
    // Keep visual wire clamped tightly to the Titan's grabbing fist
    P.wireR.active = true;
    P.wireR.x = fistX;
    P.wireR.y = fistY;
    P.wireR.z = fistZ;
    P.wireR.titan = gt;
    // Violently yank player toward fist before ground slam!
    const dx = fistX - P.x;
    const dy = fistY - P.y;
    const dz = fistZ - P.z;
    const d = Math.hypot(dx, dy, dz) || 1;
    const yankSpd = Math.min(34, d * 2.8);
    P.vx = (dx / d) * yankSpd;
    P.vy = (dy / d) * yankSpd;
    P.vz = (dz / d) * yankSpd;
    P.x += P.vx * stepDt;
    P.y = Math.max(1.2, P.y + P.vy * stepDt);
    P.z += P.vz * stepDt;
    P.onGround = false;
    return;
  }

  // Sync moving titan anchors (and auto-release if titan died)
  const wires = [P.wireL, P.wireR];
  for (let i = 0; i < 2; i++) {
    const w = wires[i];
    if (w.active && w.titan) {
      if (!w.titan.alive) {
        w.active = false;
        w.titan = null;
        w.partKey = null;
      } else {
        getTitanPartPosInto(w.titan, w.partKey || 'nape', _partPos);
        w.x = _partPos.x + w.offset.x;
        w.y = _partPos.y + w.offset.y;
        w.z = _partPos.z + w.offset.z;
      }
    }
  }

  // Camera directional vectors
  camera.getWorldDirection(_camFwd);
  _fwdXZ.set(_camFwd.x, 0, _camFwd.z);
  if (_fwdXZ.lengthSq() < 1e-5) {
    _fwdXZ.set(-Math.sin(state.camYaw), 0, -Math.cos(state.camYaw));
  } else {
    _fwdXZ.normalize();
  }
  _rightXZ.crossVectors(_fwdXZ, _worldUp).normalize();
  _camRight.crossVectors(_camFwd, _worldUp);
  if (_camRight.lengthSq() < 1e-5) _camRight.copy(_rightXZ);
  else _camRight.normalize();

  // Player directional input
  const inFwd = (keys['KeyW'] || keys['ArrowUp'] ? 1 : 0) - (keys['KeyS'] || keys['ArrowDown'] ? 1 : 0);
  const inRight = (keys['KeyD'] || keys['ArrowRight'] ? 1 : 0) - (keys['KeyA'] || keys['ArrowLeft'] ? 1 : 0);
  const spaceHeld = !!keys['Space'];
  const hasL = P.wireL.active;
  const hasR = P.wireR.active;
  const nWires = (hasL ? 1 : 0) + (hasR ? 1 : 0);

  // 1. Spiral Slash high-speed corkscrew flight override
  if (P.spiralTimer > 0) {
    P.spiralTimer = Math.max(0, P.spiralTimer - stepDt);
    P.vx = P.spiralDir.x * 52;
    P.vy = P.spiralDir.y * 52;
    P.vz = P.spiralDir.z * 52;
    P.onGround = false;
  } else {
    // 2. ODM Wire Pendulum + Winch Reel + Lateral Orbit Physics
    if (nWires > 0) {
      _hipPos.set(P.x, P.y + 1.15, P.z);
      if (nWires === 2) {
        _anchorPos.set(
          (P.wireL.x + P.wireR.x) * 0.5,
          (P.wireL.y + P.wireR.y) * 0.5,
          (P.wireL.z + P.wireR.z) * 0.5
        );
      } else if (hasL) {
        _anchorPos.set(P.wireL.x, P.wireL.y, P.wireL.z);
      } else {
        _anchorPos.set(P.wireR.x, P.wireR.y, P.wireR.z);
      }

      _toAnchor.copy(_anchorPos).sub(_hipPos);
      const dist = _toAnchor.length();

      if (dist > 0.6) {
        _anchorDir.copy(_toAnchor).divideScalar(dist);
        const gasActive = spaceHeld && P.gas > 0.2;

        // Reel-in restLen smoothly (faster with Gas Boost, W, or V-key Overdrive!)
        const reelSpeed =
          (nWires === 2 ? 26 : 19) *
          (gasActive ? 1.5 : inFwd > 0 ? 1.15 : 0.45) *
          (overdrive ? 1.28 : 1.0);
        if (hasL) {
          P.wireL.restLen = Math.max(3.0, Math.min(P.wireL.restLen, dist + 1.0) - reelSpeed * stepDt);
        }
        if (hasR) {
          P.wireR.restLen = Math.max(3.0, Math.min(P.wireR.restLen, dist + 1.0) - reelSpeed * stepDt);
        }

        const avgRestLen = nWires === 2
          ? (P.wireL.restLen + P.wireR.restLen) * 0.5
          : (hasL ? P.wireL.restLen : P.wireR.restLen);

        // True Pendulum Tension Constraint:
        // Remove outward radial velocity when taut so downward gravity converts into tangential swing speed!
        const vRad = P.vx * _anchorDir.x + P.vy * _anchorDir.y + P.vz * _anchorDir.z;
        if (dist >= avgRestLen && vRad < 0) {
          const remove = vRad * 0.96;
          P.vx -= _anchorDir.x * remove;
          P.vy -= _anchorDir.y * remove;
          P.vz -= _anchorDir.z * remove;

          // Gentle centripetal restoration if stretched past restLen
          const stretch = Math.min(12, dist - avgRestLen);
          const centPull = stretch * 14 * stepDt;
          P.vx += _anchorDir.x * centPull;
          P.vy += _anchorDir.y * centPull;
          P.vz += _anchorDir.z * centPull;
        }

        // Winch reel-in pull force (amplified during Space Gas Boost & V-key Overdrive!)
        const basePull = nWires === 2 ? PHYSICS.WIRE_PULL_DUAL : PHYSICS.WIRE_PULL_SINGLE;
        const pullScale = (gasActive ? 1.5 : 1.0) * (inFwd < 0 ? 0.3 : 1.0) * (overdrive ? 1.18 : 1.0);
        const pull = basePull * pullScale * stepDt;
        P.vx += _anchorDir.x * pull;
        P.vy += _anchorDir.y * pull;
        P.vz += _anchorDir.z * pull;

        // Low-altitude swing lift assist so sweeping arcs stay heroically above streets
        if (P.y < 14 && P.vy < 2.0 && dist > 6.0) {
          P.vy += 6.5 * stepDt;
        }

        // A / D Lateral Orbiting perpendicular to anchor vector!
        // Lets the scout carve wide heroic arcs around a Titan's flank straight to its nape!
        if (inRight !== 0) {
          _orbitRight.crossVectors(_anchorDir, _worldUp);
          if (_orbitRight.lengthSq() < 0.02) {
            _orbitRight.copy(_camRight);
          } else {
            _orbitRight.normalize();
          }
          const latAccel =
            PHYSICS.SWING_LATERAL *
            (nWires === 2 ? 1.15 : 1.0) *
            (overdrive ? 1.2 : 1.0) *
            inRight *
            stepDt;
          P.vx += (_orbitRight.x * 0.78 + _rightXZ.x * 0.22) * latAccel;
          P.vz += (_orbitRight.z * 0.78 + _rightXZ.z * 0.22) * latAccel;
          // Slight lift during hard banking orbit
          P.vy += 3.2 * stepDt;
        }

        if (P.onGround && _anchorDir.y > 0.05) {
          P.onGround = false;
        }
      }
    }

    // 3. Spacebar Jump / Wall-Kick / Gas Boost
    if (spaceHeld) {
      if (P.onGround && nWires === 0) {
        // Crisp jump off ground/rooftop
        P.vy = PHYSICS.JUMP_SPEED;
        P.onGround = false;
        if (P.gas > 2) {
          P.gas = Math.max(0, P.gas - 2.0);
          _gasBack.set(-_fwdXZ.x, -0.6, -_fwdXZ.z).normalize();
          vfx?.spawnGasTrail?.(new THREE.Vector3(P.x, P.y + 0.7, P.z), _gasBack.clone());
        }
      } else if (P.wallRunning && P.gas > 0.5) {
        // Stylish wall-run kick-off + boost
        P.vx += P.wallNormal.x * 11 * stepDt * 6;
        P.vz += P.wallNormal.z * 11 * stepDt * 6;
        P.vy = Math.max(P.vy, 9.5);
        P.wallRunning = false;
      }

      // Airborne or Wire-anchored Gas Boost!
      if (!P.onGround && P.gas > 0.2) {
        const drainScale = overdrive ? 0.35 : 1.0;
        P.gas = Math.max(0, P.gas - PHYSICS.GAS_DRAIN_RATE * drainScale * stepDt);

        // Accelerate along camera forward + subtle directional steer & lift
        _moveWish.copy(_camFwd);
        if (inRight !== 0) _moveWish.addScaledVector(_rightXZ, inRight * 0.35);
        _moveWish.y += 0.16;
        _moveWish.normalize();

        const boost = PHYSICS.GAS_BOOST_ACCEL * (overdrive ? 1.45 : 1.0) * stepDt;
        P.vx += _moveWish.x * boost;
        P.vy += _moveWish.y * boost;
        P.vz += _moveWish.z * boost;

        // Dense volumetric gas plume trail
        gasTrailAccum += stepDt;
        if (gasTrailAccum >= 0.022) {
          gasTrailAccum = 0;
          _gasBack.set(-_moveWish.x, -_moveWish.y, -_moveWish.z);
          vfx?.spawnGasTrail?.(new THREE.Vector3(P.x, P.y + 0.9, P.z), _gasBack.clone());
        }
      }
    }

    // 4. Ground Movement vs Airborne Steering
    if (P.onGround) {
      // Regenerate gas while standing/running on rooftops or streets
      P.gas = Math.min(P.maxGas, P.gas + PHYSICS.GAS_GROUND_REGEN * stepDt);

      _moveWish
        .set(0, 0, 0)
        .addScaledVector(_fwdXZ, inFwd)
        .addScaledVector(_rightXZ, inRight);

      if (_moveWish.lengthSq() > 0.001) {
        _moveWish.normalize().multiplyScalar(PHYSICS.GROUND_SPEED);
        const groundAccel = 1 - Math.exp(-13 * stepDt);
        P.vx = THREE.MathUtils.lerp(P.vx, _moveWish.x, groundAccel);
        P.vz = THREE.MathUtils.lerp(P.vz, _moveWish.z, groundAccel);
      } else {
        const drag = Math.exp(-12 * stepDt);
        P.vx *= drag;
        P.vz *= drag;
      }
    } else {
      // Airborne steering when not anchored (or subtle air control)
      if (nWires === 0) {
        _moveWish
          .set(0, 0, 0)
          .addScaledVector(_fwdXZ, inFwd)
          .addScaledVector(_rightXZ, inRight);
        if (_moveWish.lengthSq() > 0.001) {
          _moveWish.normalize();
          P.vx += _moveWish.x * 11.5 * stepDt;
          P.vz += _moveWish.z * 11.5 * stepDt;
        }
      }

      // Light aerodynamic drag (reduced during aerial dodge roll for crisp evasion!)
      const airDrag = Math.exp((P.dodgeTimer > 0 ? -0.06 : -0.22) * stepDt);
      P.vx *= airDrag;
      P.vz *= airDrag;

      // Gravity (heavily reduced during wall running & mid-air dodge roll!)
      const gravScale = P.dodgeTimer > 0 ? 0.32 : P.wallRunning ? 0.22 : (nWires > 0 ? 0.88 : 1.0);
      P.vy -= PHYSICS.GRAVITY * gravScale * stepDt;
      if (P.wallRunning && P.vy < -2.2) {
        P.vy = -2.2;
      }
    }
  }

  // 5. Speed Cap (V-key Overdrive unlocks supersonic 78 m/s = ~280 km/h ceiling!)
  const maxSpd = overdrive
    ? PHYSICS.MAX_SPEED + 16
    : P.spiralTimer > 0
      ? PHYSICS.MAX_SPEED + 8
      : PHYSICS.MAX_SPEED;
  const spdSq = P.vx * P.vx + P.vy * P.vy + P.vz * P.vz;
  if (spdSq > maxSpd * maxSpd) {
    const scale = maxSpd / Math.sqrt(spdSq);
    P.vx *= scale;
    P.vy *= scale;
    P.vz *= scale;
  }

  // 6. Sub-stepped Integration & Solid Building Collision (zero tunneling / anti-stuck)
  const totalDisp = Math.hypot(P.vx * stepDt, P.vy * stepDt, P.vz * stepDt);
  const steps = Math.max(1, Math.min(6, Math.ceil(totalDisp / 0.55)));
  const subDt = stepDt / steps;

  const wallState = { running: false, nx: 0, nz: 0 };
  const buildings = state.buildings;
  let groundedThisFrame = false;

  for (let s = 0; s < steps; s++) {
    const prevY = P.y;
    P.x += P.vx * subDt;
    P.y += P.vy * subDt;
    P.z += P.vz * subDt;
    P.onGround = false;

    // Ground plane (+ heavy slam crater impact when swatted/slammed by a Colossus!)
    if (P.y <= 0) {
      P.y = 0;
      if (P.hazard && P.hazard.type === 'slammed' && P.vy < -14) {
        P.hazard.type = null;
        P.hazard.timer = 0;
        state.screenShake = Math.max(state.screenShake, 0.92);
        audio?.titanStomp?.();
        vfx?.spawnStompDust?.(new THREE.Vector3(P.x, 0.25, P.z), 1.45);
        P.vx *= 0.35;
        P.vz *= 0.35;
      }
      if (P.vy < 0) P.vy = 0;
      P.onGround = true;
    }

    // Sky ceiling safety
    if (P.y > 145) {
      P.y = 145;
      if (P.vy > 0) P.vy = 0;
    }

    // Solid building AABBs
    for (let i = 0; i < buildings.length; i++) {
      resolvePlayerBuildingAABB(P, buildings[i], prevY, inFwd, wallState);
    }

    // Outer Mega-Wall circular arena containment (smooth sliding + wall-run capable!)
    const distFromCenter = Math.hypot(P.x, P.z);
    const maxArenaR = CITY_R - 2.6;
    if (distFromCenter > maxArenaR) {
      const invR = 1 / (distFromCenter || 1);
      const nx = -P.x * invR;
      const nz = -P.z * invR;
      P.x = -nx * maxArenaR;
      P.z = -nz * maxArenaR;

      const vn = P.vx * nx + P.vz * nz;
      if (vn < 0) {
        P.vx -= vn * nx;
        P.vz -= vn * nz;
      }

      if (!P.onGround && inFwd > 0 && P.y > 1.5 && P.y < WALL_H) {
        const tanSpd = Math.hypot(P.vx, P.vz);
        if (tanSpd >= PHYSICS.WALL_RUN_MIN_SPEED) {
          wallState.running = true;
          wallState.nx = nx;
          wallState.nz = nz;
        }
      }
    }

    if (P.onGround) groundedThisFrame = true;
  }

  P.onGround = groundedThisFrame;
  P.wallRunning = wallState.running;
  if (wallState.running) {
    P.wallNormal.set(wallState.nx, 0, wallState.nz);
    // Keep slight forward wall-run momentum
    P.vx += _fwdXZ.x * 5.0 * stepDt;
    P.vz += _fwdXZ.z * 5.0 * stepDt;
  } else {
    P.wallNormal.set(0, 0, 0);
  }

  // 7. Scout Body Orientation (Yaw / Pitch / Dynamic Banking Roll)
  const hSpd = Math.hypot(P.vx, P.vz);
  let targetYaw = state.camYaw;
  if (P.slashAnim > 0 || (state.lockState.active && state.lockState.titan?.alive)) {
    targetYaw = state.camYaw;
  } else if (hSpd > 3.5) {
    // Scout faces along movement direction (convention: forward = (-sin(yaw), 0, -cos(yaw)))
    targetYaw = Math.atan2(-P.vx, -P.vz);
  }
  const yawDiff = Math.atan2(Math.sin(targetYaw - P.yaw), Math.cos(targetYaw - P.yaw));
  P.yaw += yawDiff * Math.min(1, stepDt * 11);

  const targetPitch = P.onGround
    ? 0
    : THREE.MathUtils.clamp(-P.vy * 0.025, -0.55, 0.55);
  P.pitch = THREE.MathUtils.lerp(P.pitch, targetPitch, Math.min(1, stepDt * 9));

  const latSpeed = P.vx * _rightXZ.x + P.vz * _rightXZ.z;
  let targetRoll = P.onGround
    ? 0
    : THREE.MathUtils.clamp(-latSpeed * 0.018, -0.45, 0.45);
  if (P.wallRunning) {
    const wallSide = P.wallNormal.x * _rightXZ.x + P.wallNormal.z * _rightXZ.z;
    targetRoll = wallSide >= 0 ? -0.38 : 0.38;
  }
  P.roll = THREE.MathUtils.lerp(P.roll, targetRoll, Math.min(1, stepDt * 9));

  // 8. Resupply Outposts Check
  let nearResupply = false;
  const spots = state.resupplySpots;
  for (let i = 0; i < spots.length; i++) {
    const s = spots[i];
    const r = s.r || 6.5;
    const dXZ = Math.hypot(P.x - s.x, P.z - s.z);
    if (dXZ <= r && P.y <= 9.5) {
      nearResupply = true;
      const needsRefill =
        P.hp < P.maxHp ||
        P.gas < P.maxGas - 0.5 ||
        P.bladeDur < 99 ||
        P.spareBlades < 5 ||
        P.spears < P.maxSpears;

      if (needsRefill) {
        P.hp = P.maxHp;
        P.gas = P.maxGas;
        P.bladeDur = 100;
        P.spareBlades = 5;
        P.spears = P.maxSpears;
        if (!state.resupplied) {
          audio?.resupply?.() || audio?.ui?.();
          vfx?.spawnHitSparks?.(new THREE.Vector3(P.x, P.y + 1.2, P.z), 0x00e5ff, 18);
        }
      }
      break;
    }
  }
  state.resupplied = nearResupply;
}
