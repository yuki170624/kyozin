import { MAX_ONLINE_PLAYERS, ONLINE_PLAYER_COLORS, getBossScaleForPlayers } from '../core/config.js';

const PEER_PREFIX = 'aeroslayer-vox-v1-';
const SYNC_INTERVAL_MS = 28; // ~35.7 Hz high-bandwidth smooth streaming (zero stutter!)
const PING_INTERVAL_MS = 2000;
const STALE_PEER_MS = 9000;

function generateRoomCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < 4; i++) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

function makeClientId() {
  return 'p_' + Math.random().toString(36).slice(2, 9);
}

/**
 * High-Frequency (35Hz) Star-Topology Multiplayer Engine for up to 8 Players.
 * Dual-transport:
 *  1) PeerJS (WebRTC DataChannel P2P) for real Internet multiplayer via Room Code
 *  2) BroadcastChannel local bridge for instant 0ms multi-tab local play/testing
 */
export function createNetManager(state, callbacks = {}) {
  let peer = null;
  let hostConn = null; // Guest -> Host WebRTC DataConnection
  const guestConns = new Map(); // Host: peerId -> DataConnection
  const localPeers = new Map(); // Host: peerId -> lastSeenMs (for BroadcastChannel guests)
  let bc = null;

  let syncAccumMs = 0;
  let pingAccumMs = 0;
  let lastPingSentMs = 0;
  let myId = makeClientId();

  // Load or initialize saved callsign
  try {
    const saved = localStorage.getItem('aero_slayer_callsign');
    if (saved && saved.trim()) state.net.myName = saved.trim().slice(0, 12);
    else state.net.myName = `兵士-${Math.floor(100 + Math.random() * 899)}`;
  } catch (_) {
    state.net.myName = `兵士-${Math.floor(100 + Math.random() * 899)}`;
  }
  state.net.myId = myId;

  function setCallsign(name) {
    const clean = String(name || '').trim().slice(0, 12) || '兵士';
    state.net.myName = clean;
    try {
      localStorage.setItem('aero_slayer_callsign', clean);
    } catch (_) {}
    const me = state.net.peers.find((p) => p.id === myId);
    if (me) me.name = clean;
    if (state.net.role === 'host') broadcastRoster();
    else if (state.net.role === 'guest') sendToHost({ t: 'RENAME', id: myId, name: clean });
    callbacks.onLobbyChange?.();
  }

  function updateScalingMetrics() {
    const count = Math.max(1, state.net.active ? state.net.peers.length : 1);
    const sc = getBossScaleForPlayers(count);
    state.net.playerCount = sc.count;
    state.net.bossScaleMul = sc.hpMul;
  }

  function pickNextColor() {
    const used = new Set(state.net.peers.map((p) => p.color));
    for (let i = 0; i < ONLINE_PLAYER_COLORS.length; i++) {
      if (!used.has(ONLINE_PLAYER_COLORS[i])) return ONLINE_PLAYER_COLORS[i];
    }
    return ONLINE_PLAYER_COLORS[state.net.peers.length % ONLINE_PLAYER_COLORS.length];
  }

  function sendRaw(msg, targetPeerId = null) {
    // 1. BroadcastChannel local bridge
    if (bc) {
      try {
        bc.postMessage({ _from: myId, _to: targetPeerId, payload: msg });
      } catch (_) {}
    }

    // 2. WebRTC PeerJS DataChannel
    if (state.net.role === 'host') {
      if (targetPeerId) {
        const conn = guestConns.get(targetPeerId);
        if (conn && conn.open) {
          try { conn.send(msg); } catch (_) {}
        }
      } else {
        guestConns.forEach((conn) => {
          if (conn && conn.open) {
            try { conn.send(msg); } catch (_) {}
          }
        });
      }
    } else if (state.net.role === 'guest') {
      if (hostConn && hostConn.open) {
        try { hostConn.send(msg); } catch (_) {}
      }
    }
  }

  function sendToHost(msg) {
    if (state.net.role !== 'guest') return;
    sendRaw(msg, 'HOST');
  }

  function broadcastRoster() {
    updateScalingMetrics();
    sendRaw({
      t: 'ROSTER',
      stage: state.selectedStage,
      peers: state.net.peers,
      bossScaleMul: state.net.bossScaleMul,
      inGame: state.appState === 'playing',
    });
    callbacks.onLobbyChange?.();
  }

  function packLocalPlayerSnapshot() {
    const P = state.player;
    return {
      id: myId,
      name: state.net.myName,
      color: state.net.myColor,
      x: Math.round(P.x * 100) / 100,
      y: Math.round(P.y * 100) / 100,
      z: Math.round(P.z * 100) / 100,
      vx: Math.round(P.vx * 100) / 100,
      vy: Math.round(P.vy * 100) / 100,
      vz: Math.round(P.vz * 100) / 100,
      yaw: Math.round(P.yaw * 1000) / 1000,
      pitch: Math.round(P.pitch * 1000) / 1000,
      roll: Math.round(P.roll * 1000) / 1000,
      wep: P.weapon,
      sl: P.slashAnim > 0.02 ? 1 : 0,
      sp: P.spiralTimer > 0 ? 1 : 0,
      dg: P.dodgeTimer > 0 ? (P.dodgeRollDir !== 0 ? P.dodgeRollDir : 1) : 0,
      gb: (state.keys['Space'] && P.gas > 0.5 && !P.onGround) || P.ultTimer > 0 ? 1 : 0,
      hp: Math.ceil(P.hp),
      mhp: P.maxHp,
      dn: P.downed ? 1 : 0,
      rv: Math.round(P.reviveProgress || 0),
      wl: P.wireL.active ? [Math.round(P.wireL.x * 10) / 10, Math.round(P.wireL.y * 10) / 10, Math.round(P.wireL.z * 10) / 10] : null,
      wr: P.wireR.active ? [Math.round(P.wireR.x * 10) / 10, Math.round(P.wireR.y * 10) / 10, Math.round(P.wireR.z * 10) / 10] : null,
    };
  }

  function packTitansSnapshot() {
    const out = [];
    const titans = state.titans || [];
    for (let i = 0; i < titans.length; i++) {
      const t = titans[i];
      out.push({
        id: t.id,
        k: t.kind,
        nm: t.name,
        b: t.isBoss ? 1 : 0,
        al: t.alive ? 1 : 0,
        sc: Math.round(t.sc * 100) / 100,
        x: Math.round(t.x * 100) / 100,
        y: Math.round((t.y || 0) * 100) / 100,
        z: Math.round(t.z * 100) / 100,
        vx: Math.round((t.vx || 0) * 100) / 100,
        vz: Math.round((t.vz || 0) * 100) / 100,
        yw: Math.round((t.yaw || 0) * 1000) / 1000,
        hp: Math.ceil(t.hp),
        mhp: Math.ceil(t.maxHp),
        ah: Math.ceil(t.armorHp || 0),
        mah: Math.ceil(t.maxArmorHp || 0),
        ar: t.armored ? 1 : 0,
        ph: t.phase || 1,
        en: t.enraged ? 1 : 0,
        st: t.state,
        at: t.attackType || 'swipe',
        ty: Math.round((t.attackTargetY ?? 8) * 10) / 10,
        ng: t.napeGuarded ? 1 : 0,
        ds: Math.round((t.dissolve || 0) * 100) / 100,
        lb: t.parts?.legs?.broken ? 1 : 0,
        ab: t.parts?.arms?.broken ? 1 : 0,
      });
    }
    return out;
  }

  function upsertRemotePlayerState(snap) {
    if (!snap || snap.id === myId) return;
    let rp = state.remotePlayers.get(snap.id);
    if (!rp) {
      rp = {
        id: snap.id,
        name: snap.name || '兵士',
        color: snap.color || 0xf7c948,
        x: snap.x,
        y: snap.y,
        z: snap.z,
        tx: snap.x,
        ty: snap.y,
        tz: snap.z,
        vx: snap.vx || 0,
        vy: snap.vy || 0,
        vz: snap.vz || 0,
        yaw: snap.yaw || 0,
        tyaw: snap.yaw || 0,
        pitch: snap.pitch || 0,
        roll: snap.roll || 0,
        weapon: snap.wep || 0,
        slashing: Boolean(snap.sl),
        spinning: Boolean(snap.sp),
        dodging: snap.dg || 0,
        boosting: Boolean(snap.gb),
        hp: snap.hp ?? 180,
        maxHp: snap.mhp ?? 180,
        downed: Boolean(snap.dn),
        reviveProgress: snap.rv || 0,
        wireL: snap.wl,
        wireR: snap.wr,
        lastRecvMs: performance.now(),
      };
      state.remotePlayers.set(snap.id, rp);
    } else {
      rp.name = snap.name || rp.name;
      rp.color = snap.color || rp.color;
      rp.tx = snap.x;
      rp.ty = snap.y;
      rp.tz = snap.z;
      rp.vx = snap.vx || 0;
      rp.vy = snap.vy || 0;
      rp.vz = snap.vz || 0;
      rp.tyaw = snap.yaw || 0;
      rp.pitch = snap.pitch || 0;
      rp.roll = snap.roll || 0;
      rp.weapon = snap.wep || 0;
      rp.slashing = Boolean(snap.sl);
      rp.spinning = Boolean(snap.sp);
      rp.dodging = snap.dg || 0;
      rp.boosting = Boolean(snap.gb);
      rp.hp = snap.hp ?? rp.hp;
      rp.maxHp = snap.mhp ?? rp.maxHp;
      rp.downed = Boolean(snap.dn);
      rp.reviveProgress = snap.rv || 0;
      rp.wireL = snap.wl;
      rp.wireR = snap.wr;
      rp.lastRecvMs = performance.now();
    }

    // Keep roster HP/downed in sync
    const peerInfo = state.net.peers.find((p) => p.id === snap.id);
    if (peerInfo) {
      peerInfo.hp = rp.hp;
      peerInfo.maxHp = rp.maxHp;
      peerInfo.downed = rp.downed;
    }
  }

  function handleIncomingMessage(msg, senderId = null) {
    if (!msg || typeof msg !== 'object') return;
    const now = performance.now();

    if (state.net.role === 'host') {
      if (msg.t === 'JOIN') {
        const pid = msg.id || senderId;
        if (!pid || pid === myId) return;
        const already = state.net.peers.find((p) => p.id === pid);
        if (!already) {
          if (state.net.peers.length >= MAX_ONLINE_PLAYERS) {
            sendRaw({ t: 'FULL' }, pid);
            return;
          }
          const color = pickNextColor();
          state.net.peers.push({
            id: pid,
            name: String(msg.name || '兵士').slice(0, 12),
            color,
            isHost: false,
            pingMs: 0,
            hp: 180,
            maxHp: 180,
            downed: false,
          });
          localPeers.set(pid, now);
          updateScalingMetrics();
          sendRaw({
            t: 'WELCOME',
            yourId: pid,
            color,
            roomCode: state.net.roomCode,
            stage: state.selectedStage,
            peers: state.net.peers,
            inGame: state.appState === 'playing',
          }, pid);
          broadcastRoster();
          callbacks.onPlayerJoined?.(msg.name || '兵士', state.net.peers.length);
        } else {
          localPeers.set(pid, now);
          broadcastRoster();
        }
      } else if (msg.t === 'LEAVE') {
        removeGuest(msg.id || senderId);
      } else if (msg.t === 'RENAME') {
        const p = state.net.peers.find((x) => x.id === msg.id);
        if (p) {
          p.name = String(msg.name || '兵士').slice(0, 12);
          broadcastRoster();
        }
      } else if (msg.t === 'P_STATE') {
        if (msg.s && msg.s.id) {
          localPeers.set(msg.s.id, now);
          upsertRemotePlayerState(msg.s);
        }
      } else if (msg.t === 'HIT_TITAN') {
        callbacks.onRemoteHitTitan?.(msg);
      } else if (msg.t === 'VFX') {
        callbacks.onRemoteVfx?.(msg);
        // Relay VFX to all other guests
        sendRaw(msg);
      } else if (msg.t === 'REVIVE_PULSE') {
        if (msg.targetId === myId) {
          callbacks.onReceiveRevivePulse?.(msg.amount || 0, msg.fromName || '仲間');
        } else {
          sendRaw(msg, msg.targetId);
        }
      } else if (msg.t === 'PING') {
        sendRaw({ t: 'PONG', ts: msg.ts, to: msg.id }, msg.id);
      }
      return;
    }

    // GUEST message handling
    if (state.net.role === 'guest') {
      if (msg.t === 'FULL') {
        state.net.status = '満員 (8/8人)';
        callbacks.onStatus?.('部屋が満員です (最大8人)');
        disconnect();
      } else if (msg.t === 'WELCOME') {
        if (msg.yourId && msg.yourId !== myId) return;
        state.net.myColor = msg.color || 0xf7c948;
        state.net.peers = Array.isArray(msg.peers) ? msg.peers : [];
        if (msg.stage != null) state.selectedStage = msg.stage;
        state.net.status = `接続完了 (${state.net.roomCode})`;
        updateScalingMetrics();
        callbacks.onLobbyChange?.();
        if (msg.inGame && state.appState !== 'playing') {
          callbacks.onHostStartRaid?.(state.selectedStage);
        }
      } else if (msg.t === 'ROSTER') {
        state.net.peers = Array.isArray(msg.peers) ? msg.peers : state.net.peers;
        if (msg.stage != null) state.selectedStage = msg.stage;
        updateScalingMetrics();
        // Clean up remotePlayers who left
        const validIds = new Set(state.net.peers.map((p) => p.id));
        for (const key of state.remotePlayers.keys()) {
          if (!validIds.has(key)) {
            callbacks.onRemoveRemotePlayer?.(key);
            state.remotePlayers.delete(key);
          }
        }
        callbacks.onLobbyChange?.();
      } else if (msg.t === 'START_RAID') {
        if (msg.stage != null) state.selectedStage = msg.stage;
        callbacks.onHostStartRaid?.(state.selectedStage);
      } else if (msg.t === 'END_RAID') {
        callbacks.onHostEndRaid?.(Boolean(msg.victory));
      } else if (msg.t === 'WORLD_SNAP') {
        if (Array.isArray(msg.p)) {
          for (let i = 0; i < msg.p.length; i++) {
            upsertRemotePlayerState(msg.p[i]);
          }
        }
        if (Array.isArray(msg.ti)) {
          callbacks.onReceiveTitansSnapshot?.(msg.ti);
        }
      } else if (msg.t === 'VFX') {
        if (msg.from !== myId) callbacks.onRemoteVfx?.(msg);
      } else if (msg.t === 'REVIVE_PULSE') {
        if (msg.targetId === myId) {
          callbacks.onReceiveRevivePulse?.(msg.amount || 0, msg.fromName || '仲間');
        }
      } else if (msg.t === 'FEED') {
        callbacks.onRemoteFeed?.(msg.text);
      } else if (msg.t === 'PONG' && msg.to === myId) {
        const rtt = Math.max(1, Math.round(now - (msg.ts || lastPingSentMs)));
        state.net.pingMs = rtt;
      }
    }
  }

  function removeGuest(pid) {
    if (!pid) return;
    const idx = state.net.peers.findIndex((p) => p.id === pid);
    if (idx >= 0) {
      const leftName = state.net.peers[idx].name;
      state.net.peers.splice(idx, 1);
      guestConns.delete(pid);
      localPeers.delete(pid);
      callbacks.onRemoveRemotePlayer?.(pid);
      state.remotePlayers.delete(pid);
      updateScalingMetrics();
      broadcastRoster();
      callbacks.onPlayerLeft?.(leftName, state.net.peers.length);
    }
  }

  function openLocalChannel(code) {
    if (bc) {
      try { bc.close(); } catch (_) {}
      bc = null;
    }
    if (typeof BroadcastChannel !== 'undefined') {
      bc = new BroadcastChannel(`aeroslayer-room-${code}`);
      bc.onmessage = (ev) => {
        const d = ev.data;
        if (!d || d._from === myId) return;
        if (d._to && d._to !== myId && !(d._to === 'HOST' && state.net.role === 'host')) return;
        handleIncomingMessage(d.payload, d._from);
      };
    }
  }

  function createRoom() {
    disconnect();
    const code = generateRoomCode();
    state.net.active = true;
    state.net.role = 'host';
    state.net.roomCode = code;
    state.net.myColor = ONLINE_PLAYER_COLORS[0];
    state.net.peers = [
      {
        id: myId,
        name: state.net.myName,
        color: state.net.myColor,
        isHost: true,
        pingMs: 0,
        hp: 180,
        maxHp: 180,
        downed: false,
      },
    ];
    state.net.status = `部屋を作成中 (${code})...`;
    updateScalingMetrics();
    openLocalChannel(code);

    // Initialize PeerJS WebRTC P2P Host (for real Internet friends!)
    if (typeof window.Peer === 'function') {
      try {
        peer = new window.Peer(`${PEER_PREFIX}${code}`, { debug: 0 });
        peer.on('open', () => {
          state.net.status = `待機中 — コード: ${code} (WebRTC P2P 接続可)`;
          callbacks.onLobbyChange?.();
        });
        peer.on('connection', (conn) => {
          conn.on('open', () => {
            guestConns.set(conn.peer, conn);
          });
          conn.on('data', (data) => {
            if (data && data.id) guestConns.set(data.id, conn);
            handleIncomingMessage(data, conn.peer);
          });
          conn.on('close', () => {
            for (const [pid, c] of guestConns.entries()) {
              if (c === conn) removeGuest(pid);
            }
          });
        });
        peer.on('error', () => {
          // Even if public signaling server is unreachable, BroadcastChannel local room stays 100% live!
          state.net.status = `部屋稼働中 — コード: ${code} (ローカル/LANモード)`;
          callbacks.onLobbyChange?.();
        });
      } catch (_) {
        state.net.status = `部屋稼働中 — コード: ${code}`;
      }
    } else {
      state.net.status = `部屋稼働中 — コード: ${code}`;
    }

    callbacks.onLobbyChange?.();
    return code;
  }

  function joinRoom(rawCode) {
    const code = String(rawCode || '')
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '')
      .slice(0, 6);
    if (code.length < 3) {
      callbacks.onStatus?.('有効な部屋コードを入力してください');
      return false;
    }

    disconnect();
    state.net.active = true;
    state.net.role = 'guest';
    state.net.roomCode = code;
    state.net.peers = [];
    state.net.status = `部屋 ${code} へ接続中...`;
    openLocalChannel(code);

    // Instant local tab handshake via BroadcastChannel
    sendToHost({ t: 'JOIN', id: myId, name: state.net.myName });

    // Internet WebRTC P2P handshake via PeerJS
    if (typeof window.Peer === 'function') {
      try {
        peer = new window.Peer(undefined, { debug: 0 });
        peer.on('open', () => {
          hostConn = peer.connect(`${PEER_PREFIX}${code}`, { reliable: false });
          hostConn.on('open', () => {
            sendToHost({ t: 'JOIN', id: myId, name: state.net.myName });
          });
          hostConn.on('data', (data) => {
            handleIncomingMessage(data, 'HOST');
          });
          hostConn.on('close', () => {
            state.net.status = 'ホストとの接続が切れました';
            callbacks.onLobbyChange?.();
          });
        });
        peer.on('error', () => {
          // Keep trying via local BroadcastChannel if open
          callbacks.onLobbyChange?.();
        });
      } catch (_) {}
    }

    callbacks.onLobbyChange?.();
    return true;
  }

  function disconnect() {
    if (state.net.role === 'guest' && state.net.active) {
      sendToHost({ t: 'LEAVE', id: myId });
    }
    if (hostConn) {
      try { hostConn.close(); } catch (_) {}
      hostConn = null;
    }
    guestConns.forEach((c) => {
      try { c.close(); } catch (_) {}
    });
    guestConns.clear();
    localPeers.clear();
    if (peer) {
      try { peer.destroy(); } catch (_) {}
      peer = null;
    }
    if (bc) {
      try { bc.close(); } catch (_) {}
      bc = null;
    }
    for (const key of state.remotePlayers.keys()) {
      callbacks.onRemoveRemotePlayer?.(key);
    }
    state.remotePlayers.clear();

    state.net.active = false;
    state.net.role = 'offline';
    state.net.roomCode = '';
    state.net.peers = [];
    state.net.pingMs = 0;
    state.net.status = 'オフライン';
    updateScalingMetrics();
    callbacks.onLobbyChange?.();
  }

  function hostLaunchRaid(stageId) {
    if (state.net.role !== 'host') return;
    sendRaw({ t: 'START_RAID', stage: stageId });
  }

  function hostBroadcastEnd(victory) {
    if (state.net.role !== 'host') return;
    sendRaw({ t: 'END_RAID', victory });
  }

  function hostBroadcastStage(stageId) {
    if (state.net.role !== 'host') return;
    broadcastRoster();
    void stageId;
  }

  function sendHitTitan(titanId, partKey, damage, isCrit, isSpear, hitPos) {
    if (state.net.role !== 'guest') return;
    sendToHost({
      t: 'HIT_TITAN',
      from: myId,
      fromName: state.net.myName,
      titanId,
      partKey,
      damage: Math.round(damage),
      isCrit: Boolean(isCrit),
      isSpear: Boolean(isSpear),
      x: hitPos ? Math.round(hitPos.x * 10) / 10 : 0,
      y: hitPos ? Math.round(hitPos.y * 10) / 10 : 0,
      z: hitPos ? Math.round(hitPos.z * 10) / 10 : 0,
    });
  }

  function broadcastVfx(kind, pos, color = 0xf7c948, scale = 1.0) {
    if (!state.net.active) return;
    const msg = {
      t: 'VFX',
      from: myId,
      kind,
      x: Math.round(pos.x * 10) / 10,
      y: Math.round(pos.y * 10) / 10,
      z: Math.round(pos.z * 10) / 10,
      color,
      scale,
    };
    if (state.net.role === 'host') sendRaw(msg);
    else if (state.net.role === 'guest') sendToHost(msg);
  }

  function sendRevivePulse(targetPeerId, amount) {
    if (!state.net.active) return;
    const msg = {
      t: 'REVIVE_PULSE',
      targetId: targetPeerId,
      fromName: state.net.myName,
      amount,
    };
    if (state.net.role === 'host') sendRaw(msg, targetPeerId);
    else if (state.net.role === 'guest') sendToHost(msg);
  }

  function hostBroadcastFeed(text) {
    if (state.net.role !== 'host' || !text) return;
    sendRaw({ t: 'FEED', text });
  }

  /**
   * High-frequency 35Hz network tick (smooth full-state streaming!)
   */
  function update(rawDt) {
    if (!state.net.active) return;
    const dtMs = (rawDt || 0.016) * 1000;
    syncAccumMs += dtMs;
    pingAccumMs += dtMs;

    // Update self HP/downed in roster
    const me = state.net.peers.find((p) => p.id === myId);
    if (me) {
      me.hp = Math.ceil(state.player.hp);
      me.maxHp = state.player.maxHp;
      me.downed = Boolean(state.player.downed);
    }

    if (syncAccumMs >= SYNC_INTERVAL_MS) {
      syncAccumMs = 0;
      const mySnap = packLocalPlayerSnapshot();

      if (state.net.role === 'host') {
        const allPlayers = [mySnap];
        state.remotePlayers.forEach((rp) => {
          allPlayers.push({
            id: rp.id,
            name: rp.name,
            color: rp.color,
            x: Math.round(rp.tx * 100) / 100,
            y: Math.round(rp.ty * 100) / 100,
            z: Math.round(rp.tz * 100) / 100,
            vx: Math.round(rp.vx * 100) / 100,
            vy: Math.round(rp.vy * 100) / 100,
            vz: Math.round(rp.vz * 100) / 100,
            yaw: Math.round(rp.tyaw * 1000) / 1000,
            pitch: Math.round(rp.pitch * 1000) / 1000,
            roll: Math.round(rp.roll * 1000) / 1000,
            wep: rp.weapon,
            sl: rp.slashing ? 1 : 0,
            sp: rp.spinning ? 1 : 0,
            dg: rp.dodging || 0,
            gb: rp.boosting ? 1 : 0,
            hp: rp.hp,
            mhp: rp.maxHp,
            dn: rp.downed ? 1 : 0,
            rv: rp.reviveProgress,
            wl: rp.wireL,
            wr: rp.wireR,
          });
        });

        sendRaw({
          t: 'WORLD_SNAP',
          p: allPlayers,
          ti: state.appState === 'playing' ? packTitansSnapshot() : [],
        });
      } else if (state.net.role === 'guest') {
        sendToHost({ t: 'P_STATE', s: mySnap });
      }
    }

    // Periodic Ping & Stale Peer cleanup
    if (pingAccumMs >= PING_INTERVAL_MS) {
      pingAccumMs = 0;
      const now = performance.now();
      if (state.net.role === 'guest') {
        lastPingSentMs = now;
        sendToHost({ t: 'PING', id: myId, ts: now });
      } else if (state.net.role === 'host') {
        for (const [pid, lastSeen] of localPeers.entries()) {
          if (now - lastSeen > STALE_PEER_MS && !guestConns.get(pid)?.open) {
            removeGuest(pid);
          }
        }
      }
    }
  }

  window.addEventListener('beforeunload', () => {
    if (state.net.active) disconnect();
  });

  return {
    createRoom,
    joinRoom,
    disconnect,
    setCallsign,
    hostLaunchRaid,
    hostBroadcastEnd,
    hostBroadcastStage,
    hostBroadcastFeed,
    sendHitTitan,
    broadcastVfx,
    sendRevivePulse,
    update,
  };
}
