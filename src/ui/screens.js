import { STAGE_DEFS, SQUAD_ROSTER, MAX_ONLINE_PLAYERS, getBossScaleForPlayers } from '../core/config.js';

let cachedHandlers = {};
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

  // 1. Title Screen — Sleek AAA Tactical Command Overlay + Open 3D Showcase
  const titleEl = document.getElementById('title-screen');
  if (titleEl) {
    const raidCardsHtml = STAGE_DEFS.map((st) => {
      const totalHp = (st.bosses || []).reduce((acc, b) => acc + (b.hp || 0), 0);
      const bossCount = (st.bosses || []).length;
      const diffStars = st.id >= 7 ? '★★★★★' : st.id >= 6 ? '★★★★☆' : st.id >= 4 ? '★★★☆☆' : '★★☆☆☆';
      return `
      <button class="raid-select-btn ${st.id === 1 ? 'selected' : ''}" type="button" data-stage="${st.id}">
        <div class="raid-btn-top">
          <span class="raid-btn-code">${st.code}</span>
          <span class="raid-btn-stars">${diffStars}</span>
        </div>
        <div class="raid-btn-name">${st.name}</div>
        <div class="raid-btn-meta">HP ${totalHp.toLocaleString()}${bossCount > 1 ? ` · ${bossCount}体` : ''}</div>
      </button>
    `;
    }).join('');

    const squadPillsHtml = SQUAD_ROSTER.map(
      (m) => `
      <span class="squad-preview-pill">
        <i class="sq-dot" style="background:#${m.accent.toString(16).padStart(6, '0')}"></i>
        <b>${m.name}</b> <small>${m.role}</small>
      </span>
    `
    ).join('');

    titleEl.innerHTML = `
      <div class="title-vignette"></div>
      <div class="title-layout">
        <div class="title-left">
          <div class="title-eyebrow">
            <span class="eyebrow-bar"></span>
            <span class="eyebrow-text">SURVEY CORPS // TACTICAL ODM RAID SYSTEM</span>
          </div>

          <div class="title-logo-wrap">
            <h1 class="title-logo">
              <span class="logo-aero">AERO</span><span class="logo-slash">//</span><span class="logo-slayer">SLAYER</span>
            </h1>
            <div class="title-jp-sub">調査兵団精鋭分隊 — 超巨像協力討伐作戦</div>
          </div>

          <div class="title-meta-card">
            <div class="raid-picker-head">
              <span class="meta-tag">OPERATION</span>
              <span id="title-stage-sub" class="meta-sub">${STAGE_DEFS[0].sub}</span>
            </div>
            <div id="title-raid-grid" class="title-raid-grid">${raidCardsHtml}</div>
            <div class="title-meta-footer">
              <div class="squad-preview-row">
                <span class="meta-tag">SQUAD</span>
                <div class="squad-preview-list">${squadPillsHtml}</div>
              </div>
              <div class="meta-row">
                <span class="meta-tag">RECORD</span>
                <span id="title-record-label" class="meta-val accent-cyan">未記録 — 分隊で超巨像を討伐せよ</span>
              </div>
            </div>
          </div>

          <div class="title-cta-stack">
            <div class="title-cta-row">
              <button id="btn-title-start" class="btn-cta-primary" type="button">
                <span class="btn-cta-main">分隊出撃する</span>
                <span class="btn-cta-sub">SOLO + AI SQUAD DEPLOY</span>
              </button>
              <button id="btn-title-online" class="btn-cta-online" type="button">
                <span class="btn-cta-main">オンライン協力</span>
                <span class="btn-cta-sub">MAX 8P // ROOM CODE</span>
              </button>
            </div>

            <div class="title-sec-row">
              <button id="btn-title-help" class="btn-skew" type="button">操作ガイド [H]</button>
              <button id="btn-title-quality" class="btn-skew btn-cyan" type="button">画質: HIGH</button>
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
              <div class="ctrl-row"><kbd>左クリック</kbd><span>高速斬撃 / 雷槍（速度で威力増大）</span></div>
              <div class="ctrl-row"><kbd>SHIFT + WASD</kbd><span>空中回転回避（指定方向へロール）</span></div>
              <div class="ctrl-row"><kbd>TAB</kbd><span>部位ロックオン切替</span></div>
              <div class="ctrl-row"><kbd>F / C / V</kbd><span>回転突撃 / 閃光弾 / 過給噴射</span></div>
              <div class="ctrl-row"><kbd>1・2・3 / R</kbd><span>兵装切替 / ブレード換装</span></div>
            </div>
            <div class="ctrl-tip">
              <span>TIP</span> <b>スピードを乗せるほど斬撃威力が激増!</b> 巨人の手は [SHIFT+方向] の回転回避でかわし、超高速で斬り抜けろ!
            </div>
          </div>
        </aside>
      </div>
    `;

    document.getElementById('btn-title-start')?.addEventListener('click', () => {
      cachedHandlers.onStartGame?.();
    });
    document.getElementById('btn-title-online')?.addEventListener('click', () => {
      cachedHandlers.onOpenOnline?.();
    });
    document.getElementById('btn-title-help')?.addEventListener('click', () => {
      document.getElementById('title-controls-drawer')?.classList.toggle('hidden');
    });
    document.getElementById('btn-title-quality')?.addEventListener('click', () => {
      cachedHandlers.onCycleQuality?.();
    });
    document.getElementById('btn-title-bgm')?.addEventListener('click', () => {
      cachedHandlers.onToggleBgm?.();
    });
    document.getElementById('btn-title-mouse')?.addEventListener('click', () => {
      cachedHandlers.onToggleMouseOnly?.();
    });

    titleEl.querySelectorAll('.raid-select-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const st = Number(btn.getAttribute('data-stage'));
        if (st) cachedHandlers.onSelectStage?.(st);
      });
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

  // 3. Pause Modal (Clean Voxel Menu — Zero Forge/Leveling!)
  const pauseEl = document.getElementById('pause-modal');
  if (pauseEl) {
    pauseEl.innerHTML = `
      <div class="modal-card pause-card">
        <div class="modal-header">
          <div>
            <div class="modal-eyebrow">RAID PAUSED</div>
            <h2 class="modal-title">作戦一時中断</h2>
          </div>
          <span class="modal-key-hint">[ESC] 再開</span>
        </div>
        <div class="pause-actions">
          <button id="btn-pause-resume" class="btn-cta-primary compact" type="button">
            <span class="btn-cta-main">戦線に復帰する</span>
            <span class="btn-cta-sub">RESUME RAID</span>
          </button>
          <div class="pause-row-2">
            <button id="btn-pause-quality" class="btn-skew btn-cyan" type="button">画質: HIGH</button>
            <button id="btn-pause-bgm" class="btn-skew" type="button">BGM ON</button>
          </div>
          <button id="btn-pause-mouse" class="btn-skew full" type="button">マウス完結切替 [G]</button>
          <button id="btn-pause-title" class="btn-skew btn-danger full" type="button">タイトルへ帰還</button>
        </div>
      </div>
    `;

    document.getElementById('btn-pause-resume')?.addEventListener('click', () => {
      cachedHandlers.onTogglePause?.();
    });
    document.getElementById('btn-pause-quality')?.addEventListener('click', () => {
      cachedHandlers.onCycleQuality?.();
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

  // 4. Online 8-Player Lobby Modal shell
  const onlineEl = document.getElementById('online-modal');
  if (onlineEl) {
    onlineEl.innerHTML = `<div class="modal-card online-card"><div id="online-content"></div></div>`;
  }

  // 5. Result Modal (Pure Squad Raid Summary — No Level/Materials!)
  const resultEl = document.getElementById('result-modal');
  if (resultEl) {
    resultEl.innerHTML = `
      <div class="modal-card result-card">
        <div class="result-top">
          <div class="result-titles">
            <div id="res-banner-sub" class="modal-eyebrow">RAID COMPLETE</div>
            <h2 id="res-banner-title" class="result-headline">超巨像討伐完了!!</h2>
          </div>
          <div class="rank-wrap">
            <div class="rank-lbl">RANK</div>
            <div id="res-rank-stamp" class="rank-stamp rank-S">S</div>
          </div>
        </div>

        <div id="res-stats-grid" class="result-stats-grid"></div>

        <div class="result-actions">
          <button id="btn-res-next" class="btn-cta-primary compact hidden" type="button">
            <span class="btn-cta-main">次のレイドへ出撃</span>
            <span class="btn-cta-sub">NEXT BOSS RAID</span>
          </button>
          <button id="btn-res-retry" class="btn-skew btn-gold" type="button">もう一度出撃</button>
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
    document.getElementById('btn-res-title')?.addEventListener('click', () => {
      cachedHandlers.onReturnToTitle?.();
    });
  }
}

export function updateTitleBest(state) {
  if (!state) return;
  const subEl = document.getElementById('title-stage-sub');
  const recEl = document.getElementById('title-record-label');

  const stDef = STAGE_DEFS[(state.selectedStage || 1) - 1] || STAGE_DEFS[0];
  if (subEl) subEl.textContent = stDef.sub;

  document.querySelectorAll('#title-raid-grid .raid-select-btn').forEach((btn) => {
    const id = Number(btn.getAttribute('data-stage'));
    btn.classList.toggle('selected', id === state.selectedStage);
  });

  if (recEl) {
    if (state.bestRecord) {
      recEl.textContent = `RANK ${state.bestRecord.rank} — ${fmtTime(state.bestRecord.time)} (RAID 0${state.bestRecord.stage})`;
    } else {
      recEl.textContent = '未記録 — 分隊で超巨像を討伐せよ';
    }
  }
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

export function showOnlineModal(show, state, handlers = cachedHandlers) {
  const el = document.getElementById('online-modal');
  if (!el) return;
  if (show && state) renderOnlineModal(state, handlers);
  el.classList.toggle('hidden', !show);
}

export function renderOnlineModal(state, handlers = cachedHandlers) {
  const box = document.getElementById('online-content');
  if (!box || !state) return;

  const net = state.net;
  const stDef = STAGE_DEFS[(state.selectedStage || 1) - 1] || STAGE_DEFS[0];
  const pCount = net.active ? Math.max(1, net.peers.length) : 1;
  const sc = getBossScaleForPlayers(pCount);
  const baseBossHp = (stDef.bosses || []).reduce((acc, b) => acc + (b.hp || 0), 0);
  const scaledBossHp = Math.round(baseBossHp * sc.hpMul);

  const stageBtnsHtml = STAGE_DEFS.map(
    (s) => `
    <button class="online-raid-chip ${s.id === state.selectedStage ? 'selected' : ''}" type="button" data-stage="${s.id}" ${net.role === 'guest' ? 'disabled' : ''}>
      <span>${s.code}</span>
      <b>${s.name}</b>
    </button>
  `
  ).join('');

  const slotsHtml = [];
  for (let i = 0; i < MAX_ONLINE_PLAYERS; i++) {
    const p = net.peers[i];
    if (p) {
      const colHex = `#${(p.color || 0x2ad4ff).toString(16).padStart(6, '0')}`;
      slotsHtml.push(`
        <div class="lobby-slot filled ${p.id === net.myId ? 'is-me' : ''}">
          <i class="sq-dot" style="background:${colHex}"></i>
          <span class="ls-name">${p.name}</span>
          <span class="ls-badge ${p.isHost ? 'host' : ''}">${p.isHost ? 'HOST' : 'READY'}</span>
        </div>
      `);
    } else {
      slotsHtml.push(`
        <div class="lobby-slot empty">
          <span class="ls-num">P${i + 1}</span>
          <span class="ls-empty-txt">参加待ち...</span>
        </div>
      `);
    }
  }

  box.innerHTML = `
    <div class="modal-header">
      <div>
        <div class="modal-eyebrow">ONLINE CO-OP LOBBY // 35Hz HIGH-BANDWIDTH SYNC</div>
        <h2 class="modal-title">オンライン協力レイド (最大${MAX_ONLINE_PLAYERS}人)</h2>
      </div>
      <button id="btn-online-close" class="btn-skew" type="button">閉じる</button>
    </div>

    <div class="online-name-row">
      <label for="input-callsign">プレイヤー名</label>
      <input id="input-callsign" class="vox-input" type="text" maxlength="12" value="${net.myName || ''}" placeholder="兵士名を入力" />
      <span class="online-status-pill ${net.active ? 'connected' : ''}">${net.status}</span>
    </div>

    ${
      !net.active
        ? `
      <div class="online-entry-grid">
        <div class="online-entry-card">
          <div class="oe-title">部屋を作成する (HOST)</div>
          <p class="oe-desc">4文字の部屋コードを発行します。コードを友達に共有するだけで最大8人で同時出撃できます。</p>
          <button id="btn-create-room" class="btn-cta-primary compact" type="button">
            <span class="btn-cta-main">部屋コードを発行</span>
            <span class="btn-cta-sub">CREATE ROOM</span>
          </button>
        </div>

        <div class="online-entry-card">
          <div class="oe-title">部屋コードで参加 (GUEST)</div>
          <p class="oe-desc">ホストから共有された4文字の部屋コードを入力して参加します。</p>
          <div class="join-input-row">
            <input id="input-room-code" class="vox-input code-input" type="text" maxlength="6" placeholder="例: A7K9" />
            <button id="btn-join-room" class="btn-skew btn-cyan" type="button">参加する</button>
          </div>
        </div>
      </div>
      `
        : `
      <div class="room-code-banner">
        <div class="rc-left">
          <span class="rc-lbl">ROOM CODE</span>
          <b id="room-code-display" class="rc-val">${net.roomCode}</b>
        </div>
        <div class="rc-actions">
          <button id="btn-copy-code" class="btn-skew btn-gold" type="button">コードをコピー</button>
          <button id="btn-copy-url" class="btn-skew btn-cyan" type="button">招待URLをコピー</button>
          <button id="btn-leave-room" class="btn-skew btn-danger" type="button">退室</button>
        </div>
      </div>

      <div class="online-scale-bar">
        <div class="os-left">
          <span class="os-lbl">人数バランス自動調整</span>
          <b class="os-val">現在 ${pCount} / ${MAX_ONLINE_PLAYERS}人 → ボスHP倍率 x${sc.hpMul.toFixed(2)}</b>
        </div>
        <div class="os-right">対象総HP: <b>${scaledBossHp.toLocaleString()}</b> / 同期: <b>${net.syncHz}Hz</b></div>
      </div>

      <div class="online-raid-row">${stageBtnsHtml}</div>

      <div class="lobby-roster-grid">${slotsHtml.join('')}</div>

      <div class="online-footer">
        ${
          net.role === 'host'
            ? `
          <button id="btn-host-launch" class="btn-cta-primary compact" type="button">
            <span class="btn-cta-main">全員でレイド出撃!! (${pCount}人)</span>
            <span class="btn-cta-sub">LAUNCH ONLINE RAID</span>
          </button>
          `
            : `<div class="guest-wait-msg">ホストの出撃を待機中... (出撃すると自動で戦場へ移動します)</div>`
        }
      </div>
      `
    }
  `;

  document.getElementById('btn-online-close')?.addEventListener('click', () => {
    showOnlineModal(false);
  });

  const nameInput = document.getElementById('input-callsign');
  nameInput?.addEventListener('change', () => {
    handlers.onSetCallsign?.(nameInput.value);
  });

  document.getElementById('btn-create-room')?.addEventListener('click', () => {
    if (nameInput) handlers.onSetCallsign?.(nameInput.value);
    handlers.onCreateRoom?.();
  });

  const codeInput = document.getElementById('input-room-code');
  document.getElementById('btn-join-room')?.addEventListener('click', () => {
    if (nameInput) handlers.onSetCallsign?.(nameInput.value);
    handlers.onJoinRoom?.(codeInput?.value || '');
  });
  codeInput?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      if (nameInput) handlers.onSetCallsign?.(nameInput.value);
      handlers.onJoinRoom?.(codeInput.value);
    }
  });

  document.getElementById('btn-copy-code')?.addEventListener('click', (e) => {
    try { navigator.clipboard?.writeText(net.roomCode); } catch (_) {}
    e.currentTarget.textContent = 'コピー完了!';
  });

  document.getElementById('btn-copy-url')?.addEventListener('click', (e) => {
    const u = new URL(window.location.href);
    u.searchParams.set('room', net.roomCode);
    try { navigator.clipboard?.writeText(u.toString()); } catch (_) {}
    e.currentTarget.textContent = 'URLコピー完了!';
  });

  document.getElementById('btn-leave-room')?.addEventListener('click', () => {
    handlers.onDisconnectRoom?.();
  });

  document.getElementById('btn-host-launch')?.addEventListener('click', () => {
    handlers.onHostLaunchRaid?.();
  });

  box.querySelectorAll('.online-raid-chip').forEach((btn) => {
    btn.addEventListener('click', () => {
      const st = Number(btn.getAttribute('data-stage'));
      if (st) handlers.onSelectStage?.(st);
    });
  });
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
    titleEl.textContent = victory
      ? '超巨像討伐完了!!'
      : state.defeatReason === 'devoured'
      ? '巨人に捕食された — DEVOURED'
      : '戦線崩壊 — 作戦失敗';
    titleEl.classList.toggle('defeat', !victory);
  }
  if (subEl) {
    subEl.textContent = victory
      ? `RAID COMPLETE // ${stDef.code} ${stDef.name}`
      : state.defeatReason === 'devoured'
      ? `DEVOURED BY COLOSSUS // ${stDef.code} ${stDef.name}`
      : `RAID FAILED // ${stDef.code} ${stDef.name}`;
  }
  if (stampEl) {
    const safeRank = String(rank || (victory ? 'B' : 'F')).toUpperCase();
    stampEl.textContent = safeRank;
    stampEl.className = `rank-stamp rank-${safeRank}`;
  }

  if (gridEl) {
    gridEl.innerHTML = `
      <div class="res-stat"><span class="rs-lbl">討伐タイム</span><b class="rs-val">${fmtTime(state.missionTime)}</b></div>
      <div class="res-stat"><span class="rs-lbl">巨人撃破数</span><b class="rs-val gold">${state.kills} 体</b></div>
      <div class="res-stat"><span class="rs-lbl">うなじ致命撃</span><b class="rs-val crimson">${state.crits} 回</b></div>
      <div class="res-stat"><span class="rs-lbl">ジャスト回避</span><b class="rs-val cyan">${state.justEvades} 回</b></div>
      <div class="res-stat"><span class="rs-lbl">最高飛行速度</span><b class="rs-val">${Math.round(state.topSpeedKmh)} KM/H</b></div>
      <div class="res-stat"><span class="rs-lbl">最高スタイル / 最大コンボ</span><b class="rs-val gold">${state.style?.peakRank || 'D'} / ${state.style?.maxCombo || 0} HIT</b></div>
      <div class="res-stat"><span class="rs-lbl">味方蘇生 / 分隊連携</span><b class="rs-val cyan">${state.revives || 0}回 / ${Math.round(state.squadDamage || 0)} DMG</b></div>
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
