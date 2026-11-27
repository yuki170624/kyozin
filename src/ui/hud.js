import * as THREE from 'three';
import { CITY_R, STAGE_DEFS, WEAPON_SPECS } from '../core/config.js';
import { fmtTime } from './screens.js';

const _projVec = new THREE.Vector3();
const _partVec = new THREE.Vector3();

const PART_NAMES_JP = {
  nape: 'うなじ',
  legs: '脚部',
  arms: '腕部',
};

const els = {};
let radarCtx = null;
let bannerTimer = null;
let cutInTimer = null;
let impactTimeout = null;
const overlayTimers = new Map();
let bossTrailPct = 100;
let lastWeaponIdx = -1;
let lastSpearCount = -1;
let lastSpareCount = -1;

function resolveTitanPartPos(titan, partKey, outVec) {
  if (typeof titan.getPartWorldPos === 'function') {
    const res = titan.getPartWorldPos(partKey, outVec);
    if (res && res !== outVec) outVec.copy(res);
    return outVec;
  }
  if (titan.rig && typeof titan.rig.getPartWorldPos === 'function') {
    const res = titan.rig.getPartWorldPos(partKey, outVec);
    if (res && res !== outVec) outVec.copy(res);
    return outVec;
  }
  if (titan.parts && titan.parts[partKey] && titan.parts[partKey].worldPos) {
    outVec.copy(titan.parts[partKey].worldPos);
    return outVec;
  }

  const sc = titan.sc || 1;
  const yaw = titan.yaw || 0;
  const baseY = titan.y || 0;
  if (partKey === 'legs') {
    outVec.set(titan.x, baseY + 3.6 * sc, titan.z);
  } else if (partKey === 'arms') {
    outVec.set(titan.x + Math.cos(yaw) * 1.6 * sc, baseY + 8.8 * sc, titan.z - Math.sin(yaw) * 1.6 * sc);
  } else {
    // Default: nape behind neck
    outVec.set(titan.x - Math.sin(yaw) * 0.9 * sc, baseY + 12.6 * sc, titan.z - Math.cos(yaw) * 0.9 * sc);
  }
  return outVec;
}

export function initHUD(handlers = {}) {
  const hudEl = document.getElementById('hud');
  if (!hudEl) return;

  hudEl.innerHTML = `
    <!-- Top-Left Mission Card -->
    <div id="mission-card" class="hud-plate">
      <div class="plate-inner">
        <div class="mission-row-top">
          <span id="hud-mission-name" class="mission-title">任務1: シガンシナ前線</span>
          <span id="hud-wave-badge" class="wave-badge">WAVE 1/3</span>
          <span id="hud-rem-titans" class="rem-badge">残存 0体</span>
        </div>
        <div class="mission-row-mid">
          <div class="timer-chip"><span class="chip-lbl">TIME</span><span id="hud-timer">00:00.0</span></div>
          <div class="lv-chip">
            <span id="hud-lv" class="lv-text">LV.1</span>
            <div class="exp-track"><div id="hud-exp-bar" class="exp-fill"></div></div>
          </div>
        </div>
        <div class="mission-row-bot">
          <div class="mat-strip">
            <span class="mat-pill iron" title="超硬質鉄">鉄 <b id="hud-mat-iron">0</b></span>
            <span class="mat-pill crystal" title="硬質結晶">結 <b id="hud-mat-crystal">0</b></span>
            <span class="mat-pill core" title="巨人核">核 <b id="hud-mat-core">0</b></span>
          </div>
          <span class="hud-key-hint">[B] 工房 / [ESC] ﾒﾆｭｰ</span>
        </div>
      </div>
    </div>

    <!-- Top-Center Boss Health Bar -->
    <div id="boss-hud" class="hidden">
      <div class="boss-header">
        <span id="boss-name" class="boss-name">鎧の巨像 // ARMORED TITAN</span>
        <span id="boss-tag" class="boss-tag">HARDENED</span>
        <span id="boss-hp-text" class="boss-hp-text">100%</span>
      </div>
      <div class="boss-bar-frame">
        <div id="boss-hp-trail" class="boss-hp-trail"></div>
        <div id="boss-hp-fill" class="boss-hp-fill"></div>
        <div class="boss-bar-ticks"></div>
      </div>
    </div>

    <!-- Top-Center Action Banner -->
    <div id="action-banner">
      <div id="banner-title">WAVE 1 START!!</div>
      <div id="banner-sub">先遣隊迎撃</div>
    </div>

    <!-- Top-Right Airspeedometer & Killfeed -->
    <div id="top-right-wrap">
      <div id="speed-panel" class="hud-plate right-plate">
        <div class="plate-inner speed-inner">
          <div class="speed-main">
            <span id="hud-speed" class="speed-num">0</span>
            <div class="speed-meta">
              <span class="speed-unit">KM/H</span>
              <span id="hud-atk-mul" class="atk-mul-badge">斬撃 x1.0</span>
            </div>
          </div>
          <div class="speed-bar-track"><div id="hud-speed-bar" class="speed-bar-fill"></div></div>
        </div>
      </div>
      <div id="killfeed"></div>
    </div>

    <!-- Center Diegetic ODM Reticle -->
    <div id="odm-reticle">
      <svg class="reticle-svg" viewBox="0 0 120 120" aria-hidden="true">
        <path id="ret-l" class="ret-arc" d="M 38 24 A 40 40 0 0 0 38 96" />
        <path id="ret-r" class="ret-arc" d="M 82 24 A 40 40 0 0 1 82 96" />
        <line class="ret-tick" x1="60" y1="42" x2="60" y2="49" />
        <line class="ret-tick" x1="60" y1="71" x2="60" y2="78" />
        <line class="ret-tick" x1="42" y1="60" x2="49" y2="60" />
        <line class="ret-tick" x1="71" y1="60" x2="78" y2="60" />
        <polygon id="ret-dot" class="ret-dot" points="60,56 64,60 60,64 56,60" />
      </svg>
      <div id="ret-dist" class="ret-dist"></div>
    </div>

    <!-- Converging Sweet-Spot Cleave Ring -->
    <div id="sweet-ring">
      <div class="sweet-ring-circle"></div>
      <div id="sweet-label" class="sweet-label"></div>
    </div>

    <!-- 3D-Projected Lock-On Marker -->
    <div id="lock-on-marker">
      <div class="lock-diamond">
        <span class="lk-corner tl"></span>
        <span class="lk-corner tr"></span>
        <span class="lk-corner bl"></span>
        <span class="lk-corner br"></span>
      </div>
      <div class="lock-info">
        <div class="lock-info-top">
          <span id="lock-part-name">うなじ</span>
          <span id="lock-dist">24m</span>
        </div>
        <div class="lock-hp-track"><div id="lock-hp-fill"></div></div>
        <div id="lock-state-tag" class="lock-state-tag"></div>
      </div>
    </div>

    <!-- Center-Bottom Alerts -->
    <div id="danger-alert">⚠ 危険!! [SHIFT] ジャスト回避!</div>
    <div id="resupply-alert">✦ 補給完了!! ガス・ブレード・雷槍 全回復</div>

    <!-- Bottom-Left Tactical Radar & Vitality -->
    <div id="bottom-left-wrap">
      <div id="radar-frame">
        <canvas id="radar" width="148" height="148"></canvas>
        <div class="radar-label">TACTICAL</div>
      </div>
      <div id="hp-panel" class="hud-plate">
        <div class="plate-inner hp-inner">
          <div class="gauge-head">
            <span class="gauge-lbl">VITALITY</span>
            <span class="gauge-nums"><b id="hp-val">100</b> / <span id="hp-max">100</span></span>
          </div>
          <div class="hp-track"><div id="hp-bar-fill" class="hp-fill"></div></div>
        </div>
      </div>
    </div>

    <!-- Bottom-Center Skill Hotbar & 3-Weapon Dock -->
    <div id="bottom-center-wrap">
      <div id="skill-bar">
        <button id="skill-spiral" class="skill-btn" type="button" data-skill="spiral">
          <div id="cd-spiral" class="skill-cd-mask"></div>
          <span class="sk-key">F</span>
          <span class="sk-name">回転突撃</span>
          <span id="cd-txt-spiral" class="sk-cd-txt">READY</span>
        </button>
        <button id="skill-flash" class="skill-btn" type="button" data-skill="flash">
          <div id="cd-flash" class="skill-cd-mask"></div>
          <span class="sk-key">C</span>
          <span class="sk-name">閃光弾</span>
          <span id="cd-txt-flash" class="sk-cd-txt">READY</span>
        </button>
        <button id="skill-ult" class="skill-btn ult-skill" type="button" data-skill="ult">
          <div id="cd-ult" class="skill-cd-mask"></div>
          <span class="sk-key">V</span>
          <span class="sk-name">蒼穹乱舞</span>
          <span id="cd-txt-ult" class="sk-cd-txt">0%</span>
        </button>
      </div>

      <div id="weapon-dock">
        ${WEAPON_SPECS.map(
          (w) => `
          <button id="wep-slot-${w.idx}" class="wep-card" type="button" data-weapon="${w.idx}">
            <span class="wep-key">${w.key}</span>
            <div class="wep-body">
              <span class="wep-name">${w.shortName}</span>
              <span id="wep-sub-${w.idx}" class="wep-sub">${w.idx === 1 ? '6 / 6' : 'READY'}</span>
            </div>
            <span id="wep-lv-${w.idx}" class="wep-lv">LV.1</span>
          </button>
        `
        ).join('')}
      </div>
    </div>

    <!-- Bottom-Right Iconic AoT Gear Telemetry -->
    <div id="gear-panel" class="hud-plate right-plate">
      <div class="plate-inner gear-inner">
        <div class="gear-row">
          <div class="gauge-head">
            <span class="gauge-lbl cyan">GAS PRESSURE</span>
            <span id="gas-boost-tag" class="boost-tag">BOOST</span>
            <span id="gas-val" class="gauge-nums">100%</span>
          </div>
          <div class="gas-track">
            <div id="gas-bar-fill" class="gas-fill"></div>
            <div class="gauge-ticks"></div>
          </div>
        </div>

        <div class="gear-row">
          <div class="gauge-head">
            <span class="gauge-lbl gold">BLADE EDGE</span>
            <span id="blade-swap-hint" class="swap-hint">[R] 刃換装!!</span>
            <span id="blade-val" class="gauge-nums">100%</span>
          </div>
          <div class="blade-track">
            <div id="blade-bar-fill" class="blade-fill"></div>
            <div class="gauge-ticks"></div>
          </div>
          <div id="spare-blades" class="spare-blades">
            <span class="blade-slot active"></span>
            <span class="blade-slot active"></span>
            <span class="blade-slot active"></span>
            <span class="blade-slot active"></span>
            <span class="blade-slot active"></span>
          </div>
        </div>

        <div class="gear-row ult-row">
          <div class="gauge-head">
            <span class="gauge-lbl crimson">SKY TEMPEST</span>
            <span id="ult-val" class="gauge-nums">0%</span>
          </div>
          <div class="ult-track"><div id="ult-bar-fill" class="ult-fill"></div></div>
        </div>
      </div>
    </div>
  `;

  // Cache all DOM elements once for zero-allocation 60FPS updates
  els.missionName = document.getElementById('hud-mission-name');
  els.waveBadge = document.getElementById('hud-wave-badge');
  els.remTitans = document.getElementById('hud-rem-titans');
  els.timer = document.getElementById('hud-timer');
  els.lv = document.getElementById('hud-lv');
  els.expBar = document.getElementById('hud-exp-bar');
  els.matIron = document.getElementById('hud-mat-iron');
  els.matCrystal = document.getElementById('hud-mat-crystal');
  els.matCore = document.getElementById('hud-mat-core');

  els.bossHud = document.getElementById('boss-hud');
  els.bossName = document.getElementById('boss-name');
  els.bossTag = document.getElementById('boss-tag');
  els.bossHpTrail = document.getElementById('boss-hp-trail');
  els.bossHpFill = document.getElementById('boss-hp-fill');
  els.bossHpText = document.getElementById('boss-hp-text');

  els.banner = document.getElementById('action-banner');
  els.bannerTitle = document.getElementById('banner-title');
  els.bannerSub = document.getElementById('banner-sub');

  els.speed = document.getElementById('hud-speed');
  els.speedBar = document.getElementById('hud-speed-bar');
  els.atkMul = document.getElementById('hud-atk-mul');
  els.killfeed = document.getElementById('killfeed');
  els.speedlines = document.getElementById('speedlines');

  els.reticle = document.getElementById('odm-reticle');
  els.retL = document.getElementById('ret-l');
  els.retR = document.getElementById('ret-r');
  els.retDist = document.getElementById('ret-dist');

  els.sweetRing = document.getElementById('sweet-ring');
  els.sweetLabel = document.getElementById('sweet-label');

  els.lockMarker = document.getElementById('lock-on-marker');
  els.lockPartName = document.getElementById('lock-part-name');
  els.lockDist = document.getElementById('lock-dist');
  els.lockHpFill = document.getElementById('lock-hp-fill');
  els.lockStateTag = document.getElementById('lock-state-tag');

  els.dangerAlert = document.getElementById('danger-alert');
  els.resupplyAlert = document.getElementById('resupply-alert');

  els.hpPanel = document.getElementById('hp-panel');
  els.hpVal = document.getElementById('hp-val');
  els.hpMax = document.getElementById('hp-max');
  els.hpBar = document.getElementById('hp-bar-fill');

  els.gasVal = document.getElementById('gas-val');
  els.gasBar = document.getElementById('gas-bar-fill');
  els.gasBoostTag = document.getElementById('gas-boost-tag');

  els.bladeVal = document.getElementById('blade-val');
  els.bladeBar = document.getElementById('blade-bar-fill');
  els.bladeSwapHint = document.getElementById('blade-swap-hint');
  els.spareSlots = Array.from(document.querySelectorAll('#spare-blades .blade-slot'));

  els.ultVal = document.getElementById('ult-val');
  els.ultBar = document.getElementById('ult-bar-fill');

  els.skillSpiral = document.getElementById('skill-spiral');
  els.cdSpiral = document.getElementById('cd-spiral');
  els.cdTxtSpiral = document.getElementById('cd-txt-spiral');

  els.skillFlash = document.getElementById('skill-flash');
  els.cdFlash = document.getElementById('cd-flash');
  els.cdTxtFlash = document.getElementById('cd-txt-flash');

  els.skillUlt = document.getElementById('skill-ult');
  els.cdUlt = document.getElementById('cd-ult');
  els.cdTxtUlt = document.getElementById('cd-txt-ult');

  els.wepSlots = WEAPON_SPECS.map((w) => document.getElementById(`wep-slot-${w.idx}`));
  els.wepLvs = WEAPON_SPECS.map((w) => document.getElementById(`wep-lv-${w.idx}`));
  els.wepSubs = WEAPON_SPECS.map((w) => document.getElementById(`wep-sub-${w.idx}`));

  const radarCanvas = document.getElementById('radar');
  radarCtx = radarCanvas ? radarCanvas.getContext('2d') : null;

  // Bind HUD interactive controls
  document.getElementById('btn-hud-bgm')?.addEventListener('click', (e) => {
    e.stopPropagation();
    handlers.onToggleBgm?.();
  });
  document.getElementById('btn-hud-forge')?.addEventListener('click', (e) => {
    e.stopPropagation();
    handlers.onOpenForge?.(false);
  });
  document.getElementById('btn-hud-pause')?.addEventListener('click', (e) => {
    e.stopPropagation();
    handlers.onTogglePause?.();
  });

  els.wepSlots.forEach((btn, idx) => {
    btn?.addEventListener('click', (e) => {
      e.stopPropagation();
      handlers.onSelectWeapon?.(idx);
    });
  });

  els.skillSpiral?.addEventListener('click', (e) => {
    e.stopPropagation();
    handlers.onTriggerSkill?.('spiral');
  });
  els.skillFlash?.addEventListener('click', (e) => {
    e.stopPropagation();
    handlers.onTriggerSkill?.('flash');
  });
  els.skillUlt?.addEventListener('click', (e) => {
    e.stopPropagation();
    handlers.onTriggerSkill?.('ult');
  });
}

function drawRadar(state) {
  if (!radarCtx) return;
  const ctx = radarCtx;
  const w = 148;
  const h = 148;
  const cx = 74;
  const cy = 74;
  const rad = 66;
  const range = 165;
  const scale = rad / range;

  ctx.clearRect(0, 0, w, h);

  // Dark obsidian circular backing
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, rad, 0, Math.PI * 2);
  ctx.clip();

  const bgGrad = ctx.createRadialGradient(cx, cy, 4, cx, cy, rad);
  bgGrad.addColorStop(0, 'rgba(14, 24, 38, 0.88)');
  bgGrad.addColorStop(1, 'rgba(6, 9, 16, 0.94)');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, w, h);

  // Concentric range rings & crosshairs (Survey Corps brass & steel aesthetic)
  ctx.strokeStyle = 'rgba(212, 174, 106, 0.20)';
  ctx.lineWidth = 1;
  for (let r = 22; r <= 66; r += 22) {
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.moveTo(cx, cy - rad);
  ctx.lineTo(cx, cy + rad);
  ctx.moveTo(cx - rad, cy);
  ctx.lineTo(cx + rad, cy);
  ctx.stroke();

  // Subtle sweeping radar cone
  const sweepAngle = (state.elapsedTime * 1.6) % (Math.PI * 2);
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.arc(cx, cy, rad, sweepAngle - 0.35, sweepAngle);
  ctx.closePath();
  ctx.fillStyle = 'rgba(212, 174, 106, 0.08)';
  ctx.fill();

  const px = state.player.x;
  const pz = state.player.z;
  const sinY = Math.sin(state.camYaw);
  const cosY = Math.cos(state.camYaw);

  // Helper: project world (wx, wz) relative to player & camera yaw
  // Camera forward = (-sinY, -cosY), Camera right = (cosY, -sinY)
  // Radar X = cx + rgt * scale, Radar Y = cy - fwd * scale

  // Walled City boundary circle
  const wallDx = -px;
  const wallDz = -pz;
  const wallRgt = wallDx * cosY - wallDz * sinY;
  const wallFwd = -wallDx * sinY - wallDz * cosY;
  ctx.strokeStyle = 'rgba(255, 214, 0, 0.34)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(cx + wallRgt * scale, cy - wallFwd * scale, CITY_R * scale, 0, Math.PI * 2);
  ctx.stroke();

  // Nearby non-wall buildings (lightweight architectural footprints)
  ctx.fillStyle = 'rgba(148, 178, 210, 0.22)';
  const buildings = state.buildings;
  for (let i = 0; i < buildings.length; i++) {
    const b = buildings[i];
    if (b.isWall) continue;
    const bx = (b.minX + b.maxX) * 0.5 - px;
    const bz = (b.minZ + b.maxZ) * 0.5 - pz;
    if (bx * bx + bz * bz > range * range) continue;
    const rgt = bx * cosY - bz * sinY;
    const fwd = -bx * sinY - bz * cosY;
    const rx = cx + rgt * scale;
    const ry = cy - fwd * scale;
    const bw = Math.max(2, (b.maxX - b.minX) * scale);
    const bh = Math.max(2, (b.maxZ - b.minZ) * scale);
    ctx.fillRect(rx - bw * 0.5, ry - bh * 0.5, bw, bh);
  }

  // Resupply depots (bright cyan/emerald diamonds)
  const spots = state.resupplySpots;
  for (let i = 0; i < spots.length; i++) {
    const s = spots[i];
    const dx = s.x - px;
    const dz = s.z - pz;
    const rgt = dx * cosY - dz * sinY;
    const fwd = -dx * sinY - dz * cosY;
    const rx = cx + rgt * scale;
    const ry = cy - fwd * scale;
    ctx.fillStyle = '#00f0b5';
    ctx.beginPath();
    ctx.moveTo(rx, ry - 4);
    ctx.lineTo(rx + 4, ry);
    ctx.lineTo(rx, ry + 4);
    ctx.lineTo(rx - 4, ry);
    ctx.closePath();
    ctx.fill();
  }

  // Titans
  const lockedTitan = state.lockState?.active ? state.lockState.titan : null;
  const titans = state.titans;
  for (let i = 0; i < titans.length; i++) {
    const t = titans[i];
    if (!t.alive) continue;
    const dx = t.x - px;
    const dz = t.z - pz;
    let rgt = dx * cosY - dz * sinY;
    let fwd = -dx * sinY - dz * cosY;
    const distSq = rgt * rgt + fwd * fwd;
    const maxWorld = range - 8;
    if (distSq > maxWorld * maxWorld) {
      const inv = maxWorld / Math.sqrt(distSq);
      rgt *= inv;
      fwd *= inv;
    }
    const rx = cx + rgt * scale;
    const ry = cy - fwd * scale;

    if (t.kind === 'armored') {
      ctx.fillStyle = '#ffd600';
      ctx.strokeStyle = '#ff2a4b';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(rx, ry - 6);
      ctx.lineTo(rx + 5.5, ry);
      ctx.lineTo(rx, ry + 6);
      ctx.lineTo(rx - 5.5, ry);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else {
      ctx.fillStyle =
        t.kind === 'abnormal' ? '#ff6a00' : t.kind === 'thrower' ? '#d946ef' : '#ff2a4b';
      ctx.beginPath();
      ctx.arc(rx, ry, 3.8, 0, Math.PI * 2);
      ctx.fill();
    }

    if (t === lockedTitan) {
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(rx, ry, 7.5, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  // Player directional chevron at center (pointing UP)
  ctx.fillStyle = '#f3efe6';
  ctx.strokeStyle = '#091018';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(cx, cy - 6.5);
  ctx.lineTo(cx + 5, cy + 5);
  ctx.lineTo(cx, cy + 2);
  ctx.lineTo(cx - 5, cy + 5);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.restore();

  // Crisp outer radar ring (antique brass)
  ctx.strokeStyle = 'rgba(212, 174, 106, 0.55)';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.arc(cx, cy, rad, 0, Math.PI * 2);
  ctx.stroke();
}

export function updateHUD(state, spdKmh, camera) {
  if (!els.speed) return;

  const P = state.player;
  const stageDef = STAGE_DEFS[(state.selectedStage || 1) - 1] || STAGE_DEFS[0];

  // Mission Header
  els.missionName.textContent = stageDef.name;
  els.waveBadge.textContent = `WAVE ${state.wave}/3`;
  let aliveCount = 0;
  for (let i = 0; i < state.titans.length; i++) {
    if (state.titans[i].alive) aliveCount++;
  }
  els.remTitans.textContent = `残存 ${aliveCount}体`;
  els.timer.textContent = fmtTime(state.missionTime);

  els.lv.textContent = `LV.${state.prog.level}`;
  const expPct = Math.min(100, Math.max(0, (state.prog.exp / Math.max(1, state.prog.expToNext)) * 100));
  els.expBar.style.width = `${expPct.toFixed(1)}%`;

  els.matIron.textContent = state.prog.mats.iron;
  els.matCrystal.textContent = state.prog.mats.crystal;
  els.matCore.textContent = state.prog.mats.core;

  // Airspeedometer & Dynamic Slash Multiplier
  const speedInt = Math.round(spdKmh);
  els.speed.textContent = speedInt;
  const spdPct = Math.min(100, (spdKmh / 215) * 100);
  els.speedBar.style.width = `${spdPct.toFixed(1)}%`;

  const slashMul = Math.min(4.5, 1.0 + Math.max(0, spdKmh - 20) / 55);
  els.atkMul.textContent = `斬撃 x${slashMul.toFixed(1)}`;
  els.atkMul.classList.toggle('tier-high', slashMul >= 2.2 && slashMul < 3.4);
  els.atkMul.classList.toggle('tier-max', slashMul >= 3.4);

  // Anime Radial Speedlines (> 95 km/h)
  if (els.speedlines) {
    const slOpacity = spdKmh > 95 ? Math.min(0.82, (spdKmh - 95) / 135) : 0;
    els.speedlines.style.opacity = slOpacity.toFixed(3);
  }

  // Vitality HP
  const hpPct = Math.max(0, Math.min(100, (P.hp / Math.max(1, P.maxHp)) * 100));
  els.hpVal.textContent = Math.ceil(P.hp);
  els.hpMax.textContent = P.maxHp;
  els.hpBar.style.width = `${hpPct.toFixed(1)}%`;
  els.hpPanel.classList.toggle('low-hp', hpPct < 30);

  // Gas Pressure
  const gasPct = Math.max(0, Math.min(100, (P.gas / Math.max(1, P.maxGas)) * 100));
  els.gasVal.textContent = `${Math.round(gasPct)}%`;
  els.gasBar.style.width = `${gasPct.toFixed(1)}%`;
  els.gasBar.classList.toggle('low', gasPct < 22);
  const isBoosting = !!(
    state.keys['Space'] &&
    P.gas > 0.5 &&
    (!P.onGround || P.wireL.active || P.wireR.active)
  );
  els.gasBoostTag.classList.toggle('active', isBoosting);

  // Blade Durability & Spare Slots
  const bladePct = Math.max(0, Math.min(100, P.bladeDur));
  els.bladeVal.textContent = `${Math.round(bladePct)}%`;
  els.bladeBar.style.width = `${bladePct.toFixed(1)}%`;
  els.bladeBar.classList.toggle('low', bladePct < 25);
  els.bladeSwapHint.classList.toggle('visible', bladePct < 25 && P.spareBlades > 0);

  if (P.spareBlades !== lastSpareCount) {
    lastSpareCount = P.spareBlades;
    for (let i = 0; i < els.spareSlots.length; i++) {
      els.spareSlots[i].classList.toggle('active', i < P.spareBlades);
    }
  }

  // Ultimate Gauge
  const ultPct = Math.max(0, Math.min(100, P.ult));
  els.ultVal.textContent = ultPct >= 100 ? 'MAX [V]!!' : `${Math.floor(ultPct)}%`;
  els.ultBar.style.width = `${ultPct.toFixed(1)}%`;
  els.ultBar.classList.toggle('ready', ultPct >= 100);

  // Skill Cooldowns
  const spiralCd = Math.max(0, P.spiralCd || 0);
  const spiralPct = Math.min(100, (spiralCd / 5.5) * 100);
  els.cdSpiral.style.height = `${spiralPct.toFixed(1)}%`;
  els.cdTxtSpiral.textContent = spiralCd > 0.05 ? `${spiralCd.toFixed(1)}s` : 'READY';
  els.skillSpiral.classList.toggle('ready', spiralCd <= 0.05);

  const flashCd = Math.max(0, P.flashCd || 0);
  const flashPct = Math.min(100, (flashCd / 10.0) * 100);
  els.cdFlash.style.height = `${flashPct.toFixed(1)}%`;
  els.cdTxtFlash.textContent = flashCd > 0.05 ? `${flashCd.toFixed(1)}s` : 'READY';
  els.skillFlash.classList.toggle('ready', flashCd <= 0.05);

  const ultReady = ultPct >= 100;
  els.cdUlt.style.height = `${(100 - ultPct).toFixed(1)}%`;
  els.cdTxtUlt.textContent = P.ultTimer > 0 ? 'ACTIVE!!' : ultReady ? 'MAX!!' : `${Math.floor(ultPct)}%`;
  els.skillUlt.classList.toggle('ready', ultReady || P.ultTimer > 0);

  // Sync Weapon Dock if weapon or spear count changed
  if (P.weapon !== lastWeaponIdx || P.spears !== lastSpearCount) {
    syncWeaponDock(state);
  }

  // Dynamic Center Reticle
  const preview = state.hookPreview;
  const hookedAny = P.wireL.active || P.wireR.active;
  els.reticle.classList.toggle('hook-locked', hookedAny);
  els.reticle.classList.toggle('hook-titan', Boolean(preview && preview.titan));
  els.reticle.classList.toggle('hook-building', Boolean(preview && !preview.titan));

  els.retL.classList.toggle('active', P.wireL.active);
  els.retL.classList.toggle('preview', !P.wireL.active && Boolean(preview));
  els.retR.classList.toggle('active', P.wireR.active);
  els.retR.classList.toggle('preview', !P.wireR.active && Boolean(preview));
  els.retDist.textContent = preview && preview.dist ? `${Math.round(preview.dist)}m` : '';

  // Sweet-Spot Timing Ring
  const sw = state.sweetSpot;
  if (sw && sw.visible) {
    els.sweetRing.classList.add('visible');
    els.sweetRing.classList.toggle('in-sweet', Boolean(sw.inSweet));
    els.sweetRing.classList.toggle('behind', Boolean(sw.behind));
    const scale = Math.max(0.7, Math.min(2.05, sw.ratio ?? 1));
    els.sweetRing.style.transform = `translate(-50%, -50%) scale(${scale.toFixed(3)})`;
    els.sweetLabel.textContent = sw.inSweet ? (sw.behind ? 'NAPE CLEAVE!!' : 'STRIKE!') : '';
  } else {
    els.sweetRing.classList.remove('visible', 'in-sweet', 'behind');
  }

  // 3D-Projected Lock-On Marker
  const lk = state.lockState;
  if (lk && lk.active && lk.titan && lk.titan.alive && camera) {
    const t = lk.titan;
    const partKey = lk.partKey || 'nape';
    resolveTitanPartPos(t, partKey, _partVec);
    const dist = Math.hypot(_partVec.x - P.x, _partVec.y - (P.y + 1.2), _partVec.z - P.z);

    _projVec.copy(_partVec).project(camera);
    const onScreen =
      _projVec.z > -1 &&
      _projVec.z < 1 &&
      Math.abs(_projVec.x) <= 1.06 &&
      Math.abs(_projVec.y) <= 1.06;

    if (onScreen) {
      const sx = (_projVec.x * 0.5 + 0.5) * window.innerWidth;
      const sy = (-_projVec.y * 0.5 + 0.5) * window.innerHeight;
      els.lockMarker.classList.add('visible');
      els.lockMarker.classList.toggle('is-nape', partKey === 'nape');
      els.lockMarker.style.transform = `translate3d(${sx.toFixed(1)}px, ${sy.toFixed(1)}px, 0) translate(-50%, -50%)`;
      els.lockPartName.textContent = PART_NAMES_JP[partKey] || partKey.toUpperCase();
      els.lockDist.textContent = `${Math.round(dist)}m`;

      const partObj = t.parts?.[partKey];
      let pct = 100;
      let tag = '';
      if (partObj && typeof partObj.hp === 'number' && typeof partObj.maxHp === 'number') {
        pct = Math.max(0, Math.min(100, (partObj.hp / Math.max(1, partObj.maxHp)) * 100));
        if (partObj.broken) tag = 'BROKEN';
      } else {
        pct = Math.max(0, Math.min(100, (t.hp / Math.max(1, t.maxHp || 100)) * 100));
      }
      if (t.kind === 'armored' && (t.armorHp > 0 || t.armored) && partKey === 'nape') {
        tag = 'ARMOR [2:雷槍]';
      }
      els.lockHpFill.style.width = `${pct.toFixed(1)}%`;
      els.lockStateTag.textContent = tag;
    } else {
      els.lockMarker.classList.remove('visible');
    }
  } else {
    els.lockMarker.classList.remove('visible');
  }

  // Danger & Resupply Alerts
  els.dangerAlert.classList.toggle('visible', Boolean(state.nearDanger));
  els.resupplyAlert.classList.toggle('visible', Boolean(state.resupplied));

  // Smooth Boss Trail Catchup
  if (els.bossHud && !els.bossHud.classList.contains('hidden')) {
    const curFill = parseFloat(els.bossHpFill.style.width) || 0;
    if (bossTrailPct > curFill) {
      bossTrailPct = Math.max(curFill, bossTrailPct - 0.55);
      els.bossHpTrail.style.width = `${bossTrailPct.toFixed(1)}%`;
    }
  }

  // Tactical Radar
  drawRadar(state);
}

export function updateBossHUD(titan) {
  if (!els.bossHud || !titan) return;
  if (!titan.alive) {
    hideBossHUD();
    return;
  }

  els.bossHud.classList.remove('hidden');
  const maxHp = Math.max(1, titan.maxHp || 1200);
  const hp = Math.max(0, titan.hp || 0);
  const pct = Math.max(0, Math.min(100, (hp / maxHp) * 100));

  els.bossName.textContent = titan.name || '鎧の巨像 // ARMORED TITAN';
  els.bossHpFill.style.width = `${pct.toFixed(1)}%`;
  if (pct > bossTrailPct) {
    bossTrailPct = pct;
    els.bossHpTrail.style.width = `${pct.toFixed(1)}%`;
  }
  els.bossHpText.textContent = `${Math.ceil(hp)} / ${Math.ceil(maxHp)}`;

  const armored = Boolean((titan.armorHp && titan.armorHp > 0) || titan.armored);
  els.bossTag.textContent = armored ? '硬質装甲 ACTIVE' : '装甲破壊 EXPOSED!!';
  els.bossTag.classList.toggle('broken', !armored);
}

export function hideBossHUD() {
  if (!els.bossHud) return;
  els.bossHud.classList.add('hidden');
  bossTrailPct = 100;
}

export function addKillfeed(text) {
  if (!els.killfeed || !text) return;
  const item = document.createElement('div');
  item.className = 'kf-item';
  item.textContent = text;
  els.killfeed.prepend(item);

  // Strict AAA cap: max 2 sleek lines so combat view stays unobstructed!
  while (els.killfeed.children.length > 2) {
    els.killfeed.lastElementChild?.remove();
  }

  window.setTimeout(() => {
    item.classList.add('fade-out');
    window.setTimeout(() => item.remove(), 300);
  }, 2400);
}

export function showBanner(title, sub = '', durMs = 1800) {
  if (!els.banner) return;
  els.bannerTitle.textContent = title || '';
  els.bannerSub.textContent = sub || '';
  els.banner.classList.remove('active');
  // Force reflow to restart CSS slam animation
  void els.banner.offsetWidth;
  els.banner.classList.add('active');

  if (bannerTimer) window.clearTimeout(bannerTimer);
  bannerTimer = window.setTimeout(() => {
    els.banner?.classList.remove('active');
  }, durMs);
}

export function showCutIn(title, sub = '', durMs = 1600) {
  const cutin = document.getElementById('cutin-banner');
  const titleEl = document.getElementById('cutin-title');
  const subEl = document.getElementById('cutin-sub');
  if (!cutin) return;

  if (titleEl) titleEl.textContent = title || '';
  if (subEl) subEl.textContent = sub || '';

  cutin.classList.remove('active');
  void cutin.offsetWidth;
  cutin.classList.add('active');

  if (cutInTimer) window.clearTimeout(cutInTimer);
  cutInTimer = window.setTimeout(() => {
    cutin.classList.remove('active');
  }, durMs);
}

export function spawnOno(text, cls = 'gold', xPct = 68, yPct = 30) {
  const layer = document.getElementById('fx-layer');
  if (!layer || !text) return;

  // Keep at most 2 crisp onomatopoeia elements on screen so view is never cluttered
  const existing = layer.querySelectorAll('.ono-pop');
  if (existing.length >= 2) existing[0].remove();

  const el = document.createElement('div');
  el.className = `ono-pop ono-${cls}`;
  el.textContent = text;
  const safeX = Math.max(18, Math.min(82, xPct + (Math.random() - 0.5) * 4));
  const safeY = Math.max(16, Math.min(54, yPct + (Math.random() - 0.5) * 4));
  const tilt = (Math.random() - 0.5) * 12;
  el.style.left = `${safeX}%`;
  el.style.top = `${safeY}%`;
  el.style.setProperty('--ono-rot', `${tilt.toFixed(1)}deg`);

  layer.appendChild(el);
  window.setTimeout(() => el.remove(), 680);
}

export function popDmg(worldPos, text, cls = 'white', camera = null) {
  const layer = document.getElementById('fx-layer');
  if (!layer || text === undefined || text === null) return;

  let sx = window.innerWidth * 0.5 + (Math.random() - 0.5) * 50;
  let sy = window.innerHeight * 0.38 + (Math.random() - 0.5) * 32;

  if (worldPos && camera) {
    _projVec.set(worldPos.x, worldPos.y, worldPos.z).project(camera);
    if (_projVec.z >= 1 || _projVec.z <= -1) return;
    sx = (_projVec.x * 0.5 + 0.5) * window.innerWidth + (Math.random() - 0.5) * 20;
    sy = (-_projVec.y * 0.5 + 0.5) * window.innerHeight + (Math.random() - 0.5) * 18;
  }

  // Strict HUD Safe-Zone clamp so damage popups NEVER overlap bottom weapon/skill HUD!
  sx = Math.max(90, Math.min(window.innerWidth - 90, sx));
  sy = Math.max(window.innerHeight * 0.14, Math.min(window.innerHeight * 0.66, sy));

  const el = document.createElement('div');
  el.className = `dmg-pop dmg-${cls}`;
  el.textContent = String(text);
  el.style.left = `${sx.toFixed(1)}px`;
  el.style.top = `${sy.toFixed(1)}px`;

  layer.appendChild(el);
  window.setTimeout(() => el.remove(), 780);
}

export function triggerImpactFrame(ms = 75, state = null) {
  if (state) {
    state.impactTimer = Math.max(state.impactTimer || 0, ms / 1000);
  }
  const el = document.getElementById('fx-impact');
  if (!el) return;
  el.style.opacity = '1';
  if (impactTimeout) window.clearTimeout(impactTimeout);
  impactTimeout = window.setTimeout(() => {
    el.style.opacity = '0';
  }, ms);
}

export function flashOverlay(id, durMs = 260, peakOpacity = 0.85) {
  const el = document.getElementById(id);
  if (!el) return;
  el.style.transition = 'none';
  el.style.opacity = String(peakOpacity);

  const prev = overlayTimers.get(id);
  if (prev) window.clearTimeout(prev);

  // Next frame fade out cleanly
  requestAnimationFrame(() => {
    el.style.transition = `opacity ${Math.max(80, durMs)}ms ease-out`;
    el.style.opacity = '0';
  });

  const t = window.setTimeout(() => {
    el.style.opacity = '0';
    overlayTimers.delete(id);
  }, durMs + 50);
  overlayTimers.set(id, t);
}

export function syncWeaponDock(state) {
  if (!els.wepSlots || !state) return;
  const P = state.player;
  lastWeaponIdx = P.weapon;
  lastSpearCount = P.spears;

  WEAPON_SPECS.forEach((w, idx) => {
    const slot = els.wepSlots[idx];
    const lvEl = els.wepLvs[idx];
    const subEl = els.wepSubs[idx];
    if (!slot) return;

    const unlocked = Boolean(state.prog.unlocked[idx]);
    slot.classList.toggle('active', P.weapon === idx && unlocked);
    slot.classList.toggle('locked', !unlocked);

    if (lvEl) {
      lvEl.textContent = unlocked ? `LV.${state.prog.wepLv[idx] || 1}` : 'LOCK';
    }
    if (subEl) {
      if (!unlocked) {
        subEl.textContent = '[B] 製造';
      } else if (idx === 1) {
        subEl.textContent = `${P.spears} / ${P.maxSpears}`;
      } else if (idx === 2) {
        subEl.textContent = '重斬撃';
      } else {
        subEl.textContent = '高速連撃';
      }
    }
  });
}

export function syncBgmButtons(isOn) {
  const label = isOn ? 'BGM ON' : 'BGM OFF';
  ['btn-hud-bgm', 'btn-title-bgm', 'btn-pause-bgm'].forEach((id) => {
    const btn = document.getElementById(id);
    if (!btn) return;
    btn.textContent = label;
    btn.classList.toggle('bgm-off', !isOn);
  });
}
