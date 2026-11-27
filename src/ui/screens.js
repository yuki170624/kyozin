import { STAGE_DEFS, WEAPON_SPECS } from '../core/config.js';
import {
  canAfford,
  formatCost,
  getPlayerAtkMul,
  getPlayerDefRed,
  getWeaponMul,
} from '../gameplay/progression.js';

const MAX_WEAPON_LEVEL = 10;
let cachedHandlers = {};
let forgePausedGame = false;
let currentResultNextStage = 1;

export function fmtTime(sec) {
  const s = Math.max(0, Number(sec) || 0);
  const mins = Math.floor(s / 60);
  const rem = s - mins * 60;
  const whole = Math.floor(rem);
  const tenths = Math.floor((rem - whole) * 10);
  return `${String(mins).padStart(2, '0')}:${String(whole).padStart(2, '0')}.${tenths}`;
}

export function initScreens(handlers = {}) {
  cachedHandlers = handlers;

  // 1. Title Screen — Cinematic transparent-center framing showing live 3D golden-hour city
  const titleEl = document.getElementById('title-screen');
  if (titleEl) {
    titleEl.innerHTML = `
      <div class="title-vignette"></div>
      <div class="title-layout">
        <div class="title-left">
          <div class="title-eyebrow">
            <span class="eyebrow-bar"></span>
            <span class="eyebrow-text">3D 立体機動アクション // SURVEY CORPS EDITION</span>
          </div>

          <div class="title-logo-wrap">
            <h1 class="title-logo">
              <span class="logo-aero">AERO</span><span class="logo-slash">//</span><span class="logo-slayer">SLAYER</span>
            </h1>
            <div class="title-jp-sub">進撃の蒼穹 — 巨像討滅戦線</div>
          </div>

          <div id="title-best-box" class="title-meta-card">
            <div class="meta-row">
              <span class="meta-tag">配備任務</span>
              <span id="title-stage-label" class="meta-val">任務1: シガンシナ前線</span>
            </div>
            <div class="meta-row">
              <span class="meta-tag">兵士階級</span>
              <span id="title-lv-label" class="meta-val accent-gold">LV.1 / 攻撃倍率 100%</span>
            </div>
            <div class="meta-row">
              <span class="meta-tag">最速記録</span>
              <span id="title-record-label" class="meta-val accent-cyan">未記録 — 巨人を駆逐せよ!!</span>
            </div>
          </div>

          <div class="title-cta-stack">
            <button id="btn-title-start" class="btn-cta-primary" type="button">
              <span class="btn-cta-main">出撃する!!</span>
              <span class="btn-cta-sub">LAUNCH OPERATION</span>
            </button>

            <div class="title-sec-row">
              <button id="btn-title-forge" class="btn-skew btn-gold" type="button">兵装・任務 [B]</button>
              <button id="btn-title-help" class="btn-skew" type="button">操作ガイド [H]</button>
              <button id="btn-title-bgm" class="btn-skew" type="button">BGM ON</button>
              <button id="btn-title-mouse" class="btn-skew" type="button">マウス操作 [G]</button>
            </div>
          </div>
        </div>

        <aside id="title-controls-drawer" class="title-right hidden">
          <div class="ctrl-sheet">
            <div class="ctrl-head">
              <span class="ctrl-title">ODM CONTROLS</span>
              <span class="ctrl-jp">立体機動操作</span>
            </div>
            <div class="ctrl-list">
              <div class="ctrl-row"><kbd>右クリック / Q・E</kbd><span>ワイヤー射出（両手/左右）</span></div>
              <div class="ctrl-row"><kbd>SPACE</kbd><span>ガス噴射ブースト</span></div>
              <div class="ctrl-row"><kbd>左クリック</kbd><span>超高速斬撃 / 雷槍</span></div>
              <div class="ctrl-row"><kbd>SHIFT</kbd><span>空中ジャスト回避</span></div>
              <div class="ctrl-row"><kbd>TAB</kbd><span>部位ロックオン切替</span></div>
              <div class="ctrl-row"><kbd>F / C / V</kbd><span>回転突撃 / 閃光弾 / 奥義</span></div>
              <div class="ctrl-row"><kbd>1・2・3 / R</kbd><span>兵装切替 / ブレード換装</span></div>
            </div>
            <div class="ctrl-tip">
              <span>TIP</span> 背後から高速でうなじを斬ると致命撃 <b>x4.5</b>!!
            </div>
          </div>
        </aside>
      </div>
    `;

    document.getElementById('btn-title-start')?.addEventListener('click', () => {
      cachedHandlers.onStartGame?.();
    });
    document.getElementById('btn-title-forge')?.addEventListener('click', () => {
      cachedHandlers.onOpenForge?.(true);
    });
    document.getElementById('btn-title-help')?.addEventListener('click', () => {
      document.getElementById('title-controls-drawer')?.classList.toggle('hidden');
    });
    document.getElementById('btn-title-bgm')?.addEventListener('click', () => {
      cachedHandlers.onToggleBgm?.();
    });
    document.getElementById('btn-title-mouse')?.addEventListener('click', () => {
      cachedHandlers.onToggleMouseOnly?.();
    });
  }

  // 2. Pointer-Lock Soft Resume Banner
  const lockEl = document.getElementById('lock-prompt');
  if (lockEl) {
    lockEl.innerHTML = `
      <div class="lock-banner">
        <span class="lock-msg">クリックしてマウス照準を再ロック</span>
        <button id="btn-lock-resume" class="btn-skew btn-gold" type="button">戦闘に戻る</button>
      </div>
    `;
    document.getElementById('btn-lock-resume')?.addEventListener('click', () => {
      cachedHandlers.onLockPointer?.();
      showLockPrompt(false);
    });
  }

  // 3. Pause Modal
  const pauseEl = document.getElementById('pause-modal');
  if (pauseEl) {
    pauseEl.innerHTML = `
      <div class="modal-card pause-card">
        <div class="modal-header">
          <div>
            <div class="modal-eyebrow">OPERATION PAUSED</div>
            <h2 class="modal-title">作戦一時中断</h2>
          </div>
          <span class="modal-key-hint">[ESC] 再開</span>
        </div>
        <div class="pause-actions">
          <button id="btn-pause-resume" class="btn-cta-primary compact" type="button">
            <span class="btn-cta-main">戦線に復帰する</span>
            <span class="btn-cta-sub">RESUME BATTLE</span>
          </button>
          <button id="btn-pause-forge" class="btn-skew btn-gold full" type="button">兵装強化・任務選択 [B]</button>
          <div class="pause-row-2">
            <button id="btn-pause-bgm" class="btn-skew" type="button">BGM ON</button>
            <button id="btn-pause-mouse" class="btn-skew" type="button">マウス完結切替 [G]</button>
          </div>
          <button id="btn-pause-title" class="btn-skew btn-danger full" type="button">タイトルへ帰還</button>
        </div>
      </div>
    `;

    document.getElementById('btn-pause-resume')?.addEventListener('click', () => {
      cachedHandlers.onTogglePause?.();
    });
    document.getElementById('btn-pause-forge')?.addEventListener('click', () => {
      cachedHandlers.onOpenForge?.(false);
    });
    document.getElementById('btn-pause-bgm')?.addEventListener('click', () => {
      cachedHandlers.onToggleBgm?.();
    });
    document.getElementById('btn-pause-mouse')?.addEventListener('click', () => {
      cachedHandlers.onToggleMouseOnly?.();
    });
    document.getElementById('btn-pause-title')?.addEventListener('click', () => {
      cachedHandlers.onReturnToTitle?.();
    });
  }

  // 4. Forge & Stage Select Modal shell
  const forgeEl = document.getElementById('forge-modal');
  if (forgeEl) {
    forgeEl.innerHTML = `
      <div class="modal-card forge-card">
        <div id="forge-content"></div>
      </div>
    `;
  }

  // 5. Result Modal
  const resultEl = document.getElementById('result-modal');
  if (resultEl) {
    resultEl.innerHTML = `
      <div class="modal-card result-card">
        <div class="result-top">
          <div class="result-titles">
            <div id="res-banner-sub" class="modal-eyebrow">MISSION COMPLETE</div>
            <h2 id="res-banner-title" class="result-headline">作戦成功!!</h2>
          </div>
          <div class="rank-wrap">
            <div class="rank-lbl">RANK</div>
            <div id="res-rank-stamp" class="rank-stamp rank-S">S</div>
          </div>
        </div>

        <div id="res-stats-grid" class="result-stats-grid"></div>

        <div class="result-actions">
          <button id="btn-res-next" class="btn-cta-primary compact hidden" type="button">
            <span class="btn-cta-main">次の任務へ出撃!!</span>
            <span class="btn-cta-sub">NEXT OPERATION</span>
          </button>
          <button id="btn-res-retry" class="btn-skew btn-gold" type="button">もう一度出撃</button>
          <button id="btn-res-forge" class="btn-skew" type="button">兵装工房 [B]</button>
          <button id="btn-res-title" class="btn-skew btn-danger" type="button">タイトルへ</button>
        </div>
      </div>
    `;

    document.getElementById('btn-res-next')?.addEventListener('click', () => {
      cachedHandlers.onStartGame?.(currentResultNextStage);
    });
    document.getElementById('btn-res-retry')?.addEventListener('click', () => {
      cachedHandlers.onStartGame?.();
    });
    document.getElementById('btn-res-forge')?.addEventListener('click', () => {
      cachedHandlers.onOpenForge?.(true);
    });
    document.getElementById('btn-res-title')?.addEventListener('click', () => {
      cachedHandlers.onReturnToTitle?.();
    });
  }
}

export function updateTitleBest(state) {
  if (!state) return;
  const stageEl = document.getElementById('title-stage-label');
  const lvEl = document.getElementById('title-lv-label');
  const recEl = document.getElementById('title-record-label');

  const stDef = STAGE_DEFS[(state.selectedStage || 1) - 1] || STAGE_DEFS[0];
  if (stageEl) stageEl.textContent = stDef.name;

  if (lvEl) {
    const atkPct = Math.round(getPlayerAtkMul(state) * 100);
    const defPct = Math.round(getPlayerDefRed(state) * 100);
    lvEl.textContent = `LV.${state.prog.level} / 攻撃 ${atkPct}% / 防御減衰 ${defPct}%`;
  }

  if (recEl) {
    if (state.bestRecord) {
      recEl.textContent = `RANK ${state.bestRecord.rank} — ${fmtTime(state.bestRecord.time)} (任務${state.bestRecord.stage})`;
    } else {
      recEl.textContent = '未記録 — 巨像を駆逐せよ!!';
    }
  }
}

export function openForge(fromTitle, state, handlers = cachedHandlers) {
  state.forgeFromTitle = Boolean(fromTitle);
  if (!fromTitle && state.appState === 'playing') {
    state.appState = 'paused';
    forgePausedGame = true;
    if (document.pointerLockElement && document.exitPointerLock) {
      try {
        document.exitPointerLock();
      } catch (_) {}
    }
  } else {
    forgePausedGame = false;
  }

  renderForgeModal(state, handlers);
  document.getElementById('forge-modal')?.classList.remove('hidden');
}

export function closeForge(state, handlers = cachedHandlers) {
  document.getElementById('forge-modal')?.classList.add('hidden');
  updateTitleBest(state);

  if (forgePausedGame && state.appState === 'paused') {
    state.appState = 'playing';
  }
  forgePausedGame = false;
}

export function renderForgeModal(state, handlers = cachedHandlers) {
  const container = document.getElementById('forge-content');
  if (!container || !state) return;

  const mats = state.prog.mats;
  const atkPct = Math.round(getPlayerAtkMul(state) * 100);
  const defPct = Math.round(getPlayerDefRed(state) * 100);
  const maxHp = 100 + (state.prog.level - 1) * 10;

  const stageCardsHtml = STAGE_DEFS.map((st) => {
    const active = state.selectedStage === st.id;
    return `
      <button class="stage-chip ${active ? 'selected' : ''}" type="button" data-stage="${st.id}">
        <div class="stage-num">STAGE 0${st.id}</div>
        <div class="stage-name">${st.name.replace(/^任務\d+:\s*/, '')}</div>
        <div class="stage-boss">${st.waves[2]}</div>
      </button>
    `;
  }).join('');

  const weaponCardsHtml = WEAPON_SPECS.map((spec) => {
    const idx = spec.idx;
    const unlocked = Boolean(state.prog.unlocked[idx]);
    const lv = state.prog.wepLv[idx] || 1;
    const isMax = unlocked && lv >= MAX_WEAPON_LEVEL;
    const cost = !unlocked ? spec.craftCost || { iron: 5, crystal: 2, core: 0 } : spec.costForNext(lv);
    const affordable = !isMax && canAfford(cost, state);
    const curMul = getWeaponMul(state, idx);
    const nextMul = spec.baseMul + lv * spec.lvStep;

    const btnText = !unlocked
      ? '製造する'
      : isMax
      ? '限界突破 MAX'
      : `LV.${lv + 1} へ強化`;

    return `
      <div class="forge-wep-card ${unlocked ? 'unlocked' : 'locked'} ${state.player.weapon === idx ? 'equipped' : ''}">
        <div class="fw-head">
          <span class="fw-key">[${spec.key}]</span>
          <div class="fw-title-wrap">
            <div class="fw-name">${spec.name}</div>
            <div class="fw-lv-line">
              ${unlocked ? `<span class="fw-lv-badge">LV.${lv}</span>` : `<span class="fw-lv-badge locked">未製造</span>`}
              <span class="fw-mul">威力倍率 <b>x${curMul.toFixed(2)}</b>${!isMax && unlocked ? ` → <em class="mul-next">x${nextMul.toFixed(2)}</em>` : ''}</span>
            </div>
          </div>
        </div>
        <p class="fw-desc">${spec.desc}</p>
        <div class="fw-foot">
          <div class="fw-cost">${isMax ? '最大強化済み' : `必要: ${formatCost(cost)}`}</div>
          <button
            class="btn-skew fw-action-btn ${affordable ? 'btn-gold' : 'disabled'}"
            type="button"
            data-wep-idx="${idx}"
            ${isMax ? 'disabled' : ''}
          >${btnText}</button>
        </div>
      </div>
    `;
  }).join('');

  container.innerHTML = `
    <div class="modal-header">
      <div>
        <div class="modal-eyebrow">ARMORY &amp; MISSION BRIEFING</div>
        <h2 class="modal-title">兵装開発工房 // 作戦選択</h2>
      </div>
      <button id="btn-forge-close" class="btn-skew" type="button">閉じる [B]</button>
    </div>

    <div class="forge-status-bar">
      <div class="fs-stat">
        <span class="fs-lbl">SOLDIER LV</span>
        <b class="fs-val gold">LV.${state.prog.level}</b>
        <span class="fs-sub">攻撃 ${atkPct}% / 防御-${defPct}% / HP ${maxHp}</span>
      </div>
      <div class="fs-mats">
        <span class="mat-pill lg iron">超硬質鉄 <b>${mats.iron}</b></span>
        <span class="mat-pill lg crystal">硬質結晶 <b>${mats.crystal}</b></span>
        <span class="mat-pill lg core">巨人核 <b>${mats.core}</b></span>
      </div>
    </div>

    <div class="forge-section">
      <div class="section-label"><span>01</span> 任務エリア選択</div>
      <div id="forge-stage-grid" class="forge-stage-grid">${stageCardsHtml}</div>
    </div>

    <div class="forge-section">
      <div class="section-label"><span>02</span> 立体機動兵装 開発・強化</div>
      <div id="forge-weapon-grid" class="forge-weapon-grid">${weaponCardsHtml}</div>
    </div>

    <div class="forge-footer">
      <div class="forge-footer-note">※ 巨人を討伐して素材を獲得！雷槍は鎧の巨像の硬質装甲を一撃粉砕可能。</div>
      <button id="btn-forge-launch" class="btn-cta-primary compact" type="button">
        <span class="btn-cta-main">任務${state.selectedStage} へ出撃!!</span>
        <span class="btn-cta-sub">DEPLOY TO STAGE 0${state.selectedStage}</span>
      </button>
    </div>
  `;

  document.getElementById('btn-forge-close')?.addEventListener('click', () => {
    handlers.onCloseForge?.();
  });

  document.getElementById('btn-forge-launch')?.addEventListener('click', () => {
    handlers.onLaunchFromForge?.();
  });

  container.querySelectorAll('.stage-chip').forEach((btn) => {
    btn.addEventListener('click', () => {
      const st = Number(btn.getAttribute('data-stage'));
      if (st) handlers.onSelectStage?.(st);
    });
  });

  container.querySelectorAll('.fw-action-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const idx = Number(btn.getAttribute('data-wep-idx'));
      if (!Number.isNaN(idx)) handlers.onCraftOrUpgrade?.(idx);
    });
  });
}

export function showPauseModal(show) {
  const el = document.getElementById('pause-modal');
  if (!el) return;
  el.classList.toggle('hidden', !show);
}

export function showLockPrompt(show) {
  const el = document.getElementById('lock-prompt');
  if (!el) return;
  el.classList.toggle('hidden', !show);
}

export function showResultModal(victory, rank, state) {
  const modal = document.getElementById('result-modal');
  if (!modal || !state) return;

  const titleEl = document.getElementById('res-banner-title');
  const subEl = document.getElementById('res-banner-sub');
  const stampEl = document.getElementById('res-rank-stamp');
  const gridEl = document.getElementById('res-stats-grid');
  const nextBtn = document.getElementById('btn-res-next');

  const stDef = STAGE_DEFS[(state.selectedStage || 1) - 1] || STAGE_DEFS[0];

  if (titleEl) {
    titleEl.textContent = victory ? '作戦成功!! 巨人駆逐完了' : '戦線崩壊 — 作戦失敗';
    titleEl.classList.toggle('defeat', !victory);
  }
  if (subEl) {
    subEl.textContent = victory
      ? `MISSION COMPLETE // ${stDef.name}`
      : `MISSION FAILED // ${stDef.name}`;
  }
  if (stampEl) {
    const safeRank = String(rank || (victory ? 'B' : 'F')).toUpperCase();
    stampEl.textContent = safeRank;
    stampEl.className = `rank-stamp rank-${safeRank}`;
  }

  if (gridEl) {
    gridEl.innerHTML = `
      <div class="res-stat"><span class="rs-lbl">作戦時間</span><b class="rs-val">${fmtTime(state.missionTime)}</b></div>
      <div class="res-stat"><span class="rs-lbl">巨人討伐数</span><b class="rs-val gold">${state.kills} 体</b></div>
      <div class="res-stat"><span class="rs-lbl">うなじ致命撃</span><b class="rs-val crimson">${state.crits} 回</b></div>
      <div class="res-stat"><span class="rs-lbl">ジャスト回避</span><b class="rs-val cyan">${state.justEvades} 回</b></div>
      <div class="res-stat"><span class="rs-lbl">最高飛行速度</span><b class="rs-val">${Math.round(state.topSpeedKmh)} KM/H</b></div>
      <div class="res-stat"><span class="rs-lbl">現在LV / 素材</span><b class="rs-val">LV.${state.prog.level} (鉄${state.prog.mats.iron} 結${state.prog.mats.crystal} 核${state.prog.mats.core})</b></div>
    `;
  }

  if (nextBtn) {
    const hasNext = Boolean(victory && state.selectedStage < STAGE_DEFS.length);
    nextBtn.classList.toggle('hidden', !hasNext);
    if (hasNext) {
      currentResultNextStage = state.selectedStage + 1;
    }
  }

  modal.classList.remove('hidden');
}
