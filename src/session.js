// Real-time WebSocket session client for shared multiplayer trivia.
// Drop-in replacement for WebXDC session.js, synchronizing room presence,
// server-authoritative timer, real-time guesses, and persistent Top 10.

import { useState, useEffect } from './preact.js';

const CHANNEL = 'session';

// Stable client identifier across refreshes
function getClientId() {
  try {
    let id = window.localStorage.getItem('trivia-client-id');
    if (!id || !id.startsWith('usr_')) {
      id = 'usr_' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
      window.localStorage.setItem('trivia-client-id', id);
    }
    return id;
  } catch {
    return 'usr_' + Math.random().toString(36).slice(2, 10);
  }
}

function getStoredName() {
  try {
    return window.localStorage.getItem('apodo')
      || window.localStorage.getItem('jugador_nombre')
      || window.localStorage.getItem('trivia-entry-name-remembered-v1')
      || 'Jugador';
  } catch {
    return 'Jugador';
  }
}

let clockOffset = 0;
const originalDateNow = Date.now.bind(Date);
// Synchronize Date.now() across all clients with server time
Date.now = () => originalDateNow() + clockOffset;

export function createSession({ capacity = { min: 1, max: Infinity }, joinMode = 'auto' } = {}) {
  const min = capacity.min ?? 1;
  const max = capacity.max ?? Infinity;

  const selfAddr = getClientId();
  let selfName = getStoredName();

  const subscribers = new Set();
  const changeListeners = new Set();
  const resetListeners = new Set();
  const realtimeJsonListeners = new Set();
  const realtimeBytesListeners = new Set();
  const updates = [];

  let state = {
    role: 'player',
    slot: 0,
    players: [{ addr: selfAddr, name: selfName, slot: 0 }],
    canStart: true,
    waitingFor: 0,
    resetTs: 0,
  };

  let ws = null;
  let isConnecting = false;
  let sendQueue = [];

  function notifyChange() {
    for (const fn of changeListeners) {
      try { fn(state); } catch (e) { console.error('Change listener error:', e); }
    }
  }

  function recomputePlayers(serverPlayers) {
    if (!Array.isArray(serverPlayers) || serverPlayers.length === 0) {
      // Always at least include self so count is never 0
      state.players = [{ addr: selfAddr, name: selfName, slot: 0 }];
    } else {
      state.players = serverPlayers.map((p, index) => ({
        addr: p.addr || p.id || `p_${index}`,
        name: p.name || 'Jugador',
        slot: p.slot !== undefined ? p.slot : index,
      }));
    }
    const mySlotIndex = state.players.findIndex((p) => p.addr === selfAddr);
    state.slot = mySlotIndex >= 0 ? mySlotIndex : 0;
    state.role = state.slot < max ? 'player' : 'spectator';
    state.canStart = state.players.length >= min;
    state.waitingFor = Math.max(0, min - state.players.length);
    notifyChange();
  }

  function connectWs() {
    if (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) {
      return;
    }
    isConnecting = true;
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const host = window.location.host;
    const wsUrl = `${protocol}//${host}/ws`;

    try {
      ws = new WebSocket(wsUrl);

      ws.onopen = () => {
        isConnecting = false;
        // Identify ourselves to the server
        selfName = getStoredName();
        ws.send(JSON.stringify({
          type: 'init',
          addr: selfAddr,
          name: selfName,
        }));

        // Flush queued messages
        while (sendQueue.length > 0) {
          const item = sendQueue.shift();
          try { ws.send(JSON.stringify(item)); } catch (err) { console.error('Failed to flush message:', err); }
        }
      };

      ws.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data);
          if (data.type === 'init_ack') {
            if (data.serverTime) {
              clockOffset = data.serverTime - originalDateNow();
            }
            if (Array.isArray(data.players)) {
              recomputePlayers(data.players);
            }
            // Replay history
            if (Array.isArray(data.history)) {
              for (const u of data.history) {
                updates.push(u);
                for (const fn of subscribers) {
                  try { fn(u); } catch (e) { console.error('Replay subscriber error:', e); }
                }
              }
            }
          } else if (data.type === 'presence') {
            if (Array.isArray(data.players)) {
              recomputePlayers(data.players);
            }
          } else if (data.type === 'update') {
            const u = data.update;
            if (!u || !u.payload) return;
            updates.push(u);
            const p = u.payload;
            if (p && p._channel === CHANNEL) {
              if (p._type === 'reset') {
                state.resetTs = p.ts || Date.now();
                for (const fn of resetListeners) {
                  try { fn(state); } catch (e) { console.error('Reset listener error:', e); }
                }
              }
              notifyChange();
            } else if (p) {
              for (const fn of subscribers) {
                try { fn(u); } catch (e) { console.error('Update subscriber error:', e); }
              }
            }
          } else if (data.type === 'realtime') {
            const obj = data.obj;
            if (obj) {
              for (const fn of realtimeJsonListeners) {
                try { fn(obj); } catch (e) { console.error('Realtime listener error:', e); }
              }
            }
          } else if (data.type === 'time_tick') {
            if (data.serverTime) {
              clockOffset = data.serverTime - originalDateNow();
            }
            if (data.deadline) {
              window.__serverDeadline = data.deadline;
            }
          } else if (data.type === 'top10_sync') {
            if (Array.isArray(data.top10)) {
              try {
                window.localStorage.setItem('topTrivia', JSON.stringify({
                  week: 'global',
                  entries: data.top10,
                }));
              } catch {}
            }
          }
        } catch (e) {
          console.error('Failed to parse WS message:', e);
        }
      };

      ws.onclose = () => {
        isConnecting = false;
        ws = null;
        // Retry connection automatically
        setTimeout(connectWs, 2000);
      };

      ws.onerror = (e) => {
        console.warn('WS error:', e);
        try { ws.close(); } catch {}
      };
    } catch (err) {
      console.error('Could not create WebSocket:', err);
      setTimeout(connectWs, 3000);
    }
  }

  // Connect on initialization
  connectWs();

  const api = {
    get state() { return state; },
    get selfAddr() { return selfAddr; },
    get selfName() { return getStoredName(); },

    claim() {
      selfName = getStoredName();
      api.send({
        _channel: CHANNEL,
        _type: 'claim',
        addr: selfAddr,
        name: selfName,
        ts: Date.now(),
      }, `${selfName} se unió`);
    },

    reset() {
      api.send({
        _channel: CHANNEL,
        _type: 'reset',
        ts: Date.now(),
      }, 'Reset');
    },

    send(payload, opts) {
      const o = typeof opts === 'string' ? { info: opts } : (opts || {});
      const stampedPayload = {
        ...payload,
        _ts: Date.now(),
        _from: selfAddr,
      };
      const update = {
        payload: stampedPayload,
        ...o,
      };

      // Send to server
      const msg = { type: 'send', update };
      if (ws && ws.readyState === WebSocket.OPEN) {
        try {
          ws.send(JSON.stringify(msg));
        } catch {
          sendQueue.push(msg);
        }
      } else {
        sendQueue.push(msg);
        connectWs();
      }
    },

    subscribe(fn) {
      // Replay existing updates
      for (const u of updates) {
        const p = u.payload;
        if (!p || p._channel === CHANNEL) continue;
        if (typeof p._ts === 'number' && p._ts < state.resetTs) continue;
        try { fn(u); } catch (e) { console.error('Subscription initial replay error:', e); }
      }
      subscribers.add(fn);
      return () => subscribers.delete(fn);
    },

    onChange(fn) {
      changeListeners.add(fn);
      return () => changeListeners.delete(fn);
    },

    onReset(fn) {
      resetListeners.add(fn);
      return () => resetListeners.delete(fn);
    },

    realtime: {
      send(obj) {
        const stamped = { ...obj, _from: selfAddr };
        const msg = { type: 'realtime', obj: stamped };
        if (ws && ws.readyState === WebSocket.OPEN) {
          try { ws.send(JSON.stringify(msg)); } catch {}
        } else {
          connectWs();
        }

        // Guess preview and chat need instant local echo for smooth responsiveness
        if (obj.type === 'guessPreview') {
          for (const fn of realtimeJsonListeners) {
            try { fn(stamped); } catch {}
          }
        }
      },

      sendBytes(bytes) {
        // Not used by trivia, but provided for full compatibility
      },

      onMessage(fn) {
        realtimeJsonListeners.add(fn);
        return () => realtimeJsonListeners.delete(fn);
      },

      onBytes(fn) {
        realtimeBytesListeners.add(fn);
        return () => realtimeBytesListeners.delete(fn);
      },

      leave() {
        // No-op for global room
      },
    },
  };

  // Provide global window.webxdc shim for full backward compatibility
  if (typeof window !== 'undefined') {
    window.webxdc = {
      get selfAddr() { return api.selfAddr; },
      get selfName() { return api.selfName; },
      sendUpdateInterval: 50,
      sendUpdateMaxSize: 128 * 1024,
      joinRealtimeChannel: () => api.realtime,
      setUpdateListener: (cb) => {
        return api.subscribe((u) => cb(u));
      },
      sendUpdate: (update, descr) => {
        api.send(update.payload || update, descr);
      },
    };
  }

  return api;
}

export function useSession(session) {
  const [, force] = useState(0);
  useEffect(() => {
    force((n) => n + 1);
    return session.onChange(() => force((n) => n + 1));
  }, [session]);
  return session.state;
}
