import * as THREE from 'three';

export function createInitialPlayerState() {
  return {
    x: 0,
    y: 22,
    z: 118,
    vx: 0,
    vy: 0,
    vz: 0,
    yaw: 0,
    roll: 0,
    pitch: 0,
    onGround: false,
    wallRunning: false,
    wallNormal: new THREE.Vector3(),
    hp: 180,
    maxHp: 180,
    downed: false,
    reviveProgress: 0,
    invuln: 0,
    gas: 100,
    maxGas: 100,
    bladeDur: 100,
    spareBlades: 5,
    weapon: 0,
    spears: 6,
    maxSpears: 6,
    slashCd: 0,
    slashAnim: 0,
    slashCombo: 0,
    lastSlashTime: -10,
    rapidSlashCount: 0,
    dodgeCd: 0,
    dodgeTimer: 0,
    dodgeDuration: 0.38,
    dodgeRollDir: 0, // -1 left barrel roll, 1 right barrel roll
    dodgeFlipDir: 0, // 1 front flip, -1 back flip
    spiralCd: 0,
    spiralTimer: 0,
    spiralDir: new THREE.Vector3(),
    spiralHits: new Set(),
    flashCd: 0,
    ult: 0,
    ultTimer: 0,
    ultStepCd: 0,
    wireOnTitanTime: 0,
    hazard: {
      type: null, // null | 'grabbed' | 'wire_grabbed' | 'slammed'
      titan: null,
      timer: 0,
      maxTimer: 0,
      struggle: 0,
    },
    wireL: {
      active: false,
      x: 0,
      y: 0,
      z: 0,
      restLen: 0,
      titan: null,
      partKey: null,
      offset: new THREE.Vector3(),
      fireTime: 0,
    },
    wireR: {
      active: false,
      x: 0,
      y: 0,
      z: 0,
      restLen: 0,
      titan: null,
      partKey: null,
      offset: new THREE.Vector3(),
      fireTime: 0,
    },
  };
}

export function createGameState() {
  return {
    appState: 'title', // 'title' | 'playing' | 'paused' | 'result'
    isPointerLocked: false,
    mouseOnlyMode: false,
    keys: {},
    mouseDrag: { down: false, lastX: 0, lastY: 0 },

    // Camera state
    camYaw: 0,
    camPitch: 0.14,
    camRoll: 0,
    camFov: 74,
    camZoomOffset: 0,
    screenShake: 0,
    titleOrbitAngle: 0.45,

    // Raid & timing
    selectedStage: 1,
    wave: 1,
    missionTime: 0,
    topSpeedKmh: 0,
    kills: 0,
    crits: 0,
    justEvades: 0,
    revives: 0,
    squadDamage: 0,
    defeatReason: null, // null | 'devoured' | 'slain'
    style: {
      points: 0, // 0..700 (D, C, B, A, S, SS, SSS)
      combo: 0,
      maxCombo: 0,
      peakRank: 'D',
      decayTimer: 0,
      lastAction: '',
    },
    finishCamTimer: 0,
    finishCamTarget: null,
    hitstop: 0,
    slowMoTimer: 0,
    impactTimer: 0,
    damageFlash: 0,
    elapsedTime: 0,

    // Best records per raid (zero leveling/grinding)
    bestRecord: null,
    prog: {
      unlocked: [true, true, true, true, true, true, true],
    },

    // World & entities
    player: createInitialPlayerState(),
    allies: [], // Live AI voxel squadmates with HP, downed state & revive beacons
    remotePlayers: new Map(), // Online peerId -> remote player state & voxel rig
    net: {
      active: false,
      role: 'offline', // 'offline' | 'host' | 'guest'
      roomCode: '',
      myId: '',
      myName: '兵士',
      myColor: 0x2ad4ff,
      peers: [], // [{ id, name, color, isHost, pingMs, hp, maxHp, downed }]
      pingMs: 0,
      syncHz: 35,
      status: 'オフライン',
      bossScaleMul: 1.0,
      playerCount: 1,
    },
    buildings: [], // { minX, maxX, minY, maxY, minZ, maxZ, height, roofY, isWall }
    resupplySpots: [], // { x, z, r, beacon }
    titans: [],
    boulders: [],
    spikes: [],
    spears3D: [],
    lockState: { active: false, titan: null, partKey: 'nape' },
    hookPreview: null, // { point, titan, partKey, dist }
    sweetSpot: { visible: false, inSweet: false, dist: 999, ratio: 1, behind: false },
    nearDanger: false,
    dangerText: '',
    reviveState: { active: false, ally: null, progress: 0 },
    resupplied: false,
  };
}
