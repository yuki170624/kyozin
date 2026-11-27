// ============================================================================
// AERO // SLAYER — Procedural AAA Web Audio Sound & Dynamic BGM Engine
// Zero external asset dependencies, studio master compressor bus, auto-unlock
// on first user gesture, stereo dynamic airspeed wind & ODM gas jet, visceral
// combat SFX, and Hiroyuki-Sawano-inspired heroic orchestral-rock BGM.
// ============================================================================

const NOTE_FREQ = {
  A1: 55.00, Bb1: 58.27, B1: 61.74, C2: 65.41, Cs2: 69.30, D2: 73.42,
  E2: 82.41, F2: 87.31, G2: 98.00, A2: 110.00, Bb2: 116.54, C3: 130.81,
  Cs3: 138.59, D3: 146.83, E3: 164.81, F3: 174.61, G3: 196.00, A3: 220.00,
  Bb3: 233.08, C4: 261.63, Cs4: 277.18, D4: 293.66, E4: 329.63, F4: 349.23,
  Fs4: 369.99, G4: 392.00, A4: 440.00, Bb4: 466.16, C5: 523.25, Cs5: 554.37,
  D5: 587.33, E5: 659.25, F5: 698.46, Fs5: 739.99, G5: 783.99, A5: 880.00,
  Bb5: 932.33, C6: 1046.50, D6: 1174.66,
};

// Internal engine state
let ctx = null;
let masterGain = null;
let compressor = null;
let sfxBus = null;
let windBus = null;
let bgmBus = null;

// Pre-baked procedural noise buffers & distortion curves (zero GC)
let whiteNoiseBuf = null;
let pinkNoiseBuf = null;
let softClipCurve = null;
let crunchCurve = null;

// Continuous wind & ODM pressurized gas nodes
let continuousReady = false;
let windGainL = null;
let windGainR = null;
let windFilterL = null;
let windFilterR = null;
let gasHighGain = null;
let gasHighFilter = null;
let gasLowGain = null;
let gasLowFilter = null;

// Dynamic BGM scheduler state
let bgmTimerId = null;
let nextStepTime = 0;
let currentStep = 0;
let padTimer = 0;
let padChordIndex = 0;
let gestureBound = false;

// ----------------------------------------------------------------------------
// Initialization, Master Bus, Noise Buffers & Autoplay Unlock
// ----------------------------------------------------------------------------
function buildDistortionCurve(amount) {
  const n = 512;
  const curve = new Float32Array(n);
  const k = amount;
  for (let i = 0; i < n; i++) {
    const x = (i * 2) / n - 1;
    curve[i] = ((3 + k) * x * 20 * (Math.PI / 180)) / (Math.PI + k * Math.abs(x));
  }
  return curve;
}

function buildNoiseBuffers(audioCtx) {
  const sr = audioCtx.sampleRate;
  const len = sr * 2;

  whiteNoiseBuf = audioCtx.createBuffer(1, len, sr);
  const wd = whiteNoiseBuf.getChannelData(0);
  for (let i = 0; i < len; i++) {
    wd[i] = Math.random() * 2 - 1;
  }

  // Paul Kellet's crisp pink noise filter
  pinkNoiseBuf = audioCtx.createBuffer(1, len, sr);
  const pd = pinkNoiseBuf.getChannelData(0);
  let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
  for (let i = 0; i < len; i++) {
    const w = Math.random() * 2 - 1;
    b0 = 0.99886 * b0 + w * 0.0555179;
    b1 = 0.99332 * b1 + w * 0.0750759;
    b2 = 0.96900 * b2 + w * 0.1538520;
    b3 = 0.86650 * b3 + w * 0.3104856;
    b4 = 0.55000 * b4 + w * 0.5329522;
    b5 = -0.7616 * b5 - w * 0.0168980;
    pd[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11;
    b6 = w * 0.115926;
  }

  softClipCurve = buildDistortionCurve(18);
  crunchCurve = buildDistortionCurve(65);
}

function initContext() {
  if (ctx) return ctx;
  if (typeof window === 'undefined') return null;

  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx) return null;

  try {
    ctx = new AudioCtx();

    // Master Studio Compressor Bus (punchy AAA loudness, zero clipping)
    compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -14;
    compressor.knee.value = 18;
    compressor.ratio.value = 6.5;
    compressor.attack.value = 0.003;
    compressor.release.value = 0.16;

    masterGain = ctx.createGain();
    masterGain.gain.value = 0.92;

    sfxBus = ctx.createGain();
    sfxBus.gain.value = 0.95;

    windBus = ctx.createGain();
    windBus.gain.value = 0.85;

    bgmBus = ctx.createGain();
    bgmBus.gain.value = AudioFX.bgmOn ? 0.36 : 0.0001;

    sfxBus.connect(compressor);
    windBus.connect(compressor);
    bgmBus.connect(compressor);
    compressor.connect(masterGain);
    masterGain.connect(ctx.destination);

    buildNoiseBuffers(ctx);
    startBgmScheduler();
  } catch (_) {
    ctx = null;
  }
  return ctx;
}

function unlockContext() {
  const c = initContext();
  if (!c) return null;
  if (c.state === 'suspended') {
    c.resume().catch(() => {});
  }
  return c;
}

function getReadyCtx() {
  const c = initContext();
  if (!c) return null;
  if (c.state === 'suspended') {
    c.resume().catch(() => {});
    return null;
  }
  return c.state === 'running' ? c : null;
}

// Auto-bind first user gesture listeners safely in browser
function bindAutoUnlock() {
  if (gestureBound || typeof window === 'undefined') return;
  gestureBound = true;
  const onGesture = () => {
    unlockContext();
  };
  window.addEventListener('pointerdown', onGesture, { passive: true });
  window.addEventListener('keydown', onGesture, { passive: true });
  window.addEventListener('touchstart', onGesture, { passive: true });
  window.addEventListener('click', onGesture, { passive: true });
}
bindAutoUnlock();

// Subtle sidechain ducking on BGM during massive impacts / explosions
function duckBgm(depth = 0.45, hold = 0.15, release = 0.45) {
  if (!ctx || !bgmBus || !AudioFX.bgmOn) return;
  const now = ctx.currentTime;
  const targetBase = AudioFX.inGame ? 0.36 : 0.24;
  try {
    bgmBus.gain.cancelScheduledValues(now);
    bgmBus.gain.setValueAtTime(Math.max(0.0001, bgmBus.gain.value), now);
    bgmBus.gain.linearRampToValueAtTime(Math.max(0.0001, targetBase * depth), now + 0.02);
    bgmBus.gain.linearRampToValueAtTime(targetBase, now + hold + release);
  } catch (_) {}
}

// Helper: play a filtered noise burst safely
function playNoise(c, dest, {
  pink = false,
  start = 0,
  duration = 0.2,
  filterType = 'bandpass',
  freqStart = 1200,
  freqEnd = 800,
  q = 1.5,
  gainPeak = 0.3,
  attack = 0.005,
  distort = null,
} = {}) {
  const t = c.currentTime + start;
  const src = c.createBufferSource();
  src.buffer = pink ? pinkNoiseBuf : whiteNoiseBuf;
  src.loop = true;

  const filter = c.createBiquadFilter();
  filter.type = filterType;
  filter.Q.value = q;
  filter.frequency.setValueAtTime(Math.max(20, freqStart), t);
  if (freqEnd !== freqStart) {
    filter.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), t + duration);
  }

  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(Math.max(0.0002, gainPeak), t + Math.min(attack, duration * 0.4));
  g.gain.exponentialRampToValueAtTime(0.0001, t + duration);

  src.connect(filter);
  if (distort) {
    const shaper = c.createWaveShaper();
    shaper.curve = distort;
    filter.connect(shaper);
    shaper.connect(g);
  } else {
    filter.connect(g);
  }
  g.connect(dest);

  const offset = Math.random() * 1.2;
  src.start(t, offset);
  src.stop(t + duration + 0.02);
}

// Helper: play an oscillator envelope safely
function playTone(c, dest, {
  type = 'sine',
  start = 0,
  duration = 0.2,
  freqStart = 440,
  freqEnd = 440,
  gainPeak = 0.25,
  attack = 0.005,
  filterFreq = 0,
  detune = 0,
  distort = null,
} = {}) {
  const t = c.currentTime + start;
  const osc = c.createOscillator();
  osc.type = type;
  osc.detune.value = detune;
  osc.frequency.setValueAtTime(Math.max(18, freqStart), t);
  if (freqEnd !== freqStart) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(18, freqEnd), t + duration);
  }

  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(Math.max(0.0002, gainPeak), t + Math.min(attack, duration * 0.45));
  g.gain.exponentialRampToValueAtTime(0.0001, t + duration);

  let tail = osc;
  if (filterFreq > 0) {
    const f = c.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(filterFreq, t);
    tail.connect(f);
    tail = f;
  }
  if (distort) {
    const shaper = c.createWaveShaper();
    shaper.curve = distort;
    tail.connect(shaper);
    tail = shaper;
  }
  tail.connect(g);
  g.connect(dest);

  osc.start(t);
  osc.stop(t + duration + 0.025);
}

// ----------------------------------------------------------------------------
// Continuous Stereo Wind Rush + Pressurized ODM Gas Jet
// ----------------------------------------------------------------------------
function initContinuousNodes(c) {
  if (continuousReady || !whiteNoiseBuf || !pinkNoiseBuf) return;
  continuousReady = true;

  // Stereo Wind Left
  const srcL = c.createBufferSource();
  srcL.buffer = pinkNoiseBuf;
  srcL.loop = true;
  windFilterL = c.createBiquadFilter();
  windFilterL.type = 'bandpass';
  windFilterL.frequency.value = 320;
  windFilterL.Q.value = 0.85;
  windGainL = c.createGain();
  windGainL.gain.value = 0.0001;

  // Stereo Wind Right (slightly offset start & filter for lush wide stereo air!)
  const srcR = c.createBufferSource();
  srcR.buffer = pinkNoiseBuf;
  srcR.loop = true;
  windFilterR = c.createBiquadFilter();
  windFilterR.type = 'bandpass';
  windFilterR.frequency.value = 385;
  windFilterR.Q.value = 0.9;
  windGainR = c.createGain();
  windGainR.gain.value = 0.0001;

  srcL.connect(windFilterL);
  windFilterL.connect(windGainL);
  srcR.connect(windFilterR);
  windFilterR.connect(windGainR);

  if (typeof c.createStereoPanner === 'function') {
    const panL = c.createStereoPanner();
    panL.pan.value = -0.58;
    const panR = c.createStereoPanner();
    panR.pan.value = 0.58;
    windGainL.connect(panL);
    panL.connect(windBus);
    windGainR.connect(panR);
    panR.connect(windBus);
  } else {
    windGainL.connect(windBus);
    windGainR.connect(windBus);
  }

  srcL.start(0, 0.0);
  srcR.start(0, 0.83);

  // Pressurized ODM Gas Jet Roar (High-pressure hiss + Low thruster body)
  const gasSrcHi = c.createBufferSource();
  gasSrcHi.buffer = whiteNoiseBuf;
  gasSrcHi.loop = true;
  gasHighFilter = c.createBiquadFilter();
  gasHighFilter.type = 'bandpass';
  gasHighFilter.frequency.value = 2600;
  gasHighFilter.Q.value = 1.25;
  gasHighGain = c.createGain();
  gasHighGain.gain.value = 0.0001;
  gasSrcHi.connect(gasHighFilter);
  gasHighFilter.connect(gasHighGain);
  gasHighGain.connect(windBus);
  gasSrcHi.start(0, 0.25);

  const gasSrcLo = c.createBufferSource();
  gasSrcLo.buffer = pinkNoiseBuf;
  gasSrcLo.loop = true;
  gasLowFilter = c.createBiquadFilter();
  gasLowFilter.type = 'lowpass';
  gasLowFilter.frequency.value = 420;
  gasLowFilter.Q.value = 2.0;
  gasLowGain = c.createGain();
  gasLowGain.gain.value = 0.0001;
  gasSrcLo.connect(gasLowFilter);
  gasLowFilter.connect(gasLowGain);
  gasLowGain.connect(windBus);
  gasSrcLo.start(0, 0.6);
}

// ----------------------------------------------------------------------------
// Dynamic Heroic Orchestral-Rock BGM (D Minor, 144 BPM)
// ----------------------------------------------------------------------------
const BGM_BPM = 144;
const STEP_DUR = 60 / BGM_BPM / 4; // 16th note (~0.104s)

// 4-bar heroic chord roots (64 16th steps): Dm -> Bb -> C -> A (with heroic turnarounds)
const BASS_ROOTS = [
  NOTE_FREQ.D2,  // Bar 0: Dm
  NOTE_FREQ.Bb1, // Bar 1: Bb
  NOTE_FREQ.C2,  // Bar 2: C
  NOTE_FREQ.A1,  // Bar 3: A7
  NOTE_FREQ.D2,  // Bar 4: Dm
  NOTE_FREQ.F2,  // Bar 5: F
  NOTE_FREQ.G2,  // Bar 6: Gm
  NOTE_FREQ.A1,  // Bar 7: A (heroic climb)
];

// Orchestral string/brass power chord voicings for each bar
const CHORD_VOICINGS = [
  [NOTE_FREQ.D3, NOTE_FREQ.A3, NOTE_FREQ.D4, NOTE_FREQ.F4],  // Dm
  [NOTE_FREQ.Bb2, NOTE_FREQ.F3, NOTE_FREQ.Bb3, NOTE_FREQ.D4], // Bb
  [NOTE_FREQ.C3, NOTE_FREQ.G3, NOTE_FREQ.C4, NOTE_FREQ.E4],  // C
  [NOTE_FREQ.A2, NOTE_FREQ.E3, NOTE_FREQ.A3, NOTE_FREQ.Cs4], // A
  [NOTE_FREQ.D3, NOTE_FREQ.A3, NOTE_FREQ.D4, NOTE_FREQ.F4],  // Dm
  [NOTE_FREQ.F3, NOTE_FREQ.C4, NOTE_FREQ.F4, NOTE_FREQ.A4],  // F
  [NOTE_FREQ.G3, NOTE_FREQ.D4, NOTE_FREQ.G4, NOTE_FREQ.Bb4], // Gm
  [NOTE_FREQ.A3, NOTE_FREQ.E4, NOTE_FREQ.A4, NOTE_FREQ.Cs5], // A
];

// Soaring 128-step (8-bar) heroic Sawano-style minor lead melody (null = rest)
const HEROIC_LEAD = [
  // Bar 0 (Dm)
  NOTE_FREQ.A4, null, NOTE_FREQ.D5, null, null, null, NOTE_FREQ.E5, null,
  NOTE_FREQ.F5, null, NOTE_FREQ.E5, null, NOTE_FREQ.D5, null, NOTE_FREQ.C5, null,
  // Bar 1 (Bb)
  NOTE_FREQ.D5, null, null, null, NOTE_FREQ.Bb4, null, NOTE_FREQ.F4, null,
  NOTE_FREQ.Bb4, null, NOTE_FREQ.C5, null, NOTE_FREQ.D5, null, NOTE_FREQ.F5, null,
  // Bar 2 (C)
  NOTE_FREQ.E5, null, null, null, NOTE_FREQ.C5, null, NOTE_FREQ.G4, null,
  NOTE_FREQ.C5, null, NOTE_FREQ.D5, null, NOTE_FREQ.E5, null, NOTE_FREQ.G5, null,
  // Bar 3 (A)
  NOTE_FREQ.A5, null, null, null, NOTE_FREQ.G5, null, NOTE_FREQ.E5, null,
  NOTE_FREQ.Cs5, null, NOTE_FREQ.E5, null, NOTE_FREQ.A5, null, null, null,
  // Bar 4 (Dm - soaring climax)
  NOTE_FREQ.F5, null, null, null, NOTE_FREQ.E5, null, NOTE_FREQ.D5, null,
  NOTE_FREQ.A5, null, null, null, NOTE_FREQ.G5, null, NOTE_FREQ.F5, null,
  // Bar 5 (F)
  NOTE_FREQ.A5, null, null, null, NOTE_FREQ.C6, null, null, null,
  NOTE_FREQ.Bb5, null, NOTE_FREQ.A5, null, NOTE_FREQ.G5, null, NOTE_FREQ.F5, null,
  // Bar 6 (Gm)
  NOTE_FREQ.G5, null, null, null, NOTE_FREQ.D5, null, NOTE_FREQ.Bb4, null,
  NOTE_FREQ.D5, null, NOTE_FREQ.G5, null, NOTE_FREQ.A5, null, NOTE_FREQ.Bb5, null,
  // Bar 7 (A -> resolve to D)
  NOTE_FREQ.A5, null, NOTE_FREQ.G5, null, NOTE_FREQ.E5, null, NOTE_FREQ.Cs5, null,
  NOTE_FREQ.E5, null, NOTE_FREQ.G5, null, NOTE_FREQ.A5, null, NOTE_FREQ.Cs5, null,
];

// Subtle atmospheric title-screen pads (Dm9 -> Bbmaj7 -> Csus4 -> A7sus4)
const TITLE_PADS = [
  [NOTE_FREQ.D3, NOTE_FREQ.A3, NOTE_FREQ.E4, NOTE_FREQ.F4],
  [NOTE_FREQ.Bb2, NOTE_FREQ.F3, NOTE_FREQ.A3, NOTE_FREQ.D4],
  [NOTE_FREQ.C3, NOTE_FREQ.G3, NOTE_FREQ.C4, NOTE_FREQ.F4],
  [NOTE_FREQ.A2, NOTE_FREQ.E3, NOTE_FREQ.A3, NOTE_FREQ.D4],
];

function scheduleBgmBass(c, time, freq, accent, boss) {
  const osc = c.createOscillator();
  osc.type = 'sawtooth';
  osc.frequency.setValueAtTime(freq, time);

  const sub = c.createOscillator();
  sub.type = 'triangle';
  sub.frequency.setValueAtTime(freq * 0.5, time);

  const filt = c.createBiquadFilter();
  filt.type = 'lowpass';
  filt.Q.value = boss ? 3.2 : 2.2;
  filt.frequency.setValueAtTime(accent ? (boss ? 1250 : 950) : 520, time);
  filt.frequency.exponentialRampToValueAtTime(190, time + STEP_DUR * 0.9);

  const g = c.createGain();
  const peak = (accent ? 0.28 : 0.17) * (boss ? 1.15 : 1.0);
  g.gain.setValueAtTime(0.0001, time);
  g.gain.linearRampToValueAtTime(peak, time + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, time + STEP_DUR * 0.95);

  osc.connect(filt);
  sub.connect(filt);
  filt.connect(g);
  g.connect(bgmBus);

  osc.start(time);
  sub.start(time);
  osc.stop(time + STEP_DUR + 0.02);
  sub.stop(time + STEP_DUR + 0.02);
}

function scheduleBgmChord(c, time, notes, dur, vol, cutoff = 1800) {
  const filt = c.createBiquadFilter();
  filt.type = 'lowpass';
  filt.frequency.setValueAtTime(cutoff * 0.45, time);
  filt.frequency.linearRampToValueAtTime(cutoff, time + dur * 0.35);
  filt.frequency.exponentialRampToValueAtTime(cutoff * 0.38, time + dur);
  filt.Q.value = 1.0;

  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, time);
  g.gain.linearRampToValueAtTime(vol, time + Math.min(0.18, dur * 0.25));
  g.gain.setValueAtTime(vol * 0.85, time + dur * 0.72);
  g.gain.exponentialRampToValueAtTime(0.0001, time + dur);

  filt.connect(g);
  g.connect(bgmBus);

  for (let i = 0; i < notes.length; i++) {
    const osc = c.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(notes[i], time);
    osc.detune.value = (i % 2 === 0 ? -7 : 7);
    osc.connect(filt);
    osc.start(time);
    osc.stop(time + dur + 0.04);
  }
}

function scheduleBgmLead(c, time, freq, dur, boss) {
  const osc1 = c.createOscillator();
  const osc2 = c.createOscillator();
  osc1.type = 'sawtooth';
  osc2.type = 'triangle';
  osc1.frequency.setValueAtTime(freq, time);
  osc2.frequency.setValueAtTime(boss ? freq * 2.0 : freq * 1.003, time);
  osc1.detune.value = -5;

  const filt = c.createBiquadFilter();
  filt.type = 'lowpass';
  filt.frequency.setValueAtTime(boss ? 3400 : 2500, time);
  filt.frequency.exponentialRampToValueAtTime(1100, time + dur);
  filt.Q.value = 1.6;

  const g = c.createGain();
  const peak = boss ? 0.14 : 0.11;
  g.gain.setValueAtTime(0.0001, time);
  g.gain.linearRampToValueAtTime(peak, time + 0.025);
  g.gain.exponentialRampToValueAtTime(0.0001, time + dur);

  osc1.connect(filt);
  osc2.connect(filt);
  filt.connect(g);
  g.connect(bgmBus);

  osc1.start(time);
  osc2.start(time);
  osc1.stop(time + dur + 0.03);
  osc2.stop(time + dur + 0.03);
}

function scheduleBgmDrum(c, time, kind, boss) {
  if (kind === 'kick') {
    const osc = c.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(boss ? 148 : 132, time);
    osc.frequency.exponentialRampToValueAtTime(38, time + 0.12);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, time);
    g.gain.linearRampToValueAtTime(boss ? 0.44 : 0.36, time + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, time + 0.16);
    osc.connect(g);
    g.connect(bgmBus);
    osc.start(time);
    osc.stop(time + 0.18);
  } else if (kind === 'snare') {
    const src = c.createBufferSource();
    src.buffer = whiteNoiseBuf;
    const f = c.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = 1950;
    f.Q.value = 0.85;
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, time);
    g.gain.linearRampToValueAtTime(boss ? 0.28 : 0.22, time + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, time + 0.14);
    src.connect(f);
    f.connect(g);
    g.connect(bgmBus);
    src.start(time, Math.random());
    src.stop(time + 0.16);

    // Snare punch body
    const body = c.createOscillator();
    body.type = 'triangle';
    body.frequency.setValueAtTime(210, time);
    body.frequency.exponentialRampToValueAtTime(115, time + 0.07);
    const bg = c.createGain();
    bg.gain.setValueAtTime(0.18, time);
    bg.gain.exponentialRampToValueAtTime(0.0001, time + 0.08);
    body.connect(bg);
    bg.connect(bgmBus);
    body.start(time);
    body.stop(time + 0.09);
  } else if (kind === 'hat') {
    const src = c.createBufferSource();
    src.buffer = whiteNoiseBuf;
    const f = c.createBiquadFilter();
    f.type = 'highpass';
    f.frequency.value = 7400;
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, time);
    g.gain.linearRampToValueAtTime(boss ? 0.09 : 0.065, time + 0.002);
    g.gain.exponentialRampToValueAtTime(0.0001, time + 0.045);
    src.connect(f);
    f.connect(g);
    g.connect(bgmBus);
    src.start(time, Math.random());
    src.stop(time + 0.06);
  } else if (kind === 'taiko') {
    // Deep war-taiko boss drum
    const osc = c.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(98, time);
    osc.frequency.exponentialRampToValueAtTime(42, time + 0.26);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, time);
    g.gain.linearRampToValueAtTime(0.42, time + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, time + 0.30);
    osc.connect(g);
    g.connect(bgmBus);
    osc.start(time);
    osc.stop(time + 0.32);
  }
}

function scheduleCombatStep(c, stepIdx, time) {
  const bar = Math.floor((stepIdx % 128) / 16);
  const stepInBar = stepIdx % 16;
  const boss = !!AudioFX.bossActive;

  // 1. Driving 16th-note heroic rock bass pulse (with octave pops on syncopated accents)
  const root = BASS_ROOTS[bar];
  const isAccent = stepInBar === 0 || stepInBar === 6 || stepInBar === 12;
  const isOctave = stepInBar === 7 || stepInBar === 14 || (boss && stepInBar === 11);
  scheduleBgmBass(c, time, isOctave ? root * 2.0 : root, isAccent, boss);

  // 2. Epic orchestral strings / brass chords on bar starts & boss stabs
  if (stepInBar === 0) {
    scheduleBgmChord(
      c,
      time,
      CHORD_VOICINGS[bar],
      STEP_DUR * 15.5,
      boss ? 0.085 : 0.068,
      boss ? 2400 : 1750
    );
  } else if (boss && (stepInBar === 6 || stepInBar === 12)) {
    // Aggressive syncopated brass power stabs during Boss phase
    scheduleBgmChord(c, time, CHORD_VOICINGS[bar], STEP_DUR * 2.8, 0.08, 3200);
  }

  // 3. Soaring heroic lead melody
  const leadFreq = HEROIC_LEAD[stepIdx % 128];
  if (leadFreq) {
    scheduleBgmLead(c, time, leadFreq, STEP_DUR * 3.4, boss);
  }

  // 4. Driving drums (escalates to double-kick + taiko war percussion during Boss)
  if (stepInBar === 0 || stepInBar === 10 || (boss && (stepInBar === 2 || stepInBar === 8 || stepInBar === 14))) {
    scheduleBgmDrum(c, time, 'kick', boss);
  }
  if (stepInBar === 4 || stepInBar === 12) {
    scheduleBgmDrum(c, time, 'snare', boss);
  }
  if (stepInBar % 2 === 0 || boss) {
    scheduleBgmDrum(c, time, 'hat', boss);
  }
  if (boss && (stepInBar === 0 || stepInBar === 6 || stepInBar === 12)) {
    scheduleBgmDrum(c, time, 'taiko', boss);
  }
}

function tickBgm() {
  if (!ctx || ctx.state !== 'running' || !AudioFX.bgmOn || !whiteNoiseBuf) return;

  const now = ctx.currentTime;

  if (AudioFX.inGame) {
    // Combat Orchestral-Rock Sequencer
    if (nextStepTime < now - 0.12) {
      nextStepTime = now + 0.04;
    }
    const lookahead = 0.14;
    while (nextStepTime < now + lookahead) {
      scheduleCombatStep(ctx, currentStep, nextStepTime);
      currentStep = (currentStep + 1) % 128;
      nextStepTime += STEP_DUR;
    }
  } else {
    // Subtle dramatic atmospheric title pad (calm before the battle)
    if (padTimer <= now) {
      const notes = TITLE_PADS[padChordIndex % TITLE_PADS.length];
      padChordIndex = (padChordIndex + 1) % TITLE_PADS.length;
      scheduleBgmChord(ctx, now + 0.05, notes, 3.8, 0.042, 920);
      padTimer = now + 3.4;
    }
    nextStepTime = now + 0.05;
  }
}

function startBgmScheduler() {
  if (bgmTimerId !== null || typeof window === 'undefined') return;
  bgmTimerId = window.setInterval(tickBgm, 40);
}

// ============================================================================
// Exported AAA Audio Engine Singleton: AudioFX
// ============================================================================
export const AudioFX = {
  inGame: false,
  bossActive: false,
  bgmOn: true,

  /** Explicit optional unlock helper */
  init() {
    unlockContext();
  },

  /** Toggle BGM on/off smoothly */
  toggleBgm() {
    this.bgmOn = !this.bgmOn;
    const c = unlockContext();
    if (c && bgmBus) {
      const now = c.currentTime;
      try {
        bgmBus.gain.cancelScheduledValues(now);
        bgmBus.gain.setTargetAtTime(this.bgmOn ? 0.36 : 0.0001, now, 0.08);
      } catch (_) {}
    }
    return this.bgmOn;
  },

  // --------------------------------------------------------------------------
  // ODM Gear & Aerial Movement
  // --------------------------------------------------------------------------

  /** High-pressure metallic spring zip + pneumatic cable hiss */
  wireFire() {
    const c = getReadyCtx();
    if (!c) return;
    // Pneumatic launch hiss
    playNoise(c, sfxBus, {
      pink: false,
      duration: 0.16,
      filterType: 'bandpass',
      freqStart: 2400,
      freqEnd: 6600,
      q: 1.8,
      gainPeak: 0.34,
      attack: 0.004,
    });
    // Metallic spring coil zip
    playTone(c, sfxBus, {
      type: 'sawtooth',
      duration: 0.11,
      freqStart: 580,
      freqEnd: 2950,
      gainPeak: 0.22,
      attack: 0.003,
      filterFreq: 4200,
    });
    // Mechanical reel tension whirr
    playTone(c, sfxBus, {
      type: 'triangle',
      start: 0.015,
      duration: 0.12,
      freqStart: 1320,
      freqEnd: 2240,
      gainPeak: 0.12,
      attack: 0.005,
    });
  },

  /** Sharp metallic piton clank + embedding impact thud */
  wireAnchor() {
    const c = getReadyCtx();
    if (!c) return;
    // Inharmonic hardened steel piton clank
    playTone(c, sfxBus, { type: 'triangle', duration: 0.09, freqStart: 1540, freqEnd: 1420, gainPeak: 0.24, attack: 0.002 });
    playTone(c, sfxBus, { type: 'sine', duration: 0.11, freqStart: 2490, freqEnd: 2380, gainPeak: 0.18, attack: 0.002 });
    playTone(c, sfxBus, { type: 'sine', duration: 0.08, freqStart: 3820, freqEnd: 3600, gainPeak: 0.12, attack: 0.001 });
    // Solid impact bite thud
    playTone(c, sfxBus, { type: 'sine', duration: 0.085, freqStart: 220, freqEnd: 56, gainPeak: 0.36, attack: 0.002 });
    playNoise(c, sfxBus, {
      duration: 0.035,
      filterType: 'highpass',
      freqStart: 2800,
      freqEnd: 1600,
      gainPeak: 0.24,
      attack: 0.001,
    });
  },

  /** Continuous dynamic stereo wind rush + pressurized ODM gas jet roar */
  updateContinuous(spdKmh = 0, gasActive = false) {
    const c = getReadyCtx();
    if (!c) return;
    initContinuousNodes(c);
    if (!continuousReady) return;

    const now = c.currentTime;
    const speed = Math.max(0, Number(spdKmh) || 0);
    const spdNorm = Math.min(1.0, speed / 210.0);

    // Stereo wind rushes dramatically with aerial velocity
    const windVol = this.inGame ? Math.pow(spdNorm, 1.35) * 0.28 : 0.0001;
    const cutL = 240 + spdNorm * 1950;
    const cutR = 290 + spdNorm * 2200;

    windGainL.gain.setTargetAtTime(Math.max(0.0001, windVol), now, 0.08);
    windGainR.gain.setTargetAtTime(Math.max(0.0001, windVol), now, 0.08);
    windFilterL.frequency.setTargetAtTime(cutL, now, 0.08);
    windFilterR.frequency.setTargetAtTime(cutR, now, 0.08);

    // Pressurized ODM gas jet roar surges when boosting
    const activeGas = !!(gasActive && this.inGame);
    const gasHiTarget = activeGas ? (0.24 + spdNorm * 0.14) : 0.0001;
    const gasLoTarget = activeGas ? (0.30 + spdNorm * 0.12) : 0.0001;
    const gasCut = 2100 + spdNorm * 2200;

    gasHighGain.gain.setTargetAtTime(gasHiTarget, now, activeGas ? 0.04 : 0.09);
    gasLowGain.gain.setTargetAtTime(gasLoTarget, now, activeGas ? 0.045 : 0.10);
    gasHighFilter.frequency.setTargetAtTime(gasCut, now, 0.06);
  },

  // --------------------------------------------------------------------------
  // Combat & Weapons
  // --------------------------------------------------------------------------

  /** Razor-sharp ultrahard steel air-slice whoosh */
  slash() {
    const c = getReadyCtx();
    if (!c) return;
    // Fast razor air-cut sweep
    playNoise(c, sfxBus, {
      pink: false,
      duration: 0.17,
      filterType: 'bandpass',
      freqStart: 4600,
      freqEnd: 950,
      q: 2.2,
      gainPeak: 0.44,
      attack: 0.008,
    });
    // Steel edge singing whistle
    playTone(c, sfxBus, {
      type: 'triangle',
      duration: 0.15,
      freqStart: 2250,
      freqEnd: 1180,
      gainPeak: 0.15,
      attack: 0.006,
    });
    // Low whoosh weight
    playTone(c, sfxBus, {
      type: 'sine',
      duration: 0.13,
      freqStart: 280,
      freqEnd: 95,
      gainPeak: 0.24,
      attack: 0.006,
    });
  },

  /** Iconic AAA visceral critical nape cleave: flesh + steel ring + sub-bass drop */
  critCleave() {
    const c = getReadyCtx();
    if (!c) return;
    duckBgm(0.42, 0.14, 0.45);

    // 1. Massive anime sub-bass impact drop
    playTone(c, sfxBus, {
      type: 'sine',
      duration: 0.42,
      freqStart: 128,
      freqEnd: 30,
      gainPeak: 0.72,
      attack: 0.003,
      distort: softClipCurve,
    });

    // 2. Visceral flesh-rend & superheated steam hiss
    playNoise(c, sfxBus, {
      pink: true,
      duration: 0.32,
      filterType: 'bandpass',
      freqStart: 920,
      freqEnd: 240,
      q: 1.1,
      gainPeak: 0.56,
      attack: 0.004,
      distort: crunchCurve,
    });
    playNoise(c, sfxBus, {
      pink: false,
      start: 0.02,
      duration: 0.24,
      filterType: 'highpass',
      freqStart: 3200,
      freqEnd: 1800,
      gainPeak: 0.30,
      attack: 0.004,
    });

    // 3. Resonant katana / ultrahard-steel shimmer ring
    playTone(c, sfxBus, { type: 'sine', start: 0.008, duration: 0.58, freqStart: 2637, freqEnd: 2610, gainPeak: 0.22, attack: 0.003 });
    playTone(c, sfxBus, { type: 'triangle', start: 0.012, duration: 0.48, freqStart: 3951, freqEnd: 3910, gainPeak: 0.15, attack: 0.003 });
    playTone(c, sfxBus, { type: 'sine', start: 0.015, duration: 0.38, freqStart: 5274, freqEnd: 5200, gainPeak: 0.10, attack: 0.002 });
  },

  /** Crunchy tendon / armor snap for leg & limb crippling cuts */
  legCut() {
    const c = getReadyCtx();
    if (!c) return;
    // Double tendon/armor snap transient
    playNoise(c, sfxBus, {
      pink: false,
      duration: 0.11,
      filterType: 'bandpass',
      freqStart: 1650,
      freqEnd: 480,
      q: 1.6,
      gainPeak: 0.52,
      attack: 0.002,
      distort: crunchCurve,
    });
    playNoise(c, sfxBus, {
      pink: true,
      start: 0.032,
      duration: 0.16,
      filterType: 'bandpass',
      freqStart: 1100,
      freqEnd: 280,
      q: 1.4,
      gainPeak: 0.46,
      attack: 0.003,
      distort: crunchCurve,
    });
    // Heavy mid-low break
    playTone(c, sfxBus, { type: 'triangle', duration: 0.16, freqStart: 310, freqEnd: 72, gainPeak: 0.44, attack: 0.003 });
    // Steel bite
    playTone(c, sfxBus, { type: 'sawtooth', duration: 0.10, freqStart: 1920, freqEnd: 880, gainPeak: 0.16, attack: 0.002, filterFreq: 3200 });
  },

  /** Crisp mechanical double-click + ultrahard steel blade slide */
  bladeSwap() {
    const c = getReadyCtx();
    if (!c) return;
    // 1. Eject trigger mechanical click
    playTone(c, sfxBus, { type: 'square', duration: 0.035, freqStart: 1680, freqEnd: 920, gainPeak: 0.16, attack: 0.001, filterFreq: 3600 });
    playNoise(c, sfxBus, { duration: 0.03, filterType: 'highpass', freqStart: 3500, freqEnd: 5200, gainPeak: 0.22, attack: 0.001 });

    // 2. Crisp steel slide from scabbard
    playNoise(c, sfxBus, {
      start: 0.055,
      duration: 0.14,
      filterType: 'bandpass',
      freqStart: 3100,
      freqEnd: 6400,
      q: 3.4,
      gainPeak: 0.28,
      attack: 0.012,
    });

    // 3. Double lock-in resonant steel chime
    playTone(c, sfxBus, { type: 'triangle', start: 0.15, duration: 0.12, freqStart: 2280, freqEnd: 2240, gainPeak: 0.20, attack: 0.002 });
    playTone(c, sfxBus, { type: 'sine', start: 0.19, duration: 0.18, freqStart: 3420, freqEnd: 3390, gainPeak: 0.22, attack: 0.002 });
  },

  /** Thunder Spear rocket ignition swoosh */
  spearFire() {
    const c = getReadyCtx();
    if (!c) return;
    // Initial propellant ignition pop
    playTone(c, sfxBus, { type: 'sine', duration: 0.12, freqStart: 210, freqEnd: 58, gainPeak: 0.44, attack: 0.002 });
    playNoise(c, sfxBus, { duration: 0.06, filterType: 'bandpass', freqStart: 2200, freqEnd: 1100, gainPeak: 0.36, attack: 0.002 });
    // Accelerating rocket thrust swoosh
    playNoise(c, sfxBus, {
      pink: true,
      start: 0.02,
      duration: 0.44,
      filterType: 'bandpass',
      freqStart: 700,
      freqEnd: 2600,
      q: 1.1,
      gainPeak: 0.46,
      attack: 0.03,
      distort: softClipCurve,
    });
    // High-velocity rocket whine
    playTone(c, sfxBus, {
      type: 'sawtooth',
      start: 0.02,
      duration: 0.38,
      freqStart: 1450,
      freqEnd: 620,
      gainPeak: 0.14,
      attack: 0.02,
      filterFreq: 2600,
    });
  },

  /** Massive layered Thunder Spear explosion + crackle + ringing shockwave */
  spearBoom() {
    const c = getReadyCtx();
    if (!c) return;
    duckBgm(0.30, 0.25, 0.65);

    // 1. Earth-shattering sub-bass impact drop
    playTone(c, sfxBus, {
      type: 'sine',
      duration: 0.88,
      freqStart: 105,
      freqEnd: 24,
      gainPeak: 0.85,
      attack: 0.004,
      distort: softClipCurve,
    });

    // 2. Concussive blast wave roar
    playNoise(c, sfxBus, {
      pink: true,
      duration: 1.05,
      filterType: 'lowpass',
      freqStart: 2600,
      freqEnd: 110,
      q: 0.9,
      gainPeak: 0.78,
      attack: 0.005,
      distort: crunchCurve,
    });

    // 3. Electric Thunder Spear lightning crackles
    for (let i = 0; i < 4; i++) {
      playNoise(c, sfxBus, {
        pink: false,
        start: 0.02 + i * 0.055,
        duration: 0.075,
        filterType: 'highpass',
        freqStart: 3600 + i * 450,
        freqEnd: 1900,
        gainPeak: 0.32 - i * 0.05,
        attack: 0.002,
      });
    }

    // 4. Ringing shockwave pressure tone
    playTone(c, sfxBus, {
      type: 'triangle',
      start: 0.02,
      duration: 0.55,
      freqStart: 420,
      freqEnd: 155,
      gainPeak: 0.24,
      attack: 0.01,
    });
    playTone(c, sfxBus, {
      type: 'sine',
      start: 0.01,
      duration: 0.42,
      freqStart: 2860,
      freqEnd: 2740,
      gainPeak: 0.09,
      attack: 0.005,
    });
  },

  /** Just Evade: time-warp pitch drop + crystalline shimmer chime */
  justEvade() {
    const c = getReadyCtx();
    if (!c) return;
    duckBgm(0.50, 0.25, 0.50);

    // 1. Time-dilation pitch warp drop
    playTone(c, sfxBus, {
      type: 'sine',
      duration: 0.48,
      freqStart: 540,
      freqEnd: 74,
      gainPeak: 0.48,
      attack: 0.01,
    });
    playNoise(c, sfxBus, {
      pink: true,
      duration: 0.34,
      filterType: 'bandpass',
      freqStart: 2600,
      freqEnd: 340,
      q: 2.4,
      gainPeak: 0.28,
      attack: 0.02,
    });

    // 2. Crystalline shimmering arpeggio bell chimes
    const chimes = [1174.66, 1760.0, 2349.32, 3135.96];
    for (let i = 0; i < chimes.length; i++) {
      playTone(c, sfxBus, {
        type: 'sine',
        start: i * 0.032,
        duration: 0.46,
        freqStart: chimes[i],
        freqEnd: chimes[i] * 1.006,
        gainPeak: 0.16 - i * 0.02,
        attack: 0.004,
      });
    }
  },

  /** Levi-style high-RPM whirling blade turbine roar */
  spiralSlash() {
    const c = getReadyCtx();
    if (!c) return;
    const now = c.currentTime;
    const dur = 0.56;

    // LFO-modulated spinning blade air-cyclone
    const src = c.createBufferSource();
    src.buffer = whiteNoiseBuf;
    src.loop = true;

    const filt = c.createBiquadFilter();
    filt.type = 'bandpass';
    filt.frequency.setValueAtTime(1600, now);
    filt.frequency.exponentialRampToValueAtTime(3400, now + dur * 0.45);
    filt.frequency.exponentialRampToValueAtTime(1100, now + dur);
    filt.Q.value = 2.6;

    const amp = c.createGain();
    amp.gain.setValueAtTime(0.0001, now);
    amp.gain.linearRampToValueAtTime(0.42, now + 0.05);
    amp.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    // High-RPM spin flutter LFO (22 Hz)
    const lfo = c.createOscillator();
    lfo.type = 'sine';
    lfo.frequency.setValueAtTime(22, now);
    lfo.frequency.linearRampToValueAtTime(30, now + dur * 0.5);
    const lfoGain = c.createGain();
    lfoGain.gain.value = 850;
    lfo.connect(lfoGain);
    lfoGain.connect(filt.frequency);

    src.connect(filt);
    filt.connect(amp);
    amp.connect(sfxBus);

    src.start(now, Math.random());
    lfo.start(now);
    src.stop(now + dur + 0.03);
    lfo.stop(now + dur + 0.03);

    // Whirling metallic steel singing harmonics
    playTone(c, sfxBus, {
      type: 'sawtooth',
      duration: dur,
      freqStart: 920,
      freqEnd: 2150,
      gainPeak: 0.16,
      attack: 0.04,
      filterFreq: 3200,
    });
    playTone(c, sfxBus, {
      type: 'sine',
      duration: 0.36,
      freqStart: 220,
      freqEnd: 110,
      gainPeak: 0.28,
      attack: 0.02,
    });
  },

  /** High-energy concussion flashbang pop */
  flashBang() {
    const c = getReadyCtx();
    if (!c) return;
    // Crisp concussion crack + punch
    playTone(c, sfxBus, { type: 'sine', duration: 0.22, freqStart: 280, freqEnd: 46, gainPeak: 0.62, attack: 0.002 });
    playNoise(c, sfxBus, {
      pink: false,
      duration: 0.38,
      filterType: 'bandpass',
      freqStart: 5200,
      freqEnd: 950,
      q: 0.9,
      gainPeak: 0.56,
      attack: 0.002,
    });
    // Radiant crystal flash shimmer
    playTone(c, sfxBus, { type: 'sine', duration: 0.52, freqStart: 3520, freqEnd: 3480, gainPeak: 0.14, attack: 0.004 });
    playTone(c, sfxBus, { type: 'triangle', duration: 0.42, freqStart: 4698, freqEnd: 4640, gainPeak: 0.09, attack: 0.004 });
  },

  /** Epic anime Ultimate power-up brass/synth swell + impact boom */
  ultActivate() {
    const c = getReadyCtx();
    if (!c) return;
    duckBgm(0.35, 0.30, 0.60);

    // 1. Massive impact bass drop
    playTone(c, sfxBus, {
      type: 'sine',
      duration: 0.72,
      freqStart: 120,
      freqEnd: 28,
      gainPeak: 0.78,
      attack: 0.005,
      distort: softClipCurve,
    });

    // 2. Heroic brass/synth D-power-9th chord swell
    const now = c.currentTime;
    const chord = [NOTE_FREQ.D3, NOTE_FREQ.A3, NOTE_FREQ.D4, NOTE_FREQ.F4, NOTE_FREQ.A4, NOTE_FREQ.E5];
    const filt = c.createBiquadFilter();
    filt.type = 'lowpass';
    filt.frequency.setValueAtTime(380, now);
    filt.frequency.exponentialRampToValueAtTime(5200, now + 0.34);
    filt.frequency.exponentialRampToValueAtTime(1400, now + 0.95);
    filt.Q.value = 2.0;

    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.28, now + 0.18);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.98);

    filt.connect(g);
    g.connect(sfxBus);

    for (let i = 0; i < chord.length; i++) {
      const osc = c.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(chord[i] * 0.985, now);
      osc.frequency.linearRampToValueAtTime(chord[i], now + 0.14);
      osc.detune.value = (i % 2 === 0 ? -9 : 9);
      osc.connect(filt);
      osc.start(now);
      osc.stop(now + 1.02);
    }

    // 3. Energy rush turbine flare
    playNoise(c, sfxBus, {
      pink: false,
      duration: 0.65,
      filterType: 'bandpass',
      freqStart: 600,
      freqEnd: 4600,
      q: 1.5,
      gainPeak: 0.36,
      attack: 0.08,
    });
  },

  // --------------------------------------------------------------------------
  // Titans & World
  // --------------------------------------------------------------------------

  /** Deep earth-shaking Titan footstep sub-bass thud */
  titanStomp() {
    const c = getReadyCtx();
    if (!c) return;
    playTone(c, sfxBus, {
      type: 'sine',
      duration: 0.56,
      freqStart: 86,
      freqEnd: 22,
      gainPeak: 0.72,
      attack: 0.005,
      distort: softClipCurve,
    });
    playTone(c, sfxBus, {
      type: 'triangle',
      duration: 0.34,
      freqStart: 118,
      freqEnd: 34,
      gainPeak: 0.34,
      attack: 0.006,
    });
    playNoise(c, sfxBus, {
      pink: true,
      duration: 0.48,
      filterType: 'lowpass',
      freqStart: 320,
      freqEnd: 58,
      q: 1.2,
      gainPeak: 0.48,
      attack: 0.01,
    });
  },

  /** Formant-filtered menacing low monstrous Titan roar */
  titanRoar() {
    const c = getReadyCtx();
    if (!c) return;
    const now = c.currentTime;
    const dur = 1.18;

    // Raw growling vocal cord oscillators with rough FM rasp
    const carrier1 = c.createOscillator();
    carrier1.type = 'sawtooth';
    carrier1.frequency.setValueAtTime(86, now);
    carrier1.frequency.linearRampToValueAtTime(124, now + 0.24);
    carrier1.frequency.exponentialRampToValueAtTime(56, now + dur);

    const carrier2 = c.createOscillator();
    carrier2.type = 'sawtooth';
    carrier2.frequency.setValueAtTime(129, now);
    carrier2.frequency.linearRampToValueAtTime(182, now + 0.24);
    carrier2.frequency.exponentialRampToValueAtTime(82, now + dur);
    carrier2.detune.value = 14;

    const raspLfo = c.createOscillator();
    raspLfo.type = 'square';
    raspLfo.frequency.setValueAtTime(29, now);
    const raspGain = c.createGain();
    raspGain.gain.value = 26;
    raspLfo.connect(raspGain);
    raspGain.connect(carrier1.frequency);
    raspGain.connect(carrier2.frequency);

    // Guttural breath noise
    const breath = c.createBufferSource();
    breath.buffer = pinkNoiseBuf;
    breath.loop = true;

    const mix = c.createGain();
    mix.gain.value = 0.65;
    const shaper = c.createWaveShaper();
    shaper.curve = crunchCurve;

    carrier1.connect(mix);
    carrier2.connect(mix);
    breath.connect(mix);
    mix.connect(shaper);

    // Parallel 3-band Monster Vocal Formant Filter Bank (F1, F2, F3)
    const outGain = c.createGain();
    outGain.gain.setValueAtTime(0.0001, now);
    outGain.gain.linearRampToValueAtTime(0.44, now + 0.14);
    outGain.gain.setValueAtTime(0.40, now + 0.55);
    outGain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    outGain.connect(sfxBus);

    const formants = [
      { f0: 360, f1: 580, q: 4.5, g: 0.9 },
      { f0: 880, f1: 1280, q: 5.0, g: 0.65 },
      { f0: 1950, f1: 2350, q: 4.0, g: 0.32 },
    ];
    for (let i = 0; i < formants.length; i++) {
      const fm = formants[i];
      const bp = c.createBiquadFilter();
      bp.type = 'bandpass';
      bp.Q.value = fm.q;
      bp.frequency.setValueAtTime(fm.f0, now);
      bp.frequency.linearRampToValueAtTime(fm.f1, now + 0.32);
      bp.frequency.exponentialRampToValueAtTime(fm.f0 * 0.78, now + dur);
      const fg = c.createGain();
      fg.gain.value = fm.g;
      shaper.connect(bp);
      bp.connect(fg);
      fg.connect(outGain);
    }

    carrier1.start(now);
    carrier2.start(now);
    raspLfo.start(now);
    breath.start(now, Math.random());

    const stopAt = now + dur + 0.04;
    carrier1.stop(stopAt);
    carrier2.stop(stopAt);
    raspLfo.stop(stopAt);
    breath.stop(stopAt);
  },

  /** Crisp mechanical canister refill + bright heroic triad chime */
  resupply() {
    const c = getReadyCtx();
    if (!c) return;
    // Mechanical canister lock + gas top-off hiss
    playTone(c, sfxBus, { type: 'square', duration: 0.04, freqStart: 1480, freqEnd: 900, gainPeak: 0.14, attack: 0.002, filterFreq: 3000 });
    playNoise(c, sfxBus, {
      start: 0.03,
      duration: 0.22,
      filterType: 'bandpass',
      freqStart: 2200,
      freqEnd: 5400,
      q: 2.2,
      gainPeak: 0.26,
      attack: 0.015,
    });

    // Bright ascending heroic D-major triad chime
    const notes = [NOTE_FREQ.D5, NOTE_FREQ.Fs5, NOTE_FREQ.A5, NOTE_FREQ.D6];
    for (let i = 0; i < notes.length; i++) {
      playTone(c, sfxBus, {
        type: 'triangle',
        start: 0.08 + i * 0.055,
        duration: 0.30,
        freqStart: notes[i],
        freqEnd: notes[i],
        gainPeak: 0.18,
        attack: 0.004,
      });
    }
  },

  /** Tactile modern AAA menu click */
  ui() {
    const c = unlockContext();
    if (!c || c.state !== 'running') return;
    playTone(c, sfxBus, { type: 'triangle', duration: 0.045, freqStart: 1320, freqEnd: 1760, gainPeak: 0.16, attack: 0.002 });
    playTone(c, sfxBus, { type: 'sine', start: 0.01, duration: 0.05, freqStart: 2640, freqEnd: 2200, gainPeak: 0.09, attack: 0.002 });
    playNoise(c, sfxBus, { duration: 0.02, filterType: 'highpass', freqStart: 4200, freqEnd: 6000, gainPeak: 0.10, attack: 0.001 });
  },
};
