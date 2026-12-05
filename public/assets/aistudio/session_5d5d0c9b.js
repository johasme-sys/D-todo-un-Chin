// Multi-user session management for WebXDC apps.
//
// API:
//   createSession({ capacity, joinMode }) → session
//     capacity:  { min, max }            — max can be Infinity
//     joinMode:  'auto' | 'claim'        — auto: claim a slot automatically;
//                                          claim: app must call session.claim()
//
//   session.state                       — current snapshot (read-only)
//     role:        'pending' | 'player' | 'spectator'
//     slot:        number | null         — your seat index if player
//     players:     [{ addr, name, slot }]
//     canStart:    boolean               — min players reached
//     waitingFor:  number                — players still needed
//     resetTs:     number                — timestamp of last reset (0 if none)
//
//   session.claim()                     — try to become a player (pending only)
//   session.reset()                     — broadcast a reset marker (clears roster +
//                                         sets a watermark; app listeners must drop
//                                         updates older than session.state.resetTs)
//   session.send(payload, opts?)        — broadcast an app-level update. Stamps
//                                         payload._from (= selfAddr) and payload._ts
//                                         (= Date.now()) so receivers can validate the
//                                         sender and order events. opts may
//                                         be a string (treated as `info`) or an object
//                                         with any of: { info, href, document, summary,
//                                         notify }. See the webxdc sendUpdate spec.
//                                         Reserved: any `_`-prefixed field (session.js
//                                         owns _from/_ts/_channel/_type). Your own field
//                                         names (from, to, type, …) are left untouched.
//   session.subscribe(fn)               — register an app-level update listener;
//                                         receives non-session updates, filtered by
//                                         the reset watermark. Returns an unsubscribe.
//   session.onChange(fn)                — fires when session state changes
//   session.onReset(fn)                 — fires when a reset is observed
//
//   session.selfAddr / session.selfName — identity getters (proxy window.webxdc.*)
//
//   session.realtime                    — ephemeral peer-to-peer channel (not persisted,
//                                         only delivered to currently-connected peers).
//                                         Joined lazily on first use.
//     .send(obj)         — JSON-encode and broadcast. Stamps obj._from (= selfAddr).
//     .sendBytes(u8)     — broadcast raw Uint8Array (max 128KB per spec). No stamping.
//     .onMessage(fn)     — receive JSON-decoded objects. Returns an unsubscribe.
//     .onBytes(fn)       — receive raw Uint8Array. Returns an unsubscribe.
//     .leave()           — close the channel; can be rejoined later.
//   Convention: use matching pairs — send/onMessage for JSON, sendBytes/onBytes for raw.
//
//   useSession(session) → state         — Preact hook; re-renders on change
//
// Do NOT call window.webxdc.sendUpdate or setUpdateListener directly — session.js
// owns the channel. Use session.send / session.subscribe.
// For sendToChat / importFiles, use window.webxdc.* directly (no session coupling).

import { useState, useEffect } from './preact.js';

const CHANNEL = 'session';

export function createSession({ capacity, joinMode = 'claim' }) {
  const { min, max } = capacity;
  const wxdc = window.webxdc;

  const subscribers = new Set();
  const changeListeners = new Set();
  const resetListeners = new Set();
  const updates = [];
  let state = compute([]);

  // Realtime channel state. Joined lazily on first use because most apps
  // don't need it, and the spec throws if joinRealtimeChannel is called twice
  // without a leave() in between.
  let realtimeChannel = null;
  const realtimeJsonListeners = new Set();
  const realtimeBytesListeners = new Set();

  function ensureRealtime() {
    if (realtimeChannel) return realtimeChannel;
    if (!wxdc.joinRealtimeChannel) return null;
    realtimeChannel = wxdc.joinRealtimeChannel();
    realtimeChannel.setListener((bytes) => {
      for (const fn of realtimeBytesListeners) fn(bytes);
      if (realtimeJsonListeners.size > 0) {
        try {
          const obj = JSON.parse(new TextDecoder().decode(bytes));
          for (const fn of realtimeJsonListeners) fn(obj);
        } catch { /* not JSON — skip JSON listeners, raw listeners already fired */ }
      }
    });
    return realtimeChannel;
  }

  function compute(all) {
    let resetTs = 0;
    for (const u of all) {
      const p = u.payload;
      if (p && p._channel === CHANNEL && p._type === 'reset' && p.ts > resetTs) {
        resetTs = p.ts;
      }
    }
    const byAddr = new Map();
    for (const u of all) {
      const p = u.payload;
      if (!p || p._channel !== CHANNEL || p._type !== 'claim') continue;
      if (p.ts < resetTs) continue;
      const cur = byAddr.get(p.addr);
      if (!cur || p.ts < cur.ts) byAddr.set(p.addr, { addr: p.addr, name: p.name, ts: p.ts });
    }
    const claims = [...byAddr.values()].sort(
      (a, b) => a.ts - b.ts || (a.addr < b.addr ? -1 : 1)
    );

    const players = [];
    let mySlot = null;
    let myRole = 'pending';
    for (let i = 0; i < claims.length; i++) {
      const c = claims[i];
      if (i < max) {
        players.push({ addr: c.addr, name: c.name, slot: i });
        if (c.addr === wxdc.selfAddr) { mySlot = i; myRole = 'player'; }
      } else if (c.addr === wxdc.selfAddr) {
        myRole = 'spectator';
      }
    }

    return {
      role: myRole,
      slot: mySlot,
      players,
      canStart: players.length >= min,
      waitingFor: Math.max(0, min - players.length),
      resetTs,
    };
  }

  function notifyChange() { for (const fn of changeListeners) fn(state); }

  function sendClaim() {
    wxdc.sendUpdate({
      payload: {
        _channel: CHANNEL,
        _type: 'claim',
        addr: wxdc.selfAddr,
        name: wxdc.selfName || wxdc.selfAddr,
        ts: Date.now(),
      },
    }, `${wxdc.selfName || 'Someone'} joined`);
  }

  const ready = Promise.resolve(wxdc.setUpdateListener((u) => {
    updates.push(u);
    const prev = state;
    state = compute(updates);
    const p = u.payload;

    if (p && p._channel === CHANNEL) {
      notifyChange();
      if (p._type === 'reset' && state.resetTs !== prev.resetTs) {
        for (const fn of resetListeners) fn(state);
      }
    } else if (p) {
      if (typeof p._ts === 'number' && p._ts < state.resetTs) return;
      for (const fn of subscribers) fn(u);
    }
  }));

  ready.then(() => {
    if (joinMode === 'auto' && state.role === 'pending') sendClaim();
  });

  const api = {
    get state() { return state; },
    claim() { if (state.role === 'pending') sendClaim(); },
    reset() {
      wxdc.sendUpdate({
        payload: { _channel: CHANNEL, _type: 'reset', ts: Date.now() },
      }, 'Reset');
    },
    send(payload, opts) {
      // session.js owns the `_`-prefixed namespace: it stamps `_from` (sender
      // address) and `_ts` (send time) onto every update, and uses `_channel`/
      // `_type` for its own control messages. Reject any underscore-prefixed app
      // field so it can't collide with (or spoof) those. Your own field names
      // (`from`, `to`, `type`, …) are free to use.
      for (const k in payload) {
        if (k[0] === '_') {
          throw new Error(`session.send: payload field '${k}' is reserved — keys starting with '_' belong to session.js (which stamps _from and _ts). Rename your field.`);
        }
      }
      const o = typeof opts === 'string' ? { info: opts } : (opts || {});
      const update = { payload: { ...payload, _ts: Date.now(), _from: wxdc.selfAddr } };
      for (const k of ['info', 'href', 'document', 'summary', 'notify']) {
        if (o[k] !== undefined) update[k] = o[k];
      }
      // The 2nd arg `descr` is deprecated per spec — pass empty string and put
      // human-readable text in update.info instead.
      wxdc.sendUpdate(update, '');
    },
    get selfAddr() { return wxdc.selfAddr; },
    get selfName() { return wxdc.selfName; },
    realtime: {
      send(obj) {
        for (const k in obj) {
          if (k[0] === '_') {
            throw new Error(`session.realtime.send: field '${k}' is reserved — keys starting with '_' belong to session.js (which stamps _from). Rename your field.`);
          }
        }
        const ch = ensureRealtime();
        if (!ch) return;
        ch.send(new TextEncoder().encode(JSON.stringify({ ...obj, _from: wxdc.selfAddr })));
      },
      sendBytes(bytes) {
        const ch = ensureRealtime();
        if (!ch) return;
        ch.send(bytes);
      },
      onMessage(fn) {
        ensureRealtime();
        realtimeJsonListeners.add(fn);
        return () => realtimeJsonListeners.delete(fn);
      },
      onBytes(fn) {
        ensureRealtime();
        realtimeBytesListeners.add(fn);
        return () => realtimeBytesListeners.delete(fn);
      },
      leave() {
        if (!realtimeChannel) return;
        realtimeChannel.leave();
        realtimeChannel = null;
        realtimeJsonListeners.clear();
        realtimeBytesListeners.clear();
      },
    },
    subscribe(fn) {
      // Replay buffered app updates so subscribers don't miss history.
      for (const u of updates) {
        const p = u.payload;
        if (!p || p._channel === CHANNEL) continue;
        if (typeof p._ts === 'number' && p._ts < state.resetTs) continue;
        fn(u);
      }
      subscribers.add(fn);
      return () => subscribers.delete(fn);
    },
    onChange(fn) { changeListeners.add(fn); return () => changeListeners.delete(fn); },
    onReset(fn) { resetListeners.add(fn); return () => resetListeners.delete(fn); },
  };

  api.onReset(() => {
    if (joinMode === 'auto' && state.role === 'pending') sendClaim();
  });

  return api;
}

export function useSession(session) {
  const [, force] = useState(0);
  useEffect(() => {
    // Catch up: state may have changed between the initial render and this
    // effect firing (e.g. webxdc history replay arrived in between).
    force((n) => n + 1);
    return session.onChange(() => force((n) => n + 1));
  }, [session]);
  return session.state;
}
