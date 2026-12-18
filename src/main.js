import * as THREE from 'three';
import { createGameState, createInitialPlayerState } from './core/state.js';
import { createTextureLibrary } from './graphics/textures.js';
import * as shaders from './graphics/shaders.js';
import { createPostProcessing } from './graphics/postprocess.js';
import { buildWalledCity } from './world/cityBuilder.js';
import { createScoutModel } from './entities/scoutModel.js';
import { spawnAllySquad, updateAllySquad, clearAllySquad } from './entities/allySquad.js';
import { createRemotePlayerSystem } from './entities/remotePlayers.js';
import { createNetManager } from './network/netManager.js';
import { createVFXSystem } from './fx/vfx.js';
import { AudioFX } from './audio/soundEngine.js';
import { findHookTarget, fireWire, releaseWire, updatePlayerPhysics } from './gameplay/physics.js';
import { updateCamera } from './gameplay/camera.js';
import {
  spawnTitan,
  spawnWave,
  clearCombatEntities,
  performAttack,
  triggerSpiralSlash,
  triggerFlashSignal,
  triggerUltimate,
  triggerEvade,
  handleStruggleInput,
  swapBlades,
  cycleLockOn,
  updateCombatEntities,
  rescaleActiveBossesForPlayerCount,
  applyRemoteTitanHit,
  syncTitansFromHostSnapshot,
} from './gameplay/combat.js';
import {
  loadProgression,
  saveProgression,
} from './gameplay/progression.js';
import { STAGE_DEFS } from './core/config.js';
import * as hud from './ui/hud.js';
import * as screens from './ui/screens.js';

const state = createGameState();

let scene, camera, renderer, clock;
let texLib, world, postFX, scout, vfx, netMgr, remotePlayers;

// Zero-allocation scratch vectors & FPS/Quality state
const _pPos = new THREE.Vector3();
const _titleSteamPos = new THREE.Vector3();
const QUALITY_ORDER = ['high', 'medium', 'low'];
let graphicsQuality = 'high';
try {
  const savedQ = localStorage.getItem('aero_slayer_quality');
  if (QUALITY_ORDER.includes(savedQ)) graphicsQuality = savedQ;
} catch (_) {}

let fpsAccumFrames = 0;
let fpsAccumTime = 0;
let currentFps = 60;
let renderFrameIdx = 0;

function applyGraphicsQuality(q, notify = false) {
  graphicsQuality = QUALITY_ORDER.includes(q) ? q : 'high';
  try {
    localStorage.setItem('aero_slayer_quality', graphicsQuality);
  } catch (_) {}

  const dprMax = graphicsQuality === 'high' ? 1.2 : graphicsQuality === 'medium' ? 1.0 : 0.85;
  if (renderer) {
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, dprMax));
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.shadowMap.autoUpdate = false;
    renderer.shadowMap.needsUpdate = graphicsQuality !== 'low';
  }
  if (world && world.setShadowQuality) {
    world.setShadowQuality(graphicsQuality);
  }
  if (postFX && postFX.setQuality) {
    postFX.setQuality(graphicsQuality);
  }
  hud.syncQualityButtons(graphicsQuality);
  if (notify && state.appState === 'playing') {
    const label = graphicsQuality === 'high' ? 'HIGH (高画質・軽量)' : graphicsQuality === 'medium' ? 'MED (バランス)' : 'LOW (最軽量FPS優先)';
    hud.addKillfeed(`画質モード: ${label}`);
  }
}

function cycleGraphicsQuality() {
  const idx = QUALITY_ORDER.indexOf(graphicsQuality);
  const next = QUALITY_ORDER[(idx + 1) % QUALITY_ORDER.length];
  AudioFX.ui();
  applyGraphicsQuality(next, true);
}

function lockPointer() {
  const canvas = document.getElementById('game-canvas');
  if (canvas && canvas.requestPointerLock) {
    try {
      const p = canvas.requestPointerLock();
      if (p && typeof p.catch === 'function') p.catch(() => {});
    } catch (_) {}
  }
}

function unlockPointer() {
  if (document.pointerLockElement && document.exitPointerLock) {
    try {
      document.exitPointerLock();
    } catch (_) {}
  }
}

function switchWeapon(idx) {
  const i = ((idx % 3) + 3) % 3;
  state.player.weapon = i;
  if (scout) scout.setWeapon(i);
  hud.syncWeaponDock(state);
  AudioFX.ui();
}

function getDeps() {
  return {
    scene,
    texLib,
    shaders,
    audio: AudioFX,
    vfx,
    ui: hud,
    scout,
    camera,
    net: netMgr,
    onMissionEnd: endMission,
  };
}

function spawnTitleShowcaseTitans() {
  clearCombatEntities(state, scene);
  clearAllySquad(state, scene);
  const deps = getDeps();
  // Dramatic Voxel Raid showcase: 60m Red Colossal + White Warhammer + Female Martial + Jaw Titan!
  const boss = spawnTitan('armored', -2, -56, state, deps, { sc: 3.75, isBoss: true });
  boss.yaw = 0.08;
  const wh = spawnTitan('warhammer', 34, -36, state, deps, { sc: 2.35, isBoss: false });
  wh.yaw = -0.45;
  const fem = spawnTitan('female', -32, -26, state, deps, { sc: 2.05, isBoss: false });
  fem.yaw = 0.58;
  const jaw = spawnTitan('jaw', 16, -18, state, deps, { sc: 1.45, isBoss: false });
  jaw.yaw = -0.28;
  hud.hideBossHUD();
  AudioFX.bossActive = false;

  if (scout) {
    state.player.x = 7.5;
    state.player.y = 14.5;
    state.player.z = 26.0;
    state.player.vx = 0;
    state.player.vy = 0;
    state.player.vz = 0;
    state.player.yaw = 0.22;
    state.player.onGround = true;
    state.player.wireL.active = false;
    state.player.wireR.active = false;
    scout.root.visible = true;
    scout.setWeapon(0);
  }
  spawnAllySquad(state, scene);
}

function startGame(stageOverride = null) {
  if (typeof stageOverride === 'number') state.selectedStage = stageOverride;
  AudioFX.init();
  AudioFX.ui();

  document.getElementById('forge-modal')?.classList.add('hidden');
  document.getElementById('title-screen')?.classList.add('hidden');
  document.getElementById('online-modal')?.classList.add('hidden');
  document.getElementById('pause-modal')?.classList.add('hidden');
  document.getElementById('result-modal')?.classList.add('hidden');
  document.getElementById('hud')?.classList.remove('hidden');

  clearCombatEntities(state, scene);
  clearAllySquad(state, scene);

  const prevWeapon = state.player.weapon;
  state.player = createInitialPlayerState();
  state.player.weapon = prevWeapon;

  state.camYaw = 0;
  state.camPitch = 0.12;
  state.camRoll = 0;
  state.wave = 1;
  state.missionTime = 0;
  state.topSpeedKmh = 0;
  state.kills = 0;
  state.crits = 0;
  state.justEvades = 0;
  state.revives = 0;
  state.squadDamage = 0;
  state.defeatReason = null;
  state.style = { points: 0, combo: 0, maxCombo: 0, peakRank: 'D', decayTimer: 0, lastAction: '' };
  state.finishCamTimer = 0;
  state.finishCamTarget = null;
  state.hitstop = 0;
  state.slowMoTimer = 0;
  state.screenShake = 0;
  state.impactTimer = 0;
  state.damageFlash = 0;
  state.lockState = { active: false, titan: null, partKey: 'nape' };

  if (scout) {
    scout.root.visible = true;
    scout.setWeapon(state.player.weapon);
  }
  hud.hideBossHUD();
  hud.syncWeaponDock(state);

  state.appState = 'playing';
  AudioFX.inGame = true;
  AudioFX.bossActive = true;

  const isGuest = state.net.active && state.net.role === 'guest';
  if (!isGuest) {
    spawnWave(1, state, getDeps());
    // Solo or 1-player host gets full 3 AI allies; 2+ human online squad fights as human co-op!
    if (!state.net.active || state.net.peers.length <= 1) {
      spawnAllySquad(state, scene);
    }
  } else {
    hud.addKillfeed(`⚔ オンライン参加 (${state.net.roomCode}) — ホストと同期中...`);
  }
  lockPointer();
}

function togglePause() {
  if (state.appState === 'playing') {
    state.appState = 'paused';
    AudioFX.inGame = false;
    unlockPointer();
    screens.showPauseModal(true);
    screens.showLockPrompt(false);
  } else if (state.appState === 'paused') {
    state.appState = 'playing';
    AudioFX.inGame = true;
    screens.showPauseModal(false);
    lockPointer();
  }
}

function returnToTitle() {
  state.appState = 'title';
  AudioFX.inGame = false;
  AudioFX.bossActive = false;
  unlockPointer();

  document.getElementById('hud')?.classList.add('hidden');
  document.getElementById('pause-modal')?.classList.add('hidden');
  document.getElementById('result-modal')?.classList.add('hidden');
  document.getElementById('forge-modal')?.classList.add('hidden');
  document.getElementById('title-screen')?.classList.remove('hidden');
  screens.showLockPrompt(false);
  screens.updateTitleBest(state);

  if (scout) scout.root.visible = false;
  spawnTitleShowcaseTitans();
}

function endMission(victory) {
  if (state.appState !== 'playing') return;
  state.appState = 'result';
  AudioFX.inGame = false;
  AudioFX.bossActive = false;
  unlockPointer();

  let rank = 'C';
  if (victory) {
    const score =
      state.crits * 30 +
      state.justEvades * 40 +
      Math.max(0, 260 - state.missionTime) +
      state.topSpeedKmh * 0.5;
    if (score >= 340) rank = 'S';
    else if (score >= 240) rank = 'A';
    else if (score >= 150) rank = 'B';

    if (!state.bestRecord || state.missionTime < state.bestRecord.time) {
      state.bestRecord = { rank, time: state.missionTime, stage: state.selectedStage };
      saveProgression(state);
      screens.updateTitleBest(state);
    }
  } else {
    rank = 'F';
  }
  if (state.net.role === 'host') {
    netMgr?.hostBroadcastEnd?.(victory);
  }
  screens.showResultModal(victory, rank, state);
}

function toggleMouseOnly() {
  state.mouseOnlyMode = !state.mouseOnlyMode;
  AudioFX.ui();
  hud.addKillfeed(
    state.mouseOnlyMode
      ? '🖱 マウス完結モード ON (中クリック:回避/奥義・サイド:技)'
      : '⌨ 標準操作モード (WASD + マウス)'
  );
}

const uiHandlers = {
  onStartGame: (st) => startGame(st),
  onToggleBgm: () => {
    AudioFX.init();
    AudioFX.toggleBgm();
    hud.syncBgmButtons(AudioFX.bgmOn);
  },
  onCycleQuality: () => cycleGraphicsQuality(),
  onTogglePause: () => togglePause(),
  onReturnToTitle: () => returnToTitle(),
  onToggleMouseOnly: () => toggleMouseOnly(),
  onLockPointer: () => lockPointer(),
  onSelectStage: (st) => {
    state.selectedStage = Math.max(1, Math.min(STAGE_DEFS.length, st));
    AudioFX.ui();
    screens.updateTitleBest(state);
    if (state.net.role === 'host') {
      netMgr?.hostBroadcastStage?.(state.selectedStage);
    }
    screens.renderOnlineModal(state, uiHandlers);
  },
  onOpenOnline: () => {
    AudioFX.ui();
    screens.showOnlineModal(true, state, uiHandlers);
  },
  onSetCallsign: (name) => {
    netMgr?.setCallsign?.(name);
  },
  onCreateRoom: () => {
    AudioFX.ui();
    netMgr?.createRoom?.();
  },
  onJoinRoom: (code) => {
    AudioFX.ui();
    netMgr?.joinRoom?.(code);
  },
  onDisconnectRoom: () => {
    AudioFX.ui();
    netMgr?.disconnect?.();
  },
  onHostLaunchRaid: () => {
    if (state.net.role !== 'host') return;
    netMgr?.hostLaunchRaid?.(state.selectedStage);
    startGame(state.selectedStage);
  },
  onSelectWeapon: (idx) => switchWeapon(idx),
  onTriggerSkill: (skillId) => {
    if (state.appState !== 'playing') return;
    const deps = getDeps();
    if (skillId === 'spiral') triggerSpiralSlash(state, camera, deps);
    if (skillId === 'flash') triggerFlashSignal(state, deps);
    if (skillId === 'ult') triggerUltimate(state, deps);
  },
};

function bindInputs() {
  document.addEventListener('pointerlockchange', () => {
    state.isPointerLocked = document.pointerLockElement === document.getElementById('game-canvas');
    if (state.isPointerLocked) {
      screens.showLockPrompt(false);
    } else if (state.appState === 'playing') {
      // Non-blocking soft prompt so clicking/playing still works even in pointer-lock restricted browsers!
      screens.showLockPrompt(false);
    }
  });

  window.addEventListener('mousemove', (e) => {
    if (state.appState !== 'playing') return;
    if (state.isPointerLocked) {
      state.camYaw -= e.movementX * 0.0023;
      state.camPitch = THREE.MathUtils.clamp(state.camPitch + e.movementY * 0.0019, -0.78, 0.88);
    } else if (state.mouseDrag.down) {
      const dx = e.clientX - state.mouseDrag.lastX;
      const dy = e.clientY - state.mouseDrag.lastY;
      state.mouseDrag.lastX = e.clientX;
      state.mouseDrag.lastY = e.clientY;
      state.camYaw -= dx * 0.0045;
      state.camPitch = THREE.MathUtils.clamp(state.camPitch + dy * 0.0038, -0.78, 0.88);
    }
  });

  window.addEventListener('mousedown', (e) => {
    if (state.appState !== 'playing') return;
    if (e.target && e.target.closest && e.target.closest('button, .modal-card')) return;
    AudioFX.init();
    if (!state.isPointerLocked) {
      lockPointer();
      state.mouseDrag.down = true;
      state.mouseDrag.lastX = e.clientX;
      state.mouseDrag.lastY = e.clientY;
    }

    const deps = getDeps();
    if (e.button === 0) performAttack(state, camera, deps);
    if (e.button === 2) fireWire('BOTH', state, camera, AudioFX, vfx);

    if (state.mouseOnlyMode) {
      if (e.button === 1) {
        e.preventDefault();
        if (state.player.ult >= 100) triggerUltimate(state, deps);
        else triggerEvade(state, camera, deps);
      }
      if (e.button === 3) {
        e.preventDefault();
        triggerSpiralSlash(state, camera, deps);
      }
      if (e.button === 4) {
        e.preventDefault();
        if (state.player.ult >= 100) triggerUltimate(state, deps);
        else triggerFlashSignal(state, deps);
      }
    }
  });

  window.addEventListener('mouseup', (e) => {
    state.mouseDrag.down = false;
    if (e.button === 2) releaseWire('BOTH', state);
  });

  window.addEventListener('auxclick', (e) => {
    if (state.mouseOnlyMode && (e.button === 1 || e.button === 3 || e.button === 4)) {
      e.preventDefault();
    }
  });

  window.addEventListener('contextmenu', (e) => e.preventDefault());

  window.addEventListener('wheel', (e) => {
    if (state.appState !== 'playing') return;
    switchWeapon(state.player.weapon + (e.deltaY > 0 ? 1 : -1));
  });

  // Prevent typing in online modal inputs from triggering gameplay hotkeys
  window.addEventListener('keydown', (e) => {
    if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
    state.keys[e.code] = true;
    if (e.code === 'KeyM' && !e.repeat) {
      uiHandlers.onToggleBgm();
      return;
    }
    if (e.code === 'KeyH' && !e.repeat && state.appState === 'title') {
      document.getElementById('title-controls-drawer')?.classList.toggle('hidden');
      return;
    }
    if (e.code === 'KeyG' && !e.repeat) {
      toggleMouseOnly();
      return;
    }
    if (e.code === 'Tab' && state.appState === 'playing') {
      e.preventDefault();
      if (!e.repeat) cycleLockOn(state, getDeps());
      return;
    }
    if (e.code === 'Escape' && !e.repeat && (state.appState === 'playing' || state.appState === 'paused')) {
      togglePause();
      return;
    }
    if (state.appState !== 'playing') return;

    const deps = getDeps();
    if (e.code === 'Digit1') switchWeapon(0);
    if (e.code === 'Digit2') switchWeapon(1);
    if (e.code === 'Digit3') switchWeapon(2);
    if (e.code === 'KeyQ' && !e.repeat) fireWire('L', state, camera, AudioFX, vfx);
    if (e.code === 'KeyE' && !e.repeat) fireWire('R', state, camera, AudioFX, vfx);
    if (e.code === 'KeyF' && !e.repeat) triggerSpiralSlash(state, camera, deps);
    if (e.code === 'KeyC' && !e.repeat) triggerFlashSignal(state, deps);
    if (e.code === 'KeyV' && !e.repeat) triggerUltimate(state, deps);
    if (e.code === 'KeyR' && !e.repeat) swapBlades(state, deps);
    if (e.code === 'Space' && !e.repeat) {
      if (state.player.hazard?.type === 'grabbed' || state.player.hazard?.type === 'wire_grabbed') {
        handleStruggleInput(state, deps);
      }
    }
    if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') { if (!e.repeat) triggerEvade(state, camera, deps); }
    if (e.code === 'F6' && !e.repeat && window.__AERO_DEBUG__) { e.preventDefault(); window.__AERO_DEBUG__.setupActionShot('swing'); }
    if (e.code === 'F7' && !e.repeat && window.__AERO_DEBUG__) { e.preventDefault(); window.__AERO_DEBUG__.setupActionShot('cleave'); }
    if (e.code === 'F8' && !e.repeat && window.__AERO_DEBUG__) { e.preventDefault(); window.__AERO_DEBUG__.setupActionShot('boss_close'); }
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) {
      e.preventDefault();
    }
  });

  window.addEventListener('keyup', (e) => {
    state.keys[e.code] = false;
    if (e.code === 'KeyQ') releaseWire('L', state);
    if (e.code === 'KeyE') releaseWire('R', state);
  });

  window.addEventListener('resize', () => {
    if (!camera || !renderer) return;
    const w = window.innerWidth;
    const h = window.innerHeight;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
    if (postFX) postFX.resize(w, h);
  });
}

function update(rawDt) {
  state.elapsedTime += rawDt;

  if (world && world.update) {
    world.update(rawDt, state.elapsedTime);
  }

  if (state.appState === 'title') {
    if (world && world.updateShadowFocus) {
      world.updateShadowFocus(0, -12);
    }
    // Animate showcase titans & heroic rooftop Scout in the live golden-hour city background
    for (const t of state.titans) {
      if (t.alive && t.rig && t.rig.updateAnim) {
        t.stride += rawDt * 1.1;
        t.rig.updateAnim(rawDt, t, state.elapsedTime);
        if (Math.random() < 0.11 && vfx) {
          _titleSteamPos.set(t.x, (t.isBoss ? 12 : 9) * t.sc, t.z);
          vfx.spawnTitanSteam(_titleSteamPos, t.sc);
        }
      }
    }
    if (scout) {
      scout.root.visible = true;
      scout.update(rawDt, state, state.elapsedTime);
    }
    updateAllySquad(rawDt, state, getDeps());
    remotePlayers?.update?.(rawDt, state, netMgr, vfx);
    netMgr?.update?.(rawDt);
    updateCamera(rawDt, state, camera);
    if (vfx) vfx.update(rawDt, rawDt, camera.position);
    return;
  }

  if (state.appState !== 'playing') {
    _pPos.set(state.player.x, state.player.y, state.player.z);
    if (vfx) vfx.update(rawDt * 0.25, rawDt, _pPos);
    return;
  }

  state.missionTime += rawDt;
  state.impactTimer = Math.max(0, state.impactTimer - rawDt);
  state.damageFlash = Math.max(0, state.damageFlash - rawDt * 2.5);

  if (state.hitstop > 0) {
    state.hitstop -= rawDt;
    _pPos.set(state.player.x, state.player.y, state.player.z);
    if (vfx) vfx.update(rawDt * 0.05, rawDt, _pPos);
    updateCamera(rawDt, state, camera);
    return;
  }

  if (state.finishCamTimer > 0) state.finishCamTimer = Math.max(0, state.finishCamTimer - rawDt);

  // Smooth AAA Style Rank decay when out of action
  if (state.style && state.style.points > 0) {
    if (state.style.decayTimer > 0) {
      state.style.decayTimer = Math.max(0, state.style.decayTimer - rawDt);
    } else {
      state.style.points = Math.max(0, state.style.points - rawDt * 34);
      if (state.style.points <= 0.5) {
        state.style.points = 0;
        state.style.combo = 0;
      }
    }
  }

  const timeScale = state.finishCamTimer > 0 ? 0.20 : state.slowMoTimer > 0 ? 0.28 : 1.0;
  if (state.slowMoTimer > 0) state.slowMoTimer = Math.max(0, state.slowMoTimer - rawDt);
  const dt = rawDt * timeScale;
  const pDt = state.slowMoTimer > 0 ? rawDt * 0.72 : rawDt;

  const fxSlow = document.getElementById('fx-slow');
  if (fxSlow) fxSlow.style.opacity = state.slowMoTimer > 0 ? '1' : '0';
  const fxUlt = document.getElementById('fx-ult');
  if (fxUlt) fxUlt.style.opacity = state.player.ultTimer > 0 ? '1' : '0';

  const deps = getDeps();

  // Player ODM physics & movement
  updatePlayerPhysics(dt, pDt, state, camera, AudioFX, vfx);

  // Preview hookable target under crosshair
  state.hookPreview = findHookTarget(state, camera);

  // Combat entities, titans, boulders, spears, skills
  updateCombatEntities(dt, rawDt, state, camera, deps);

  // Voxel AI Survey Corps Squadmates & Remote Online Human Players (35Hz synced!)
  updateAllySquad(dt, state, deps);
  remotePlayers?.update?.(rawDt, state, netMgr, vfx);
  netMgr?.update?.(rawDt);

  // Scout character rig, voxel cape, 3D steel wires
  if (scout) {
    scout.update(rawDt, state, state.elapsedTime);
  }

  // Dynamic AAA third-person camera
  updateCamera(rawDt, state, camera);

  // Keep crisp player-centered dynamic shadow frustum (texel-snapped)
  if (world && world.updateShadowFocus) {
    world.updateShadowFocus(state.player.x, state.player.z);
  }

  // Particles & volumetric VFX (zero per-frame Vector3 allocation)
  _pPos.set(state.player.x, state.player.y + 1.2, state.player.z);
  if (vfx) vfx.update(dt, rawDt, _pPos);

  const spdKmh = Math.hypot(state.player.vx, state.player.vy, state.player.vz) * 3.6;
  if (spdKmh > state.topSpeedKmh) state.topSpeedKmh = spdKmh;

  const gasActive = !!(
    (state.keys['Space'] && state.player.gas > 0.5 && (!state.player.onGround || state.player.wireL.active || state.player.wireR.active)) ||
    state.player.ultTimer > 0
  );
  AudioFX.updateContinuous(spdKmh, gasActive);
  hud.updateHUD(state, spdKmh, camera);
}

function animate() {
  requestAnimationFrame(animate);
  if (!clock || !renderer || !scene || !camera) return;
  const rawDt = Math.min(0.05, clock.getDelta());

  // Rolling FPS monitor (updates HUD every 0.35s)
  fpsAccumFrames++;
  fpsAccumTime += rawDt;
  if (fpsAccumTime >= 0.35) {
    currentFps = fpsAccumFrames / Math.max(0.001, fpsAccumTime);
    fpsAccumFrames = 0;
    fpsAccumTime = 0;
    if (state.appState === 'playing') {
      hud.updateFpsDisplay(currentFps);
    }
  }

  update(rawDt);

  // Refresh dynamic shadow map every 2nd frame (50% less shadow-pass GPU work, visually seamless)
  renderFrameIdx++;
  if (renderer.shadowMap.enabled && (renderFrameIdx & 1) === 0) {
    renderer.shadowMap.needsUpdate = true;
  }

  const spdKmh = Math.hypot(state.player.vx, state.player.vy, state.player.vz) * 3.6;
  const speedNorm = state.appState === 'playing' ? THREE.MathUtils.clamp((spdKmh - 42) / 135, 0, 1) : 0;

  if (postFX) {
    postFX.render(rawDt, {
      speed: speedNorm,
      speedNorm,
      damage: state.damageFlash,
      slowMo: state.slowMoTimer > 0 || state.finishCamTimer > 0 ? 1.0 : 0.0,
      impact: state.impactTimer > 0 ? 1.0 : state.player.ultTimer > 0 ? 0.35 : 0.0,
      time: state.elapsedTime,
    });
  } else {
    renderer.render(scene, camera);
  }
}

function installDebugHook() {
  window.__AERO_DEBUG__ = {
    getState: () => ({
      appState: state.appState,
      wave: state.wave,
      titans: state.titans.map((t) => ({
        kind: t.kind,
        alive: t.alive,
        hp: Math.round(t.hp),
        x: Math.round(t.x),
        z: Math.round(t.z),
      })),
      player: {
        x: Math.round(state.player.x),
        y: Math.round(state.player.y),
        z: Math.round(state.player.z),
        hp: state.player.hp,
        gas: Math.round(state.player.gas),
        weapon: state.player.weapon,
      },
      buildingsCount: state.buildings.length,
    }),
    getPerf: () => ({
      fps: Math.round(currentFps),
      quality: graphicsQuality,
      pixelRatio: renderer ? renderer.getPixelRatio() : 1,
      calls: renderer ? renderer.info.render.calls : 0,
      triangles: renderer ? renderer.info.render.triangles : 0,
      geometries: renderer ? renderer.info.memory.geometries : 0,
      textures: renderer ? renderer.info.memory.textures : 0,
    }),
    setQuality: (q) => applyGraphicsQuality(q, false),
    startMission: (stage = 1) => startGame(stage),
    setupActionShot: (preset = 'swing') => {
      if (state.appState !== 'playing') startGame(1);
      const deps = getDeps();
      const P = state.player;
      if (preset === 'swing') {
        clearCombatEntities(state, scene);
        const boss = spawnTitan('armored', 0, -48, state, deps, { sc: 3.85, hp: 8200, armorHp: 1650, isBoss: true });
        boss.yaw = 0.22;
        spawnTitan('abnormal', -32, -18, state, deps);
        spawnTitan('normal', 32, -28, state, deps);
        P.x = 12; P.y = 32; P.z = 6;
        P.vx = -22; P.vy = 6; P.vz = -36;
        P.onGround = false;
        state.camYaw = 0.24;
        state.camPitch = -0.14;
        state.camRoll = -0.10;
        P.wireL.active = true; P.wireL.x = -16; P.wireL.y = 34; P.wireL.z = -16; P.wireL.titan = null; P.wireL.fireTime = state.elapsedTime;
        P.wireR.active = true; P.wireR.x = boss.x; P.wireR.y = 40; P.wireR.z = boss.z; P.wireR.titan = boss; P.wireR.fireTime = state.elapsedTime;
        state.lockState = { active: true, titan: boss, partKey: 'nape' };
        if (vfx) {
          vfx.spawnGasTrail(new THREE.Vector3(P.x, P.y + 0.8, P.z), new THREE.Vector3(2, 0, 5));
          vfx.spawnAnchorSpark(new THREE.Vector3(-16, 34, -16));
          vfx.spawnAnchorSpark(new THREE.Vector3(boss.x, 40, boss.z));
          vfx.spawnTitanSteam(new THREE.Vector3(boss.x, 28, boss.z), 3.2);
        }
      } else if (preset === 'cleave') {
        clearCombatEntities(state, scene);
        const boss = spawnTitan('armored', 0, -18, state, deps);
        boss.yaw = Math.PI; // facing away so player is right behind its nape!
        P.x = 1.2; P.y = 17.0; P.z = -11.5;
        P.vx = -6; P.vy = 2; P.vz = -38;
        P.onGround = false;
        P.wireL.active = true; P.wireL.x = -2.2; P.wireL.y = 15.8; P.wireL.z = -18.5; P.wireL.titan = boss; P.wireL.fireTime = state.elapsedTime;
        P.wireR.active = true; P.wireR.x = 2.2; P.wireR.y = 15.8; P.wireR.z = -18.5; P.wireR.titan = boss; P.wireR.fireTime = state.elapsedTime;
        state.camYaw = 0.14;
        state.camPitch = 0.06;
        state.lockState = { active: true, titan: boss, partKey: 'nape' };
        if (scout) scout.triggerSlashPose(0, 1);
        if (vfx) {
          vfx.spawnSlashArc(new THREE.Vector3(0, 16.0, -16.8), new THREE.Vector3(0, 0, -1), 0xf4d382, 5.2, 'cross');
          vfx.spawnHitSparks(new THREE.Vector3(0, 16.0, -16.8), 0xff8833, 36);
          vfx.spawnTitanSteam(new THREE.Vector3(0, 15.5, -18), 2.1);
        }
        hud.spawnOno('ズバッ!!', 'red', 72, 28);
      } else if (preset === 'grab') {
        clearCombatEntities(state, scene);
        const boss = spawnTitan('armored', 0, -34, state, deps, { sc: 3.85, hp: 8200, armorHp: 1650, isBoss: true });
        boss.yaw = 0;
        boss.state = 'devour';
        boss.stateTimer = 3.0;
        P.hazard = { type: 'grabbed', titan: boss, timer: 2.2, maxTimer: 3.0, struggle: 42 };
        state.camYaw = 0.28;
        state.camPitch = -0.18;
        if (state.allies[1]) {
          state.allies[1].downed = true;
          state.allies[1].hp = 0;
          state.allies[1].x = 12;
          state.allies[1].y = 0.28;
          state.allies[1].z = -6;
          state.allies[1].statusLabel = '戦闘不能(要蘇生)';
        }
      } else if (preset === 'revive') {
        clearCombatEntities(state, scene);
        const boss = spawnTitan('armored', 0, -54, state, deps, { sc: 3.85, hp: 3600, armorHp: 1100, isBoss: true });
        boss.enraged = true;
        boss.phase = 2;
        P.x = 6; P.y = 0; P.z = 8;
        P.vx = 0; P.vy = 0; P.vz = 0; P.onGround = true;
        state.camYaw = 0.08; state.camPitch = 0.04;
        if (state.allies[0]) {
          state.allies[0].downed = true;
          state.allies[0].hp = 0;
          state.allies[0].x = 4;
          state.allies[0].y = 0.28;
          state.allies[0].z = 3;
          state.allies[0].reviveProgress = 64;
        }
      } else if (preset === 'boss_close') {
        clearCombatEntities(state, scene);
        const boss = spawnTitan('armored', 0, -14, state, deps);
        boss.yaw = 0; // facing player menacingly!
        boss.state = 'windup';
        boss.stateTimer = 2.0;
        spawnTitan('thrower', -20, -28, state, deps);
        P.x = -4.5; P.y = 11.5; P.z = 8.5;
        P.vx = 16; P.vy = 3; P.vz = -20;
        P.onGround = false;
        P.wireL.active = true; P.wireL.x = -16; P.wireL.y = 22; P.wireL.z = -6; P.wireL.titan = null; P.wireL.fireTime = state.elapsedTime;
        P.wireR.active = true; P.wireR.x = 3.2; P.wireR.y = 14.5; P.wireR.z = -13; P.wireR.titan = boss; P.wireR.fireTime = state.elapsedTime;
        state.camYaw = -0.22;
        state.camPitch = -0.14;
        switchWeapon(1);
        if (vfx) {
          vfx.spawnExplosion(new THREE.Vector3(2.4, 13.5, -12.8), 1.25);
          vfx.spawnTitanSteam(new THREE.Vector3(0, 14.5, -14), 2.0);
        }
      }
      return true;
    },
  };
}

function initApp() {
  try {
    loadProgression(state);

    scene = new THREE.Scene();
    camera = new THREE.PerspectiveCamera(74, window.innerWidth / window.innerHeight, 0.2, 850);
    camera.up.set(0, 1, 0);
    scene.add(camera);

    const canvas = document.getElementById('game-canvas');
    renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
    });
    renderer.setSize(window.innerWidth, window.innerHeight);
    const initDprMax = graphicsQuality === 'high' ? 1.2 : graphicsQuality === 'medium' ? 1.0 : 0.85;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, initDprMax));
    renderer.shadowMap.enabled = graphicsQuality !== 'low';
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.shadowMap.autoUpdate = false;
    renderer.shadowMap.needsUpdate = graphicsQuality !== 'low';
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.06;
    renderer.outputColorSpace = THREE.SRGBColorSpace;

    texLib = createTextureLibrary();
    world = buildWalledCity(scene, renderer, texLib, shaders, state);
    const cinematicPass = shaders.createCinematicShaderPass();
    postFX = createPostProcessing(renderer, scene, camera, cinematicPass, graphicsQuality);

    scout = createScoutModel(scene, texLib);
    scout.root.visible = false;

    vfx = createVFXSystem(scene, texLib, shaders);
    remotePlayers = createRemotePlayerSystem(scene);
    netMgr = createNetManager(state, {
      onLobbyChange: () => {
        if (!document.getElementById('online-modal')?.classList.contains('hidden')) {
          screens.renderOnlineModal(state, uiHandlers);
        }
      },
      onStatus: (msg) => hud.addKillfeed(msg),
      onPlayerJoined: (name, total) => {
        hud.addKillfeed(`✦ ${name} が参加！ (現在 ${total}人)`);
        if (state.appState === 'playing') {
          clearAllySquad(state, scene);
          rescaleActiveBossesForPlayerCount(state, getDeps());
        }
      },
      onPlayerLeft: (name, total) => {
        hud.addKillfeed(`🚪 ${name} が退出 (現在 ${total}人)`);
        if (state.appState === 'playing') {
          rescaleActiveBossesForPlayerCount(state, getDeps());
        }
      },
      onHostStartRaid: (stageId) => {
        startGame(stageId);
      },
      onHostEndRaid: (victory) => {
        endMission(victory);
      },
      onRemoteHitTitan: (msg) => {
        if (state.appState === 'playing') {
          applyRemoteTitanHit(msg, state, getDeps());
        }
      },
      onReceiveTitansSnapshot: (list) => {
        if (state.appState === 'playing') {
          syncTitansFromHostSnapshot(list, state, getDeps());
        }
      },
      onRemoteVfx: (msg) => {
        if (!vfx) return;
        const pt = new THREE.Vector3(msg.x || 0, msg.y || 5, msg.z || 0);
        if (msg.kind === 'explosion') vfx.spawnExplosion(pt, msg.scale || 1.2);
        else if (msg.kind === 'slash') vfx.spawnSlashArc(pt, new THREE.Vector3(0, 0, -1), msg.color || 0x2ad4ff, msg.scale || 3.8, 'single');
        else vfx.spawnHitSparks(pt, msg.color || 0xf7c948, 12);
      },
      onReceiveRevivePulse: (amount, fromName) => {
        const P = state.player;
        if (!P.downed || state.appState !== 'playing') return;
        P.reviveProgress = Math.min(100, (P.reviveProgress || 0) + amount);
        state.reviveState.active = true;
        state.reviveState.ally = { name: `${fromName}があなた` };
        state.reviveState.progress = P.reviveProgress;
        if (P.reviveProgress >= 100) {
          P.downed = false;
          P.hp = P.maxHp;
          P.gas = P.maxGas;
          P.invuln = 2.5;
          P.vy = 16;
          P.reviveProgress = 0;
          AudioFX.resupply?.() || AudioFX.ui();
          hud.showBanner('✚ 蘇生完了!!', `${fromName} があなたを蘇生した！`, 1800);
        }
      },
      onRemoteFeed: (text) => hud.addKillfeed(text),
    });

    hud.initHUD(uiHandlers);
    screens.initScreens(uiHandlers);
    screens.updateTitleBest(state);
    hud.syncBgmButtons(AudioFX.bgmOn);
    hud.syncWeaponDock(state);
    applyGraphicsQuality(graphicsQuality, false);

    spawnTitleShowcaseTitans();
    bindInputs();
    installDebugHook();

    const params = new URLSearchParams(window.location.search);
    const roomParam = params.get('room');
    if (roomParam) {
      setTimeout(() => {
        screens.showOnlineModal(true, state, uiHandlers);
        netMgr.joinRoom(roomParam);
      }, 250);
    }
    const shotPreset = params.get('shot');
    if (shotPreset && ['swing', 'cleave', 'boss_close', 'grab', 'revive'].includes(shotPreset)) {
      setTimeout(() => {
        window.__AERO_DEBUG__.setupActionShot(shotPreset);
      }, 250);
    }

    clock = new THREE.Clock();
    requestAnimationFrame(animate);
    console.log('AERO // SLAYER AAA Engine Initialized');
  } catch (err) {
    console.error('AERO // SLAYER Fatal Init Error:', err);
  }
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initApp);
} else {
  initApp();
}
