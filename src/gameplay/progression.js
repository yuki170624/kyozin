import { WEAPON_SPECS } from '../core/config.js';

const PROG_STORAGE_KEY = 'aero_slayer_prog_v2';
const BEST_STORAGE_KEY = 'aero_slayer_best_v2';
const MAX_WEAPON_LEVEL = 10;

function calcExpToNext(level) {
  return Math.floor(100 * Math.pow(1.28, Math.max(0, level - 1)));
}

export function loadProgression(state) {
  try {
    const rawProg = window.localStorage.getItem(PROG_STORAGE_KEY);
    if (rawProg) {
      const parsed = JSON.parse(rawProg);
      if (parsed && typeof parsed === 'object') {
        const level = Math.max(1, Math.floor(Number(parsed.level) || 1));
        const exp = Math.max(0, Math.floor(Number(parsed.exp) || 0));
        const expToNext = Math.max(50, Math.floor(Number(parsed.expToNext) || calcExpToNext(level)));

        state.prog.level = level;
        state.prog.exp = exp;
        state.prog.expToNext = expToNext;

        if (parsed.mats && typeof parsed.mats === 'object') {
          state.prog.mats.iron = Math.max(0, Math.floor(Number(parsed.mats.iron) || 0));
          state.prog.mats.crystal = Math.max(0, Math.floor(Number(parsed.mats.crystal) || 0));
          state.prog.mats.core = Math.max(0, Math.floor(Number(parsed.mats.core) || 0));
        }

        if (Array.isArray(parsed.unlocked)) {
          state.prog.unlocked = WEAPON_SPECS.map((_, i) =>
            i === 0 ? true : parsed.unlocked[i] !== undefined ? Boolean(parsed.unlocked[i]) : true
          );
        }

        if (Array.isArray(parsed.wepLv)) {
          state.prog.wepLv = WEAPON_SPECS.map((_, i) =>
            Math.max(1, Math.min(MAX_WEAPON_LEVEL, Math.floor(Number(parsed.wepLv[i]) || 1)))
          );
        }
      }
    }

    const rawBest = window.localStorage.getItem(BEST_STORAGE_KEY);
    if (rawBest) {
      const best = JSON.parse(rawBest);
      if (best && typeof best.time === 'number' && best.rank) {
        state.bestRecord = {
          rank: String(best.rank),
          time: Math.max(0, best.time),
          stage: Math.max(1, Math.min(5, Math.floor(Number(best.stage) || 1))),
        };
      }
    }
  } catch (_) {
    // Ignore storage errors in restricted or private browsing contexts
  }
}

export function saveProgression(state) {
  try {
    window.localStorage.setItem(PROG_STORAGE_KEY, JSON.stringify(state.prog));
    if (state.bestRecord) {
      window.localStorage.setItem(BEST_STORAGE_KEY, JSON.stringify(state.bestRecord));
    }
  } catch (_) {
    // Ignore quota or privacy mode errors
  }
}

export function getPlayerAtkMul(state) {
  const lv = state?.prog?.level || 1;
  return 1.0 + (lv - 1) * 0.12;
}

export function getPlayerDefRed(state) {
  const lv = state?.prog?.level || 1;
  return Math.min(0.65, (lv - 1) * 0.045);
}

export function getWeaponMul(state, idx) {
  const spec = WEAPON_SPECS[idx] || WEAPON_SPECS[0];
  const lv = state?.prog?.wepLv?.[idx] || 1;
  return spec.baseMul + (lv - 1) * spec.lvStep;
}

export function addExp(amount, state, deps = {}) {
  const gain = Math.max(0, Math.round(Number(amount) || 0));
  if (gain <= 0) return false;

  state.prog.exp += gain;
  let leveledUp = false;

  while (state.prog.exp >= state.prog.expToNext) {
    state.prog.exp -= state.prog.expToNext;
    state.prog.level += 1;
    state.prog.expToNext = calcExpToNext(state.prog.level);
    leveledUp = true;
  }

  if (leveledUp) {
    const newMaxHp = 100 + (state.prog.level - 1) * 10;
    state.player.maxHp = newMaxHp;
    state.player.hp = newMaxHp;

    const atkPct = Math.round(getPlayerAtkMul(state) * 100);
    if (deps?.audio?.levelUp) {
      deps.audio.levelUp();
    } else if (deps?.audio?.ult) {
      deps.audio.ult();
    } else if (deps?.audio?.ui) {
      deps.audio.ui();
    }

    deps?.ui?.showCutIn?.(
      `LEVEL UP!! LV.${state.prog.level}`,
      `攻撃倍率 ${atkPct}% / HP完全回復 (${newMaxHp})`,
      1800
    );
    deps?.ui?.spawnOno?.('覚醒!!', 'gold', 50, 26);
    deps?.ui?.addKillfeed?.(`⬆ LEVEL UP! LV.${state.prog.level} (攻撃 ${atkPct}% / HP全快)`);
  }

  saveProgression(state);
  return leveledUp;
}

export function grantTitanMaterials(t, pt, state, deps = {}) {
  const kind = t?.kind || 'normal';
  const stageScale = Math.max(0, (state.selectedStage || 1) - 1);

  let iron = 2;
  let crystal = 1;
  let core = 0;
  let exp = 45;

  if (kind === 'armored') {
    iron = 5;
    crystal = 4;
    core = 2;
    exp = 150;
  } else if (kind === 'thrower') {
    iron = 3;
    crystal = 2;
    core = 1;
    exp = 80;
  } else if (kind === 'abnormal') {
    iron = 3;
    crystal = 2;
    core = 0;
    exp = 68;
  }

  iron += Math.floor(stageScale * 0.6);
  crystal += stageScale >= 2 ? 1 : 0;
  exp = Math.round(exp * (1 + stageScale * 0.16));

  state.prog.mats.iron += iron;
  state.prog.mats.crystal += crystal;
  state.prog.mats.core += core;

  const dropParts = [];
  if (iron > 0) dropParts.push(`鉄+${iron}`);
  if (crystal > 0) dropParts.push(`結晶+${crystal}`);
  if (core > 0) dropParts.push(`巨人核+${core}`);
  const dropStr = dropParts.join(' ');

  if (pt) {
    deps?.ui?.popDmg?.(pt, `${dropStr} / +${exp}EXP`, 'gold', deps?.camera);
  }
  deps?.ui?.addKillfeed?.(`✦ 素材獲得: ${dropStr} (+${exp} EXP)`);

  addExp(exp, state, deps);
}

export function canAfford(cost, state) {
  if (!cost) return true;
  const m = state?.prog?.mats;
  if (!m) return false;
  return (
    m.iron >= (cost.iron || 0) &&
    m.crystal >= (cost.crystal || 0) &&
    m.core >= (cost.core || 0)
  );
}

export function spendCost(cost, state) {
  if (!cost) return true;
  if (!canAfford(cost, state)) return false;

  state.prog.mats.iron -= cost.iron || 0;
  state.prog.mats.crystal -= cost.crystal || 0;
  state.prog.mats.core -= cost.core || 0;
  saveProgression(state);
  return true;
}

export function formatCost(cost) {
  if (!cost) return '無料';
  const parts = [];
  if (cost.iron > 0) parts.push(`超硬質鉄×${cost.iron}`);
  if (cost.crystal > 0) parts.push(`硬質結晶×${cost.crystal}`);
  if (cost.core > 0) parts.push(`巨人核×${cost.core}`);
  return parts.length > 0 ? parts.join(' / ') : '無料';
}

export function craftOrUpgradeWeapon(idx, state, deps = {}) {
  const spec = WEAPON_SPECS[idx];
  if (!spec) return false;

  const isUnlocked = Boolean(state.prog.unlocked[idx]);

  if (!isUnlocked) {
    const cost = spec.craftCost || { iron: 5, crystal: 2, core: 0 };
    if (!spendCost(cost, state)) {
      deps?.audio?.ui?.();
      deps?.ui?.showBanner?.('素材不足!!', `必要素材: ${formatCost(cost)}`, 1400);
      return false;
    }

    state.prog.unlocked[idx] = true;
    state.prog.wepLv[idx] = 1;
    saveProgression(state);

    if (deps?.audio?.levelUp) deps.audio.levelUp();
    else deps?.audio?.ui?.();

    deps?.ui?.showBanner?.('新兵装 製造完了!!', `${spec.name} を配備した！`, 1600);
    deps?.ui?.addKillfeed?.(`⚒ 製造完了: ${spec.name}`);
    return true;
  }

  const curLv = state.prog.wepLv[idx] || 1;
  if (curLv >= MAX_WEAPON_LEVEL) {
    deps?.audio?.ui?.();
    deps?.ui?.showBanner?.('最大強化到達!!', `${spec.name} は既に限界突破済み！`, 1200);
    return false;
  }

  const cost = spec.costForNext(curLv);
  if (!spendCost(cost, state)) {
    deps?.audio?.ui?.();
    deps?.ui?.showBanner?.('素材不足!!', `必要素材: ${formatCost(cost)}`, 1400);
    return false;
  }

  state.prog.wepLv[idx] = curLv + 1;
  saveProgression(state);

  if (deps?.audio?.levelUp) deps.audio.levelUp();
  else deps?.audio?.ui?.();

  const nextMul = getWeaponMul(state, idx).toFixed(2);
  deps?.ui?.showBanner?.(`兵装強化 LV.${curLv + 1}!!`, `${spec.name} 威力倍率 x${nextMul}`, 1500);
  deps?.ui?.addKillfeed?.(`⚒ 強化成功: ${spec.name} LV.${curLv + 1} (x${nextMul})`);
  return true;
}
