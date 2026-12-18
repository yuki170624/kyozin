import * as THREE from 'three';
import { CITY_R, STAGE_DEFS, WEAPON_SPECS, SQUAD_ROSTER, getSpeedDamageMultiplier } from '../core/config.js';
import { fmtTime } from './screens.js';

const _projVec = new THREE.Vector3();
const _partVec = new THREE.Vector3();

const PART_NAMES_JP = {
  nape: 'うなじ',
  legs: '脚部',
  arms: '腕部',
};

const VOXEL_CALLOUT_MAP = {
  'ゴゴゴゴ!!': '▲ BOSS ALERT',
  '討伐!!': '★ COLOSSUS SLAIN',
  '粉砕!!': '◆ ARMOR BREAK',
  'バキィッ!!': '▼ LEG BREAK',
  '両断!!': '▼ ARM SEVERED',
  'ドゴォン!!': '■ SPEAR BLAST',
  'ガキン!!': '✕ ARMORED',
  '浅い!!': '△ SHALLOW HIT',
  'ズバッ!!': '◆ NAPE CLEAVE',
  '斬!!': '◇ SLASH',
  'ギュルルルッ!!': '◈ SPIRAL RUSH',
  '閃光!!': '✦ FLASH SIGNAL',
  '過給噴射!!': '★ OVERDRIVE',
  '蒼穹乱舞!!': '★ OVERDRIVE',
  '見切った!!': '⚡ JUST EVADE',
  'ドォン!!': '⚠ TITAN IMPACT',
  '捕食危機!!': '⚠ GRABBED!!',
  'ワイヤー掴み!!': '⚠ WIRE SNATCH!!',
  '叩き落とし!!': '▼ SLAMMED DOWN!!',
  '脱出!!': '◆ ESCAPED!!',
  '切断!!': '◆ WIRE CUT!!',
  '救出成功!!': '★ SQUAD RESCUE!!',
  '蘇生完了!!': '✚ ALLY REVIVED!!',
  '引き裂き!!': '✕ CLAW REND',
  '地砕き!!': '◆ EARTH SHATTER',
  '貫通!!': '▲ CRYSTAL SPIKE',
};

const els = {};
let radarCtx = null;
let radarBgCanvas = null;
let lastRadarDrawMs = 0;

let bannerTimer = null;
let cutInTimer = null;
let impactTimeout = null;
let hitMarkerTimer = null;
let hitDirTimer = null;
const overlayTimers = new Map();

const STYLE_TIERS = [
  { min: 0, rank: 'D', label: 'DISPATCH', cls: 'st-D' },
  { min: 70, rank: 'C', label: 'CRUISING', cls: 'st-C' },
  { min: 155, rank: 'B', label: 'BLITZ', cls: 'st-B' },
  { min: 255, rank: 'A', label: 'ACE SCOUT', cls: 'st-A' },
  { min: 375, rank: 'S', label: 'SAVAGE', cls: 'st-S' },
  { min: 510, rank: 'SS', label: 'SUPERSONIC', cls: 'st-SS' },
  { min: 640, rank: 'SSS', label: 'APEX SLAYER', cls: 'st-SSS' },
];

export function getStyleTier(points = 0) {
  let cur = STYLE_TIERS[0];
  let nextMin = STYLE_TIERS[1].min;
  for (let i = 0; i < STYLE_TIERS.length; i++) {
    if (points >= STYLE_TIERS[i].min) {
      cur = STYLE_TIERS[i];
      nextMin = STYLE_TIERS[i + 1] ? STYLE_TIERS[i + 1].min : 760;
    }
  }
  const pct = Math.max(0, Math.min(100, ((points - cur.min) / Math.max(1, nextMin - cur.min)) * 100));
  return { ...cur, pct };
}

let bossHpPct = 100;
let bossTrailPct = 100;
let lastWeaponIdx = -1;
let lastSpearCount = -1;
let lastSpareCount = -1;

const uiCache = {
  missionName: '',
  remText: '',
  timerText: '',
  speedInt: -1,
  spdW: '',
  atkMulText: '',
  slOp: '',
  hpVal: -1,
  hpMax: -1,
  hpW: '',
  gasText: '',
  gasW: '',
  bladeText: '',
  bladeW: '',
  ultText: '',
  ultW: '',
  spiralH: '',
  spiralTxt: '',
  flashH: '',
  flashTxt: '',
  ultH: '',
  ultCdTxt: '',
  retDist: '',
  sweetLbl: '',
  fpsText: '',
  styleRank: '',
  styleCombo: -1,
  styleW: '',
  styleAct: '',
  allyStatuses: ['', '', ''],
};

function setTextIfChanged(el, key, val) {
  if (!el || uiCache[key] === val) return;
  uiCache[key] = val;
  el.textContent = val;
}

function setWidthIfChanged(el, key, val) {
  if (!el || uiCache[key] === val) return;
  uiCache[key] = val;
  el.style.width = val;
}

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
  const sc = titan.sc || 1;
  const yaw = titan.yaw || 0;
  const baseY = titan.y || 0;
  if (partKey === 'legs') {
    outVec.set(titan.x, baseY + 3.6 * sc, titan.z);
  } else if (partKey === 'arms') {
    outVec.set(titan.x + Math.cos(yaw) * 1.6 * sc, baseY + 8.8 * sc, titan.z - Math.sin(yaw) * 1.6 * sc);
  } else {
    outVec.set(titan.x - Math.sin(yaw) * 0.9 * sc, baseY + 12.6 * sc, titan.z - Math.cos(yaw) * 0.9 * sc);
  }
  return outVec;
}

function buildRadarBackdrop(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  if (!ctx) return c;

  const cx = w * 0.5;
  const cy = h * 0.5;
  const r = Math.min(cx, cy) - 3;

  // Deep radial tactical dial background (zero runtime cost — cached once!)
  const bgGrad = ctx.createRadialGradient(cx, cy, 4, cx, cy, r);
  bgGrad.addColorStop(0, '#132033');
  bgGrad.addColorStop(0.65, '#0b121e');
  bgGrad.addColorStop(1, '#070b13');
  ctx.fillStyle = bgGrad;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();

  // Subtle forward field-of-view radar cone
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.arc(cx, cy, r - 2, -Math.PI * 0.72, -Math.PI * 0.28);
  ctx.closePath();
  const fovGrad = ctx.createRadialGradient(cx, cy, 2, cx, cy, r);
  fovGrad.addColorStop(0, 'rgba(56, 217, 255, 0.20)');
  fovGrad.addColorStop(1, 'rgba(56, 217, 255, 0.02)');
  ctx.fillStyle = fovGrad;
  ctx.fill();
  ctx.restore();

  // Concentric range rings
  ctx.strokeStyle = 'rgba(148, 179, 214, 0.14)';
  ctx.lineWidth = 1;
  [0.33, 0.66, 0.98].forEach((f) => {
    ctx.beginPath();
    ctx.arc(cx, cy, r * f, 0, Math.PI * 2);
    ctx.stroke();
  });

  // Precision crosshair axes
  ctx.strokeStyle = 'rgba(242, 196, 90, 0.16)';
  ctx.beginPath();
  ctx.moveTo(cx, cy - r + 5);
  ctx.lineTo(cx, cy + r - 5);
  ctx.moveTo(cx - r + 5, cy);
  ctx.lineTo(cx + r - 5, cy);
  ctx.stroke();

  // Outer compass tick marks (12 divisions)
  ctx.strokeStyle = 'rgba(148, 179, 214, 0.28)';
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const inner = i % 3 === 0 ? r - 7 : r - 4;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * inner, cy + Math.sin(a) * inner);
    ctx.lineTo(cx + Math.cos(a) * (r - 1), cy + Math.sin(a) * (r - 1));
    ctx.stroke();
  }

  return c;
}

const WEAPON_ICONS_SVG = [
  // 0: Dual Blades
  `<svg class="wep-ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 19L19 5M15 5h4v4M19 19L5 5M9 5H5v4" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" fill="none"/></svg>`,
  // 1: Thunder Spear
  `<svg class="wep-ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20L17 7M13 6l5-1-1 5M7 13l4 4" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" fill="none"/></svg>`,
  // 2: Greatblade
  `<svg class="wep-ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 19l3-3m0 0l10-12 1 3-9 11-2-2zm-1-1l3 3" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" fill="none"/></svg>`,
];

export function initHUD(handlers = {}) {
  const hudEl = document.getElementById('hud');
  if (!hudEl) return;

  const squadRowsHtml = SQUAD_ROSTER.map(
    (m, i) => `
    <div id="sq-row-${i}" class="sq-row">
      <div class="sq-row-top">
        <i class="sq-dot" style="background:#${m.accent.toString(16).padStart(6, '0')}"></i>
        <span class="sq-name">${m.name}</span>
        <span id="sq-stat-${i}" class="sq-stat">展開中</span>
      </div>
      <div class="sq-hp-track"><div id="sq-hp-${i}" class="sq-hp-fill"></div></div>
    </div>
  `
  ).join('');

  const reviveMarkersHtml = SQUAD_ROSTER.map(
    (m, i) => `
    <div id="revive-marker-${i}" class="revive-3d-marker">
      <div class="rev-cross">✚</div>
      <div class="rev-tag">
        <span class="rev-name">${m.name} 要蘇生</span>
        <span id="rev-dist-${i}" class="rev-dist">0M</span>
      </div>
    </div>
  `
  ).join('');

  hudEl.innerHTML = `
    <!-- Top-Left Compact Voxel Squad Raid Card (Zero Level/Material Clutter!) -->
    <div id="mission-card" class="hud-plate">
      <div class="plate-inner">
        <div class="mission-row-top">
          <span id="hud-mission-name" class="mission-title">鎧の超巨像 討伐戦</span>
          <span id="hud-rem-titans" class="rem-badge">残存 3体</span>
        </div>
        <div class="mission-row-mid">
          <div class="timer-chip"><span class="chip-lbl">TIME</span><span id="hud-timer">00:00.0</span></div>
          <span id="hud-net-badge" class="hud-net-badge hidden">ROOM ----</span>
          <span class="hud-key-hint">[ESC] ﾒﾆｭｰ</span>
        </div>
        <div id="squad-hud-list" class="squad-hud-list">${squadRowsHtml}</div>
      </div>
    </div>

    <!-- Top-Center Voxel Boss Health Bar (Guaranteed zero overlap!) -->
    <div id="boss-hud" class="hidden">
      <div class="boss-header">
        <span id="boss-name" class="boss-name">鎧の超巨像</span>
        <span id="boss-tag" class="boss-tag">ARMOR</span>
        <span id="boss-hp-text" class="boss-hp-text">100%</span>
      </div>
      <div class="boss-bar-frame">
        <div id="boss-hp-trail" class="boss-hp-trail"></div>
        <div id="boss-hp-fill" class="boss-hp-fill"></div>
        <div class="boss-phase-mark" title="PHASE 2 狂乱覚醒ライン (50%)"></div>
        <div class="boss-bar-ticks"></div>
      </div>
    </div>

    <!-- Top-Center Voxel Action Banner -->
    <div id="action-banner">
      <div id="banner-title">RAID START</div>
      <div id="banner-sub">超巨像討伐戦</div>
    </div>

    <!-- Top-Right Perf Chip, Voxel Airspeedometer & Squad Comms Feed -->
    <div id="top-right-wrap">
      <div class="top-right-bar">
        <div id="perf-chip">
          <span id="hud-fps">60 FPS</span>
          <button id="btn-hud-quality" type="button" title="グラフィック品質切替">HIGH</button>
        </div>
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
      </div>
      <div id="style-card" class="style-card">
        <div class="style-top">
          <span id="style-rank" class="style-rank st-D">D</span>
          <div class="style-meta">
            <span id="style-title" class="style-title">DISPATCH</span>
            <span id="style-combo" class="style-combo">0 HIT</span>
          </div>
        </div>
        <div class="style-track"><div id="style-bar-fill" class="style-bar-fill"></div></div>
        <div id="style-action" class="style-action"></div>
      </div>
      <div id="killfeed"></div>
    </div>

    <!-- Center Precision Avionics ODM Reticle + Hit Marker + 3D Damage Direction Arc -->
    <div id="odm-reticle">
      <svg class="reticle-svg" viewBox="0 0 120 120" aria-hidden="true">
        <path id="ret-l" class="ret-arc" d="M 43 27 A 36 36 0 0 0 43 93" />
        <path id="ret-r" class="ret-arc" d="M 77 27 A 36 36 0 0 1 77 93" />
        <line class="ret-tick" x1="60" y1="44" x2="60" y2="51" />
        <line class="ret-tick" x1="60" y1="69" x2="60" y2="76" />
        <line class="ret-tick" x1="44" y1="60" x2="51" y2="60" />
        <line class="ret-tick" x1="69" y1="60" x2="76" y2="60" />
        <circle id="ret-dot" class="ret-dot" cx="60" cy="60" r="2.6" />
      </svg>
      <svg id="hit-marker" class="hit-marker" viewBox="0 0 64 64" aria-hidden="true">
        <line x1="14" y1="14" x2="25" y2="25" />
        <line x1="50" y1="14" x2="39" y2="25" />
        <line x1="14" y1="50" x2="25" y2="39" />
        <line x1="50" y1="50" x2="39" y2="39" />
      </svg>
      <div id="hit-dir-ring" class="hit-dir-ring" aria-hidden="true">
        <svg viewBox="0 0 180 180">
          <path d="M 54 16 A 80 80 0 0 1 126 16" fill="none" stroke="currentColor" stroke-width="6" stroke-linecap="round" />
        </svg>
      </div>
      <div id="ret-dist" class="ret-dist"></div>
    </div>

    <!-- Converging Voxel Sweet-Spot Cleave Frame -->
    <div id="sweet-ring">
      <div class="sweet-ring-circle"></div>
      <div id="sweet-label" class="sweet-label"></div>
    </div>

    <!-- 3D-Projected Voxel Lock-On Bracket -->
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
          <span id="lock-dist">24M</span>
        </div>
        <div class="lock-hp-track"><div id="lock-hp-fill"></div></div>
        <div id="lock-state-tag" class="lock-state-tag"></div>
      </div>
    </div>

    <!-- Center-Bottom Voxel Alerts, Hazard Struggle Panel & Proximity Revive Bar -->
    <div id="danger-alert">⚠ 危険 [SHIFT+方向] 回転回避!</div>
    <div id="resupply-alert">✦ 補給完了 ガス・刃・雷槍 全回復</div>

    <div id="hazard-panel" class="hidden">
      <div id="hazard-title" class="hazard-title">⚠ 巨人に掴まれた!!</div>
      <div id="hazard-sub" class="hazard-sub">[SPACE / 左クリック 連打] で指を斬って脱出!!</div>
      <div class="hazard-bars">
        <div class="hz-bar-row">
          <span>脱出</span>
          <div class="hz-track"><div id="hz-struggle-fill" class="hz-struggle-fill"></div></div>
        </div>
        <div class="hz-bar-row">
          <span>猶予</span>
          <div class="hz-track"><div id="hz-time-fill" class="hz-time-fill"></div></div>
        </div>
      </div>
    </div>

    <div id="revive-panel" class="hidden">
      <div class="revive-head">
        <span id="revive-label">✚ 仲間を蘇生中...</span>
        <span id="revive-pct">0%</span>
      </div>
      <div class="revive-track"><div id="revive-bar-fill" class="revive-bar-fill"></div></div>
    </div>

    ${reviveMarkersHtml}

    <!-- Bottom-Left Circular Tactical Radar & Vitality -->
    <div id="bottom-left-wrap">
      <div id="radar-frame">
        <canvas id="radar" width="144" height="144"></canvas>
        <div class="radar-label">RADAR</div>
      </div>
      <div id="hp-panel" class="hud-plate">
        <div class="plate-inner hp-inner">
          <div class="gauge-head">
            <span class="gauge-lbl">VITALITY</span>
            <span class="gauge-nums"><b id="hp-val">180</b> / <span id="hp-max">180</span></span>
          </div>
          <div class="hp-track"><div id="hp-bar-fill" class="hp-fill"></div></div>
        </div>
      </div>
    </div>

    <!-- Bottom-Center Voxel Skill Hotbar & 3-Weapon Dock (Zero LV Badges!) -->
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
          <span class="sk-name">過給噴射</span>
          <span id="cd-txt-ult" class="sk-cd-txt">0%</span>
        </button>
      </div>

      <div id="weapon-dock">
        ${WEAPON_SPECS.map(
          (w) => `
          <button id="wep-slot-${w.idx}" class="wep-card" type="button" data-weapon="${w.idx}">
            <span class="wep-key">${w.key}</span>
            ${WEAPON_ICONS_SVG[w.idx] || ''}
            <div class="wep-body">
              <span class="wep-name">${w.shortName}</span>
              <span id="wep-sub-${w.idx}" class="wep-sub">${w.idx === 1 ? '6 / 6' : w.idx === 2 ? '重斬撃' : '高速連撃'}</span>
            </div>
          </button>
        `
        ).join('')}
      </div>
    </div>

    <!-- Bottom-Right Voxel ODM Gear Telemetry -->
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
            <span id="blade-swap-hint" class="swap-hint">[R] 刃換装</span>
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
            <span class="gauge-lbl crimson">OVERDRIVE</span>
            <span id="ult-val" class="gauge-nums">0%</span>
          </div>
          <div class="ult-track"><div id="ult-bar-fill" class="ult-fill"></div></div>
        </div>
      </div>
    </div>
  `;

  els.missionName = document.getElementById('hud-mission-name');
  els.remTitans = document.getElementById('hud-rem-titans');
  els.timer = document.getElementById('hud-timer');
  els.netBadge = document.getElementById('hud-net-badge');
  els.squadList = document.getElementById('squad-hud-list');
  els.squadRows = SQUAD_ROSTER.map((_, i) => document.getElementById(`sq-row-${i}`));
  els.squadStats = SQUAD_ROSTER.map((_, i) => document.getElementById(`sq-stat-${i}`));
  els.squadHps = SQUAD_ROSTER.map((_, i) => document.getElementById(`sq-hp-${i}`));
  els.reviveMarkers = SQUAD_ROSTER.map((_, i) => document.getElementById(`revive-marker-${i}`));
  els.reviveDists = SQUAD_ROSTER.map((_, i) => document.getElementById(`rev-dist-${i}`));

  els.hazardPanel = document.getElementById('hazard-panel');
  els.hazardTitle = document.getElementById('hazard-title');
  els.hazardSub = document.getElementById('hazard-sub');
  els.hzStruggleFill = document.getElementById('hz-struggle-fill');
  els.hzTimeFill = document.getElementById('hz-time-fill');

  els.revivePanel = document.getElementById('revive-panel');
  els.reviveLabel = document.getElementById('revive-label');
  els.revivePct = document.getElementById('revive-pct');
  els.reviveBarFill = document.getElementById('revive-bar-fill');

  els.bossHud = document.getElementById('boss-hud');
  els.bossName = document.getElementById('boss-name');
  els.bossTag = document.getElementById('boss-tag');
  els.bossHpTrail = document.getElementById('boss-hp-trail');
  els.bossHpFill = document.getElementById('boss-hp-fill');
  els.bossHpText = document.getElementById('boss-hp-text');

  els.banner = document.getElementById('action-banner');
  els.bannerTitle = document.getElementById('banner-title');
  els.bannerSub = document.getElementById('banner-sub');

  els.fps = document.getElementById('hud-fps');
  els.btnQuality = document.getElementById('btn-hud-quality');
  els.speed = document.getElementById('hud-speed');
  els.speedBar = document.getElementById('hud-speed-bar');
  els.atkMul = document.getElementById('hud-atk-mul');
  els.killfeed = document.getElementById('killfeed');
  els.speedlines = document.getElementById('speedlines');

  els.reticle = document.getElementById('odm-reticle');
  els.retL = document.getElementById('ret-l');
  els.retR = document.getElementById('ret-r');
  els.retDist = document.getElementById('ret-dist');
  els.hitMarker = document.getElementById('hit-marker');
  els.hitDirRing = document.getElementById('hit-dir-ring');

  els.styleCard = document.getElementById('style-card');
  els.styleRank = document.getElementById('style-rank');
  els.styleTitle = document.getElementById('style-title');
  els.styleCombo = document.getElementById('style-combo');
  els.styleBar = document.getElementById('style-bar-fill');
  els.styleAction = document.getElementById('style-action');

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
  els.wepSubs = WEAPON_SPECS.map((w) => document.getElementById(`wep-sub-${w.idx}`));

  const radarCanvas = document.getElementById('radar');
  radarCtx = radarCanvas ? radarCanvas.getContext('2d') : null;
  radarBgCanvas = buildRadarBackdrop(144, 144);

  els.btnQuality?.addEventListener('click', (e) => {
    e.stopPropagation();
    handlers.onCycleQuality?.();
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

function drawVoxelRadar(state) {
  if (!radarCtx) return;
  const now = performance.now();
  if (now - lastRadarDrawMs < 40) return;
  lastRadarDrawMs = now;

  const ctx = radarCtx;
  const w = 144;
  const h = 144;
  const cx = 72;
  const cy = 72;
  const half = 65;
  const range = 165;
  const scale = half / range;

  ctx.clearRect(0, 0, w, h);
  if (radarBgCanvas) {
    ctx.drawImage(radarBgCanvas, 0, 0);
  }

  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, half + 2, 0, Math.PI * 2);
  ctx.clip();

  const px = state.player.x;
  const pz = state.player.z;
  const sinY = Math.sin(state.camYaw);
  const cosY = Math.cos(state.camYaw);

  // Outer wall ring
  const wallDx = -px;
  const wallDz = -pz;
  const wallRgt = wallDx * cosY - wallDz * sinY;
  const wallFwd = -wallDx * sinY - wallDz * cosY;
  ctx.strokeStyle = 'rgba(242, 196, 90, 0.30)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.arc(cx + wallRgt * scale, cy - wallFwd * scale, CITY_R * scale, 0, Math.PI * 2);
  ctx.stroke();

  // Building silhouettes
  ctx.fillStyle = 'rgba(130, 175, 220, 0.16)';
  const buildings = state.buildings;
  const rangeSq = range * range;
  for (let i = 0; i < buildings.length; i++) {
    const b = buildings[i];
    if (b.isWall) continue;
    const bx = (b.minX + b.maxX) * 0.5 - px;
    const bz = (b.minZ + b.maxZ) * 0.5 - pz;
    if (bx * bx + bz * bz > rangeSq) continue;
    const rgt = bx * cosY - bz * sinY;
    const fwd = -bx * sinY - bz * cosY;
    const rx = cx + rgt * scale;
    const ry = cy - fwd * scale;
    const bw = Math.max(2.5, (b.maxX - b.minX) * scale);
    const bh = Math.max(2.5, (b.maxZ - b.minZ) * scale);
    ctx.fillRect(rx - bw * 0.5, ry - bh * 0.5, bw, bh);
  }

  // Helper to clamp radar blips onto circular rim cleanly
  const maxR = half - 5;
  const clampBlip = (rgt, fwd) => {
    let bx = rgt * scale;
    let by = -fwd * scale;
    const len = Math.hypot(bx, by);
    if (len > maxR) {
      bx = (bx / len) * maxR;
      by = (by / len) * maxR;
    }
    return [cx + bx, cy + by];
  };

  // Resupply outposts (emerald glowing dots)
  const spots = state.resupplySpots;
  for (let i = 0; i < spots.length; i++) {
    const s = spots[i];
    const dx = s.x - px;
    const dz = s.z - pz;
    const rgt = dx * cosY - dz * sinY;
    const fwd = -dx * sinY - dz * cosY;
    const rx = cx + rgt * scale;
    const ry = cy - fwd * scale;
    if (Math.hypot(rx - cx, ry - cy) > maxR) continue;
    ctx.fillStyle = '#2ee59d';
    ctx.beginPath();
    ctx.arc(rx, ry, 2.8, 0, Math.PI * 2);
    ctx.fill();
  }

  // AI Squadmates
  const allies = state.allies || [];
  const pulseCross = Math.sin((state.elapsedTime || 0) * 8) > 0;
  for (let i = 0; i < allies.length; i++) {
    const a = allies[i];
    const dx = a.x - px;
    const dz = a.z - pz;
    const [rx, ry] = clampBlip(dx * cosY - dz * sinY, -dx * sinY - dz * cosY);
    if (a.downed) {
      ctx.fillStyle = pulseCross ? '#2ee59d' : '#f2c45a';
      ctx.fillRect(rx - 1, ry - 4, 2, 8);
      ctx.fillRect(rx - 4, ry - 1, 8, 2);
    } else {
      ctx.fillStyle = `#${(a.accent || 0x38d9ff).toString(16).padStart(6, '0')}`;
      ctx.beginPath();
      ctx.arc(rx, ry, 2.8, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Online Human Players
  if (state.net?.active && state.remotePlayers?.size > 0) {
    state.remotePlayers.forEach((rp) => {
      const dx = rp.x - px;
      const dz = rp.z - pz;
      const [rx, ry] = clampBlip(dx * cosY - dz * sinY, -dx * sinY - dz * cosY);
      if (rp.downed) {
        ctx.fillStyle = pulseCross ? '#2ee59d' : '#f2c45a';
        ctx.fillRect(rx - 1, ry - 4, 2, 8);
        ctx.fillRect(rx - 4, ry - 1, 8, 2);
      } else {
        ctx.fillStyle = `#${(rp.color || 0xf2c45a).toString(16).padStart(6, '0')}`;
        ctx.beginPath();
        ctx.arc(rx, ry, 3.6, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1;
        ctx.stroke();
      }
    });
  }

  // Titans & Boss Colossi (crisp diamond markers)
  const lockedTitan = state.lockState?.active ? state.lockState.titan : null;
  const titans = state.titans;
  for (let i = 0; i < titans.length; i++) {
    const t = titans[i];
    if (!t.alive) continue;
    const dx = t.x - px;
    const dz = t.z - pz;
    const [rx, ry] = clampBlip(dx * cosY - dz * sinY, -dx * sinY - dz * cosY);

    if (t.isBoss) {
      ctx.fillStyle = '#ff3b5c';
      ctx.beginPath();
      ctx.moveTo(rx, ry - 6.5);
      ctx.lineTo(rx + 6.5, ry);
      ctx.lineTo(rx, ry + 6.5);
      ctx.lineTo(rx - 6.5, ry);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#ffe184';
      ctx.beginPath();
      ctx.arc(rx, ry, 2.3, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.fillStyle = t.kind === 'abnormal' ? '#ff9438' : '#ff4d6a';
      ctx.beginPath();
      ctx.arc(rx, ry, 3.0, 0, Math.PI * 2);
      ctx.fill();
    }

    if (t === lockedTitan) {
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(rx, ry, 8.5, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  // Sleek Player Chevron Arrow at center
  ctx.fillStyle = '#38d9ff';
  ctx.beginPath();
  ctx.moveTo(cx, cy - 6.5);
  ctx.lineTo(cx + 4.8, cy + 4.5);
  ctx.lineTo(cx, cy + 2.0);
  ctx.lineTo(cx - 4.8, cy + 4.5);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.restore();
}

export function updateFpsDisplay(fps) {
  if (!els.fps) return;
  const rounded = Math.max(1, Math.round(fps));
  const txt = `${rounded} FPS`;
  if (uiCache.fpsText !== txt) {
    uiCache.fpsText = txt;
    els.fps.textContent = txt;
    els.fps.classList.toggle('fps-mid', rounded >= 35 && rounded < 52);
    els.fps.classList.toggle('fps-low', rounded < 35);
  }
}

export function syncQualityButtons(quality) {
  const qUpper = String(quality || 'high').toUpperCase();
  const shortLbl = qUpper === 'MEDIUM' ? 'MED' : qUpper;
  const fullLbl = `画質: ${shortLbl}`;
  if (els.btnQuality) els.btnQuality.textContent = shortLbl;
  ['btn-title-quality', 'btn-pause-quality'].forEach((id) => {
    const btn = document.getElementById(id);
    if (btn) btn.textContent = fullLbl;
  });
}

export function updateHUD(state, spdKmh, camera) {
  if (!els.speed) return;

  const P = state.player;
  const stageDef = STAGE_DEFS[(state.selectedStage || 1) - 1] || STAGE_DEFS[0];

  setTextIfChanged(els.missionName, 'missionName', stageDef.name);

  let aliveCount = 0;
  for (let i = 0; i < state.titans.length; i++) {
    if (state.titans[i].alive) aliveCount++;
  }
  setTextIfChanged(els.remTitans, 'remText', `残存 ${aliveCount}体`);
  setTextIfChanged(els.timer, 'timerText', fmtTime(state.missionTime));

  // Online Room Badge & Live Online Roster Sync (when in Multiplayer room!)
  if (els.netBadge) {
    const isOnline = Boolean(state.net?.active);
    els.netBadge.classList.toggle('hidden', !isOnline);
    if (isOnline) {
      const pingStr = state.net.role === 'guest' && state.net.pingMs > 0 ? ` ${state.net.pingMs}ms` : '';
      const txt = `ROOM:${state.net.roomCode} (${state.net.playerCount}P x${state.net.bossScaleMul.toFixed(2)})${pingStr}`;
      if (els.netBadge.textContent !== txt) els.netBadge.textContent = txt;
    }
  }

  // Live Squad Ally / Online Player Statuses, HP Bars & 3D Revive Markers
  const allies = state.net?.active && (state.net.peers?.length || 0) > 1
    ? state.net.peers
        .filter((p) => p.id !== state.net.myId)
        .slice(0, 3)
        .map((p) => {
          const rp = state.remotePlayers.get(p.id);
          return {
            name: p.name,
            hp: rp ? rp.hp : p.hp ?? 180,
            maxHp: rp ? rp.maxHp : p.maxHp ?? 180,
            downed: rp ? rp.downed : Boolean(p.downed),
            x: rp ? rp.x : 0,
            y: rp ? rp.y : 0,
            z: rp ? rp.z : 0,
            statusLabel: (rp ? rp.downed : p.downed) ? '戦闘不能(要蘇生)' : 'オンライン共闘',
          };
        })
    : state.allies || [];
  for (let i = 0; i < els.squadStats.length; i++) {
    const al = allies[i];
    if (els.squadRows?.[i]) {
      els.squadRows[i].classList.toggle('hidden', !al);
      els.squadRows[i].classList.toggle('downed', Boolean(al?.downed));
      const nameSpan = els.squadRows[i].querySelector('.sq-name');
      if (nameSpan && al?.name && nameSpan.textContent !== al.name) {
        nameSpan.textContent = al.name;
      }
    }
    const lbl = al?.statusLabel || '待機';
    if (uiCache.allyStatuses[i] !== lbl && els.squadStats[i]) {
      uiCache.allyStatuses[i] = lbl;
      els.squadStats[i].textContent = lbl;
    }
    if (els.squadHps?.[i] && al) {
      const hpPct = al.downed ? 0 : Math.max(0, Math.min(100, Math.round((al.hp / Math.max(1, al.maxHp)) * 100)));
      els.squadHps[i].style.width = `${hpPct}%`;
    }
    // 3D-Projected Revive Marker over Downed Ally body!
    const mk = els.reviveMarkers?.[i];
    if (mk && al && al.downed && camera) {
      _projVec.set(al.x, al.y + 3.2, al.z).project(camera);
      const onScreen = _projVec.z > -1 && _projVec.z < 1 && Math.abs(_projVec.x) <= 1.05 && Math.abs(_projVec.y) <= 1.05;
      if (onScreen) {
        const sx = (_projVec.x * 0.5 + 0.5) * window.innerWidth;
        const sy = (-_projVec.y * 0.5 + 0.5) * window.innerHeight;
        mk.classList.add('visible');
        mk.style.transform = `translate3d(${sx.toFixed(1)}px, ${sy.toFixed(1)}px, 0) translate(-50%, -50%)`;
        if (els.reviveDists?.[i]) {
          const d = Math.round(Math.hypot(al.x - P.x, al.y - P.y, al.z - P.z));
          els.reviveDists[i].textContent = `${d}M`;
        }
      } else {
        mk.classList.remove('visible');
      }
    } else if (mk) {
      mk.classList.remove('visible');
    }
  }

  // Airspeedometer & Dynamic Slash Multiplier
  const speedInt = Math.round(spdKmh);
  setTextIfChanged(els.speed, 'speedInt', speedInt);
  const spdPct = Math.min(100, Math.round((spdKmh / 260) * 100));
  setWidthIfChanged(els.speedBar, 'spdW', `${spdPct}%`);

  const slashMul = getSpeedDamageMultiplier(spdKmh);
  const atkTxt = `斬撃 x${slashMul.toFixed(1)}`;
  if (uiCache.atkMulText !== atkTxt) {
    uiCache.atkMulText = atkTxt;
    els.atkMul.textContent = atkTxt;
    els.atkMul.classList.toggle('tier-low', slashMul < 0.65);
    els.atkMul.classList.toggle('tier-high', slashMul >= 1.5 && slashMul < 2.6);
    els.atkMul.classList.toggle('tier-max', slashMul >= 2.6);
  }

  if (els.speedlines) {
    const slOpacity = spdKmh > 95 ? Math.min(0.75, (spdKmh - 95) / 135).toFixed(2) : '0';
    if (uiCache.slOp !== slOpacity) {
      uiCache.slOp = slOpacity;
      els.speedlines.style.opacity = slOpacity;
    }
  }

  // Real-time AAA Style Rank & Combo Meter
  if (els.styleCard && state.style) {
    const st = state.style;
    const active = st.points > 1 || st.combo > 0;
    els.styleCard.classList.toggle('active', active);
    if (active) {
      const tier = getStyleTier(st.points);
      if (uiCache.styleRank !== tier.rank) {
        uiCache.styleRank = tier.rank;
        els.styleRank.textContent = tier.rank;
        els.styleRank.className = `style-rank ${tier.cls}`;
        els.styleTitle.textContent = tier.label;
      }
      if (uiCache.styleCombo !== st.combo) {
        uiCache.styleCombo = st.combo;
        els.styleCombo.textContent = `${st.combo} HIT`;
      }
      setWidthIfChanged(els.styleBar, 'styleW', `${Math.round(tier.pct)}%`);
      setTextIfChanged(els.styleAction, 'styleAct', st.lastAction || '');
    }
  }

  // Vitality HP
  const hpCeil = Math.ceil(P.hp);
  const hpPct = Math.max(0, Math.min(100, (P.hp / Math.max(1, P.maxHp)) * 100));
  setTextIfChanged(els.hpVal, 'hpVal', hpCeil);
  setTextIfChanged(els.hpMax, 'hpMax', P.maxHp);
  setWidthIfChanged(els.hpBar, 'hpW', `${Math.round(hpPct)}%`);
  els.hpPanel.classList.toggle('low-hp', hpPct < 30);

  // Gas Pressure
  const gasPct = Math.max(0, Math.min(100, (P.gas / Math.max(1, P.maxGas)) * 100));
  const gasRound = Math.round(gasPct);
  setTextIfChanged(els.gasVal, 'gasText', `${gasRound}%`);
  setWidthIfChanged(els.gasBar, 'gasW', `${gasRound}%`);
  els.gasBar.classList.toggle('low', gasPct < 22);
  const isBoosting = !!(
    state.keys['Space'] &&
    P.gas > 0.5 &&
    (!P.onGround || P.wireL.active || P.wireR.active)
  );
  els.gasBoostTag.classList.toggle('active', isBoosting);

  // Blade Durability & Spare Slots
  const bladePct = Math.max(0, Math.min(100, P.bladeDur));
  const bladeRound = Math.round(bladePct);
  setTextIfChanged(els.bladeVal, 'bladeText', `${bladeRound}%`);
  setWidthIfChanged(els.bladeBar, 'bladeW', `${bladeRound}%`);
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
  const ultFloor = Math.floor(ultPct);
  setTextIfChanged(els.ultVal, 'ultText', ultPct >= 100 ? 'MAX [V]' : `${ultFloor}%`);
  setWidthIfChanged(els.ultBar, 'ultW', `${ultFloor}%`);
  els.ultBar.classList.toggle('ready', ultPct >= 100);

  // Skill Cooldowns
  const spiralCd = Math.max(0, P.spiralCd || 0);
  const spiralH = `${Math.round(Math.min(100, (spiralCd / 6.5) * 100))}%`;
  if (uiCache.spiralH !== spiralH) {
    uiCache.spiralH = spiralH;
    els.cdSpiral.style.height = spiralH;
  }
  setTextIfChanged(els.cdTxtSpiral, 'spiralTxt', spiralCd > 0.05 ? `${spiralCd.toFixed(1)}s` : 'READY');
  els.skillSpiral.classList.toggle('ready', spiralCd <= 0.05);

  const flashCd = Math.max(0, P.flashCd || 0);
  const flashH = `${Math.round(Math.min(100, (flashCd / 10.0) * 100))}%`;
  if (uiCache.flashH !== flashH) {
    uiCache.flashH = flashH;
    els.cdFlash.style.height = flashH;
  }
  setTextIfChanged(els.cdTxtFlash, 'flashTxt', flashCd > 0.05 ? `${flashCd.toFixed(1)}s` : 'READY');
  els.skillFlash.classList.toggle('ready', flashCd <= 0.05);

  const ultReady = ultPct >= 100;
  const ultH = P.ultTimer > 0 ? `${Math.round((1 - P.ultTimer / 7.5) * 100)}%` : `${Math.round(100 - ultPct)}%`;
  if (uiCache.ultH !== ultH) {
    uiCache.ultH = ultH;
    els.cdUlt.style.height = ultH;
  }
  setTextIfChanged(
    els.cdTxtUlt,
    'ultCdTxt',
    P.ultTimer > 0 ? `${P.ultTimer.toFixed(1)}s` : ultReady ? 'READY' : `${ultFloor}%`
  );
  els.skillUlt.classList.toggle('ready', ultReady || P.ultTimer > 0);

  if (P.weapon !== lastWeaponIdx || P.spears !== lastSpearCount) {
    syncWeaponDock(state);
  }

  // Dynamic Center Voxel Reticle
  const preview = state.hookPreview;
  const hookedAny = P.wireL.active || P.wireR.active;
  els.reticle.classList.toggle('hook-locked', hookedAny);
  els.reticle.classList.toggle('hook-titan', Boolean(preview && preview.titan));
  els.reticle.classList.toggle('hook-building', Boolean(preview && !preview.titan));

  els.retL.classList.toggle('active', P.wireL.active);
  els.retL.classList.toggle('preview', !P.wireL.active && Boolean(preview));
  els.retR.classList.toggle('active', P.wireR.active);
  els.retR.classList.toggle('preview', !P.wireR.active && Boolean(preview));
  setTextIfChanged(els.retDist, 'retDist', preview && preview.dist ? `${Math.round(preview.dist)}M` : '');

  // Sweet-Spot Timing Voxel Frame
  const sw = state.sweetSpot;
  if (sw && sw.visible) {
    els.sweetRing.classList.add('visible');
    els.sweetRing.classList.toggle('in-sweet', Boolean(sw.inSweet));
    els.sweetRing.classList.toggle('behind', Boolean(sw.behind));
    const scale = Math.max(0.7, Math.min(2.05, sw.ratio ?? 1));
    els.sweetRing.style.transform = `translate(-50%, -50%) scale(${scale.toFixed(3)})`;
    setTextIfChanged(els.sweetLabel, 'sweetLbl', sw.inSweet ? (sw.behind ? 'NAPE CLEAVE' : 'STRIKE') : '');
  } else {
    els.sweetRing.classList.remove('visible', 'in-sweet', 'behind');
  }

  // 3D-Projected Voxel Lock-On Bracket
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
      els.lockDist.textContent = `${Math.round(dist)}M`;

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
      els.lockHpFill.style.width = `${Math.round(pct)}%`;
      els.lockStateTag.textContent = tag;
    } else {
      els.lockMarker.classList.remove('visible');
    }
  } else {
    els.lockMarker.classList.remove('visible');
  }

  const hz = P.hazard;
  const showHz = Boolean(hz && (hz.type === 'grabbed' || hz.type === 'wire_grabbed'));
  els.dangerAlert.textContent = state.dangerText || '⚠ 危険 [SHIFT] ジャスト回避!';
  els.dangerAlert.classList.toggle('visible', Boolean(state.nearDanger) && !showHz);
  els.resupplyAlert.classList.toggle('visible', Boolean(state.resupplied));

  // Hazard Struggle Overlay (Grabbed by Titan OR Wire Snatched!)
  if (els.hazardPanel) {
    els.hazardPanel.classList.toggle('hidden', !showHz);
    if (showHz) {
      const isGrab = hz.type === 'grabbed';
      els.hazardTitle.textContent = isGrab ? '⚠ 巨人に捕食される!!' : '⚠ ワイヤーを掴まれた!!';
      els.hazardSub.textContent = isGrab
        ? '[SPACE / 左クリック 連打] で指を斬って脱出せよ!!'
        : '[SHIFT] または [SPACE / クリック連打] でワイヤー切断!!';
      const strPct = Math.max(0, Math.min(100, Math.round(hz.struggle || 0)));
      const timePct = Math.max(0, Math.min(100, Math.round(((hz.timer || 0) / Math.max(0.1, hz.maxTimer || 1)) * 100)));
      els.hzStruggleFill.style.width = `${strPct}%`;
      els.hzTimeFill.style.width = `${timePct}%`;
    }
  }

  // Proximity Revive Progress Bar
  const rv = state.reviveState;
  if (els.revivePanel) {
    const showRv = Boolean(rv && rv.active && rv.ally);
    els.revivePanel.classList.toggle('hidden', !showRv);
    if (showRv) {
      const pct = Math.round(rv.progress || 0);
      els.reviveLabel.textContent = `✚ ${rv.ally.name} を蘇生中...`;
      els.revivePct.textContent = `${pct}%`;
      els.reviveBarFill.style.width = `${pct}%`;
    }
  }

  // Keep Boss HUD synchronized (handles both single boss & twin colossi cleanly!)
  updateBossHUD(state.titans);
  if (els.bossHud && !els.bossHud.classList.contains('hidden')) {
    if (bossTrailPct > bossHpPct) {
      bossTrailPct = Math.max(bossHpPct, bossTrailPct - 0.55);
      els.bossHpTrail.style.width = `${bossTrailPct.toFixed(1)}%`;
    }
  }

  drawVoxelRadar(state);
}

export function updateBossHUD(titanOrList) {
  if (!els.bossHud || !titanOrList) return;

  let bosses = [];
  if (Array.isArray(titanOrList)) {
    for (let i = 0; i < titanOrList.length; i++) {
      if (titanOrList[i].isBoss && titanOrList[i].alive) bosses.push(titanOrList[i]);
    }
  } else if (titanOrList.alive) {
    bosses = [titanOrList];
  }

  if (bosses.length === 0) {
    hideBossHUD();
    return;
  }

  els.bossHud.classList.remove('hidden');

  let totalHp = 0;
  let totalMax = 0;
  let anyArmored = false;
  for (let i = 0; i < bosses.length; i++) {
    totalHp += Math.max(0, bosses[i].hp || 0);
    totalMax += Math.max(1, bosses[i].maxHp || 1200);
    if ((bosses[i].armorHp && bosses[i].armorHp > 0) || bosses[i].armored) anyArmored = true;
  }

  const pct = Math.max(0, Math.min(100, (totalHp / Math.max(1, totalMax)) * 100));
  bossHpPct = pct;

  const shortTitle =
    bosses.length >= 3
      ? `三巨像連合 (${bosses.length}体)`
      : bosses.length === 2
        ? `双璧超巨像 (2体)`
        : (bosses[0].name || '超巨像').split('//')[0].trim();

  els.bossName.textContent = shortTitle;
  els.bossHpFill.style.width = `${pct.toFixed(1)}%`;
  if (pct > bossTrailPct) {
    bossTrailPct = pct;
    els.bossHpTrail.style.width = `${pct.toFixed(1)}%`;
  }
  els.bossHpText.textContent = `${Math.ceil(totalHp).toLocaleString()} / ${Math.ceil(totalMax).toLocaleString()}`;

  const anyEnraged = bosses.some((b) => b.enraged || b.phase >= 2);
  const anyGuarded = bosses.some((b) => b.napeGuarded);
  if (anyEnraged) {
    els.bossTag.textContent = anyArmored ? 'PHASE 2 · 狂乱装甲' : 'PHASE 2 · 狂乱覚醒';
    els.bossTag.classList.add('broken');
  } else if (anyGuarded) {
    els.bossTag.textContent = 'うなじ硬質化中';
    els.bossTag.classList.remove('broken');
  } else if (bosses.some((b) => b.kind === 'armored' || b.kind === 'warhammer')) {
    els.bossTag.textContent = anyArmored ? 'PHASE 1 · 硬質装甲' : 'PHASE 1 · 装甲破壊';
    els.bossTag.classList.toggle('broken', !anyArmored);
  } else {
    els.bossTag.textContent = 'PHASE 1 · COLOSSUS';
    els.bossTag.classList.remove('broken');
  }
}

export function hideBossHUD() {
  if (!els.bossHud) return;
  els.bossHud.classList.add('hidden');
  bossHpPct = 100;
  bossTrailPct = 100;
}

export function addKillfeed(text) {
  if (!els.killfeed || !text) return;
  const item = document.createElement('div');
  item.className = 'kf-item';
  item.textContent = text;
  els.killfeed.prepend(item);

  while (els.killfeed.children.length > 3) {
    els.killfeed.lastElementChild?.remove();
  }

  window.setTimeout(() => {
    item.classList.add('fade-out');
    window.setTimeout(() => item.remove(), 280);
  }, 3000);
}

export function showBanner(title, sub = '', durMs = 1800) {
  if (!els.banner) return;
  els.bannerTitle.textContent = title || '';
  els.bannerSub.textContent = sub || '';
  els.banner.classList.remove('active');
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

export function spawnOno(text, cls = 'gold', xPct = 66, yPct = 28) {
  const layer = document.getElementById('fx-layer');
  if (!layer || !text) return;

  const existing = layer.querySelectorAll('.ono-pop');
  if (existing.length >= 2) existing[0].remove();

  const label = VOXEL_CALLOUT_MAP[text] || String(text).replace(/!!+$/g, '');
  const el = document.createElement('div');
  el.className = `ono-pop ono-${cls}`;
  el.textContent = label;
  const safeX = Math.max(22, Math.min(78, xPct + (Math.random() - 0.5) * 4));
  const safeY = Math.max(18, Math.min(50, yPct + (Math.random() - 0.5) * 4));
  el.style.left = `${safeX}%`;
  el.style.top = `${safeY}%`;

  layer.appendChild(el);
  window.setTimeout(() => el.remove(), 700);
}

export function popDmg(worldPos, text, cls = 'white', camera = null) {
  const layer = document.getElementById('fx-layer');
  if (!layer || text === undefined || text === null) return;

  let sx = window.innerWidth * 0.5 + (Math.random() - 0.5) * 44;
  let sy = window.innerHeight * 0.38 + (Math.random() - 0.5) * 28;

  if (worldPos && camera) {
    _projVec.set(worldPos.x, worldPos.y, worldPos.z).project(camera);
    if (_projVec.z >= 1 || _projVec.z <= -1) return;
    sx = (_projVec.x * 0.5 + 0.5) * window.innerWidth + (Math.random() - 0.5) * 18;
    sy = (-_projVec.y * 0.5 + 0.5) * window.innerHeight + (Math.random() - 0.5) * 16;
  }

  sx = Math.max(90, Math.min(window.innerWidth - 90, sx));
  sy = Math.max(window.innerHeight * 0.14, Math.min(window.innerHeight * 0.66, sy));

  const el = document.createElement('div');
  el.className = `dmg-pop dmg-${cls}`;
  el.textContent = String(text);
  el.style.left = `${sx.toFixed(1)}px`;
  el.style.top = `${sy.toFixed(1)}px`;

  layer.appendChild(el);
  window.setTimeout(() => el.remove(), 740);
}

export function triggerHitMarker(tier = 'normal') {
  if (!els.hitMarker) return;
  els.hitMarker.classList.remove('active', 'crit', 'deflect');
  void els.hitMarker.offsetWidth;
  els.hitMarker.classList.add('active');
  if (tier === 'crit') els.hitMarker.classList.add('crit');
  else if (tier === 'deflect') els.hitMarker.classList.add('deflect');
  if (hitMarkerTimer) window.clearTimeout(hitMarkerTimer);
  hitMarkerTimer = window.setTimeout(() => {
    els.hitMarker?.classList.remove('active', 'crit', 'deflect');
  }, tier === 'crit' ? 240 : 150);
}

export function triggerDamageDirection(relAngleRad = 0) {
  if (!els.hitDirRing) return;
  const deg = (relAngleRad * 180) / Math.PI;
  els.hitDirRing.style.transform = `translate(-50%, -50%) rotate(${deg.toFixed(1)}deg)`;
  els.hitDirRing.classList.remove('active');
  void els.hitDirRing.offsetWidth;
  els.hitDirRing.classList.add('active');
  if (hitDirTimer) window.clearTimeout(hitDirTimer);
  hitDirTimer = window.setTimeout(() => {
    els.hitDirRing?.classList.remove('active');
  }, 560);
}

export function triggerImpactFrame(ms = 70, state = null) {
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

export function flashOverlay(id, durMs = 240, peakOpacity = 0.8) {
  const el = document.getElementById(id);
  if (!el) return;
  el.style.transition = 'none';
  el.style.opacity = String(peakOpacity);

  const prev = overlayTimers.get(id);
  if (prev) window.clearTimeout(prev);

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
    const subEl = els.wepSubs[idx];
    if (!slot) return;

    slot.classList.toggle('active', P.weapon === idx);
    slot.classList.remove('locked');

    if (subEl) {
      if (idx === 1) subEl.textContent = `${P.spears} / ${P.maxSpears}`;
      else if (idx === 2) subEl.textContent = '重斬撃';
      else subEl.textContent = '高速連撃';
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
