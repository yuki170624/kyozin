// Core constants and balanced AAA game configuration for AERO // SLAYER
export const CITY_R = 190;
export const WALL_H = 56;

export const PHYSICS = {
  GRAVITY: 17.5,
  MAX_SPEED: 62,
  WIRE_MAX_RANGE: 125,
  WIRE_PULL_SINGLE: 36,
  WIRE_PULL_DUAL: 52,
  SWING_LATERAL: 36,
  GAS_BOOST_ACCEL: 38,
  GAS_DRAIN_RATE: 12.5,
  GAS_GROUND_REGEN: 14,
  GROUND_SPEED: 13.5,
  JUMP_SPEED: 12.5,
  WALL_RUN_MIN_SPEED: 12,
};

export const WEAPON_SPECS = [
  {
    idx: 0,
    id: 'dual',
    name: '超硬質双剣',
    shortName: '双剣',
    key: '1',
    desc: '高速連撃とガス回収に優れる標準兵装。背後からの完全切断で爆発的火力を発揮。',
    baseMul: 1.0,
    lvStep: 0.16,
    reachMul: 1.0,
    cd: 0.24,
    costForNext(lv) {
      return { iron: 3 + lv * 2, crystal: lv >= 2 ? lv : 0, core: 0 };
    },
  },
  {
    idx: 1,
    id: 'spear',
    name: '雷槍（THUNDER SPEAR）',
    shortName: '雷槍',
    key: '2',
    desc: '硬質化装甲を貫通・爆砕するロケット爆発槍。着弾後0.55秒で超高圧爆轟。',
    baseMul: 1.0,
    lvStep: 0.20,
    reachMul: 1.0,
    cd: 0.52,
    craftCost: { iron: 5, crystal: 3, core: 1 },
    costForNext(lv) {
      return { iron: 4 + lv * 2, crystal: 2 + lv, core: lv >= 2 ? 1 : 0 };
    },
  },
  {
    idx: 2,
    id: 'greatblade',
    name: '対巨人大太刀',
    shortName: '大太刀',
    key: '3',
    desc: '圧倒的リーチと高倍率の重斬撃ブレード。一撃で巨人の部位やうなじを両断する。',
    baseMul: 1.0,
    lvStep: 0.22,
    reachMul: 1.42,
    cd: 0.36,
    costForNext(lv) {
      return { iron: 4 + lv * 2, crystal: 1 + lv, core: lv >= 3 ? 1 : 0 };
    },
  },
];

export const STAGE_DEFS = [
  {
    id: 1,
    name: '任務1: シガンシナ前線',
    waves: ['先遣隊迎撃', '奇行種・強襲部隊', '鎧の巨像 襲来'],
  },
  {
    id: 2,
    name: '任務2: トロスト防衛線',
    waves: ['防衛線突破', '投石部隊包囲', '鎧の巨像 強襲'],
  },
  {
    id: 3,
    name: '任務3: 中央市街地防衛',
    waves: ['市街地防衛', '重装投石迎撃', '鎧の巨像 決戦'],
  },
  {
    id: 4,
    name: '任務4: ウォール奪還作戦',
    waves: ['城壁奪還', '奇行種＆投石群', '鎧の巨像 覚醒'],
  },
  {
    id: 5,
    name: '任務5: 暁の最終決戦',
    waves: ['精鋭巨人軍団', '絶望包囲網', '鎧の巨像 究極体'],
  },
];

export const PART_KEYS = ['nape', 'legs', 'arms'];

export const COLORS = {
  SUN_HEX: 0xffd29d,
  SKY_ZENITH: 0x1e4072,
  SKY_HORIZON: 0xd99b66,
  FOG_HEX: 0xc29370,
  GOLD: 0xffd600,
  RED: 0xff2a4b,
  CYAN: 0x00d8ff,
  STEAM: 0xf4f7fb,
};
