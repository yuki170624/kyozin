// Core constants and MMO-scale Squad Raid configuration for AERO // SLAYER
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
    reachMul: 1.0,
    cd: 0.24,
  },
  {
    idx: 1,
    id: 'spear',
    name: '雷槍（THUNDER SPEAR）',
    shortName: '雷槍',
    key: '2',
    desc: '硬質化装甲を貫通・爆砕するロケット爆発槍。着弾後0.55秒で超高圧爆轟。',
    baseMul: 1.0,
    reachMul: 1.0,
    cd: 0.52,
  },
  {
    idx: 2,
    id: 'greatblade',
    name: '対巨人大太刀',
    shortName: '大太刀',
    key: '3',
    desc: '圧倒的リーチと超高速時の爆発倍率が特徴の重斬撃ブレード。振りが重いため加速斬り抜け専用。',
    baseMul: 1.12,
    reachMul: 1.38,
    cd: 0.44,
  },
];

// MMO-Scale Long-Form Boss Raids — High HP, Enrage Phases, Armor Regen, Deadly Grab/Swat/Wire-Snatch!
export const STAGE_DEFS = [
  {
    id: 1,
    code: 'RAID 01',
    name: '超大型巨人 討伐戦',
    bossTitle: '超大型巨人 // COLOSSAL TITAN',
    sub: '壁に迫る60m級の超大型・鎧巨像。捕食と叩き落としを回避し分隊で討伐せよ',
    bosses: [
      {
        kind: 'armored',
        x: 0,
        z: -48,
        sc: 3.85,
        hp: 7200,
        armorHp: 1350,
        atkDmg: 36,
        speed: 7.2,
        turnRate: 0.60,
        name: '超大型巨人 // COLOSSAL TITAN',
      },
    ],
    escorts: [
      { kind: 'abnormal', x: -56, z: -30, hp: 640, atkDmg: 24 },
      { kind: 'normal', x: 56, z: -36, hp: 580, atkDmg: 22 },
    ],
    waves: ['超大型巨人 レイド戦'],
  },
  {
    id: 2,
    code: 'RAID 02',
    name: '獣の超巨像 迎撃戦',
    bossTitle: '獣の超巨像 // BEAST COLOSSUS',
    sub: '散弾投石＆広範囲叩き落とし。仲間を蘇生しつつ長期戦を制せ',
    bosses: [
      {
        kind: 'thrower',
        x: 0,
        z: -58,
        sc: 2.55,
        hp: 8200,
        armorHp: 0,
        atkDmg: 38,
        speed: 6.2,
        turnRate: 0.78,
        name: '獣の超巨像 // BEAST COLOSSUS',
      },
    ],
    escorts: [
      { kind: 'abnormal', x: -58, z: -26, hp: 700, atkDmg: 26 },
      { kind: 'abnormal', x: 58, z: -28, hp: 700, atkDmg: 26 },
    ],
    waves: ['獣の超巨像 レイド戦'],
  },
  {
    id: 3,
    code: 'RAID 03',
    name: '顎の高速巨像 追撃戦',
    bossTitle: '顎の高速巨像 // JAW TITAN',
    sub: '硬質化の顎と鉤爪で空中へ跳躍襲撃する超スピード型ボス。脚を砕き跳躍を封じろ',
    bosses: [
      {
        kind: 'jaw',
        x: 0,
        z: -52,
        sc: 1.85,
        hp: 5800,
        armorHp: 0,
        atkDmg: 34,
        speed: 14.5,
        turnRate: 1.45,
        name: '顎の高速巨像 // JAW TITAN',
      },
    ],
    escorts: [
      { kind: 'abnormal', x: -54, z: -26, hp: 620, atkDmg: 24 },
      { kind: 'abnormal', x: 54, z: -28, hp: 620, atkDmg: 24 },
    ],
    waves: ['顎の高速巨像 レイド戦'],
  },
  {
    id: 4,
    code: 'RAID 04',
    name: '女型の格闘巨像 迎撃戦',
    bossTitle: '女型の格闘巨像 // FEMALE TITAN',
    sub: '蒼い硬質化ハイキック＆連続格闘、さらにうなじを硬質化ガードで防御する強敵',
    bosses: [
      {
        kind: 'female',
        x: 0,
        z: -54,
        sc: 2.35,
        hp: 6600,
        armorHp: 0,
        atkDmg: 36,
        speed: 10.6,
        turnRate: 1.18,
        name: '女型の格闘巨像 // FEMALE TITAN',
      },
    ],
    escorts: [
      { kind: 'normal', x: -50, z: -32, hp: 600, atkDmg: 22 },
      { kind: 'abnormal', x: 52, z: -34, hp: 680, atkDmg: 24 },
    ],
    waves: ['女型の格闘巨像 レイド戦'],
  },
  {
    id: 5,
    code: 'RAID 05',
    name: '戦鎚の白亜巨像 攻城戦',
    bossTitle: '戦鎚の白亜巨像 // WARHAMMER TITAN',
    sub: '全長18m級の白亜大戦鎚と地面から突き上げる結晶スパイク。装甲を雷槍で砕け',
    bosses: [
      {
        kind: 'warhammer',
        x: 0,
        z: -58,
        sc: 2.85,
        hp: 7400,
        armorHp: 1100,
        atkDmg: 42,
        speed: 5.8,
        turnRate: 0.68,
        name: '戦鎚の白亜巨像 // WARHAMMER TITAN',
      },
    ],
    escorts: [
      { kind: 'normal', x: -58, z: -38, hp: 640, atkDmg: 24 },
      { kind: 'normal', x: 58, z: -38, hp: 640, atkDmg: 24 },
    ],
    waves: ['戦鎚の白亜巨像 レイド戦'],
  },
  {
    id: 6,
    code: 'RAID 06',
    name: '双璧超大型 決戦レイド',
    bossTitle: '双璧超大型 // TWIN COLOSSI',
    sub: '60m級超大型巨人＋獣の超巨像（総HP 13,200）との極限MMO総力戦',
    bosses: [
      {
        kind: 'armored',
        x: -34,
        z: -56,
        sc: 3.65,
        hp: 6400,
        armorHp: 1150,
        atkDmg: 38,
        speed: 7.0,
        turnRate: 0.58,
        name: '超大型巨人 // COLOSSAL TITAN',
      },
      {
        kind: 'thrower',
        x: 36,
        z: -60,
        sc: 2.45,
        hp: 6800,
        armorHp: 0,
        atkDmg: 38,
        speed: 6.0,
        turnRate: 0.76,
        name: '獣の超巨像 // BEAST COLOSSUS',
      },
    ],
    escorts: [
      { kind: 'abnormal', x: 0, z: -92, hp: 760, atkDmg: 26 },
    ],
    waves: ['双璧超巨像 極限レイド'],
  },
  {
    id: 7,
    code: 'RAID 07',
    name: '白亜と蒼拳の連合軍',
    bossTitle: '三巨像連合 // TRINITY COLOSSI',
    sub: '戦鎚＋女型＋顎の三巨像同時出撃（総HP 16,200）！分隊連携＆オンライン協力向け極限レイド',
    bosses: [
      {
        kind: 'warhammer',
        x: 0,
        z: -68,
        sc: 2.75,
        hp: 6000,
        armorHp: 950,
        atkDmg: 40,
        speed: 5.6,
        turnRate: 0.66,
        name: '戦鎚の白亜巨像 // WARHAMMER TITAN',
      },
      {
        kind: 'female',
        x: -40,
        z: -48,
        sc: 2.25,
        hp: 5400,
        armorHp: 0,
        atkDmg: 35,
        speed: 10.2,
        turnRate: 1.12,
        name: '女型の格闘巨像 // FEMALE TITAN',
      },
      {
        kind: 'jaw',
        x: 40,
        z: -46,
        sc: 1.80,
        hp: 4800,
        armorHp: 0,
        atkDmg: 32,
        speed: 13.8,
        turnRate: 1.38,
        name: '顎の高速巨像 // JAW TITAN',
      },
    ],
    escorts: [],
    waves: ['白亜と蒼拳の連合軍 極限レイド'],
  },
];

export const MAX_ONLINE_PLAYERS = 8;

/**
 * Momentum-driven slash damage multiplier shared by combat.js and hud.js.
 * Standing / slow ground clicking deals minimal damage (0.18x–0.35x), while
 * high-speed ODM swings and Overdrive dives skyrocket damage up to 4.2x!
 */
export function getSpeedDamageMultiplier(spdKmh = 0) {
  const s = Math.max(0, Number(spdKmh) || 0);
  if (s < 35) {
    // Ground walking / stationary spam: very weak!
    return 0.18 + (s / 35) * 0.17; // 0.18x .. 0.35x
  }
  if (s < 90) {
    // Building momentum on wires
    return 0.35 + ((s - 35) / 55) * 0.80; // 0.35x .. 1.15x
  }
  if (s < 160) {
    // High-speed ODM swing & gas boost sweet range
    return 1.15 + ((s - 90) / 70) * 1.30; // 1.15x .. 2.45x
  }
  // Supersonic dive / Overdrive boost!
  return Math.min(4.2, 2.45 + ((s - 160) / 120) * 1.75); // 2.45x .. 4.20x
}

/**
 * Dynamic MMO Raid Scaling based on total human players (1..8).
 * Keeps solo tough & epic while scaling Boss HP, Armor & Part durability smoothly for up to 8 players!
 */
export function getBossScaleForPlayers(playerCount = 1) {
  const n = Math.max(1, Math.min(MAX_ONLINE_PLAYERS, Math.floor(Number(playerCount) || 1)));
  // 1p: 1.00x | 2p: 1.38x | 3p: 1.80x | 4p: 2.28x | 5p: 2.80x | 6p: 3.35x | 7p: 3.92x | 8p: 4.50x
  const table = [1.0, 1.38, 1.8, 2.28, 2.8, 3.35, 3.92, 4.5];
  const hpMul = table[n - 1] || 1.0;
  const armorMul = Number((1.0 + (n - 1) * 0.38).toFixed(2));
  const partMul = Number((1.0 + (n - 1) * 0.32).toFixed(2));
  return { count: n, hpMul, armorMul, partMul };
}

export const ONLINE_PLAYER_COLORS = [
  0x2ad4ff, // P1 Cyan
  0xf7c948, // P2 Gold
  0x30e88e, // P3 Emerald
  0xff6b85, // P4 Coral
  0xc084fc, // P5 Violet
  0xff9f43, // P6 Amber
  0x5efce8, // P7 Aqua
  0xfef08a, // P8 Lemon
];

export const SQUAD_ROSTER = [
  { id: 'cain', name: 'カイン', role: '隊長・双剣', weapon: 0, accent: 0xf7c948, hair: 0x1b2029 },
  { id: 'mira', name: 'ミラ', role: '副長・雷槍', weapon: 1, accent: 0x2ad4ff, hair: 0x8b2c2c },
  { id: 'leo', name: 'レオ', role: '精鋭・大太刀', weapon: 2, accent: 0x30e88e, hair: 0xc99c52 },
];

export const PART_KEYS = ['nape', 'legs', 'arms'];

export const COLORS = {
  SUN_HEX: 0xffd29d,
  SKY_ZENITH: 0x1e4072,
  SKY_HORIZON: 0xd99b66,
  FOG_HEX: 0xc29370,
  GOLD: 0xf7c948,
  RED: 0xf2385a,
  CYAN: 0x2ad4ff,
  STEAM: 0xf4f7fb,
};
