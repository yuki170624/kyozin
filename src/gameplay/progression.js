import { WEAPON_SPECS, STAGE_DEFS } from '../core/config.js';

const BEST_STORAGE_KEY = 'aero_slayer_raid_best_v3';

export function loadProgression(state) {
  try {
    const rawBest = window.localStorage.getItem(BEST_STORAGE_KEY);
    if (rawBest) {
      const best = JSON.parse(rawBest);
      if (best && typeof best.time === 'number' && best.rank) {
        state.bestRecord = {
          rank: String(best.rank),
          time: Math.max(0, best.time),
          stage: Math.max(1, Math.min(STAGE_DEFS.length, Math.floor(Number(best.stage) || 1))),
        };
      }
    }
  } catch (_) {}
}

export function saveProgression(state) {
  try {
    if (state.bestRecord) {
      window.localStorage.setItem(BEST_STORAGE_KEY, JSON.stringify(state.bestRecord));
    }
  } catch (_) {}
}

// Pure skill-based balanced multipliers (leveling & upgrade grind removed)
export function getPlayerAtkMul() {
  return 1.15;
}

export function getPlayerDefRed() {
  return 0.12;
}

export function getWeaponMul(_state, idx) {
  const spec = WEAPON_SPECS[idx] || WEAPON_SPECS[0];
  return spec.baseMul || 1.0;
}

// No-op stub kept for combat.js API compatibility (no materials/EXP drops)
export function grantTitanMaterials() {}
