import { h, useEffect, useRef, useState } from './preact.js';
import htm from './htm.js';
import { SHOP_ITEMS, ShopProductArtwork, StickerDisplay, StickerPicker, playCosmeticSound } from './shop.js';
import { isRestrictedEffect } from './efectos-restringidos.js';

const html = htm.bind(h);
const RADIO_ROOM_DEFAULT_COLOR = '#31d887';
const RADIO_ROOM_COLORS = [
  { label: 'Verde', value: '#31d887' },
  { label: 'Azul', value: '#4d9cff' },
  { label: 'Violeta', value: '#b477ff' },
  { label: 'Rosa', value: '#ff5ba8' },
  { label: 'Naranja', value: '#ff9c45' },
  { label: 'Turquesa', value: '#26c7c0' },
  { label: 'Rojo coral', value: '#ff526f' },
  { label: 'Oro', value: '#ffd166' },
  { label: 'Cian', value: '#5be0ff' },
  { label: 'Lima', value: '#c5ff3d' },
  { label: 'Magenta', value: '#ff70df' },
  { label: 'Menta', value: '#72f1c1' },
];
const RADIO_ROOM_EFFECTS = [
  { id: 'laugh', label: 'Risas', emoji: '😂', caption: '¡Ja, ja, ja!' },
  { id: 'applause', label: 'Aplausos', emoji: '👏', caption: '¡Bravo!' , soundId: 'v2-sonido-aplauso' },
  { id: 'surprise', label: 'Sorpresa', emoji: '✨', caption: '¡Wow!', soundId: 'v2-sonido-wow' },
  { id: 'fanfare', label: 'Fanfarria', emoji: '📯', caption: '¡Atención, sala!', soundId: 'v2-sonido-entrada-vip' },
  { id: 'coins', label: 'Monedas', emoji: '🪙', caption: '¡Suena el premio!', soundId: 'v2-sonido-moneda' },
  { id: 'airhorn', label: 'Bocina DJ', emoji: '📢', caption: '¡Al aire!', soundId: 'v2-sonido-dj' },
];
export const RADIO_ROOM_ID = 'radio-la-rocola';
export const RADIO_APP_ADMIN_ID = 'RO-1H6LQWI1GFC5M8';
const RADIO_ADMIN_PROFILE_ID = 'perfil:p@nd@s';

const RADIO_AUDIO_PACKET_BYTES = 48 * 1024;
const RADIO_MAX_LOCAL_TRACKS = 10;
const RADIO_AUDIO_PACKET_PREFIX = 'RADIO_AUDIO_V1|';
const RADIO_VOICE_PACKET_PREFIX = 'RADIO_VOICE_V1|';
const RADIO_PCM_PACKET_PREFIX = 'RADIO_PCM_V1|';
const RADIO_PCM_SAMPLE_RATE = 16_000;
// Keep device-local audio files and playback preferences alive if the Radio view remounts.
const RADIO_LOCAL_STATE = new Map();
const RADIO_ELEMENT_CAPTURE = new WeakMap();
const RADIO_ANNOUNCEMENT_DB = 'w2g-radio-local-media-v1';
const RADIO_ANNOUNCEMENT_STORE = 'announcements';

function openRadioAnnouncementDb() {
  return new Promise((resolve, reject) => {
    if (!window.indexedDB) { reject(new Error('El almacenamiento local no está disponible.')); return; }
    const request = window.indexedDB.open(RADIO_ANNOUNCEMENT_DB, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(RADIO_ANNOUNCEMENT_STORE)) db.createObjectStore(RADIO_ANNOUNCEMENT_STORE);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('No se pudo abrir el almacenamiento local.'));
  });
}

function readRadioAnnouncement(addr) {
  return openRadioAnnouncementDb().then((db) => new Promise((resolve, reject) => {
    const transaction = db.transaction(RADIO_ANNOUNCEMENT_STORE, 'readonly');
    const request = transaction.objectStore(RADIO_ANNOUNCEMENT_STORE).get(String(addr || ''));
    let result = null;
    request.onsuccess = () => { result = request.result || null; };
    request.onerror = () => reject(request.error || new Error('No se pudo leer el anuncio.'));
    transaction.oncomplete = () => { db.close(); resolve(result); };
    transaction.onerror = () => { db.close(); reject(transaction.error || new Error('No se pudo leer el anuncio.')); };
    transaction.onabort = () => { db.close(); reject(transaction.error || new Error('No se pudo leer el anuncio.')); };
  }));
}

function writeRadioAnnouncement(addr, file, metadata) {
  return openRadioAnnouncementDb().then((db) => new Promise((resolve, reject) => {
    const transaction = db.transaction(RADIO_ANNOUNCEMENT_STORE, 'readwrite');
    transaction.objectStore(RADIO_ANNOUNCEMENT_STORE).put({
      name: String(file.name || 'Anuncio'), type: String(file.type || ''), blob: file,
      title: String(metadata.title || 'Anuncio'), artist: String(metadata.artist || ''),
    }, String(addr || ''));
    transaction.oncomplete = () => { db.close(); resolve(true); };
    transaction.onerror = () => { db.close(); reject(transaction.error || new Error('No se pudo guardar el anuncio.')); };
    transaction.onabort = () => { db.close(); reject(transaction.error || new Error('No se pudo guardar el anuncio.')); };
  }));
}

function deleteRadioAnnouncement(addr) {
  return openRadioAnnouncementDb().then((db) => new Promise((resolve, reject) => {
    const transaction = db.transaction(RADIO_ANNOUNCEMENT_STORE, 'readwrite');
    transaction.objectStore(RADIO_ANNOUNCEMENT_STORE).delete(String(addr || ''));
    transaction.oncomplete = () => { db.close(); resolve(true); };
    transaction.onerror = () => { db.close(); reject(transaction.error || new Error('No se pudo quitar el anuncio.')); };
    transaction.onabort = () => { db.close(); reject(transaction.error || new Error('No se pudo quitar el anuncio.')); };
  }));
}

function bundledAnnouncementClip() {
  return {
    name: 'anuncio.mp3',
    title: 'Anuncio de la sala',
    artist: '',
    url: new URL('./assets/anuncio.mp3', import.meta.url).href,
    bundled: true,
  };
}

function captureRadioElementAudio(audio) {
  // In embedded WebViews captureStream() may return a track that is audible on
  // the DJ device but produces silence for downstream realtime capture. Route
  // every music element through Web Audio instead, so local playback and the
  // relay both receive the exact same decoded audio signal.
  let capture = RADIO_ELEMENT_CAPTURE.get(audio);
  if (!capture || capture.context.state === 'closed') {
    const AudioContextType = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextType || typeof AudioContextType.prototype.createMediaStreamDestination !== 'function') {
      const nativeCapture = audio?.captureStream || audio?.mozCaptureStream || audio?.webkitCaptureStream;
      const stream = nativeCapture?.call(audio);
      if (stream?.getAudioTracks().length) return stream;
      throw new Error('Este navegador no permite capturar el audio de la canción para transmitirlo.');
    }
    const context = new AudioContextType();
    const source = context.createMediaElementSource(audio);
    const destination = context.createMediaStreamDestination();
    source.connect(context.destination);
    source.connect(destination);
    capture = { context, stream: destination.stream };
    RADIO_ELEMENT_CAPTURE.set(audio, capture);
  }
  if (capture.context.state === 'suspended') capture.context.resume().catch(() => {});
  if (!capture.stream?.getAudioTracks().length) {
    throw new Error('No se detectó audio de la canción para transmitir.');
  }
  return capture.stream;
}

function refillAutoDjPlaylist(playlist, backlog) {
  const nextPlaylist = Array.isArray(playlist) ? playlist.slice(0, RADIO_MAX_LOCAL_TRACKS) : [];
  const nextBacklog = Array.isArray(backlog) ? backlog.slice() : [];
  while (nextPlaylist.length < RADIO_MAX_LOCAL_TRACKS && nextBacklog.length) {
    nextPlaylist.push(nextBacklog.shift());
  }
  return { playlist: nextPlaylist, backlog: nextBacklog };
}

function makeRadioAudioPackets(songId, targetAddr, bytes) {
  const body = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const header = new TextEncoder().encode(`${RADIO_AUDIO_PACKET_PREFIX}${songId}|${encodeURIComponent(targetAddr || '')}\n`);
  const packets = [];
  for (let offset = 0; offset < body.length; offset += RADIO_AUDIO_PACKET_BYTES) {
    const part = body.subarray(offset, Math.min(body.length, offset + RADIO_AUDIO_PACKET_BYTES));
    const packet = new Uint8Array(header.length + part.length);
    packet.set(header);
    packet.set(part, header.length);
    packets.push(packet);
  }
  return packets;
}

function makeRadioVoicePackets(streamId, targetAddr, bytes) {
  const body = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const header = new TextEncoder().encode(`${RADIO_VOICE_PACKET_PREFIX}${streamId}|${encodeURIComponent(targetAddr || '')}\n`);
  const packets = [];
  for (let offset = 0; offset < body.length; offset += RADIO_AUDIO_PACKET_BYTES) {
    const part = body.subarray(offset, Math.min(body.length, offset + RADIO_AUDIO_PACKET_BYTES));
    const packet = new Uint8Array(header.length + part.length);
    packet.set(header);
    packet.set(part, header.length);
    packets.push(packet);
  }
  return packets;
}

// Raw PCM over WebXDC realtime avoids platform-specific MediaSource/codec
// support. Packets are short, independently decodable 16 kHz mono frames.
function startPcmRelay(stream, { channel, streamId, targetAddr = '', realtime, audioContext = null, onPacket, onError }) {
  const AudioContextType = window.AudioContext || window.webkitAudioContext;
  if ((!AudioContextType && !audioContext) || typeof realtime?.sendBytes !== 'function') throw new Error('El navegador no permite transmitir audio en esta sala.');
  const context = audioContext || new AudioContextType();
  if (typeof context.createScriptProcessor !== 'function') {
    context.close();
    throw new Error('Este navegador no admite la transmisión de audio en vivo.');
  }
  const source = context.createMediaStreamSource(stream);
  const processor = context.createScriptProcessor(4096, 1, 1);
  const silentOutput = context.createGain();
  silentOutput.gain.value = 0;
  let stopped = false;
  let failed = false;
  processor.onaudioprocess = (event) => {
    if (stopped || failed) return;
    const input = event.inputBuffer.getChannelData(0);
    const ratio = context.sampleRate / RADIO_PCM_SAMPLE_RATE;
    const sampleCount = Math.max(1, Math.floor(input.length / ratio));
    const pcmBuffer = new ArrayBuffer(sampleCount * 2);
    const view = new DataView(pcmBuffer);
    for (let index = 0; index < sampleCount; index++) {
      const position = index * ratio;
      const before = Math.min(input.length - 1, Math.floor(position));
      const after = Math.min(input.length - 1, before + 1);
      const fraction = position - before;
      const sample = Math.max(-1, Math.min(1, input[before] + (input[after] - input[before]) * fraction));
      view.setInt16(index * 2, sample < 0 ? sample * 32768 : sample * 32767, true);
    }
    const body = new Uint8Array(pcmBuffer);
    const header = new TextEncoder().encode(`${RADIO_PCM_PACKET_PREFIX}${channel}|${streamId}|${encodeURIComponent(targetAddr)}\n`);
    const packet = new Uint8Array(header.length + body.length);
    packet.set(header);
    packet.set(body, header.length);
    try {
      realtime.sendBytes(packet);
      onPacket?.(packet);
    } catch {
      failed = true;
      onError?.('Se interrumpió la transmisión de audio.');
    }
  };
  source.connect(processor);
  processor.connect(silentOutput);
  silentOutput.connect(context.destination);
  context.resume().catch(() => onError?.('Activa el audio desde el navegador e inténtalo de nuevo.'));
  return {
    context,
    stop() {
      if (stopped) return;
      stopped = true;
      processor.onaudioprocess = null;
      try { source.disconnect(); } catch { /* Already disconnected. */ }
      try { processor.disconnect(); } catch { /* Already disconnected. */ }
      try { silentOutput.disconnect(); } catch { /* Already disconnected. */ }
      context.close().catch(() => {});
    },
  };
}

function playPcmPacket(context, nextTimes, channel, bytes, volume) {
  if (context?.state === 'suspended') context.resume().catch(() => {});
  const usableLength = bytes.byteLength - (bytes.byteLength % 2);
  if (!usableLength || !context || context.state === 'closed') return;
  const count = usableLength / 2;
  const view = new DataView(bytes.buffer, bytes.byteOffset, usableLength);
  const buffer = context.createBuffer(1, count, RADIO_PCM_SAMPLE_RATE);
  const samples = buffer.getChannelData(0);
  for (let index = 0; index < count; index++) samples[index] = view.getInt16(index * 2, true) / 32768;
  const source = context.createBufferSource();
  const gain = context.createGain();
  source.buffer = buffer;
  gain.gain.value = Math.max(0, Math.min(1, Number(volume) || 0));
  source.connect(gain);
  gain.connect(context.destination);
  const startAt = Math.max(Number(nextTimes[channel]) || 0, context.currentTime + 0.09);
  nextTimes[channel] = startAt + buffer.duration;
  source.onended = () => { try { source.disconnect(); gain.disconnect(); } catch { /* Playback has ended. */ } };
  source.start(startAt);
}

export const RADIO_INITIAL_STATE = {
  roomId: RADIO_ROOM_ID,
  songs: [],
  currentSong: null,
  messages: [],
  chatSequence: 0,
  chatJoinSequences: {},
  voiceRequests: {},
  voiceGrants: {},
  onAir: null,
  lastSongComplete: null,
  adminAddr: '',
  adminName: '',
  djs: {},
  quizQuestion: null,
  contestMode: 'quiz',
  singRequests: {},
  singSession: null,
  quizScores: {},
  identifiers: {},
  identifierNames: {},
  registrations: {},
  userPoints: {},
  roomColors: {},
  roomEffectVolume: 0.35,
  sharedAdmins: [],
  primaryAdmin: '',
  adminRequests: [],
  itemRaffle: null,
  djAccessories: [],
  djEquipped: {},
};

function radioRoomColorKey(addr) {
  return `radio-room-color:${encodeURIComponent(String(addr || 'guest'))}`;
}

const RADIO_EFFECTS_VOLUME_DEFAULT = 0.05;

function radioEffectsVolumeStorageKey(addr) {
  return `radio-effects-volume:${encodeURIComponent(String(addr || 'guest'))}`;
}

function readRadioEffectsVolume(addr) {
  for (const storage of [window.localStorage, window.sessionStorage]) {
    try {
      const saved = storage.getItem(radioEffectsVolumeStorageKey(addr));
      if (saved == null) continue;
      const volume = Number(saved);
      if (Number.isFinite(volume)) return Math.max(0, Math.min(1, volume));
    } catch { /* Try the other local storage area. */ }
  }
  return RADIO_EFFECTS_VOLUME_DEFAULT;
}

function readRadioRoomColor(addr, legacyAddr = '') {
  const isValid = (value) => RADIO_ROOM_COLORS.some((option) => option.value === value);
  // Prefer the profile's saved choice, then migrate the prior device-address preference.
  const identities = [...new Set([String(addr || ''), String(legacyAddr || '')].filter(Boolean))];
  for (const identity of identities) {
    for (const storage of [window.localStorage, window.sessionStorage]) {
      try {
        const savedColor = storage.getItem(radioRoomColorKey(identity));
        if (isValid(savedColor)) return savedColor;
      } catch { /* Try the other local storage area. */ }
    }
  }
  return RADIO_ROOM_DEFAULT_COLOR;
}

function saveRadioRoomColor(addr, color) {
  if (!RADIO_ROOM_COLORS.some((option) => option.value === color)) return;
  for (const storage of [window.localStorage, window.sessionStorage]) {
    try { storage.setItem(radioRoomColorKey(addr), color); } catch { /* Shared state remains the durable fallback. */ }
  }
}

function normalizeRadioAnswer(value) {
  return String(value || '')
    .trim()
    .toLocaleLowerCase('es')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function isAppAdmin(addr, sharedAdmins = []) {
  const identity = String(addr || '');
  return !!identity && Array.isArray(sharedAdmins) && sharedAdmins.includes(identity);
}

function isRadioHost(state, addr) {
  return !!addr && (isAppAdmin(addr, state.sharedAdmins) || !!state.djs?.[addr]);
}

function playRadioLaugh(volume = 1) {
  const AudioContextType = window.AudioContext || window.webkitAudioContext;
  if (!AudioContextType) return;
  let context;
  try { context = new AudioContextType(); } catch { return; }
  const outputGain = context.createGain();
  outputGain.gain.value = Math.max(0, Math.min(1, Number(volume)));
  outputGain.connect(context.destination);
  const play = () => {
    if (context.state !== 'running') return;
    const start = context.currentTime + 0.04;
    [0, 0.22, 0.44].forEach((offset, index) => {
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      const at = start + offset;
      oscillator.type = 'triangle';
      oscillator.frequency.setValueAtTime(index === 1 ? 560 : 470, at);
      oscillator.frequency.exponentialRampToValueAtTime(index === 1 ? 760 : 650, at + 0.07);
      oscillator.frequency.exponentialRampToValueAtTime(390, at + 0.16);
      gain.gain.setValueAtTime(0.0001, at);
      gain.gain.exponentialRampToValueAtTime(0.12, at + 0.025);
      gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.17);
      oscillator.connect(gain);
      gain.connect(outputGain);
      oscillator.start(at);
      oscillator.stop(at + 0.19);
      oscillator.onended = () => { try { oscillator.disconnect(); gain.disconnect(); } catch { /* Already released. */ } };
    });
    window.setTimeout(() => { try { outputGain.disconnect(); } catch { /* Audio ended. */ } context.close().catch(() => {}); }, 1100);
  };
  if (context.state === 'suspended') context.resume().then(play).catch(() => context.close().catch(() => {}));
  else play();
}

export function radioUserId(addr) {
  const text = String(addr || '');
  let first = 2166136261;
  let second = 0x9e3779b9;
  for (let index = 0; index < text.length; index++) {
    const code = text.charCodeAt(index);
    first = Math.imul(first ^ code, 16777619);
    second = Math.imul(second ^ (code + index), 2246822519);
    second ^= second >>> 13;
  }
  return `RO-${(first >>> 0).toString(36).toUpperCase()}${(second >>> 0).toString(36).toUpperCase()}`;
}

function payPendingReferrals(registrations, identifiers, userPoints, code, identifierNames = {}) {
  const inviter = identifiers?.[code];
  if (!inviter) return { registrations, userPoints };
  let nextRegistrations = registrations;
  let nextPoints = userPoints;
  Object.entries(registrations || {}).forEach(([invitee, registration]) => {
    const typedNickMatches = registration.referredByName
      && normalizeRadioAnswer(identifierNames[inviter]) === normalizeRadioAnswer(registration.referredByName);
    if (invitee === inviter || (registration.referredBy !== code && !typedNickMatches) || registration.referralPaid) return;
    if (nextRegistrations === registrations) nextRegistrations = { ...registrations };
    if (nextPoints === userPoints) nextPoints = { ...userPoints };
    nextRegistrations[invitee] = { ...registration, referredBy: code, referralPaid: true };
    nextPoints[inviter] = (Number(nextPoints[inviter]) || 0) + 150;
  });
  return { registrations: nextRegistrations, userPoints: nextPoints };
}

export function radioReducer(state, payload) {
  if (!payload) return state;
  if (payload.type === '__reset__') return RADIO_INITIAL_STATE;
  if (payload.type === 'badgeCycleReset') {
    const cycle = String(payload.cycle || '');
    if (payload.verifiedBadgeCycleReset !== true || payload.resetScoreboards !== true
      || !cycle || (state.scoreResetCycle && String(state.scoreResetCycle) >= cycle)) return state;
    return { ...state, quizScores: {}, scoreResetCycle: cycle };
  }
  // Ignore legacy public-claim and admin-approval events. The main app now
  // synchronizes only the verified P@nd@S administrator credential.
  if (payload.type === 'admin_founder_claim' || payload.type === 'admin_request'
    || payload.type === 'admin_approved' || payload.type === 'admin_rejected') return state;
  if (payload.type === 'adminCredentialSet' || payload.type === 'adminCredentialRotate'
    || payload.type === 'adminAccessAttempt') {
    const addr = String(payload._from || '');
    if (!addr || payload.profileId !== RADIO_ADMIN_PROFILE_ID) return state;
    const sharedAdmins = [addr];
    return { ...state, sharedAdmins, primaryAdmin: addr };
  }
  if (payload.type === 'admin_logout') {
    const addr = String(payload._from || '');
    const sharedAdmins = Array.isArray(state.sharedAdmins) ? state.sharedAdmins : [];
    if (!addr || !sharedAdmins.includes(addr)) return state;
    return { ...state, sharedAdmins: [], primaryAdmin: addr };
  }
  if (!String(payload.type || '').startsWith('radio') || payload.roomId !== RADIO_ROOM_ID) return state;

  if (payload.type === 'radioRoomEffectVolumeSet') {
    const actor = String(payload._from || '');
    const requested = Number(payload.volume);
    if (!isRadioHost(state, actor) || !Number.isFinite(requested)) return state;
    const roomEffectVolume = Math.max(0, Math.min(1, requested));
    if (Math.abs(roomEffectVolume - (Number(state.roomEffectVolume) || 0)) < 0.005) return state;
    return { ...state, roomEffectVolume };
  }

  if (payload.type === 'radioRoomEffect') {
    const actor = String(payload._from || '');
    const effect = RADIO_ROOM_EFFECTS.find((item) => item.id === String(payload.effectId || ''));
    const at = Number(payload._ts) || 0;
    const id = `${actor}:${at}:${effect?.id || ''}`;
    if (!isRadioHost(state, actor) || !effect || !at || state.roomEffect?.id === id) return state;
    return {
      ...state,
      roomEffect: {
        id, effectId: effect.id, name: String(payload.name || 'DJ').trim().slice(0, 40) || 'DJ', at,
      },
    };
  }

  if (payload.type === 'radioItemRaffleDraw') {
    const actor = String(payload._from || '');
    const raffleId = String(payload.raffleId || '').trim();
    const winnerAddr = String(payload.winnerAddr || '').trim();
    const item = SHOP_ITEMS.find((entry) => entry.id === String(payload.itemId || '')
      && !entry.hiddenFromShop && !entry.adminOnly && !entry.djOnly && !isRestrictedEffect(entry));
    if (!isAppAdmin(actor, state.sharedAdmins) || !raffleId || !winnerAddr || winnerAddr === actor || !item
      || state.itemRaffle?.status === 'drawn' || state.itemRaffle?.raffleId === raffleId) return state;
    return {
      ...state,
      itemRaffle: {
        raffleId, status: 'drawn', itemId: item.id, itemName: item.name,
        itemEmoji: item.emoji || '🎁', itemArt: item.art || '',
        itemDescription: String(item.description || '').slice(0, 180),
        winnerAddr,
        winnerName: String(payload.winnerName || 'Jugador').trim().slice(0, 40) || 'Jugador',
        by: actor, at: Number(payload._ts) || 0,
      },
    };
  }

  if (payload.type === 'radioItemRaffleDeliver') {
    const actor = String(payload._from || '');
    const current = state.itemRaffle;
    if (!isAppAdmin(actor, state.sharedAdmins) || !current || current.status !== 'drawn'
      || current.raffleId !== String(payload.raffleId || '')
      || current.itemId !== String(payload.itemId || '')
      || current.winnerAddr !== String(payload.winnerAddr || '')) return state;
    return { ...state, itemRaffle: { ...current, status: 'delivered', deliveredBy: actor, deliveredAt: Number(payload._ts) || 0 } };
  }

  if (payload.type === 'radioItemRaffle') {
    const actor = String(payload._from || '');
    const raffleId = String(payload.raffleId || '').trim();
    const winnerAddr = String(payload.winnerAddr || '').trim();
    const item = SHOP_ITEMS.find((entry) => entry.id === String(payload.itemId || '')
      && !entry.hiddenFromShop && !entry.adminOnly && !entry.djOnly && !isRestrictedEffect(entry));
    if (!isAppAdmin(actor, state.sharedAdmins) || !raffleId || !winnerAddr || !item
      || (state.itemRaffle?.raffleId === raffleId)) return state;
    return {
      ...state,
      itemRaffle: {
        raffleId, itemId: item.id, itemName: item.name, itemEmoji: item.emoji || '🎁',
        winnerAddr,
        winnerName: String(payload.winnerName || 'Jugador').trim().slice(0, 40) || 'Jugador',
        by: actor, at: Number(payload._ts) || 0,
      },
    };
  }

  if (payload.type === 'radioRoomColor') {
    const key = String(payload.profileId || payload._from || '');
    const color = String(payload.color || '');
    if (!key || !RADIO_ROOM_COLORS.some((option) => option.value === color)
      || state.roomColors?.[key] === color) return state;
    return { ...state, roomColors: { ...(state.roomColors || {}), [key]: color } };
  }

  if (payload.type === 'radioIdentify') {
    const addr = String(payload._from || '');
    if (!addr) return state;
    const code = radioUserId(addr);
    const identifiers = state.identifiers || {};
    if (identifiers[code] && identifiers[code] !== addr) return state;
    const nextIdentifiers = identifiers[code] === addr ? identifiers : { ...identifiers, [code]: addr };
    const identifierNames = state.identifierNames || {};
    const suppliedName = String(payload.name || '').trim().slice(0, 40);
    const nextIdentifierNames = suppliedName && identifierNames[addr] !== suppliedName
      ? { ...identifierNames, [addr]: suppliedName }
      : identifierNames;
    const settled = payPendingReferrals(state.registrations || {}, nextIdentifiers, state.userPoints || {}, code, nextIdentifierNames);
    if (nextIdentifiers === identifiers && nextIdentifierNames === identifierNames
      && settled.registrations === (state.registrations || {}) && settled.userPoints === (state.userPoints || {})) return state;
    return { ...state, identifiers: nextIdentifiers, identifierNames: nextIdentifierNames,
      registrations: settled.registrations, userPoints: settled.userPoints };
  }

  if (payload.type === 'radioRegister') {
    const addr = String(payload._from || '');
    if (!addr || state.registrations?.[addr]) return state;
    const code = radioUserId(addr);
    const identifiers = state.identifiers || {};
    if (identifiers[code] && identifiers[code] !== addr) return state;
    const nextIdentifiers = identifiers[code] === addr ? identifiers : { ...identifiers, [code]: addr };
    const suppliedReferral = String(payload.referralId || '').trim().toUpperCase().slice(0, 40);
    const referredByName = String(payload.referralName || '').trim().replace(/\\s+/g, ' ').slice(0, 40);
    const referredBy = suppliedReferral && suppliedReferral !== code ? suppliedReferral : '';
    const registrations = {
      ...(state.registrations || {}),
      [addr]: { id: code, referredBy, referredByName, referralPaid: false },
    };
    const userPoints = { ...(state.userPoints || {}), [addr]: (Number(state.userPoints?.[addr]) || 0) + 100 };
    const identifierNames = state.identifierNames || {};
    const settled = payPendingReferrals(registrations, nextIdentifiers, userPoints, code, identifierNames);
    const inviter = referredBy ? nextIdentifiers[referredBy] : referredByName ? Object.entries(nextIdentifiers).find(([referralCode, referralAddr]) => (
      referralAddr !== addr && normalizeRadioAnswer(identifierNames[referralAddr]) === normalizeRadioAnswer(referredByName)
    ))?.[1] || '' : '';
    const inviterCode = referredBy || (inviter ? Object.keys(nextIdentifiers).find((referralCode) => nextIdentifiers[referralCode] === inviter) : '');
    if (inviter && inviter !== addr && inviterCode && !settled.registrations[addr]?.referralPaid) {
      settled.registrations[addr] = { ...settled.registrations[addr], referredBy: inviterCode, referralPaid: true };
      settled.userPoints[inviter] = (Number(settled.userPoints[inviter]) || 0) + 150;
    }
    return { ...state, identifiers: nextIdentifiers, registrations: settled.registrations, userPoints: settled.userPoints };
  }

  // Only an administrator already authenticated by the main app may set the
  // Radio host label; entering an unconfigured room never grants a role.
  if (payload.type === 'radioAdminClaim') {
    const addr = String(payload._from || '');
    if (payload.profileId !== RADIO_ADMIN_PROFILE_ID || !isAppAdmin(addr, state.sharedAdmins)) return state;
    const adminName = String(payload.name || 'Administradora').trim().slice(0, 40) || 'Administradora';
    if (state.adminAddr === addr && state.adminName === adminName) return state;
    return { ...state, adminAddr: addr, adminName };
  }

  if (payload.type === 'radioDjAssign') {
    if (!isAppAdmin(payload._from, state.sharedAdmins)) return state;
    const addr = String(payload.djAddr || '');
    if (!addr || addr === state.adminAddr) return state;
    const dj = { addr, name: String(payload.djName || 'DJ').trim().slice(0, 40) || 'DJ' };
    const current = state.djs || {};
    if (Object.keys(current).length === 1 && current[addr]?.name === dj.name) return state;
    // A room has exactly one assigned DJ; replacing an on-air DJ also releases
    // that old host's microphone and grants so the new assignment can take over.
    const replacingOnAirDj = !!state.onAir?.addr && state.onAir.addr !== addr && !!current[state.onAir.addr];
    return {
      ...state,
      djs: { [addr]: dj },
      ...(replacingOnAirDj ? { onAir: null, voiceRequests: {}, voiceGrants: {} } : {}),
    };
  }

  if (payload.type === 'radioDjRemove') {
    if (!isAppAdmin(payload._from, state.sharedAdmins)) return state;
    const addr = String(payload.djAddr || '');
    if (!addr || !state.djs?.[addr]) return state;
    const removingOnAirDj = state.onAir?.addr === addr;
    return {
      ...state,
      djs: {},
      ...(removingOnAirDj ? { onAir: null, voiceRequests: {}, voiceGrants: {} } : {}),
    };
  }

  if (payload.type === 'radioDjAccessoryAdd') {
    const actor = String(payload._from || '');
    const id = String(payload.accessoryId || '').trim();
    const label = String(payload.label || '').trim().slice(0, 28);
    const symbol = Array.from(String(payload.symbol || '').trim()).slice(0, 8).join('');
    const accessories = Array.isArray(state.djAccessories) ? state.djAccessories : [];
    if (!isAppAdmin(actor, state.sharedAdmins) || !id || !label || !symbol
      || id.length > 100 || accessories.length >= 30 || accessories.some((item) => item.id === id)) return state;
    return {
      ...state,
      djAccessories: [...accessories, { id, label, symbol, createdBy: actor, at: Number(payload._ts) || 0 }],
    };
  }

  if (payload.type === 'radioDjAccessoryEquip') {
    const actor = String(payload._from || '');
    const accessoryId = String(payload.accessoryId || '').trim();
    const accessories = Array.isArray(state.djAccessories) ? state.djAccessories : [];
    if (!isRadioHost(state, actor) || (accessoryId && !accessories.some((item) => item.id === accessoryId))) return state;
    const current = state.djEquipped || {};
    if ((current[actor] || '') === accessoryId) return state;
    const djEquipped = { ...current };
    if (accessoryId) djEquipped[actor] = accessoryId;
    else delete djEquipped[actor];
    return { ...state, djEquipped };
  }

  if (payload.type === 'radioContestModeSet') {
    const actor = String(payload._from || '');
    const mode = String(payload.mode || '');
    if (!isRadioHost(state, actor) || !['quiz', 'sing'].includes(mode)
      || state.quizQuestion?.active || state.singSession?.status === 'active'
      || state.contestMode === mode) return state;
    return { ...state, contestMode: mode, ...(mode === 'quiz' ? { singRequests: {} } : {}) };
  }

  if (payload.type === 'radioSingRequest') {
    const addr = String(payload._from || '');
    if (!addr || state.contestMode !== 'sing' || !state.onAir
      || state.singSession?.status === 'active') return state;
    const requests = state.singRequests || {};
    if (payload.active === true) {
      const name = String(payload.name || 'Jugador').trim().slice(0, 40) || 'Jugador';
      if (requests[addr]?.name === name) return state;
      return { ...state, singRequests: { ...requests, [addr]: { addr, name, at: Number(payload._ts) || 0 } } };
    }
    if (!requests[addr]) return state;
    const { [addr]: _removed, ...remaining } = requests;
    return { ...state, singRequests: remaining };
  }

  if (payload.type === 'radioSingStart') {
    const actor = String(payload._from || '');
    const singerAddr = String(payload.singerAddr || '');
    const sessionId = String(payload.sessionId || '').slice(0, 120);
    const startedAt = Number(payload._ts) || 0;
    if (!isRadioHost(state, actor) || !state.onAir || state.contestMode !== 'sing'
      || state.quizQuestion?.active || state.singSession?.status === 'active'
      || !singerAddr || !sessionId || !startedAt) return state;
    const singerName = String(payload.singerName || state.singRequests?.[singerAddr]?.name || 'Jugador').trim().slice(0, 40) || 'Jugador';
    const singRequests = { ...(state.singRequests || {}) };
    delete singRequests[singerAddr];
    const priorVoiceGrant = state.voiceGrants?.[singerAddr] || null;
    return {
      ...state,
      singRequests,
      singSession: {
        id: sessionId, status: 'active', singerAddr, singerName,
        startedBy: actor, startedAt, deadline: startedAt + 15_000, priorVoiceGrant,
      },
      voiceGrants: {
        ...(state.voiceGrants || {}),
        [singerAddr]: { addr: singerAddr, name: singerName, grantedBy: actor, at: startedAt, singSessionId: sessionId },
      },
    };
  }

  if (payload.type === 'radioSingFinish') {
    const current = state.singSession;
    const finishedAt = Number(payload._ts) || 0;
    if (!current || current.status !== 'active' || payload.sessionId !== current.id
      || finishedAt < Number(current.deadline || 0)) return state;
    const voiceGrants = { ...(state.voiceGrants || {}) };
    if (voiceGrants[current.singerAddr]?.singSessionId === current.id) {
      if (current.priorVoiceGrant) voiceGrants[current.singerAddr] = current.priorVoiceGrant;
      else delete voiceGrants[current.singerAddr];
    }
    return {
      ...state,
      singSession: { ...current, status: 'finished', finishedAt },
      voiceGrants,
    };
  }

  if (payload.type === 'radioQuestionStart') {
    if (!isRadioHost(state, payload._from) || state.contestMode !== 'quiz'
      || state.quizQuestion?.active || state.singSession?.status === 'active') return state;
    const text = String(payload.text || '').trim().slice(0, 240);
    const answers = (Array.isArray(payload.answers) ? payload.answers : String(payload.answer || '').split('|'))
      .map((answer) => String(answer || '').trim().slice(0, 120))
      .filter((answer) => normalizeRadioAnswer(answer));
    const prizeType = payload.prizeType === 'item' ? 'item' : 'points';
    const prizeItem = prizeType === 'item' ? SHOP_ITEMS.find((item) => item.id === String(payload.prizeItemId || '')
      && item.category === 'sticker' && !item.hiddenFromShop && !item.adminOnly && !item.djOnly && !isRestrictedEffect(item)) : null;
    const points = Math.floor(Number(payload.points));
    const durationSeconds = Math.floor(payload.durationSeconds == null ? 30 : Number(payload.durationSeconds));
    if (!text || !answers.length || (prizeType === 'points' && (!Number.isInteger(points) || points < 1 || points > 5000))
      || (prizeType === 'item' && (!prizeItem || !isAppAdmin(payload._from, state.sharedAdmins)))
      || !Number.isInteger(durationSeconds) || durationSeconds < 5 || durationSeconds > 300) return state;
    return {
      ...state,
      quizQuestion: {
        id: String(payload.id || `${payload._from}:${payload._ts}`),
        text,
        answers,
        prizeType,
        prizeItemId: prizeItem?.id || '',
        prizeItemName: prizeItem?.name || '',
        prizeItemEmoji: prizeItem?.emoji || '🎁',
        prizeItemDescription: String(prizeItem?.description || '').slice(0, 180),
        points: prizeType === 'points' ? points : 0,
        durationSeconds,
        deadline: (Number(payload._ts) || 0) + durationSeconds * 1000,
        active: true,
        attempts: [],
        winner: null,
      },
    };
  }

  if (payload.type === 'radioQuestionClose') {
    const question = state.quizQuestion;
    if (!question?.active || !isRadioHost(state, payload._from) || payload.questionId !== question.id) return state;
    return { ...state, quizQuestion: null };
  }

  if (payload.type === 'radioQuestionClear') {
    const question = state.quizQuestion;
    if (!question || question.active || !isRadioHost(state, payload._from)
      || payload.questionId !== question.id) return state;
    return { ...state, quizQuestion: null };
  }

  if (payload.type === 'radioQuestionTimeout') {
    const question = state.quizQuestion;
    if (!question?.active || payload.questionId !== question.id
      || !Number.isFinite(Number(question.deadline)) || Number(payload._ts) < Number(question.deadline)) return state;
    return { ...state, quizQuestion: null };
  }

  if (payload.type === 'radioQuizAnswer') {
    const question = state.quizQuestion;
    const addr = String(payload._from || '');
    const answer = String(payload.answer || '').trim().slice(0, 120);
    const previewHostAsUser = payload.previewAsUser === true && isRadioHost(state, addr);
    if (!question?.active || !addr || payload.questionId !== question.id || !answer
      || (isRadioHost(state, addr) && !previewHostAsUser)
      || (question.deadline && Number(payload._ts) >= Number(question.deadline))) return state;
    const attempts = question.attempts || [];
    const attemptId = String(payload.attemptId || `${addr}:${payload._ts}:${attempts.length}`);
    if (attempts.some((attempt) => attempt.id === attemptId)) return state;
    const correct = question.answers.some((accepted) => normalizeRadioAnswer(accepted) === normalizeRadioAnswer(answer));
    const name = String(payload.name || 'Jugador').trim().slice(0, 40) || 'Jugador';
    const nextAttempts = [...attempts, { id: attemptId, addr, name, answer, correct }].slice(-80);
    if (!correct) {
      return { ...state, quizQuestion: { ...question, attempts: nextAttempts } };
    }

    const itemPrize = question.prizeType === 'item';
    const points = itemPrize ? 0 : Number(question.points) || 0;
    const previous = state.quizScores?.[addr] || { name, points: 0, wins: 0 };
    const nextState = {
      ...state,
      quizQuestion: {
        ...question,
        active: false,
        attempts: nextAttempts,
        winner: { addr, name, answer, points, questionId: question.id, at: Number(payload._ts) || 0 },
      },
      quizScores: itemPrize ? (state.quizScores || {}) : {
        ...(state.quizScores || {}),
        [addr]: {
          name,
          points: (Number(previous.points) || 0) + points,
          wins: (Number(previous.wins) || 0) + 1,
        },
      },
    };
    if (!itemPrize) return nextState;
    const prize = SHOP_ITEMS.find((item) => item.id === question.prizeItemId);
    if (!prize) return nextState;
    const raffleId = `quiz:${question.id}:${addr}`;
    return {
      ...nextState,
      itemRaffle: {
        raffleId, status: 'drawn', itemId: prize.id, itemName: prize.name,
        itemEmoji: prize.emoji || '🎁', itemArt: prize.art || '',
        itemDescription: String(prize.description || '').slice(0, 180),
        winnerAddr: addr, winnerName: name, by: question.startedBy || '',
        at: Number(payload._ts) || 0, source: 'quiz', questionId: question.id,
      },
    };
  }

  if (payload.type === 'radioQuizAward') {
    const question = state.quizQuestion;
    const addr = String(payload.playerAddr || '');
    if (!question?.active || !isRadioHost(state, payload._from) || payload.questionId !== question.id || !addr) return state;
    const attempt = [...(question.attempts || [])].reverse().find((entry) => entry.addr === addr && entry.correct);
    if (!attempt) return state;
    const previous = state.quizScores?.[addr] || { name: attempt.name, points: 0, wins: 0 };
    return {
      ...state,
      quizQuestion: {
        ...question,
        active: false,
        winner: { addr, name: attempt.name, answer: attempt.answer, points: question.points, questionId: question.id, at: Number(payload._ts) || 0 },
      },
      quizScores: {
        ...(state.quizScores || {}),
        [addr]: {
          name: attempt.name,
          points: (Number(previous.points) || 0) + question.points,
          wins: (Number(previous.wins) || 0) + 1,
        },
      },
    };
  }

  if (payload.type === 'radioSongRequest') {
    const addr = String(payload._from || '');
    const title = String(payload.title || '').trim().slice(0, 100);
    const artist = String(payload.artist || '').trim().slice(0, 80);
    const songs = Array.isArray(state.songs) ? state.songs : [];
    if (!addr || !title || !artist || songs.length >= 10) return state;
    const normalizedTitle = normalizeRadioAnswer(title);
    const normalizedArtist = normalizeRadioAnswer(artist);
    if (songs.some((song) => normalizeRadioAnswer(song.title) === normalizedTitle
      && normalizeRadioAnswer(song.artist) === normalizedArtist)) return state;
    const id = `${addr}:${Number(payload._ts) || 0}`;
    if (songs.some((song) => song.id === id)) return state;
    const song = {
      id,
      addr,
      name: String(payload.name || 'Jugador').trim().slice(0, 40) || 'Jugador',
      title,
      artist,
      at: Number(payload._ts) || 0,
    };
    return { ...state, songs: [...songs, song] };
  }

  if (payload.type === 'radioSongStart') {
    const queue = Array.isArray(state.songs) ? state.songs : [];
    const songIndex = queue.findIndex((entry) => entry.id === String(payload.songId || ''));
    const song = songIndex >= 0 ? queue[songIndex] : null;
    const autoDjStart = payload.autoDj === true && !!payload._from;
    if ((!isRadioHost(state, payload._from) && !autoDjStart) || state.currentSong || !song) return state;
    return {
      ...state,
      songs: songIndex === 0 ? state.songs : [song, ...queue.filter((_, index) => index !== songIndex)],
      currentSong: {
        ...song,
        requestedBy: song.name,
        selectedBy: autoDjStart ? 'Auto DJ' : String(payload.name || state.djs?.[payload._from]?.name || state.adminName || 'DJ').slice(0, 40),
        startedBy: String(payload._from || ''),
        autoDj: autoDjStart,
        roomId: RADIO_ROOM_ID,
        startedAt: Number(payload._ts) || 0,
        endsAt: 0,
      },
    };
  }

  if (payload.type === 'radioSongPosition') {
    const current = state.currentSong;
    const actor = String(payload._from || '');
    const songId = String(payload.songId || '');
    const positionAt = Number(payload._ts) || 0;
    const previousPositionAt = Number(current?.positionAt) || Number(current?.startedAt) || 0;
    const durationMs = Math.max(0, Number(current?.durationMs) || 0);
    const requestedPosition = Math.floor(Number(payload.positionMs));
    if (!current || current.id !== songId || current.startedBy !== actor || !isRadioHost(state, actor)
      || !Number.isFinite(requestedPosition) || requestedPosition < 0 || !positionAt || positionAt < previousPositionAt) return state;
    const positionMs = Math.min(requestedPosition, durationMs || 6 * 60 * 60 * 1000);
    const positionPaused = payload.paused === true;
    if (Number(current.positionMs) === positionMs && current.positionPaused === positionPaused
      && Number(current.positionAt) === positionAt) return state;
    return { ...state, currentSong: { ...current, positionMs, positionAt, positionPaused } };
  }

  if (payload.type === 'radioSongDuration') {
    const current = state.currentSong;
    const actor = String(payload._from || '');
    const songId = String(payload.songId || '');
    const durationMs = Math.floor(Number(payload.durationMs));
    if (!current || current.id !== songId || current.startedBy !== actor || !isRadioHost(state, actor)
      || !Number.isSafeInteger(durationMs) || durationMs < 1000 || durationMs > 6 * 60 * 60 * 1000
      || Number(current.durationMs) === durationMs) return state;
    return { ...state, currentSong: { ...current, durationMs } };
  }

  if (payload.type === 'radioPlaylistStart') {
    const addr = String(payload._from || '');
    const id = String(payload.songId || '');
    const title = String(payload.title || '').trim().slice(0, 100);
    const artist = String(payload.artist || '').trim().slice(0, 80);
    if (!isRadioHost(state, addr) || state.currentSong
      || !id || !title) return state;
    return {
      ...state,
      currentSong: {
        id, addr, name: String(payload.name || 'DJ').trim().slice(0, 40) || 'DJ',
        title, artist, requestedBy: 'Playlist privada', selectedBy: 'Auto DJ',
        startedBy: addr, autoDj: true, privatePlaylist: true,
        roomId: RADIO_ROOM_ID, startedAt: Number(payload._ts) || 0, endsAt: 0,
      },
    };
  }

  if (payload.type === 'radioSongRemove') {
    const songId = String(payload.songId || '');
    const song = (Array.isArray(state.songs) ? state.songs : []).find((entry) => entry.id === songId);
    if (!song || state.currentSong?.id === songId
      || (payload._from !== song.addr && !isRadioHost(state, payload._from))) return state;
    return { ...state, songs: state.songs.filter((entry) => entry.id !== songId) };
  }

  if (payload.type === 'radioQueueClear') {
    if (!isRadioHost(state, payload._from)) return state;
    const songs = Array.isArray(state.songs) ? state.songs : [];
    const stopQueuedSong = !!state.currentSong && !state.currentSong.privatePlaylist;
    if (!songs.length && !stopQueuedSong) return state;
    return {
      ...state,
      songs: [],
      ...(stopQueuedSong ? { currentSong: null } : {}),
    };
  }

  if (payload.type === 'radioSongCancelCurrent') {
    const current = state.currentSong;
    if (!isRadioHost(state, payload._from) || !current || current.id !== String(payload.songId || '')) return state;
    return {
      ...state,
      songs: (Array.isArray(state.songs) ? state.songs : []).filter((song) => song.id !== current.id),
      currentSong: null,
    };
  }

  if (payload.type === 'radioSongComplete') {
    const current = state.currentSong;
    const autoDjOwner = !!current?.autoDj && current.startedBy === payload._from;
    if (!current || current.id !== String(payload.songId || '')
      || (!isRadioHost(state, payload._from) && !autoDjOwner)) return state;
    return {
      ...state,
      songs: (Array.isArray(state.songs) ? state.songs : []).filter((song) => song.id !== current.id),
      currentSong: null,
      lastSongComplete: {
        id: current.id,
        privatePlaylist: !!current.privatePlaylist,
        completedAt: Number(payload._ts) || 0,
      },
    };
  }

  if (payload.type === 'radioSongSelect') {
    // Compatibility for queued select events from earlier versions: the DJ
    // may start only the head of the queue, preserving FIFO order.
    if (!isRadioHost(state, payload._from) || state.currentSong) return state;
    const songs = Array.isArray(state.songs) ? state.songs : [];
    const song = songs[0];
    if (!song || song.id !== String(payload.songId || '')) return state;
    const startedAt = Number(payload._ts) || 0;
    return {
      ...state,
      currentSong: {
        ...song,
        requestedBy: song.name,
        selectedBy: String(payload.name || state.djs?.[payload._from]?.name || state.adminName || 'DJ').slice(0, 40),
        startedBy: String(payload._from || ''),
        roomId: RADIO_ROOM_ID,
        startedAt,
        endsAt: 0,
      },
    };
  }

  if (payload.type === 'radioChatSessionStart' || payload.type === 'radioChatJoin') {
    const addr = String(payload._from || '');
    if (!addr) return state;
    const chatJoinSequences = state.chatJoinSequences || {};
    const sequence = Number(state.chatSequence) || 0;
    const hasBaseline = Object.prototype.hasOwnProperty.call(chatJoinSequences, addr);
    // Session start establishes the visibility boundary; entering Radio again
    // must not move it forward and hide messages the user has already seen.
    if (payload.type === 'radioChatJoin' && hasBaseline) return state;
    if (hasBaseline && Number(chatJoinSequences[addr]) === sequence) return state;
    return { ...state, chatJoinSequences: { ...chatJoinSequences, [addr]: sequence } };
  }

  if (payload.type === 'radioChat' || payload.type === 'radioStickerSend') {
    const addr = String(payload._from || '');
    const text = String(payload.text || '').trim().slice(0, 280);
    const stickerId = payload.type === 'radioStickerSend' ? String(payload.stickerId || '') : '';
    if (!addr || (!text && (!stickerId || !SHOP_ITEMS.some((item) => item.id === stickerId && item.category === 'sticker')))) return state;
    const id = `${addr}:${Number(payload._ts) || 0}`;
    if (state.messages.some((message) => message.id === id)) return state;
    const requestedSound = SHOP_ITEMS.find((item) => item.id === String(payload.soundId || '') && item.category === 'sound');
    const soundId = requestedSound && (!requestedSound.djOnly || isRadioHost(state, addr)) ? requestedSound.id : '';
    const sequence = (Number(state.chatSequence) || 0) + 1;
    return {
      ...state,
      chatSequence: sequence,
      messages: [...state.messages, {
        id, seq: sequence, addr,
        name: String(payload.name || 'Jugador').trim().slice(0, 40) || 'Jugador',
        text, stickerId, soundId,
        at: Number(payload._ts) || 0,
      }].slice(-150),
    };
  }

  if (payload.type === 'radioOnAir') {
    const actor = String(payload._from || '');
    if (!isRadioHost(state, actor)) return state;
    if (payload.active === true) {
      const currentAddr = String(state.onAir?.addr || '');
      const assignedDjTakingOverAdmin = !!currentAddr
        && isAppAdmin(currentAddr, state.sharedAdmins)
        && !!state.djs?.[actor];
      if (currentAddr && currentAddr !== actor && !assignedDjTakingOverAdmin) return state;
      return {
        ...state,
        onAir: {
          addr: actor,
          name: String(payload.name || state.djs?.[actor]?.name || state.adminName || 'DJ').trim().slice(0, 40),
        },
      };
    }
    const adminStoppingAssignedDj = isAppAdmin(actor, state.sharedAdmins) && !!state.djs?.[state.onAir?.addr];
    if (state.onAir?.addr !== actor && !adminStoppingAssignedDj) return state;
    const singSession = state.singSession;
    return {
      ...state,
      onAir: null,
      voiceRequests: {},
      voiceGrants: {},
      songs: [],
      currentSong: null,
      messages: [],
      ...(singSession?.status === 'active' ? {
        singSession: { ...singSession, status: 'finished', finishedAt: Number(payload._ts) || 0, cancelled: true },
        singRequests: {},
      } : {}),
    };
  }

  if (payload.type === 'radioMicGrant') {
    if (!isRadioHost(state, payload._from)) return state;
    const target = String(payload.target || '');
    const request = state.voiceRequests?.[target];
    if (!target || !request) return state;
    const voiceGrants = { ...(state.voiceGrants || {}) };
    const voiceRequests = { ...(state.voiceRequests || {}) };
    if (payload.active === true) {
      voiceGrants[target] = {
        addr: target,
        name: request.name,
        grantedBy: payload._from,
        at: Number(payload._ts) || 0,
      };
    } else {
      delete voiceGrants[target];
      delete voiceRequests[target];
    }
    return { ...state, voiceGrants, voiceRequests };
  }

  if (payload.type === 'radioVoiceRequest') {
    const addr = String(payload._from || '');
    if (!addr || (payload.active === true && !state.onAir)) return state;
    const voiceRequests = { ...(state.voiceRequests || {}) };
    const voiceGrants = { ...(state.voiceGrants || {}) };
    if (payload.active === true) {
      voiceRequests[addr] = {
        addr,
        name: String(payload.name || 'Jugador').trim().slice(0, 40) || 'Jugador',
        at: Number(payload._ts) || 0,
      };
      delete voiceGrants[addr];
    } else {
      if (!(addr in voiceRequests) && !(addr in voiceGrants)) return state;
      delete voiceRequests[addr];
      delete voiceGrants[addr];
    }
    return { ...state, voiceRequests, voiceGrants };
  }

  return state;
}

function parseSongRequest(value) {
  const raw = String(value || '').trim();
  const match = raw.match(/^pido\s+(.+?)\s+de\s+(.+)$/i)
    || raw.match(/^pido\s*,\s*(.+?)\s*,\s*(.+)$/i)
    || raw.match(/^pido\s+(.+?)\s+-\s+(.+)$/i);
  if (!match) return null;
  const title = match[1].trim();
  const artist = match[2].trim();
  if (!title || !artist) return null;
  return { title: title.slice(0, 100), artist: artist.slice(0, 80) };
}

function timeLabel(timestamp) {
  if (!timestamp) return '';
  try {
    return new Date(timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  } catch { return ''; }
}

function radioCountdown(milliseconds) {
  const seconds = Math.max(0, Math.ceil((Number(milliseconds) || 0) / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

function cleanRadioTrackLabel(value) {
  return String(value || '')
    .replace(/\s*(?:\(\s*|\[\s*)\d{2,4}\s*kbps\s*(?:\)|\])?/gi, '')
    .replace(/\.(?:mp3|wav|ogg|oga|m4a|aac|flac|opus|weba|webm)\s*$/i, '')
    .replace(/\s*(?:[-–—|]\s*)?(?:official\s+)?(?:audio|video|lyrics?|lyric\s+video|visualizer)\s*$/i, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function cleanRadioNowPlayingTitle(value) {
  return cleanRadioTrackLabel(value)
    .replace(/\s*(?:[-–—_]\s*)?(?:official\s*)?(?:extended\s+)?(?:remix|mix)\s*(?:20\d{2}|\d{2,4})?\s*$/i, '')
    .trim();
}

function parseLocalTrackName(value) {
  const filename = cleanRadioTrackLabel(String(value || '').replace(/\\/g, '/').split('/').pop() || '');
  // Library exports commonly use either "Artist - Title" or "Title _ Artist".
  // Keep the separator convention so the filename never leaks into the UI.
  const titleArtist = filename.match(/^(.+?)\s*_\s*(.+)$/);
  const artistTitle = filename.match(/^(.+?)\s*[-–—]\s*(.+)$/);
  const titleSource = titleArtist ? titleArtist[1] : artistTitle ? artistTitle[2] : filename;
  const artistSource = titleArtist ? titleArtist[2] : artistTitle ? artistTitle[1] : '';
  const title = cleanRadioNowPlayingTitle(titleSource)
    .replace(/\s*\([^)]*(?:official\s+audio|official\s+video|lyrics?)[^)]*\)\s*$/i, '')
    .trim();
  const artist = cleanRadioTrackLabel(artistSource)
    .replace(/\s*\([^)]*(?:official\s+audio|official\s+video|lyrics?)[^)]*\)\s*$/i, '')
    .trim();
  return {
    title: (title || cleanRadioNowPlayingTitle(filename) || 'Canción').slice(0, 100),
    artist: artist.slice(0, 80),
  };
}

function containsRadioMention(text, name) {
  const source = ` ${String(text || '').toLocaleLowerCase('es')} `;
  const token = `@${String(name || '').trim().toLocaleLowerCase('es')}`;
  if (token === '@') return false;
  let index = source.indexOf(token);
  while (index >= 0) {
    const before = source[index - 1] || ' ';
    const after = source[index + token.length] || ' ';
    if (/\s/u.test(before) && (/\s/u.test(after) || /[.,!?;:]/u.test(after))) return true;
    index = source.indexOf(token, index + 1);
  }
  return false;
}

function radioChatParts(message, nameStyleFor, people = []) {
  const text = String(message?.text || '');
  const lower = text.toLocaleLowerCase('es');
  const savedMentions = Array.isArray(message?.mentionNames) ? message.mentionNames : [];
  const mentions = (savedMentions.length ? savedMentions : (Array.isArray(people) ? people : [])
    .filter((person) => containsRadioMention(text, person?.name)))
    .filter((entry) => entry?.addr && String(entry.name || '').trim())
    .sort((a, b) => String(b.name).length - String(a.name).length);
  const parts = [];
  let cursor = 0;
  while (cursor < text.length) {
    if (text[cursor] !== '@') { cursor++; continue; }
    const match = mentions.find((entry) => {
      const token = `@${String(entry.name).trim()}`;
      const tokenEnd = cursor + token.length;
      const after = text[tokenEnd] || '';
      return lower.startsWith(token.toLocaleLowerCase('es'), cursor)
        && (!after || /\s|[.,!?;:]/u.test(after));
    });
    if (!match) { cursor++; continue; }
    const token = `@${String(match.name).trim()}`;
    const end = cursor + token.length;
    if (cursor > 0) parts.push(text.slice(parts._lastEnd || 0, cursor));
    else if (!parts.length) parts._lastEnd = 0;
    parts.push(html`<span class="radio-chat-mention" style=${nameStyleFor(match.addr)} key=${`mention-${cursor}-${match.addr}`}>${text.slice(cursor, end)}</span>`);
    parts._lastEnd = end;
    cursor = end;
  }
  const lastEnd = Number(parts._lastEnd) || 0;
  if (lastEnd < text.length) parts.push(text.slice(lastEnd));
  delete parts._lastEnd;
  return parts.length ? parts : [text];
}

export function RadioRoom({ state = RADIO_INITIAL_STATE, addr, colorKey = '', name, profileColors = {}, nameStyleFor = () => ({}), onOpenProfile = () => {}, realtime, onAction, adminPreview = false, presenceEnabled = true, viewActive = false, roomPlayers = [], listenEnabled, onListenEnabledChange, stickers = {}, radioStickerUses = {}, equippedSound = '', shopRestrictions = [], donationPrizeCatalog = [] }) {
  const itemRaffle = state.itemRaffle || null;
  const [songDraft, setSongDraft] = useState('');
  const [djTracks, setDjTracks] = useState(() => RADIO_LOCAL_STATE.get(String(addr || ''))?.djTracks || []);
  const [autoDjPlaylist, setAutoDjPlaylist] = useState(() => (RADIO_LOCAL_STATE.get(String(addr || ''))?.autoDjPlaylist || []).slice(0, RADIO_MAX_LOCAL_TRACKS));
  const [autoDjBacklog, setAutoDjBacklog] = useState(() => RADIO_LOCAL_STATE.get(String(addr || ''))?.autoDjBacklog || []);
  const [autoDjEnabled, setAutoDjEnabled] = useState(() => !!RADIO_LOCAL_STATE.get(String(addr || ''))?.autoDjEnabled);
  const [pendingFileRequestId, setPendingFileRequestId] = useState('');
  const [localPlaybackId, setLocalPlaybackId] = useState(() => RADIO_LOCAL_STATE.get(String(addr || ''))?.localPlaybackId || '');
  const [announcementClip, setAnnouncementClip] = useState(() => RADIO_LOCAL_STATE.get(String(addr || ''))?.announcementClip || bundledAnnouncementClip());
  const [announcementFileDraft, setAnnouncementFileDraft] = useState(null);
  const [announcementNotice, setAnnouncementNotice] = useState('');
  const [announcementPlaying, setAnnouncementPlaying] = useState(false);
  const [incomingAnnouncementStream, setIncomingAnnouncementStream] = useState(null);
  const [djAudioPaused, setDjAudioPaused] = useState(false);
  const [autoAdvanceRequestId, setAutoAdvanceRequestId] = useState('');
  const [localRadioListening, setLocalRadioListening] = useState(false);
  const radioListening = typeof listenEnabled === 'boolean' ? listenEnabled : localRadioListening;
  const setRadioListening = (next) => {
    if (typeof onListenEnabledChange === 'function') onListenEnabledChange(next);
    else setLocalRadioListening(next);
  };
  const [radioListenNotice, setRadioListenNotice] = useState('');
  const [incomingRadioStream, setIncomingRadioStream] = useState(null);
  const [micBroadcasting, setMicBroadcasting] = useState(false);
  const [remoteVoiceStream, setRemoteVoiceStream] = useState(null);
  const [remoteVoiceStatus, setRemoteVoiceStatus] = useState(null);
  const [voiceNotice, setVoiceNotice] = useState('');
  const [userMicNotice, setUserMicNotice] = useState('');
  const audioFileInputRef = useRef(null);
  const autoDjFileInputRef = useRef(null);
  const autoDjSingleFileInputRef = useRef(null);
  const announcementFileInputRef = useRef(null);
  const announcementPickerInputRef = useRef(null);
  const announcementClickTimerRef = useRef(null);
  const announcementAudioRef = useRef(null);
  const announcementRelayRef = useRef(null);
  const announcementPlaybackActiveRef = useRef(false);
  const pendingAnnouncementTrackRef = useRef('');
  const pendingAnnouncementPlaylistTrackRef = useRef('');
  const resumeMusicAfterAnnouncementRef = useRef('');
  const djAudioRef = useRef(null);
  const autoDjPlaylistIndexRef = useRef(0);
  const listenerAudioRef = useRef(null);
  const listenerRadioReadyRef = useRef(false);
  const listenerMediaSourceRef = useRef(null);
  const listenerSourceBufferRef = useRef(null);
  const listenerAudioQueueRef = useRef([]);
  const listenerObjectUrlRef = useRef('');
  const voiceAudioRef = useRef(null);
  const voiceMediaSourceRef = useRef(null);
  const voiceSourceBufferRef = useRef(null);
  const voiceAudioQueueRef = useRef([]);
  const voiceObjectUrlRef = useRef('');
  const voiceReadyRef = useRef(false);
  const radioPcmContextRef = useRef(null);
  const radioPcmNextTimesRef = useRef({});
  const voiceRecorderRef = useRef(null);
  const voiceCaptureStreamRef = useRef(null);
  const voiceStartPendingRef = useRef(false);
  const outgoingVoiceRef = useRef(null);
  const outgoingVoiceSendChainRef = useRef(Promise.resolve());
  const outgoingRadioRef = useRef(null);
  const outgoingRadioSendChainRef = useRef(Promise.resolve());
  const startedLocalSongRef = useRef('');
  const musicPausedForMicRef = useRef(false);
  const [chatDraft, setChatDraft] = useState('');
  const [chatFontStep, setChatFontStep] = useState(() => {
    try {
      const saved = Number(window.localStorage.getItem('trivia-radio-chat-font-step-v1'));
      return Number.isInteger(saved) ? Math.max(0, Math.min(3, saved)) : 0;
    } catch { return 0; }
  });
  const [chatMentions, setChatMentions] = useState([]);
  const [notice, setNotice] = useState('');
  const [quizQuestionDraft, setQuizQuestionDraft] = useState('');
  const [quizAnswerDraft, setQuizAnswerDraft] = useState('');
  const [quizPointsDraft, setQuizPointsDraft] = useState('100');
  const [quizDurationDraft, setQuizDurationDraft] = useState('30');
  const [quizPrizeType, setQuizPrizeType] = useState('points');
  const [quizPrizeItemId, setQuizPrizeItemId] = useState('');
  const [singTargetAddr, setSingTargetAddr] = useState('');
  const [quizAnswerInput, setQuizAnswerInput] = useState('');
  const [quizNotice, setQuizNotice] = useState('');
  const [previewAsUserLocal, setPreviewAsUserLocal] = useState(false);
  const [winnerNotice, setWinnerNotice] = useState(null);
  const [now, setNow] = useState(Date.now());
  const seenWinnerRef = useRef('');
  const activeQuizRef = useRef(null);
  const seenStickerSoundsRef = useRef(new Set());
  const stickerSoundsInitializedRef = useRef(false);
  const [roomOpen, setRoomOpen] = useState(false);
  const [musicVolumeOpen, setMusicVolumeOpen] = useState(false);
  const [roomEffectsOpen, setRoomEffectsOpen] = useState(false);
  const [effectsVolumeOpen, setEffectsVolumeOpen] = useState(false);
  const [effectsVolume, setEffectsVolume] = useState(() => readRadioEffectsVolume(addr));
  const [djAssignOpen, setDjAssignOpen] = useState(false);
  const roomEffectVolumeTimerRef = useRef(null);
  const [voiceStarting, setVoiceStarting] = useState(false);
  const [musicVolume, setMusicVolume] = useState(() => {
    try {
      const saved = window.localStorage.getItem('radio-music-volume');
      if (saved == null) return 0.75;
      const value = Number(saved);
      return Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : 0.75;
    } catch { return 0.75; }
  });
  const [songsPanelOpen, setSongsPanelOpen] = useState(false);
  const [contestPanelOpen, setContestPanelOpen] = useState(true);
  const [queueClearConfirmOpen, setQueueClearConfirmOpen] = useState(false);
  const [chatPanelOpen, setChatPanelOpen] = useState(true);
  const [privatePlaylistOpen, setPrivatePlaylistOpen] = useState(false);
  const [roomColorOpen, setRoomColorOpen] = useState(false);
  const [micOpen, setMicOpen] = useState(false);
  const [registrationOpen, setRegistrationOpen] = useState(false);
  const [referralNickDraft, setReferralNickDraft] = useState('');
  const [registrationNotice, setRegistrationNotice] = useState('');
  const [roomColor, setRoomColor] = useState(() => readRadioRoomColor(colorKey || addr, addr));
  const [roomPeople, setRoomPeople] = useState({});
  const [raffleItemId, setRaffleItemId] = useState('');
  const [raffleWinnerNick, setRaffleWinnerNick] = useState('');
  const [raffleNotice, setRaffleNotice] = useState('');
  const [djAccessoryLabelDraft, setDjAccessoryLabelDraft] = useState('');
  const [djAccessorySymbolDraft, setDjAccessorySymbolDraft] = useState('');
  const [djAccessoryNotice, setDjAccessoryNotice] = useState('');
  const [raffleNow, setRaffleNow] = useState(Date.now());
  const [roomEffectPresentation, setRoomEffectPresentation] = useState(null);
  const seenRoomEffectRef = useRef('');
  const chatListRef = useRef(null);
  const radioViewActiveRef = useRef(false);
  const radioVoiceViewActiveRef = useRef(false);
  const chatJoinSentAddrRef = useRef('');
  const chatScrollReadyRef = useRef(false);
  const actionRef = useRef(onAction);
  const voiceWantedRef = useRef(false);
  const djTracksRef = useRef([]);
  const autoDjPlaylistRef = useRef([]);
  const autoDjBacklogRef = useRef([]);
  const autoDjFallbackTimerRef = useRef(null);
  const autoDjFallbackSourceRef = useRef('');
  const radioStateRef = useRef(state);
  const radioWasOnRef = useRef(!!state.onAir);
  const autoDjEnabledRef = useRef(autoDjEnabled);
  const lastCompletedSongSeenRef = useRef(state.lastSongComplete?.id || '');
  radioStateRef.current = state;
  autoDjEnabledRef.current = autoDjEnabled;
  actionRef.current = onAction;
  djTracksRef.current = djTracks;
  autoDjPlaylistRef.current = autoDjPlaylist;
  autoDjBacklogRef.current = autoDjBacklog;
  const selfAddr = String(addr || '');
  const mobilePicker = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent || '')
    || !!window.matchMedia?.('(pointer: coarse)').matches;
  const supportsDirectoryPicker = !!document?.createElement
    && 'webkitdirectory' in document.createElement('input');
  const resolvedColorKey = String(colorKey || selfAddr || '');
  const sharedRoomColor = state.roomColors?.[resolvedColorKey];
  const displayName = String(name || 'Jugador').trim().slice(0, 40) || 'Jugador';
  const previewAsUser = !!adminPreview || previewAsUserLocal;

  useEffect(() => {
    setRoomColor(sharedRoomColor || readRadioRoomColor(resolvedColorKey, selfAddr));
  }, [resolvedColorKey, sharedRoomColor]);

  useEffect(() => {
    const event = state.roomEffect;
    if (!event?.id || seenRoomEffectRef.current === event.id) return undefined;
    seenRoomEffectRef.current = event.id;
    const age = Date.now() - (Number(event.at) || 0);
    // Replayed log entries are old facts, not a reason to replay a sound.
    if (age < 0 || age > 8_000) return undefined;
    const effect = RADIO_ROOM_EFFECTS.find((item) => item.id === event.effectId);
    if (!effect) return undefined;
    if (effect.id === 'laugh') playRadioLaugh(effectsVolume);
    else if (effect.soundId) playCosmeticSound(effect.soundId, effectsVolume);
    setRoomEffectPresentation({ ...effect, sender: event.name || 'DJ', id: event.id });
    const timer = window.setTimeout(() => {
      setRoomEffectPresentation((current) => current?.id === event.id ? null : current);
    }, 3_600);
    return () => window.clearTimeout(timer);
  }, [state.roomEffect?.id, effectsVolume]);

  // Only the already-verified P@nd@S app account can initialize its Radio host label;
  // entering the room first never grants administrator or host privileges.
  useEffect(() => {
    if (!selfAddr) return;
    const id = radioUserId(selfAddr);
    if (state.identifiers?.[id] === selfAddr && state.identifierNames?.[selfAddr] === displayName) return;
    try { actionRef.current?.({ type: 'radioIdentify', roomId: RADIO_ROOM_ID, name: displayName }); }
    catch { /* A later room entry can publish this ID if sending is unavailable. */ }
  }, [selfAddr, displayName, state.identifiers, state.identifierNames]);

  useEffect(() => {
    const isSharedAdmin = Array.isArray(state.sharedAdmins) && state.sharedAdmins.includes(selfAddr);
    if (!selfAddr || !isSharedAdmin || state.adminAddr === selfAddr) return;
    try { actionRef.current?.({ type: 'radioAdminClaim', roomId: RADIO_ROOM_ID, name: displayName }); }
    catch { /* A later room entry can initialize the role if sending is unavailable. */ }
  }, [selfAddr, state.adminAddr, state.sharedAdmins, displayName]);

  useEffect(() => {
    if (!presenceEnabled || !viewActive || !realtime || !selfAddr) {
      setRoomPeople({});
      return undefined;
    }
    const presenceId = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    let joined = true;
    const announce = (type = 'radioPresence') => {
      try {
        realtime.send({
          type, roomId: RADIO_ROOM_ID, name: displayName, presenceId,
          autoDjTracks: djTracksRef.current.map((track) => track.id),
          autoDjPlaylistTracks: autoDjPlaylistRef.current.map((track) => track.id),
        });
      } catch { /* Durable room data remains available without realtime presence. */ }
    };
    const recordSelf = () => setRoomPeople((current) => ({
      ...current,
      [selfAddr]: {
        addr: selfAddr, name: displayName, presenceId, seenAt: Date.now(),
        autoDjTracks: djTracksRef.current.map((track) => track.id),
        autoDjPlaylistTracks: autoDjPlaylistRef.current.map((track) => track.id),
      },
    }));
    const unsubscribe = realtime.onMessage((message) => {
      // Older app copies may omit roomId. Radio has one shared room, so keep
      // those peers visible while still rejecting explicit messages for elsewhere.
      if (!message || (message.roomId && message.roomId !== RADIO_ROOM_ID)) return;
      const peer = String(message._from || '');
      if (!peer || peer === selfAddr) return;
      if (message.type === 'radioPresenceLeave') {
        setRoomPeople((current) => {
          const existing = current[peer];
          if (!existing || (message.presenceId && existing.presenceId !== message.presenceId)) return current;
          const next = { ...current };
          delete next[peer];
          return next;
        });
        return;
      }
      if (message.type !== 'radioPresence' && message.type !== 'radioPresenceRequest') return;
      const seenAt = Date.now();
      setRoomPeople((current) => ({
        ...current,
        [peer]: {
          addr: peer,
          name: String(message.name || 'Jugador').trim().slice(0, 40) || 'Jugador',
          presenceId: String(message.presenceId || peer),
          seenAt,
          autoDjTracks: Array.isArray(message.autoDjTracks)
            ? message.autoDjTracks.map((id) => String(id || '')).filter(Boolean)
            : [],
          autoDjPlaylistTracks: Array.isArray(message.autoDjPlaylistTracks)
            ? message.autoDjPlaylistTracks.map((id) => String(id || '')).filter(Boolean)
            : [],
        },
      }));
      if (message.type === 'radioPresenceRequest') announce();
    });

    recordSelf();
    const requestPresence = () => announce('radioPresenceRequest');
    requestPresence();
    announce();
    // Re-sync the current-room roster if a peer missed the initial handshake.
    const presenceRequestTimer = window.setInterval(requestPresence, 2_000);
    window.addEventListener('pagehide', leaveRoom);
    window.addEventListener('pageshow', returnToRoom);
    function leaveRoom() {
      if (!joined) return;
      joined = false;
      try { realtime.send({ type: 'radioPresenceLeave', roomId: RADIO_ROOM_ID, presenceId }); }
      catch { /* The regular room-presence timeout is the fallback. */ }
    }
    function returnToRoom() {
      if (joined || !viewActive) return;
      joined = true;
      recordSelf();
      announce();
    }
    const heartbeat = window.setInterval(() => {
      if (!joined) return;
      recordSelf();
      announce();
    }, 2500);
    const sweep = window.setInterval(() => {
      const cutoff = Date.now() - 8000;
      setRoomPeople((current) => {
        const next = {};
        Object.entries(current).forEach(([key, person]) => {
          if (key === selfAddr || person.seenAt >= cutoff) next[key] = person;
        });
        return Object.keys(next).length === Object.keys(current).length ? current : next;
      });
    }, 2500);

    return () => {
      leaveRoom();
      window.removeEventListener('pagehide', leaveRoom);
      window.removeEventListener('pageshow', returnToRoom);
      window.clearInterval(heartbeat);
      window.clearInterval(sweep);
      window.clearInterval(presenceRequestTimer);
      unsubscribe();
    };
  }, [presenceEnabled, viewActive, realtime, selfAddr, displayName]);

  // Advertise local playlist availability immediately; audio files themselves
  // stay on-device and are streamed only over the ephemeral realtime channel.
  useEffect(() => {
    if (!presenceEnabled || !realtime || !selfAddr) return;
    const autoDjTracks = djTracks.map((track) => track.id);
    const autoDjPlaylistTracks = autoDjPlaylist.map((track) => track.id);
    setRoomPeople((current) => ({
      ...current,
      [selfAddr]: { ...(current[selfAddr] || {}), addr: selfAddr, name: displayName,
        autoDjTracks, autoDjPlaylistTracks, seenAt: Date.now() },
    }));
    try { realtime.send({ type: 'radioPresence', roomId: RADIO_ROOM_ID, name: displayName, autoDjTracks, autoDjPlaylistTracks }); }
    catch { /* The heartbeat advertises the playlist again. */ }
  }, [presenceEnabled, djTracks, autoDjPlaylist, realtime, selfAddr, displayName]);

  useEffect(() => {
    const raffle = state.itemRaffle;
    if (!raffle?.raffleId) return undefined;
    if (raffle.status === 'drawn') {
      setRaffleWinnerNick(raffle.winnerName || '');
      setRaffleNotice(`Ganador: ${raffle.winnerName || 'usuario'} · «${raffle.itemName || 'el artículo'}» está listo para entregar.`);
    } else if (raffle.status === 'delivered') {
      setRaffleWinnerNick(raffle.winnerName || '');
      setRaffleNotice(`«${raffle.itemName || 'El artículo'}» fue entregado a ${raffle.winnerName || 'la persona ganadora'}.`);
    }
    setRaffleNow(Date.now());
    const remaining = Math.max(0, 2200 - (Date.now() - (Number(raffle.at) || 0)));
    const timer = window.setTimeout(() => setRaffleNow(Date.now()), remaining + 20);
    return () => window.clearTimeout(timer);
  }, [state.itemRaffle?.raffleId, state.itemRaffle?.status]);

  useEffect(() => {
    if (!viewActive) {
      radioViewActiveRef.current = false;
      chatJoinSentAddrRef.current = '';
      chatScrollReadyRef.current = false;
      return;
    }
    if (!radioViewActiveRef.current) {
      radioViewActiveRef.current = true;
      chatScrollReadyRef.current = false;
    }
    if (selfAddr && chatJoinSentAddrRef.current !== selfAddr) {
      chatJoinSentAddrRef.current = selfAddr;
      sendAction({ type: 'radioChatJoin' });
    }
  }, [viewActive, selfAddr]);

  const songs = Array.isArray(state.songs) ? state.songs : [];
  const messages = Array.isArray(state.messages) ? state.messages : [];
  const currentSongDurationMs = Math.max(0, Number(state.currentSong?.durationMs) || 0);
  const currentSongPositionMs = Math.max(0, Number(state.currentSong?.positionMs) || 0);
  const currentSongPositionAt = Number(state.currentSong?.positionAt) || Number(state.currentSong?.startedAt) || 0;
  const currentSongElapsedMs = currentSongPositionMs + (state.currentSong?.positionPaused === true
    ? 0 : Math.max(0, now - currentSongPositionAt));
  const currentSongRemainingLabel = currentSongDurationMs
    ? radioCountdown(Math.max(0, currentSongDurationMs - currentSongElapsedMs)) : '--:--';
  const currentSongDisplay = (() => {
    if (!state.currentSong) return { title: '', artist: '' };
    const storedTitle = String(state.currentSong.title || '');
    const storedArtist = cleanRadioTrackLabel(state.currentSong.artist || '');
    if (storedArtist && storedArtist.toLocaleLowerCase('es') !== 'playlist privada') {
      return { title: cleanRadioNowPlayingTitle(storedTitle), artist: storedArtist };
    }
    const parsed = parseLocalTrackName(storedTitle);
    return {
      title: cleanRadioNowPlayingTitle(parsed.title || storedTitle),
      artist: parsed.artist || '',
    };
  })();
  const chatFontSize = [10, 12, 14, 16][chatFontStep] || 10;
  const chatJoinSequences = state.chatJoinSequences || {};
  const hasChatJoin = Object.prototype.hasOwnProperty.call(chatJoinSequences, selfAddr);
  const chatJoinSequence = Number(chatJoinSequences[selfAddr]) || 0;
  const visibleChatMessages = viewActive && radioViewActiveRef.current && hasChatJoin
    ? messages.filter((message) => (Number(message?.seq) || 0) > chatJoinSequence)
    : [];
  useEffect(() => {
    const list = chatListRef.current;
    if (!viewActive || !hasChatJoin || !list) return undefined;
    const frame = window.requestAnimationFrame(() => {
      list.scrollTo({
        top: list.scrollHeight,
        behavior: chatScrollReadyRef.current ? 'smooth' : 'auto',
      });
      chatScrollReadyRef.current = true;
    });
    return () => window.cancelAnimationFrame(frame);
  }, [viewActive, hasChatJoin, visibleChatMessages.length]);
  useEffect(() => {
    const seen = seenStickerSoundsRef.current;
    if (!stickerSoundsInitializedRef.current) {
      messages.forEach((message) => seen.add(message.id));
      stickerSoundsInitializedRef.current = true;
      return;
    }
    const nowAt = Date.now();
    messages.forEach((message) => {
      if (!message?.id || seen.has(message.id)) return;
      seen.add(message.id);
      const age = nowAt - (Number(message.at) || 0);
      if (!message.stickerId || message.addr === selfAddr || age < 0 || age > 8_000) return;
      playCosmeticSound(message.soundId || 'v2-sonido-beso');
    });
    if (seen.size > 300) {
      const recent = messages.slice(-150).map((message) => message.id);
      seen.clear();
      recent.forEach((id) => seen.add(id));
    }
  }, [messages, selfAddr]);
  const requests = Object.values(state.voiceRequests || {});
  const mine = requests.some((request) => request.addr === selfAddr);
  const myMicGranted = !!state.voiceGrants?.[selfAddr];
  voiceWantedRef.current = mine;
  const presenceCutoff = Date.now() - 8_000;
  const presenceByAddress = new Map();
  (Array.isArray(roomPlayers) ? roomPlayers : []).forEach((person) => {
    const personAddr = String(person?.addr || '');
    if (personAddr) presenceByAddress.set(personAddr, {
      addr: personAddr, name: String(person.name || 'Jugador'), seenAt: Date.now(),
      autoDjTracks: [], autoDjPlaylistTracks: [],
    });
  });
  Object.values(roomPeople).forEach((person) => {
    if (!person?.addr || (person.addr !== selfAddr && Number(person.seenAt) < presenceCutoff)) return;
    presenceByAddress.set(person.addr, { ...presenceByAddress.get(person.addr), ...person });
  });
  const presenceEntries = [...presenceByAddress.values()]
    .filter((person) => person.addr === selfAddr || Number(person.seenAt) >= presenceCutoff)
    .sort((a, b) => a.name.localeCompare(b.name) || a.addr.localeCompare(b.addr));
  const singerOptions = presenceEntries.map((person) => ({
    addr: person.addr,
    name: String(person.name || 'Jugador'),
    requested: !!state.singRequests?.[person.addr],
  }));
  const selectedSinger = singerOptions.find((person) => person.addr === singTargetAddr)
    || singerOptions.find((person) => person.requested)
    || singerOptions.find((person) => person.addr !== selfAddr)
    || singerOptions[0]
    || null;
  const singSession = state.singSession || null;
  const singSecondsLeft = singSession?.status === 'active'
    ? Math.max(0, Math.ceil((Number(singSession.deadline) - now) / 1000)) : 0;
  const mySingRequest = !!state.singRequests?.[selfAddr];
  const nameForSing = (singerAddr) => singerOptions.find((person) => person.addr === singerAddr)?.name || 'La persona elegida';
  const raffleItems = SHOP_ITEMS.filter((item) => item.category === 'sticker'
    && !item.hiddenFromShop && !item.adminOnly && !item.djOnly
    && !isRestrictedEffect(item) && !shopRestrictions.includes(item.id)
    && !donationPrizeCatalog.includes(item.id));
  const raffleResultItem = itemRaffle?.itemId
    ? SHOP_ITEMS.find((item) => item.id === itemRaffle.itemId) || {
      id: itemRaffle.itemId, name: itemRaffle.itemName, emoji: itemRaffle.itemEmoji,
      art: itemRaffle.itemArt, description: itemRaffle.itemDescription,
    }
    : null;
  const itemRaffleDrawing = !!itemRaffle && itemRaffle.status === 'drawn'
    && raffleNow - (Number(itemRaffle.at) || 0) < 2200;
  const mentionQueryMatch = String(chatDraft || '').match(/(?:^|\s)@([^\s@]*)$/);
  const mentionQuery = mentionQueryMatch ? mentionQueryMatch[1].toLocaleLowerCase('es') : '';
  const mentionSuggestions = mentionQueryMatch
    ? presenceEntries.filter((person) => person.addr !== selfAddr
      && String(person.name || '').toLocaleLowerCase('es').includes(mentionQuery)).slice(0, 8)
    : [];
  const adminAddr = String(state.adminAddr || '');
  // User preview should use the same role-based UI as an ordinary listener.
  const isAdmin = !adminPreview && isAppAdmin(selfAddr, state.sharedAdmins);
  const assignedDjs = state.djs || {};
  const djAccessories = Array.isArray(state.djAccessories) ? state.djAccessories : [];
  const equippedDjAccessory = djAccessories.find((item) => item.id === String(state.djEquipped?.[selfAddr] || '')) || null;
  const djAccessoryFor = (playerAddr) => {
    if (!isRadioHost(state, playerAddr)) return null;
    const equippedId = String(state.djEquipped?.[playerAddr] || '');
    return djAccessories.find((item) => item.id === equippedId) || null;
  };
  // DJ is a radio-only host role; it never grants administrator controls.
  const isDj = !adminPreview && !isAdmin && !!selfAddr && !!assignedDjs[selfAddr];
  // El rol de DJ solo concede controles de anfitrión dentro de esta sala.
  // Tanto la administradora como los DJs asignados pueden alternar la vista previa.
  // The user-preview toggle is an administrator-only tool. Assigned DJs keep
  // their radio-host controls, but cannot switch into the user-preview view.
  const canPreviewAsUser = isAdmin;
  const canHost = isAdmin || isDj;
  const hostControlsVisible = canHost && !previewAsUser;
  useEffect(() => { setSongsPanelOpen(!!hostControlsVisible); }, [hostControlsVisible]);
  const currentVoiceStatus = micBroadcasting
    ? { addr: selfAddr, name: displayName }
    : remoteVoiceStatus;
  const mayBroadcastVoice = hostControlsVisible
    ? !!state.onAir && (state.onAir.addr === selfAddr || isDj)
    : (!!state.onAir && myMicGranted);
  const authorizedVoiceSender = (sender) => !!sender && (
    state.onAir?.addr === sender
    || !!state.voiceGrants?.[sender]
    || (!!state.onAir && !!assignedDjs[sender])
  );

  // Leaving the Radio view releases a user's queued request/grant and stops
  // any live microphone stream so their voice cannot remain active in-room.
  useEffect(() => {
    if (viewActive) {
      radioVoiceViewActiveRef.current = true;
      return;
    }
    if (!radioVoiceViewActiveRef.current) return;
    radioVoiceViewActiveRef.current = false;
    if (mine || myMicGranted) {
      sendAction({ type: 'radioVoiceRequest', active: false, name: displayName });
    }
    if (micBroadcasting) {
      stopVoiceBroadcast();
      setVoiceNotice('Micrófono apagado al salir de Radio.');
    }
  }, [viewActive, mine, myMicGranted, micBroadcasting, selfAddr, displayName]);

  useEffect(() => {
    if (state.onAir || !radioListening) return;
    radioPcmNextTimesRef.current = {};
    const playbackContext = radioPcmContextRef.current;
    if (playbackContext?.state === 'running') playbackContext.suspend().catch(() => {});
    voiceReadyRef.current = false;
    voiceAudioQueueRef.current = [];
    setIncomingRadioStream(null);
    setIncomingAnnouncementStream(null);
    radioPcmNextTimesRef.current.announcement = 0;
    setRemoteVoiceStream(null);
    setRadioListening(false);
    setRadioListenNotice('La emisión terminó. Podrás volver a escuchar cuando el admin o un DJ active la radio.');
  }, [state.onAir?.addr, radioListening]);

  useEffect(() => {
    if (!realtime || !viewActive) return undefined;
    return realtime.onMessage((message) => {
      if (!message || message.type !== 'radioDjSound' || message.roomId !== RADIO_ROOM_ID) return;
      const sender = String(message._from || '');
      const accessoryId = String(message.accessoryId || '');
      const accessory = djAccessories.find((item) => item.id === accessoryId && item.kind === 'sound' && item.soundId);
      if (!sender || sender === selfAddr || !isRadioHost(state, sender) || !accessory) return;
      playCosmeticSound(accessory.soundId, effectsVolume);
    });
  }, [realtime, viewActive, selfAddr, state.sharedAdmins, state.djs, state.djEquipped, djAccessories]);

  useEffect(() => {
    if (hostControlsVisible) {
      setUserMicNotice('');
      return;
    }
    if (myMicGranted) {
      setUserMicNotice(micBroadcasting
        ? 'Micrófono activo; transmitiendo tu voz a quienes escuchan la radio.'
        : 'El DJ autorizó tu micrófono. Pulsa ACTIVAR MICRÓFONO para empezar a hablar.');
    } else if (mine) {
      setUserMicNotice('Petición enviada. Espera a que el DJ te autorice.');
    } else {
      setUserMicNotice('');
    }
  }, [hostControlsVisible, myMicGranted, micBroadcasting, mine]);

  useEffect(() => {
    if (!voiceNotice) return undefined;
    const timer = window.setTimeout(() => setVoiceNotice(''), 5_000);
    return () => window.clearTimeout(timer);
  }, [voiceNotice]);

  useEffect(() => {
    if (!userMicNotice) return undefined;
    const timer = window.setTimeout(() => setUserMicNotice(''), 5_000);
    return () => window.clearTimeout(timer);
  }, [userMicNotice]);

  // If the DJ permission is revoked while previewing the user view, clear that
  // local preview flag so a future assignment opens the host controls normally.
  useEffect(() => {
    if (!canPreviewAsUser && previewAsUserLocal) setPreviewAsUserLocal(false);
  }, [canPreviewAsUser, previewAsUserLocal]);
  const assignedDj = Object.values(assignedDjs)[0] || null;
  const marqueeDj = assignedDj || state.onAir || null;
  const marqueeStatus = state.onAir?.addr === marqueeDj?.addr ? 'AL AIRE' : 'DJ ASIGNADO';
  const activeHost = (assignedDj && presenceEntries.find((person) => person.addr === assignedDj.addr))
    || (assignedDj ? assignedDj : presenceEntries.find((person) => isAppAdmin(person.addr, state.sharedAdmins)));
  const hostAvailable = !!activeHost;
  // Auto DJ and its private playlist are reserved for the admin and assigned DJs.
  const autoDjAvailable = false;
  const queuedSong = songs[0] || null;
  const autoDjCandidates = queuedSong
    ? presenceEntries.filter((person) => (person.autoDjTracks || []).includes(queuedSong.id))
      .map((person) => String(person.addr || '')).filter(Boolean).sort()
    : [];
  const autoDjIsCandidate = autoDjAvailable && !!queuedSong && autoDjCandidates[0] === selfAddr
    && djTracks.some((track) => track.id === queuedSong.id);
  // The private playlist is never an automatic room fallback: only an admin/DJ
  // who explicitly turns on the Auto DJ control may start it.
  const radioIsOn = !!state.onAir;
  const autoDjPlaylistCanStart = radioIsOn && canHost && autoDjEnabled;
  const autoDjOwnsCurrentSong = !!state.currentSong?.autoDj && state.currentSong.startedBy === selfAddr;
  const canServeCurrentSong = (canHost && state.currentSong?.startedBy === selfAddr) || autoDjOwnsCurrentSong;

  function clearAutoDjFallbackTimer() {
    if (autoDjFallbackTimerRef.current) window.clearTimeout(autoDjFallbackTimerRef.current);
    autoDjFallbackTimerRef.current = null;
    autoDjFallbackSourceRef.current = '';
  }

  useEffect(() => {
    const completed = state.lastSongComplete;
    if (!completed?.id || lastCompletedSongSeenRef.current === completed.id) return;
    lastCompletedSongSeenRef.current = completed.id;
    if (completed.privatePlaylist || !selfAddr || state.onAir?.addr !== selfAddr) return;
    // Keep the folder playlist paused while any requested songs remain queued.
    if ((state.songs || []).length > 0) return;

    clearAutoDjFallbackTimer();
    const sourceId = String(completed.id);
    autoDjFallbackSourceRef.current = sourceId;
    const dueAt = (Number(completed.completedAt) || Date.now()) + 10_000;
    autoDjFallbackTimerRef.current = window.setTimeout(() => {
      autoDjFallbackTimerRef.current = null;
      autoDjFallbackSourceRef.current = '';
      const latest = radioStateRef.current || {};
      if (latest.currentSong || latest.onAir?.addr !== selfAddr || autoDjEnabledRef.current) return;
      if ((latest.songs || []).length) return;
      if (announcementPlaybackActiveRef.current) {
        autoDjEnabledRef.current = true;
        setAutoDjEnabled(true);
        setNotice('Auto DJ se activará cuando termine el anuncio.');
        return;
      }
      if (!autoDjPlaylistRef.current.length) {
        setNotice('No hay pistas en la playlist de carpeta; carga una carpeta para iniciar Auto DJ.');
        return;
      }
      setAutoDjEnabled(true);
      setNotice('Pasaron 10 segundos sin elegir otro pedido. Auto DJ inició la playlist de carpeta.');
    }, Math.max(0, dueAt - Date.now()));
  }, [state.lastSongComplete?.id, selfAddr]);

  useEffect(() => {
    const currentId = String(state.currentSong?.id || '');
    const sourceId = autoDjFallbackSourceRef.current;
    if (!sourceId) return;
    if (autoDjEnabled || state.onAir?.addr !== selfAddr || (currentId && currentId !== sourceId)) {
      clearAutoDjFallbackTimer();
    }
  }, [state.currentSong?.id, state.onAir?.addr, autoDjEnabled, selfAddr]);

  useEffect(() => () => {
    if (autoDjFallbackTimerRef.current) window.clearTimeout(autoDjFallbackTimerRef.current);
  }, []);

  useEffect(() => {
    let cancelled = false;
    setAnnouncementClip(bundledAnnouncementClip());
    if (!selfAddr) return () => { cancelled = true; };
    const restore = (saved) => {
      if (cancelled || !saved?.blob) return;
      const local = RADIO_LOCAL_STATE.get(selfAddr)?.announcementClip;
      const url = local?.blob === saved.blob && local.url ? local.url : URL.createObjectURL(saved.blob);
      setAnnouncementClip({ ...saved, url });
    };
    const localClip = RADIO_LOCAL_STATE.get(selfAddr)?.announcementClip;
    if (localClip?.blob) restore(localClip);
    else readRadioAnnouncement(selfAddr).then((saved) => { if (saved) restore(saved); }).catch(() => {});
    return () => { cancelled = true; };
  }, [selfAddr]);

  useEffect(() => {
    if (!selfAddr) return;
    const savedAnnouncement = announcementClip?.blob
      ? { name: announcementClip.name, title: announcementClip.title, artist: announcementClip.artist, blob: announcementClip.blob, url: announcementClip.url }
      : null;
    RADIO_LOCAL_STATE.set(selfAddr, {
      djTracks, autoDjPlaylist, autoDjBacklog, autoDjEnabled, localPlaybackId,
      announcementClip: savedAnnouncement,
    });
  }, [selfAddr, djTracks, autoDjPlaylist, autoDjBacklog, autoDjEnabled, localPlaybackId, announcementClip]);
  // The shared room can be used before an admin/DJ arrives; host presence only
  // controls on-air status and host-only actions, not access to chat or requests.
  const roomReady = true;
  const quizQuestion = state.quizQuestion;
  useEffect(() => {
    const previousQuestion = activeQuizRef.current;
    if (previousQuestion?.active && !quizQuestion) {
      setQuizQuestionDraft('');
      setQuizAnswerDraft('');
      setQuizAnswerInput('');
      setQuizPrizeType('points');
      setQuizPrizeItemId('');
      setQuizNotice('El tiempo terminó sin respuestas correctas. La pregunta y su vista previa se quitaron.');
    }
    activeQuizRef.current = quizQuestion || null;
  }, [quizQuestion?.id, quizQuestion?.active]);
  const publishedQuizPrizeItem = quizQuestion?.prizeType === 'item'
    ? SHOP_ITEMS.find((item) => item.id === quizQuestion.prizeItemId) || {
      id: quizQuestion.prizeItemId || 'radio-quiz-prize',
      name: quizQuestion.prizeItemName || 'Artículo del concurso',
      emoji: quizQuestion.prizeItemEmoji || '🎁',
      description: quizQuestion.prizeItemDescription || '',
    }
    : null;
  const selectedQuizPrizeItem = hostControlsVisible && quizPrizeType === 'item'
    ? raffleItems.find((item) => item.id === quizPrizeItemId) || null
    : null;
  const useDraftQuizPrizePreview = !!selectedQuizPrizeItem
    && !quizQuestion?.active && !quizQuestion?.winner
    && selectedQuizPrizeItem.id !== publishedQuizPrizeItem?.id;
  const quizPrizePreviewItem = useDraftQuizPrizePreview
    ? selectedQuizPrizeItem
    : publishedQuizPrizeItem || selectedQuizPrizeItem;
  const quizPrizePreviewPublished = !!publishedQuizPrizeItem && !useDraftQuizPrizePreview;
  const quizPrizePreviewWinner = quizPrizePreviewPublished ? quizQuestion?.winner : null;
  const quizSecondsLeft = quizQuestion?.active && Number(quizQuestion.deadline)
    ? Math.max(0, Math.ceil((Number(quizQuestion.deadline) - now) / 1000))
    : 0;
  const quizTimeLabel = `${Math.floor(quizSecondsLeft / 60)}:${String(quizSecondsLeft % 60).padStart(2, '0')}`;
  const lastQuizAttempt = quizQuestion?.attempts?.filter((attempt) => attempt.addr === selfAddr).slice(-1)[0];
  const quizLeaders = Object.entries(state.quizScores || {})
    .map(([playerAddr, score]) => ({ addr: playerAddr, name: score.name || 'Jugador', points: Number(score.points) || 0, wins: Number(score.wins) || 0 }))
    .filter((entry) => entry.points > 0)
    .sort((a, b) => b.points - a.points || a.name.localeCompare(b.name))
    .slice(0, 5);

  useEffect(() => () => {
    if (!voiceWantedRef.current) return;
    try {
      actionRef.current?.({ type: 'radioVoiceRequest', roomId: RADIO_ROOM_ID, active: false, name: displayName });
    } catch { /* A stale request does not interrupt the room. */ }
  }, [selfAddr]);

  useEffect(() => () => {
    const active = outgoingVoiceRef.current;
    if (!active) return;
    outgoingVoiceRef.current = null;
    try { realtime?.send({ type: 'radioVoiceStop', roomId: RADIO_ROOM_ID, streamId: active.streamId }); }
    catch { /* Stop the local mic even if realtime is already unavailable. */ }
    active.relay?.stop();
    active.stream?.getTracks().forEach((track) => track.stop());
    try { actionRef.current?.({ type: 'radioOnAir', roomId: RADIO_ROOM_ID, active: false, name: displayName }); }
    catch { /* The room can recover the on-air state when its host returns. */ }
  }, [realtime, selfAddr]);

  function ensureRadioPlaybackContext() {
    const AudioContextType = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextType) return null;
    if (!radioPcmContextRef.current || radioPcmContextRef.current.state === 'closed') {
      radioPcmContextRef.current = new AudioContextType();
    }
    const context = radioPcmContextRef.current;
    if (context.state === 'suspended') context.resume().catch(() => setRadioListenNotice('Pulsa reproducir o permite el audio en el navegador.'));
    return context;
  }

  function toggleRadioListening() {
    if (!radioListening && !state.onAir) {
      setRadioListenNotice('La radio está apagada. Podrás escuchar cuando el admin o un DJ active la emisión.');
      return;
    }
    if (!radioListening) {
      let context = null;
      try { context = ensureRadioPlaybackContext(); }
      catch { context = null; }
      if (!context) {
        setRadioListenNotice('Este navegador no admite la reproducción de audio en vivo en esta ventana.');
        return;
      }
      radioPcmNextTimesRef.current = {};
      setRadioListenNotice('Conectando con el audio de la sala…');
      setVoiceNotice('');
      setRadioListening(true);
      return;
    }
    radioPcmNextTimesRef.current = {};
    const playbackContext = radioPcmContextRef.current;
    if (playbackContext?.state === 'running') playbackContext.suspend().catch(() => {});
    setRadioListening(false);
    setRadioListenNotice('');
    setVoiceNotice('');
  }

  function sendAction(payload) {
    onAction?.({ ...payload, roomId: RADIO_ROOM_ID });
  }

  function openAnnouncementFilePicker() {
    const input = announcementPickerInputRef.current;
    if (!input) { setAnnouncementNotice('No se encontró el selector de audio.'); return; }
    try { input.value = ''; input.click(); }
    catch { setAnnouncementNotice('El navegador no pudo abrir el selector de archivos.'); }
  }

  function handleAnnouncementButtonClick() {
    if (announcementFileDraft) {
      saveAnnouncementAudio();
      return;
    }
    if (!announcementClip) {
      openAnnouncementFilePicker();
      return;
    }
    if (announcementClickTimerRef.current) {
      window.clearTimeout(announcementClickTimerRef.current);
      announcementClickTimerRef.current = null;
      openAnnouncementFilePicker();
      return;
    }
    announcementClickTimerRef.current = window.setTimeout(() => {
      announcementClickTimerRef.current = null;
      startAnnouncementBroadcast();
    }, 320);
  }

  useEffect(() => () => {
    if (announcementClickTimerRef.current) window.clearTimeout(announcementClickTimerRef.current);
  }, []);

  function chooseAnnouncementAudio(event) {
    const input = event.currentTarget;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    const extensions = ['.mp3', '.wav', '.ogg', '.oga', '.m4a', '.aac', '.flac', '.opus', '.weba', '.webm'];
    if (!String(file.type || '').startsWith('audio/')
      && !extensions.some((extension) => String(file.name || '').toLowerCase().endsWith(extension))) {
      setAnnouncementNotice('Elige un archivo de audio compatible.');
      return;
    }
    if (file.size > 20 * 1024 * 1024) {
      setAnnouncementNotice('El anuncio supera 20 MB. Elige un audio más corto.');
      return;
    }
    const parsed = parseLocalTrackName(file.name);
    setAnnouncementFileDraft({ file, name: String(file.name || 'Anuncio'), title: parsed.title, artist: parsed.artist });
    setAnnouncementNotice('Confirma GUARDAR para conservar este anuncio en este dispositivo.');
  }

  async function saveAnnouncementAudio() {
    if (!hostControlsVisible || !selfAddr || !announcementFileDraft?.file) return;
    if (announcementRelayRef.current) stopAnnouncementBroadcast();
    const draft = announcementFileDraft;
    try {
      await writeRadioAnnouncement(selfAddr, draft.file, draft);
      const previous = announcementClip;
      const saved = { name: draft.name, title: draft.title, artist: draft.artist, blob: draft.file, url: URL.createObjectURL(draft.file) };
      if (previous?.url) URL.revokeObjectURL(previous.url);
      setAnnouncementClip(saved);
      RADIO_LOCAL_STATE.set(selfAddr, {
        ...(RADIO_LOCAL_STATE.get(selfAddr) || {}), announcementClip: saved,
      });
      setAnnouncementFileDraft(null);
      setAnnouncementNotice(`Anuncio «${draft.title}» guardado en este dispositivo.`);
    } catch {
      const previous = announcementClip;
      const saved = { name: draft.name, title: draft.title, artist: draft.artist, blob: draft.file, url: URL.createObjectURL(draft.file) };
      if (previous?.url) URL.revokeObjectURL(previous.url);
      setAnnouncementClip(saved);
      setAnnouncementFileDraft(null);
      RADIO_LOCAL_STATE.set(selfAddr, { ...(RADIO_LOCAL_STATE.get(selfAddr) || {}), announcementClip: saved });
      setAnnouncementNotice('Anuncio listo en esta sesión, pero el navegador no permitió guardarlo para la próxima visita.');
    }
  }

  function continuePlaybackAfterAnnouncement() {
    const latest = radioStateRef.current || {};
    if (!canHost || !latest.onAir) return;
    const queue = Array.isArray(latest.songs) ? latest.songs : [];
    const current = latest.currentSong || null;
    const requestedId = pendingAnnouncementTrackRef.current;
    pendingAnnouncementTrackRef.current = '';
    const queuedSong = (requestedId && queue.find((song) => song.id === requestedId))
      || queue.find((song) => song.id !== current?.id);
    if (queuedSong) {
      const track = djTracksRef.current.find((item) => item.id === queuedSong.id);
      if (!track) {
        setNotice(`El pedido «${queuedSong.title}» sigue en cola; carga su archivo para reproducirlo.`);
        return;
      }
      playDjTrack(track);
      return;
    }

    const requestedPlaylistId = pendingAnnouncementPlaylistTrackRef.current;
    pendingAnnouncementPlaylistTrackRef.current = '';
    if (requestedPlaylistId) {
      const track = autoDjPlaylistRef.current.find((item) => item.id === requestedPlaylistId);
      if (track) {
        startPrivatePlaylistTrack(track, true);
        return;
      }
    }

    const pausedSongId = resumeMusicAfterAnnouncementRef.current;
    resumeMusicAfterAnnouncementRef.current = '';
    if (pausedSongId && current?.id === pausedSongId && current.startedBy === selfAddr) {
      const audio = djAudioRef.current;
      if (audio?.paused) audio.play().catch(() => setNotice('El anuncio terminó. Pulsa reproducir para continuar la canción.'));
      return;
    }

    if (autoDjEnabledRef.current && autoDjPlaylistRef.current.length) {
      startPrivatePlaylistTrack(autoDjPlaylistRef.current[0], true);
    }
  }

  function stopAnnouncementBroadcast(notify = true, continuePlayback = true) {
    const active = announcementRelayRef.current;
    announcementRelayRef.current = null;
    if (active) {
      if (notify) {
        try { realtime?.send({ type: 'radioAnnouncementStop', roomId: RADIO_ROOM_ID, streamId: active.streamId }); }
        catch { /* Receivers also stop when Radio goes OFF. */ }
      }
      active.relay?.stop();
    }
    const audio = announcementAudioRef.current;
    if (audio) { audio.pause(); try { audio.currentTime = 0; } catch { /* Seeking is optional. */ } }
    announcementPlaybackActiveRef.current = false;
    setAnnouncementPlaying(false);
    if (continuePlayback) continuePlaybackAfterAnnouncement();
  }

  useEffect(() => {
    const isOnAir = !!state.onAir;
    const wasOnAir = radioWasOnRef.current;
    radioWasOnRef.current = isOnAir;
    if (!wasOnAir || isOnAir) return;

    clearAutoDjFallbackTimer();
    autoDjEnabledRef.current = false;
    setAutoDjEnabled(false);
    setAutoAdvanceRequestId('');
    setLocalPlaybackId('');
    startedLocalSongRef.current = '';
    listenerRadioReadyRef.current = false;
    voiceReadyRef.current = false;
    voiceAudioQueueRef.current = [];
    listenerAudioQueueRef.current = [];
    radioPcmNextTimesRef.current = {};

    [djAudioRef.current, announcementAudioRef.current, listenerAudioRef.current, voiceAudioRef.current]
      .forEach((audio) => {
        if (!audio) return;
        audio.pause();
        try { audio.currentTime = 0; } catch { /* Some streams cannot seek. */ }
      });
    if (announcementRelayRef.current) stopAnnouncementBroadcast(false, false);
    if (outgoingVoiceRef.current) stopVoiceBroadcast();
    setAnnouncementPlaying(false);
    setMicBroadcasting(false);
    setIncomingRadioStream(null);
    setIncomingAnnouncementStream(null);
    setRemoteVoiceStream(null);
    setRemoteVoiceStatus(null);
    setRadioListening(false);
  }, [state.onAir?.addr]);

  function finishAnnouncementBroadcast() {
    const active = announcementRelayRef.current;
    if (active) {
      try { realtime?.send({ type: 'radioAnnouncementStop', roomId: RADIO_ROOM_ID, streamId: active.streamId }); }
      catch { /* The audio has ended locally; remote listeners time out with the stream. */ }
      active.relay?.stop();
    }
    announcementRelayRef.current = null;
    announcementPlaybackActiveRef.current = false;
    setAnnouncementPlaying(false);
    setAnnouncementNotice('Anuncio terminado.');
    continuePlaybackAfterAnnouncement();
  }

  function startAnnouncementBroadcast() {
    if (!hostControlsVisible || !announcementClip?.url) {
      setAnnouncementNotice('Primero busca y guarda un archivo de anuncio.');
      return;
    }
    if (!radioIsOn) {
      setAnnouncementNotice('Activa RADIO ON antes de emitir el anuncio.');
      return;
    }
    const activeAnnouncementSong = radioStateRef.current?.currentSong || state.currentSong;
    const localSongAudio = djAudioRef.current;
    const ownCurrentSongPaused = activeAnnouncementSong?.startedBy === selfAddr
      && activeAnnouncementSong?.id === localPlaybackId && !!localSongAudio?.paused;
    if (activeAnnouncementSong && activeAnnouncementSong.positionPaused !== true && !ownCurrentSongPaused) {
      setAnnouncementNotice('El anuncio está pausado mientras suena un pedido o Auto DJ. Detén o pausa la canción para emitirlo.');
      return;
    }
    if (typeof realtime?.sendBytes !== 'function') {
      setAnnouncementNotice('La transmisión en vivo no está disponible en esta sala.');
      return;
    }
    if (announcementPlaybackActiveRef.current) return;
    if (announcementRelayRef.current) stopAnnouncementBroadcast(true, false);
    announcementPlaybackActiveRef.current = true;
    const currentSong = radioStateRef.current?.currentSong;
    const currentAudio = djAudioRef.current;
    resumeMusicAfterAnnouncementRef.current = currentSong?.id && currentSong.startedBy === selfAddr
      && currentSong.id === localPlaybackId && currentAudio && !currentAudio.paused
      ? currentSong.id : '';
    if (resumeMusicAfterAnnouncementRef.current) currentAudio.pause();
    const audio = announcementAudioRef.current;
    if (!audio) { setAnnouncementNotice('No se encontró el reproductor del anuncio.'); return; }
    try {
      audio.pause();
      audio.src = announcementClip.url;
      audio.currentTime = 0;
      audio.volume = musicVolume;
      const stream = captureRadioElementAudio(audio);
      const playback = audio.play();
      const beginRelay = () => {
        if (audio.paused || !radioIsOn) { stopAnnouncementBroadcast(false); return; }
        const streamId = `announcement:${selfAddr}:${Date.now().toString(36)}:${Math.random().toString(36).slice(2, 8)}`;
        const relay = startPcmRelay(stream, {
          channel: 'announcement', streamId, realtime,
          onError: (message) => { setAnnouncementNotice(message); stopAnnouncementBroadcast(); },
        });
        announcementRelayRef.current = { streamId, relay };
        try {
          realtime.send({ type: 'radioAnnouncementStart', roomId: RADIO_ROOM_ID, streamId, name: displayName });
          setAnnouncementPlaying(true);
          setAnnouncementNotice(`Emitiendo «${announcementClip.title || announcementClip.name}» a quienes escuchan Radio.`);
        } catch {
          stopAnnouncementBroadcast(false);
          setAnnouncementNotice('No se pudo anunciar el audio a la sala.');
        }
      };
      if (playback && typeof playback.then === 'function') playback.then(beginRelay).catch(() => {
        announcementPlaybackActiveRef.current = false;
        resumeMusicAfterAnnouncementRef.current = '';
        setAnnouncementPlaying(false);
        setAnnouncementNotice('El navegador bloqueó la reproducción del anuncio. Pulsa REPRODUCIR ANUNCIO para intentarlo de nuevo.');
      });
      else beginRelay();
    } catch (error) {
      announcementPlaybackActiveRef.current = false;
      resumeMusicAfterAnnouncementRef.current = '';
      stopAnnouncementBroadcast(false, false);
      setAnnouncementNotice(String(error?.message || 'No se pudo iniciar la transmisión del anuncio.'));
    }
  }

  function clearAnnouncementAudio() {
    if (!selfAddr) return;
    if (announcementRelayRef.current) stopAnnouncementBroadcast();
    const previous = announcementClip;
    if (previous?.url && !previous.bundled) URL.revokeObjectURL(previous.url);
    setAnnouncementClip(bundledAnnouncementClip());
    setAnnouncementFileDraft(null);
    RADIO_LOCAL_STATE.set(selfAddr, { ...(RADIO_LOCAL_STATE.get(selfAddr) || {}), announcementClip: null });
    deleteRadioAnnouncement(selfAddr).catch(() => {});
    setAnnouncementNotice('Anuncio personalizado quitado. Se usará el audio incluido en la app.');
  }

  function syncCurrentSongPosition(event) {
    const audio = event?.currentTarget || djAudioRef.current;
    const current = radioStateRef.current?.currentSong;
    if (!audio || !current || current.id !== localPlaybackId || current.startedBy !== selfAddr
      || !isRadioHost(radioStateRef.current, selfAddr)) return;
    sendAction({
      type: 'radioSongPosition',
      songId: current.id,
      positionMs: Math.max(0, Math.floor((Number(audio.currentTime) || 0) * 1000)),
      paused: audio.paused === true,
    });
  }

  useEffect(() => {
    setEffectsVolume(readRadioEffectsVolume(addr));
  }, [addr]);

  useEffect(() => {
    const volume = Math.max(0, Math.min(1, Number(effectsVolume) || 0));
    [window.localStorage, window.sessionStorage].forEach((storage) => {
      try { storage.setItem(radioEffectsVolumeStorageKey(addr), String(volume)); }
      catch { /* The selected local volume still applies for this visit. */ }
    });
  }, [addr, effectsVolume]);

  function sendRoomEffect(effectId) {
    if (!hostControlsVisible || !RADIO_ROOM_EFFECTS.some((effect) => effect.id === effectId)) return;
    sendAction({ type: 'radioRoomEffect', effectId, name: displayName });
    const effect = RADIO_ROOM_EFFECTS.find((item) => item.id === effectId);
    setNotice(`${effect?.label || 'Efecto'} enviado a toda la sala.`);
  }

  function addDjAccessory(event) {
    if (event) event.preventDefault();
    if (!isAdmin || previewAsUser) return;
    const label = String(djAccessoryLabelDraft || '').trim().slice(0, 28);
    const symbol = Array.from(String(djAccessorySymbolDraft || '').trim()).slice(0, 8).join('');
    if (!label || !symbol) {
      setDjAccessoryNotice('Escribe un nombre y un símbolo para el accesorio.');
      return;
    }
    if (djAccessories.length >= 30) {
      setDjAccessoryNotice('La sala ya tiene el máximo de 30 accesorios DJ.');
      return;
    }
    const accessoryId = `dj-accessory:${selfAddr}:${Date.now().toString(36)}:${Math.random().toString(36).slice(2, 7)}`;
    sendAction({ type: 'radioDjAccessoryAdd', accessoryId, label, symbol });
    setDjAccessoryLabelDraft('');
    setDjAccessorySymbolDraft('');
    setDjAccessoryNotice(`«${label}» se añadió a los accesorios compartidos de DJ.`);
  }

  function equipDjAccessory(accessoryId) {
    if (!canHost || previewAsUser) return;
    sendAction({ type: 'radioDjAccessoryEquip', accessoryId: String(accessoryId || '') });
  }

  function playDjAccessorySound(accessory) {
    if (!hostControlsVisible || !viewActive || accessory?.kind !== 'sound' || !accessory.soundId) return;
    playCosmeticSound(accessory.soundId);
    try { realtime?.send({ type: 'radioDjSound', roomId: RADIO_ROOM_ID, accessoryId: accessory.id }); }
    catch { setDjAccessoryNotice(`«${accessory.label}» se reprodujo en este dispositivo, pero no se pudo anunciar a la sala.`); return; }
    setDjAccessoryNotice(`«${accessory.label}» se reprodujo para la sala.`);
  }

  function runItemRaffle(event) {
    if (event) event.preventDefault();
    if (!isAdmin || previewAsUser) return;
    if (itemRaffle?.status !== 'drawn') {
      setRaffleNotice('Publica un concurso con premio de artículo. El primer usuario que responda correctamente será el ganador; no se elige al azar.');
      return;
    }
    sendAction({
      type: 'radioItemRaffleDeliver', raffleId: itemRaffle.raffleId,
      itemId: itemRaffle.itemId, winnerAddr: itemRaffle.winnerAddr,
    });
    setRaffleNotice(`Entregando «${itemRaffle.itemName}» a ${itemRaffle.winnerName}…`);
  }

  function stopVoiceBroadcast() {
    const active = outgoingVoiceRef.current;
    if (!active) {
      setMicBroadcasting(false);
      return;
    }
    outgoingVoiceRef.current = null;
    try { realtime?.send({ type: 'radioVoiceStop', roomId: RADIO_ROOM_ID, streamId: active.streamId }); }
    catch { /* Receivers also discard the stream when the shared mic grant ends. */ }
    active.relay?.stop();
    active.stream?.getTracks().forEach((track) => track.stop());
    if (voiceCaptureStreamRef.current === active.stream) voiceCaptureStreamRef.current = null;
    voiceRecorderRef.current = null;
    setMicBroadcasting(false);
  }

  async function startVoiceBroadcast() {
    if (micBroadcasting || voiceStartPendingRef.current) {
      setVoiceNotice(micBroadcasting ? 'El micrófono ya está activo. Pulsa el botón para apagarlo.' : 'Esperando la respuesta del permiso del micrófono…');
      return;
    }
    if (!mayBroadcastVoice) {
      setVoiceNotice(state.onAir?.addr && state.onAir.addr !== selfAddr
        ? `La emisión está ocupada por ${state.onAir.name || 'otro DJ'}.`
        : 'Activa RADIO ON antes de encender VOZ DJ.');
      return;
    }
    const AudioContextType = window.AudioContext || window.webkitAudioContext;
    if (!navigator.mediaDevices?.getUserMedia || !AudioContextType
      || typeof realtime?.sendBytes !== 'function') {
      setVoiceNotice('Este navegador no permite transmitir el micrófono en la sala. Comprueba el permiso de micrófono y vuelve a intentarlo.');
      return;
    }
    voiceStartPendingRef.current = true;
    setVoiceStarting(true);
    setVoiceNotice('Solicitando permiso para usar el micrófono…');
    let stream;
    let audioContext;
    try {
      // Create/resume Web Audio directly in the button gesture. Resuming only
      // after getUserMedia resolves can lose the browser's user-activation grant.
      audioContext = new AudioContextType();
      if (typeof audioContext.createScriptProcessor !== 'function') {
        throw new Error('Este navegador no admite el procesamiento de audio en vivo necesario para transmitir el micrófono.');
      }
      const resume = audioContext.resume();
      if (resume && typeof resume.catch === 'function') resume.catch(() => {});
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const streamId = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 9)}`;
      const active = { streamId, stream, chunks: [], relay: null };
      // Compatibility with the existing stop/unmount hooks: stopping this
      // handle tears down the new PCM relay and its AudioContext.
      active.recorder = { state: 'recording', stop() { this.state = 'inactive'; active.relay?.stop(); } };
      outgoingVoiceRef.current = active;
      voiceRecorderRef.current = null;
      voiceCaptureStreamRef.current = stream;
      // Announce the stream before audio packets can arrive; receivers need its
      // ID and the shared grant/on-air state to authorize the PCM frames.
      realtime.send({ type: 'radioVoiceStart', roomId: RADIO_ROOM_ID, streamId, name: displayName, pcm: true });
      active.relay = startPcmRelay(stream, {
        channel: 'voice', streamId, realtime, audioContext,
        onError: (message) => { setVoiceNotice(message); stopVoiceBroadcast(); },
      });
      setMicBroadcasting(true);
      setVoiceNotice('Micrófono activo. La voz se transmite en vivo a quienes tienen ESCUCHAR RADIO activado.');
    } catch (error) {
      const active = outgoingVoiceRef.current;
      if (active?.stream === stream) outgoingVoiceRef.current = null;
      active?.relay?.stop();
      stream?.getTracks().forEach((track) => track.stop());
      if (audioContext && audioContext.state !== 'closed') audioContext.close().catch(() => {});
      if (voiceCaptureStreamRef.current === stream) voiceCaptureStreamRef.current = null;
      voiceRecorderRef.current = null;
      setMicBroadcasting(false);
      const errorName = String(error?.name || '');
      const errorMessage = String(error?.message || '').trim();
      const status = ['NotAllowedError', 'PermissionDeniedError', 'SecurityError'].includes(errorName)
        ? 'El navegador o el iframe bloqueó el micrófono. Revisa el permiso del micrófono para la página y para el contenido incrustado.'
        : errorName === 'NotFoundError'
          ? 'No se encontró un micrófono disponible en este dispositivo.'
          : errorName === 'NotReadableError'
            ? 'El micrófono está ocupado o no se pudo abrir. Ciérralo en otras apps e inténtalo de nuevo.'
            : errorMessage || 'No se pudo iniciar el micrófono en este dispositivo.';
      setVoiceNotice(status);
    } finally {
      voiceStartPendingRef.current = false;
      setVoiceStarting(false);
    }
  }

  function toggleRadioOnAir() {
    if (!hostControlsVisible || !roomReady) return;
    const activeAddr = String(state.onAir?.addr || '');
    const adminStoppingAssignedDj = isAdmin && !!assignedDjs[activeAddr];
    const assignedDjTakingOverAdmin = isDj && !!activeAddr && isAppAdmin(activeAddr, state.sharedAdmins);
    if (activeAddr === selfAddr || adminStoppingAssignedDj) {
      if (micBroadcasting) stopVoiceBroadcast();
      sendAction({ type: 'radioOnAir', active: false, name: displayName });
      setVoiceNotice('Radio OFF.');
      return;
    }
    if (activeAddr && !assignedDjTakingOverAdmin) {
      setVoiceNotice(`La emisión está ocupada por ${state.onAir.name || 'otro DJ'}.`);
      return;
    }
    sendAction({ type: 'radioOnAir', active: true, name: displayName });
    setVoiceNotice('Radio ON. Activa el micrófono por separado cuando quieras hablar.');
  }

  useEffect(() => {
    if (state.onAir && isRadioHost(state, selfAddr)) return;
    setIncomingAnnouncementStream(null);
    radioPcmNextTimesRef.current.announcement = 0;
    if (announcementRelayRef.current) stopAnnouncementBroadcast();
  }, [state.onAir?.addr, state.sharedAdmins, state.djs, selfAddr]);

  useEffect(() => () => {
    const active = announcementRelayRef.current;
    announcementRelayRef.current = null;
    active?.relay?.stop();
    const audio = announcementAudioRef.current;
    if (audio) audio.pause();
  }, []);

  function toggleHostMicrophone() {
    if (!hostControlsVisible) {
      setVoiceNotice('El micrófono DJ solo está disponible para el admin o un DJ asignado.');
      return;
    }
    if (micBroadcasting) {
      stopVoiceBroadcast();
      setVoiceNotice('Micrófono apagado.');
      return;
    }
    if (!mayBroadcastVoice) {
      setVoiceNotice(state.onAir
        ? `La emisión está ocupada por ${state.onAir.name || 'otro DJ'}.`
        : 'Activa RADIO ON antes de encender el micrófono.');
      return;
    }
    startVoiceBroadcast();
  }

  function toggleGrantedMicrophone() {
    if (!myMicGranted) {
      setUserMicNotice('Todavía no tienes autorización del DJ. Pulsa DAME VOZ para pedirla.');
      return;
    }
    if (micBroadcasting) {
      stopVoiceBroadcast();
      setVoiceNotice('Micrófono apagado.');
      return;
    }
    startVoiceBroadcast();
  }

  // If no admin/DJ is connected, the first present peer (address order) with
  // the queued song's local file starts it. Duplicate proposals are harmless:
  // radioReducer accepts only the first start while currentSong is empty.
  useEffect(() => {
    const song = songs[0];
    const track = song && djTracks.find((item) => item.id === song.id);
    if (!autoDjAvailable || !autoDjIsCandidate || !song || !track || state.currentSong) return undefined;
    const timer = window.setTimeout(() => {
      setLocalPlaybackId(song.id);
      sendAction({ type: 'radioSongStart', songId: song.id, name: 'Auto DJ', autoDj: true });
    }, 300);
    return () => window.clearTimeout(timer);
  }, [autoDjAvailable, autoDjIsCandidate, songs[0]?.id, state.currentSong?.id, djTracks]);

  // When the request queue is empty, the host's local playlist becomes the
  // fallback. Only its metadata is persisted; its file streams over realtime.
  useEffect(() => {
    if (!autoDjPlaylistCanStart || !autoDjPlaylist.length || state.currentSong
      || announcementPlaybackActiveRef.current || songs.length > 0) return undefined;
    const track = autoDjPlaylist[0];
    if (!track) return undefined;
    const timer = window.setTimeout(() => {
      startPrivatePlaylistTrack(track);
    }, 350);
    return () => window.clearTimeout(timer);
  }, [autoDjPlaylistCanStart, autoDjPlaylist, state.currentSong?.id, songs[0]?.id, displayName]);

  function registerRadioUser(event) {
    event.preventDefault();
    if (!selfAddr) {
      setRegistrationNotice('Espera a que la sala asigne tu ID antes de registrarte.');
      return;
    }
    if (state.registrations?.[selfAddr]) {
      setRegistrationNotice('Este ID ya está registrado.');
      return;
    }
    sendAction({ type: 'radioRegister', name: displayName, referralName: referralNickDraft });
    setRegistrationNotice('Registro enviado. Recibirás 100 puntos; si el nick coincide con un usuario registrado, esa persona recibirá 150 puntos.');
  }

  function openAutoDjFolderPicker() {
    const input = autoDjFileInputRef.current;
    if (!input) {
      setNotice('No se encontró el selector de audio. Inténtalo de nuevo.');
      return;
    }
    const supportsDirectoryPicker = 'webkitdirectory' in input;
    try {
      input.value = '';
      input.multiple = true;
      if (supportsDirectoryPicker) {
        input.webkitdirectory = true;
        input.setAttribute('webkitdirectory', '');
        input.setAttribute('directory', '');
        setNotice('Elige una carpeta de canciones. Si tu selector no ofrece carpetas, puedes seleccionar varios archivos.');
      } else {
        input.webkitdirectory = false;
        input.removeAttribute('webkitdirectory');
        input.removeAttribute('directory');
        setNotice('Este navegador no admite carpetas; selecciona varias canciones a la vez.');
      }
      input.click();
    } catch {
      setNotice('El navegador no pudo abrir el selector de audio. Usa el botón para elegir un archivo individual.');
    }
  }

  function openAutoDjSingleFilePicker() {
    const input = autoDjSingleFileInputRef.current;
    if (!input) {
      setNotice('No se encontró el selector de archivos. Inténtalo de nuevo.');
      return;
    }
    try {
      input.value = '';
      input.multiple = false;
      input.removeAttribute('webkitdirectory');
      input.removeAttribute('directory');
      input.click();
    } catch {
      setNotice('El navegador no pudo abrir el selector de archivos.');
    }
  }

  function chooseAutoDjSingleFile(event) {
    const input = event.currentTarget;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    const supportedExtensions = ['.mp3', '.wav', '.ogg', '.oga', '.m4a', '.aac', '.flac', '.opus', '.weba', '.webm'];
    const fileName = String(file.name || '');
    const supported = String(file.type || '').startsWith('audio/')
      || supportedExtensions.some((extension) => fileName.toLowerCase().endsWith(extension));
    if (!supported) {
      setNotice('Elige un archivo de audio compatible.');
      return;
    }
    const fileKey = `${fileName}:${file.size}:${file.lastModified}`;
    if ([...autoDjPlaylist, ...autoDjBacklog].some((track) => track.fileKey === fileKey)) {
      setNotice('Ese archivo ya está en la playlist privada.');
      return;
    }
    const parsedName = parseLocalTrackName(fileName);
    const track = {
      id: `playlist:${selfAddr}:${Date.now().toString(36)}:${Math.random().toString(36).slice(2, 8)}`,
      title: parsedName.title,
      artist: parsedName.artist,
      requester: displayName,
      fileName,
      fileKey,
      url: URL.createObjectURL(file),
    };
    const refilled = refillAutoDjPlaylist(autoDjPlaylist, [...autoDjBacklog, track]);
    setAutoDjPlaylist(refilled.playlist);
    setAutoDjBacklog(refilled.backlog);
    setNotice(`«${track.title}» se añadió a la playlist privada.`);
  }

  function chooseAutoDjFiles(event) {
    const files = Array.from(event.currentTarget.files || []);
    event.currentTarget.value = '';
    const supportedExtensions = ['.mp3', '.wav', '.ogg', '.oga', '.m4a', '.aac', '.flac', '.opus', '.weba', '.webm'];
    const added = files.filter((file) => String(file.type || '').startsWith('audio/')
      || supportedExtensions.some((extension) => String(file.name || '').toLowerCase().endsWith(extension)))
      .map((file, index) => {
        const fileName = String(file.webkitRelativePath || file.name || 'audio');
        const parsedName = parseLocalTrackName(fileName);
        return {
          id: `playlist:${selfAddr}:${Date.now().toString(36)}:${Math.random().toString(36).slice(2, 8)}:${index}`,
          title: parsedName.title,
          artist: parsedName.artist,
          requester: displayName,
          fileName,
          fileKey: `${fileName}:${file.size}:${file.lastModified}`,
          url: URL.createObjectURL(file),
        };
      });
    if (!added.length) {
      setNotice('La carpeta no contiene archivos de audio compatibles. Elige otra carpeta con canciones.');
      return;
    }

    const uniqueAdded = [];
    const seenKeys = new Set();
    added.forEach((track) => {
      if (seenKeys.has(track.fileKey)) {
        if (track.url) URL.revokeObjectURL(track.url);
        return;
      }
      seenKeys.add(track.fileKey);
      uniqueAdded.push(track);
    });
    const currentTrack = state.currentSong?.privatePlaylist
      ? autoDjPlaylist.find((track) => track.id === state.currentSong.id) || null
      : null;
    const imported = currentTrack
      ? [currentTrack, ...uniqueAdded.filter((track) => track.fileKey !== currentTrack.fileKey)]
      : uniqueAdded;
    const keepUrl = currentTrack?.url || '';
    [...autoDjPlaylist, ...autoDjBacklog].forEach((track) => {
      if (track.url && track.url !== keepUrl) URL.revokeObjectURL(track.url);
    });
    autoDjPlaylistIndexRef.current = 0;
    setAutoDjPlaylist(imported.slice(0, RADIO_MAX_LOCAL_TRACKS));
    setAutoDjBacklog(imported.slice(RADIO_MAX_LOCAL_TRACKS));
    const loaded = Math.min(imported.length, RADIO_MAX_LOCAL_TRACKS);
    const waiting = Math.max(0, imported.length - loaded);
    setNotice(`Carpeta cargada: ${loaded} ${loaded === 1 ? 'pista' : 'pistas'} en la playlist${waiting ? ` y ${waiting} ${waiting === 1 ? 'pista siguiente' : 'pistas siguientes'} listas para reponerla` : ''}.`);
  }

  function removeAutoDjTrack(track) {
    if (!track) return;
    if (state.currentSong?.id === track.id) {
      setNotice('No puedes quitar la canción que está sonando ahora.');
      return;
    }
    if (track.url) URL.revokeObjectURL(track.url);
    const remaining = autoDjPlaylist.filter((item) => item.id !== track.id);
    const remainingBacklog = autoDjBacklog.filter((item) => item.id !== track.id);
    const refilled = refillAutoDjPlaylist(remaining, remainingBacklog);
    autoDjPlaylistIndexRef.current = 0;
    setAutoDjPlaylist(refilled.playlist);
    setAutoDjBacklog(refilled.backlog);
  }

  function startPrivatePlaylistTrack(track, forceStart = false) {
    if (!track || !canHost) return false;
    if (announcementPlaybackActiveRef.current) {
      pendingAnnouncementTrackRef.current = '';
      pendingAnnouncementPlaylistTrackRef.current = '';
      resumeMusicAfterAnnouncementRef.current = '';
      stopAnnouncementBroadcast(true, false);
    }
    if ((!autoDjEnabled && !forceStart)
      || (state.currentSong && !forceStart)
      || (startedLocalSongRef.current === track.id && !djAudioRef.current?.paused)) return false;
    const sameCurrentTrack = !!state.currentSong?.privatePlaylist && state.currentSong.id === track.id;
    if (sameCurrentTrack && djAudioRef.current && !djAudioRef.current.paused) return false;
    setLocalPlaybackId(track.id);
    startedLocalSongRef.current = track.id;
    const audio = djAudioRef.current;
    if (!audio) {
      setNotice('No se encontró el reproductor. Abre la playlist privada e inténtalo de nuevo.');
      return false;
    }
    if (state.currentSong && forceStart && !sameCurrentTrack) {
      setAutoAdvanceRequestId('');
      sendAction({ type: 'radioSongCancelCurrent', songId: state.currentSong.id });
    }
    audio.volume = musicVolume;
    audio.pause();
    audio.src = track.url;
    audio.load();
    try {
      const playback = audio.play();
      if (playback && typeof playback.catch === 'function') playback.catch(() => {
        if (startedLocalSongRef.current === track.id) startedLocalSongRef.current = '';
        setNotice('El navegador bloqueó la reproducción. Pulsa REPRODUCIR en esta pista o en el reproductor.');
      });
    } catch {
      startedLocalSongRef.current = '';
      setNotice('No se pudo iniciar el audio. Pulsa REPRODUCIR en esta pista o en el reproductor.');
      return false;
    }
    if (!sameCurrentTrack) {
      sendAction({
        type: 'radioPlaylistStart', songId: track.id, title: track.title,
        artist: track.artist, name: displayName,
      });
    }
    setNotice(`Preparando «${track.title}» desde la playlist privada…`);
    return true;
  }

  function toggleAutoDj() {
    if (!hostControlsVisible) return;
    clearAutoDjFallbackTimer();
    if (autoDjEnabled) {
      setAutoDjEnabled(false);
      setNotice('Auto DJ desactivado. La canción actual puede terminar de reproducirse.');
      return;
    }
    if (!radioIsOn) {
      setNotice('La radio está apagada. Activa RADIO ON antes de iniciar Auto DJ.');
      return;
    }
    if (!autoDjPlaylist.length) {
      setNotice('La playlist privada está vacía. Agrega al menos una canción antes de iniciar Auto DJ.');
      return;
    }
    setAutoDjEnabled(true);
    if (state.currentSong?.privatePlaylist) {
      setNotice(`Auto DJ activado. Ya está sonando «${state.currentSong.title || 'una pista de la playlist'}».`);
      return;
    }
    const track = autoDjPlaylist[0];
    setNotice(`Comprobando la reproducción local de «${track.title}»…`);
    startPrivatePlaylistTrack(track, true);
  }

  function chooseLocalAudio(event) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = '';
    if (!file) return;
    const hasAudioType = String(file.type || '').startsWith('audio/');
    const audioExtensions = ['.mp3', '.wav', '.ogg', '.oga', '.m4a', '.aac', '.flac', '.opus', '.weba', '.webm'];
    const fileName = String(file.name || '').toLowerCase();
    const hasAudioExtension = audioExtensions.some((extension) => fileName.endsWith(extension));
    if (!hasAudioType && !hasAudioExtension) {
      setNotice('Elige un archivo de audio compatible.');
      return;
    }
    const request = songs.find((song) => song.id === pendingFileRequestId);
    if (!request) {
      setNotice('Ese pedido ya no está en la cola.');
      setPendingFileRequestId('');
      return;
    }
    const track = {
      id: request.id,
      title: request.title,
      artist: request.artist,
      requester: request.name,
      fileName: file.name,
      url: URL.createObjectURL(file),
    };
    setDjTracks((current) => {
      const previous = current.find((item) => item.id === track.id);
      if (previous?.url) URL.revokeObjectURL(previous.url);
      return [...current.filter((item) => item.id !== track.id), track];
    });
    if (state.currentSong?.id === track.id) {
      startedLocalSongRef.current = '';
      setLocalPlaybackId(track.id);
      if (djAudioRef.current) { djAudioRef.current.pause(); djAudioRef.current.currentTime = 0; }
    }
    setPendingFileRequestId('');
    setNotice(`«${track.title}» se agregó a tu lista privada de DJ.`);
  }

  function addRequestFile(song) {
    if (!hostControlsVisible || !song) return;
    setPendingFileRequestId(song.id);
    audioFileInputRef.current?.click();
  }

  function requestedSongAction(song) {
    if (!hostControlsVisible || !song) return;
    const track = djTracks.find((item) => item.id === song.id);
    if (!track) {
      setNotice('Usa la lupa para cargar el archivo de este pedido antes de reproducirlo.');
      return;
    }
    if (state.currentSong?.id === song.id) {
      if (localPlaybackId === song.id) toggleRequestedSongPlayback(song.id);
      else setNotice('Esta canción ya está sonando desde otro dispositivo.');
      return;
    }
    playDjTrack(track);
  }

  function requestedSongActionLabel(song) {
    const track = djTracks.find((item) => item.id === song.id);
    if (!track) return '▶';
    if (state.currentSong?.id === song.id && localPlaybackId === song.id) {
      return djAudioPaused ? '▶' : 'Ⅱ';
    }
    return '▶';
  }

  function requestedSongActionDisabled(song) {
    return !hostControlsVisible
      || !djTracks.some((item) => item.id === song.id)
      || (state.currentSong?.id === song.id && localPlaybackId !== song.id);
  }

  function cancelRequestedSong(song) {
    if (!song) return;
    if (state.currentSong?.id === song.id) stopCurrentSong();
    else removeQueuedSong(song);
  }

  function playDjTrack(track) {
    if (!hostControlsVisible || !track) return;
    const latestSongs = Array.isArray(radioStateRef.current?.songs) ? radioStateRef.current.songs : songs;
    if (announcementPlaybackActiveRef.current) {
      pendingAnnouncementTrackRef.current = '';
      pendingAnnouncementPlaylistTrackRef.current = '';
      resumeMusicAfterAnnouncementRef.current = '';
      stopAnnouncementBroadcast(true, false);
    }
    clearAutoDjFallbackTimer();
    if (!latestSongs.some((song) => song.id === track.id)) {
      setNotice('Ese pedido ya no está en la cola.');
      return;
    }
    if (state.currentSong?.id === track.id) {
      if (localPlaybackId === track.id) toggleRequestedSongPlayback(track.id);
      else setNotice('Esta canción ya está sonando desde otro dispositivo.');
      return;
    }
    if (state.currentSong) stopCurrentSong();
    if (autoDjEnabled) setAutoDjEnabled(false);
    startedLocalSongRef.current = '';
    setAutoAdvanceRequestId('');
    setLocalPlaybackId(track.id);
    setDjAudioPaused(false);
    sendAction({ type: 'radioSongStart', songId: track.id, name: displayName });
    setNotice(`Reproduciendo «${track.title}»; la canción anterior se detuvo.`);
  }

  function toggleRequestedSongPlayback(songId) {
    if (!hostControlsVisible || state.currentSong?.id !== songId || localPlaybackId !== songId) return;
    const audio = djAudioRef.current;
    if (!audio) return;
    if (audio.paused) {
      const playback = audio.play();
      if (playback && typeof playback.catch === 'function') playback.catch(() => {
        setNotice('No se pudo reanudar la canción. Pulsa reproducir en la playlist del DJ.');
      });
    } else {
      audio.pause();
    }
  }

  function finishDjTrack(songId) {
    const autoDjOwner = state.currentSong?.autoDj && state.currentSong.startedBy === selfAddr;
    if ((!canHost && !autoDjOwner) || state.currentSong?.id !== songId) return;
    const finishedTrack = autoDjPlaylist.find((track) => track.id === songId);
    const isPrivatePlaylistTrack = !!state.currentSong?.privatePlaylist || !!finishedTrack;
    clearAutoDjFallbackTimer();
    // Requested songs wait for an explicit DJ choice. The 10-second fallback
    // to the private folder playlist is scheduled from the shared completion update.
    setAutoAdvanceRequestId('');
    if (isPrivatePlaylistTrack) {
      const refilled = refillAutoDjPlaylist(
        autoDjPlaylist.filter((track) => track.id !== songId),
        autoDjBacklog,
      );
      autoDjPlaylistIndexRef.current = 0;
      setAutoDjPlaylist(refilled.playlist);
      setAutoDjBacklog(refilled.backlog);
      if (finishedTrack?.url) URL.revokeObjectURL(finishedTrack.url);
    }
    setLocalPlaybackId('');
    startedLocalSongRef.current = '';
    const audio = djAudioRef.current;
    if (audio) audio.pause();
    if (!isPrivatePlaylistTrack) {
      setDjTracks((current) => {
        const finished = current.find((track) => track.id === songId);
        if (finished?.url) URL.revokeObjectURL(finished.url);
        return current.filter((track) => track.id !== songId);
      });
      const nextRequest = songs.find((song) => song.id !== songId);
      setAutoAdvanceRequestId(nextRequest?.id || '');
    } else {
      setAutoAdvanceRequestId('');
    }
    sendAction({ type: 'radioSongComplete', songId });
  }

  function assignDj(person) {
    if (!isAdmin || !person?.addr || person.addr === adminAddr) return;
    const alreadyAssigned = !!assignedDjs[person.addr];
    sendAction({ type: alreadyAssigned ? 'radioDjRemove' : 'radioDjAssign', djAddr: person.addr, djName: person.name });
    if (!alreadyAssigned) {
      try {
        realtime?.send({
          type: 'radioDjAssignedNotice',
          roomId: RADIO_ROOM_ID,
          targetAddr: person.addr,
          djName: String(person.name || 'DJ').trim().slice(0, 40),
          noticeId: `${selfAddr}:${person.addr}:${Date.now().toString(36)}:${Math.random().toString(36).slice(2, 7)}`,
        });
      } catch { /* The shared assignment remains authoritative if realtime is unavailable. */ }
    }
    setDjAssignOpen(false);
  }

  function requestSong(event) {
    event.preventDefault();
    if (!state.onAir) {
      setNotice('Los pedidos de canciones estarán disponibles cuando el admin o DJ active RADIO ON.');
      return;
    }
    if (!roomReady) return;
    if (!radioIsOn) {
      setNotice('Los pedidos de canciones estarán disponibles cuando el admin o DJ active RADIO ON.');
      return;
    }
    if (!hostAvailable) {
      setNotice('Los pedidos están pausados: espera a que se conecte un admin o DJ.');
      return;
    }
    if (songs.length >= 10) {
      setNotice('La cola está llena (10 canciones). Espera a que el DJ elija una.');
      return;
    }
    const song = parseSongRequest(songDraft);
    if (!song) {
      setNotice('Formato: pido [tema] de [artista] (sin comas). También se acepta “pido, tema, artista”.');
      return;
    }
    const duplicate = songs.some((queued) => normalizeRadioAnswer(queued.title) === normalizeRadioAnswer(song.title)
      && normalizeRadioAnswer(queued.artist) === normalizeRadioAnswer(song.artist));
    if (duplicate) {
      setNotice(`«${song.title}» de ${song.artist} ya está en la lista; se conserva el primer pedido.`);
      return;
    }
    sendAction({ type: 'radioSongRequest', ...song, name: displayName });
    setSongDraft('');
    setNotice('Solicitud añadida a la lista de la sala.');
  }

  function removeQueuedSong(song) {
    if (!song || state.currentSong?.id === song.id) return;
    sendAction({ type: 'radioSongRemove', songId: song.id });
  }

  function clearQueuedSongs() {
    if (!hostControlsVisible) return;
    if (state.currentSong && !state.currentSong.privatePlaylist) {
      setAutoAdvanceRequestId('');
      setLocalPlaybackId('');
      startedLocalSongRef.current = '';
      if (djAudioRef.current) djAudioRef.current.pause();
    }
    sendAction({ type: 'radioQueueClear' });
    setNotice('Se limpiaron los pedidos y se retiró cualquier canción de pedido atascada.');
  }

  function stopCurrentSong() {
    const current = state.currentSong;
    if (!hostControlsVisible || !current) return;
    setAutoAdvanceRequestId('');
    setLocalPlaybackId('');
    startedLocalSongRef.current = '';
    if (djAudioRef.current) djAudioRef.current.pause();
    if (current.privatePlaylist) {
      // A request interrupts the current folder track permanently so the next
      // Auto DJ slot starts with the following track after the request queue ends.
      const interruptedTrack = autoDjPlaylist.find((track) => track.id === current.id);
      if (interruptedTrack) {
        const refilled = refillAutoDjPlaylist(
          autoDjPlaylist.filter((track) => track.id !== current.id),
          autoDjBacklog,
        );
        autoDjPlaylistIndexRef.current = 0;
        setAutoDjPlaylist(refilled.playlist);
        setAutoDjBacklog(refilled.backlog);
        if (interruptedTrack.url) URL.revokeObjectURL(interruptedTrack.url);
      }
      setAutoDjEnabled(false);
    }
    sendAction({ type: 'radioSongCancelCurrent', songId: current.id });
    setNotice(current.privatePlaylist ? 'Pedido seleccionado. La pista actual de Auto DJ se quitó; la playlist seguirá después de la cola.' : 'Se detuvo y retiró la canción atascada.');
  }

  function insertChatMention(person) {
    if (!person?.addr || person.addr === selfAddr) return;
    const atIndex = String(chatDraft || '').lastIndexOf('@');
    if (atIndex < 0) return;
    setChatDraft(`${chatDraft.slice(0, atIndex)}@${person.name} `);
    setChatMentions((current) => [
      ...current.filter((entry) => entry.addr !== person.addr),
      { addr: person.addr, name: person.name },
    ]);
  }

  function sendSticker(stickerId) {
    const sticker = SHOP_ITEMS.find((item) => item.id === stickerId && item.category === 'sticker');
    if (!sticker || ((Number(stickers[stickerId]) || 0) < 1 && (Number(radioStickerUses[stickerId]) || 0) < 1) || !roomReady) return;
    const soundId = equippedSound === 'v2-sonido-dj' && !hostControlsVisible
      ? 'v2-sonido-beso' : equippedSound || 'v2-sonido-beso';
    sendAction({ type: 'radioStickerSend', stickerId, soundId, name: displayName });
    playCosmeticSound(soundId);
    setNotice(`Sticker «${sticker.name}» enviado al chat.`);
  }

  function sendChat(event) {
    event.preventDefault();
    if (!roomReady) return;
    const text = String(chatDraft || '').trim().slice(0, 280);
    if (!text) return;
    const looksLikeSongRequest = /^pido\b/i.test(text);
    const songRequest = parseSongRequest(text);
    if (looksLikeSongRequest && !songRequest) {
      setNotice('Formato para pedir: pido [tema] de [artista] (sin comas).');
      return;
    }
    if (songRequest) {
      if (!radioIsOn) {
        setNotice('Los pedidos estarán disponibles cuando el admin o DJ active RADIO ON.');
        return;
      }
      if (!hostAvailable) {
        setNotice('Pedidos pausados: espera a que se conecte un admin o DJ.');
        return;
      }
      if (songs.length >= 10) {
        setNotice('La cola está llena (10 canciones). Espera a que el DJ elija una.');
        return;
      }
      const duplicate = songs.some((queued) => normalizeRadioAnswer(queued.title) === normalizeRadioAnswer(songRequest.title)
        && normalizeRadioAnswer(queued.artist) === normalizeRadioAnswer(songRequest.artist));
      if (duplicate) {
        setNotice(`«${songRequest.title}» de ${songRequest.artist} ya está en la lista; se conserva el primer pedido.`);
        return;
      }
    }
    const chatText = songRequest ? `🎵 Pido ${songRequest.title} de ${songRequest.artist}` : text;
    const mentionPeople = [...new Map([
      ...chatMentions,
      ...presenceEntries,
    ].filter((person) => person?.addr && person.addr !== selfAddr && containsRadioMention(text, person.name))
      .map((person) => [person.addr, person])).values()].slice(0, 20);
    const targets = mentionPeople.map((person) => person.addr);
    const mentionNoticeId = `${selfAddr}:${Date.now().toString(36)}:${Math.random().toString(36).slice(2, 8)}`;
    if (songRequest) {
      sendAction({ type: 'radioSongRequest', ...songRequest, name: displayName });
    }
    sendAction({
      type: 'radioChat', text: chatText, name: displayName, mentions: targets,
      mentionNames: mentionPeople.map((person) => ({ addr: person.addr, name: person.name })),
      mentionNoticeId,
    });
    targets.forEach((targetAddr) => {
      try {
        realtime?.send({
          type: 'radioMentionNotice', roomId: RADIO_ROOM_ID, targetAddr,
          senderName: displayName, text: chatText.slice(0, 140), noticeId: mentionNoticeId,
        });
      } catch { /* The shared chat message remains visible if realtime is unavailable. */ }
    });
    setChatDraft('');
    setChatMentions([]);
    setNotice(songRequest ? `Pedido de «${songRequest.title}» añadido a la cola y publicado en el chat.` : '');
  }

  function toggleVoiceRequest() {
    if (!roomReady) return;
    const active = !mine;
    if (active && !state.onAir) {
      setUserMicNotice('DAME VOZ estará disponible cuando el admin o un DJ active la emisión.');
      return;
    }
    sendAction({ type: 'radioVoiceRequest', active, name: displayName });
    setUserMicNotice(active ? 'Petición enviada. Espera a que el DJ te autorice.' : 'Petición de voz cancelada.');
    setVoiceNotice(active ? 'Petición de voz enviada al DJ.' : 'Petición de voz cancelada.');
  }

  function requestSingVoice() {
    if (state.contestMode !== 'sing' || singSession?.status === 'active') return;
    sendAction({ type: 'radioSingRequest', active: !mySingRequest, name: displayName });
  }

  function startSingSession() {
    if (!hostControlsVisible || state.contestMode !== 'sing' || !state.onAir || !selectedSinger
      || singSession?.status === 'active') return;
    const sessionId = `${selfAddr}:${Date.now().toString(36)}:${Math.random().toString(36).slice(2, 8)}`;
    sendAction({
      type: 'radioSingStart', sessionId,
      singerAddr: selectedSinger.addr, singerName: selectedSinger.name,
    });
    setQuizNotice(`Turno de Canta un chin iniciado para ${selectedSinger.name}.`);
  }

  function startRadioQuestion(event) {
    event.preventDefault();
    if (!canHost || !roomReady) return;
    const text = String(quizQuestionDraft || '').trim().slice(0, 240);
    const answers = String(quizAnswerDraft || '').split('|').map((answer) => answer.trim()).filter(Boolean).slice(0, 8);
    const prizeType = quizPrizeType === 'item' ? 'item' : 'points';
    const points = Math.floor(Number(quizPointsDraft));
    const prizeItem = raffleItems.find((item) => item.id === quizPrizeItemId) || null;
    const durationSeconds = Math.floor(Number(quizDurationDraft));
    if (!text || !answers.length
      || (prizeType === 'points' && (!Number.isInteger(points) || points < 1 || points > 5000))
      || (prizeType === 'item' && (!isAdmin || !prizeItem))
      || !Number.isInteger(durationSeconds) || durationSeconds < 5 || durationSeconds > 300) {
      setQuizNotice(prizeType === 'item'
        ? 'Escribe la pregunta, la respuesta correcta y elige un artículo disponible; el premio de artículos es solo para admin.'
        : 'Escribe la pregunta y respuesta, un premio de 1 a 5000 puntos y un tiempo de 5 a 300 segundos.');
      return;
    }
    sendAction({
      type: 'radioQuestionStart',
      id: `${selfAddr}:${Date.now().toString(36)}:${Math.random().toString(36).slice(2, 7)}`,
      text,
      answers,
      prizeType,
      prizeItemId: prizeType === 'item' ? prizeItem.id : '',
      points: prizeType === 'points' ? points : 0,
      durationSeconds,
    });
    setQuizQuestionDraft('');
    setQuizAnswerDraft('');
    setQuizNotice(prizeType === 'item'
      ? `Concurso publicado. La primera persona que responda correctamente ganará ${prizeItem.name}; su nick aparecerá para entregarlo.`
      : 'Concurso publicado. La primera respuesta correcta gana los puntos anunciados.');
  }

  function submitRadioQuizAnswer(event) {
    event.preventDefault();
    const answer = String(quizAnswerInput || '').trim().slice(0, 120);
    if (!roomReady || !quizQuestion?.active || !answer || (canHost && !previewAsUser)) return;
    const attemptId = `${selfAddr}:${Date.now().toString(36)}:${Math.random().toString(36).slice(2, 7)}`;
    sendAction({ type: 'radioQuizAnswer', questionId: quizQuestion.id, attemptId, answer, name: displayName, previewAsUser: canHost && previewAsUser });
    setQuizAnswerInput('');
    setQuizNotice('Respuesta enviada. Espera la decisión del DJ.');
  }

  function awardQuizPoints(playerAddr) {
    if (!canHost || !roomReady || !quizQuestion?.active) return;
    sendAction({ type: 'radioQuizAward', questionId: quizQuestion.id, playerAddr });
    setQuizNotice('Premio enviado al marcador del concurso.');
  }

  function closeRadioQuestion() {
    if (!quizQuestion?.active || !canHost || !roomReady) return;
    sendAction({ type: 'radioQuestionClose', questionId: quizQuestion.id });
    setQuizNotice('Concurso cerrado sin ganador.');
  }

  useEffect(() => {
    setQuizAnswerInput('');
    setQuizNotice('');
    setWinnerNotice(null);
  }, [quizQuestion?.id]);

  useEffect(() => {
    if (!quizQuestion?.active && !state.currentSong?.endsAt && !state.currentSong?.durationMs
      && singSession?.status !== 'active') return undefined;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [quizQuestion?.id, quizQuestion?.active, state.currentSong?.id, state.currentSong?.endsAt,
    state.currentSong?.durationMs, state.currentSong?.startedAt,
    singSession?.id, singSession?.status, singSession?.deadline]);

  useEffect(() => {
    if (singSession?.status !== 'active' || !singSession.id || !Number(singSession.deadline)) return undefined;
    const finish = () => sendAction({ type: 'radioSingFinish', sessionId: singSession.id });
    const timer = window.setTimeout(finish, Math.max(0, Number(singSession.deadline) - Date.now()));
    return () => window.clearTimeout(timer);
  }, [singSession?.id, singSession?.status, singSession?.deadline]);

  useEffect(() => {
    if (singSession?.status === 'finished' && singSession.singerAddr === selfAddr && micBroadcasting) {
      stopVoiceBroadcast();
      setVoiceNotice('Terminó el turno de Canta un chin.');
    }
  }, [singSession?.id, singSession?.status, singSession?.singerAddr, selfAddr, micBroadcasting]);

  // Every peer may propose the end of the current three-minute song slot.
  // The reducer accepts only the matching, expired track and advances FIFO.
  useEffect(() => {
    const current = state.currentSong;
    const track = djTracks.find((item) => item.id === current?.id);
    const audio = djAudioRef.current;
    const adminDjCanPlay = canHost && current?.startedBy === selfAddr;
    const autoDjCanPlay = !!current?.autoDj && current.startedBy === selfAddr;
    if ((!adminDjCanPlay && !autoDjCanPlay) || !current?.id || current.id !== localPlaybackId
      || !track || !audio || startedLocalSongRef.current === current.id) return;
    startedLocalSongRef.current = current.id;
    audio.src = track.url;
    audio.load();
    const playback = audio.play();
    if (playback && typeof playback.catch === 'function') playback.catch(() => {
      setNotice('El navegador bloqueó la reproducción; pulsa reproducir en tu lista de DJ.');
      startedLocalSongRef.current = '';
    });
  }, [canHost, state.currentSong?.id, state.currentSong?.autoDj, state.currentSong?.startedBy, localPlaybackId, djTracks, autoDjPlaylist, selfAddr]);

  // Share the local track duration so every Radio client can show the same remaining-time clock.
  useEffect(() => {
    const current = state.currentSong;
    const track = djTracks.find((item) => item.id === current?.id)
      || autoDjPlaylist.find((item) => item.id === current?.id);
    const audio = djAudioRef.current;
    if (!current?.id || current.startedBy !== selfAddr || current.id !== localPlaybackId || !track || !audio) return undefined;
    const publishDuration = () => {
      const duration = Number(audio.duration);
      if (!Number.isFinite(duration) || duration <= 0) return;
      const durationMs = Math.round(duration * 1000);
      if (Number(current.durationMs) === durationMs) return;
      sendAction({ type: 'radioSongDuration', songId: current.id, durationMs });
    };
    audio.addEventListener('loadedmetadata', publishDuration);
    if (audio.readyState >= 1) publishDuration();
    return () => audio.removeEventListener('loadedmetadata', publishDuration);
  }, [state.currentSong?.id, state.currentSong?.startedBy, state.currentSong?.durationMs,
    localPlaybackId, djTracks, autoDjPlaylist, selfAddr]);

  // Capture the DJ's local audio file and relay small realtime chunks to the room.
  // The durable update log only carries song metadata; audio remains ephemeral.
  useEffect(() => {
    const current = state.currentSong;
    const track = djTracks.find((item) => item.id === current?.id)
      || autoDjPlaylist.find((item) => item.id === current?.id);
    const audio = djAudioRef.current;
    const adminDjCanServe = canHost && current?.startedBy === selfAddr;
    const autoDjCanServe = !!current?.autoDj && current.startedBy === selfAddr;
    if ((!adminDjCanServe && !autoDjCanServe) || !current?.id || current.id !== localPlaybackId || !track || !audio
      || typeof (window.AudioContext || window.webkitAudioContext) !== 'function' || typeof realtime?.sendBytes !== 'function') return undefined;

    let cancelled = false;
    let recorder = null;
    let capturedStream = null;
    let streamInfo = null;
    const beginCapture = async () => {
      try {
        if (audio.paused) await audio.play();
        capturedStream = captureRadioElementAudio(audio);
        streamInfo = { songId: current.id, chunks: [], relay: null, pcm: false, mime: '' };
        outgoingRadioRef.current = streamInfo;
        const rememberAndSendPacket = (packet) => {
          if (cancelled || outgoingRadioRef.current !== streamInfo) return;
          streamInfo.chunks.push(packet);
          if (streamInfo.chunks.length > 24) streamInfo.chunks.shift();
          try { realtime.sendBytes(packet); }
          catch { setNotice('Se interrumpió el envío de audio de la canción.'); }
        };
        const mediaTypes = ['audio/webm;codecs=opus', 'audio/ogg;codecs=opus', 'audio/mp4'];
        const preferredMediaType = typeof MediaRecorder === 'function' && window.MediaSource
          ? mediaTypes.find((type) => MediaRecorder.isTypeSupported?.(type)
            && (!window.MediaSource.isTypeSupported || window.MediaSource.isTypeSupported(type))) || ''
          : '';
        try {
          // Prefer PCM for music as for the working microphone path. This avoids
          // relying on MediaSource to append browser-specific MediaRecorder chunks.
          streamInfo.pcm = true;
          streamInfo.relay = startPcmRelay(capturedStream, {
            channel: 'music', streamId: current.id, realtime,
            onPacket: (packet) => {
              if (cancelled || outgoingRadioRef.current !== streamInfo) return;
              // PCM is broadcast live and should not be replayed from an old buffer
              // when a listener joins. Keep the short replay buffer for MediaRecorder only.
            },
            onError: (message) => { if (!cancelled) setNotice(message); },
          });
          realtime.send({ type: 'radioAudioStart', roomId: RADIO_ROOM_ID, songId: current.id, sender: selfAddr, pcm: true, replay: false });
        } catch (pcmError) {
          streamInfo.relay?.stop();
          streamInfo.relay = null;
          if (typeof MediaRecorder !== 'function') throw pcmError;
          const supportedType = preferredMediaType || mediaTypes.find((type) => MediaRecorder.isTypeSupported?.(type)) || '';
          recorder = supportedType ? new MediaRecorder(capturedStream, { mimeType: supportedType }) : new MediaRecorder(capturedStream);
          streamInfo.pcm = false;
          streamInfo.mime = recorder.mimeType || supportedType;
          if (!streamInfo.mime) throw new Error('No hay un formato compatible para transmitir la canción.');
          recorder.ondataavailable = (event) => {
            if (!event.data?.size || cancelled) return;
            outgoingRadioSendChainRef.current = outgoingRadioSendChainRef.current.then(async () => {
              const bytes = new Uint8Array(await event.data.arrayBuffer());
              if (cancelled || outgoingRadioRef.current !== streamInfo) return;
              makeRadioAudioPackets(current.id, '', bytes).forEach(rememberAndSendPacket);
            }).catch(() => {});
          };
          recorder.onerror = () => { if (!cancelled) setNotice('El DJ no pudo transmitir esta canción desde su navegador.'); };
          recorder.start(250);
          realtime.send({ type: 'radioAudioStart', roomId: RADIO_ROOM_ID, songId: current.id,
            sender: selfAddr, pcm: false, mime: streamInfo.mime, replay: false });
          setNotice('Reproduciendo y compartiendo audio con el formato compatible del navegador.');
        }
      } catch (error) {
        if (!cancelled) setNotice(String(error?.message || 'No se pudo compartir el audio del DJ.'));
      }
    };
    beginCapture();
    return () => {
      cancelled = true;
      if (outgoingRadioRef.current?.songId === current.id) outgoingRadioRef.current = null;
      streamInfo?.relay?.stop();
      if (recorder?.state === 'recording') {
        try { recorder.stop(); } catch { /* The recorder may already have stopped. */ }
      }
      // Keep the shared Web Audio destination stream alive: captureRadioElementAudio
      // reuses it for the next song, and stopping its track here silences all later tracks.
    };
  }, [canHost, state.currentSong?.id, state.currentSong?.autoDj, state.currentSong?.startedBy, localPlaybackId, djTracks, autoDjPlaylist, realtime, selfAddr]);

  // Listeners request the current stream. A request also replays this track's
  // buffered chunks so joining mid-song does not start with a broken fragment.
  useEffect(() => {
    if (!realtime) return undefined;
    return realtime.onMessage((message) => {
      if (!message || message.roomId !== RADIO_ROOM_ID) return;
      if (message.type === 'radioAnnouncementStart') {
        const sender = String(message._from || '');
        if (!sender || sender === selfAddr || (message.targetAddr && message.targetAddr !== selfAddr)
          || !message.streamId || !radioListening || !state.onAir || !isRadioHost(state, sender)) return;
        radioPcmNextTimesRef.current.announcement = 0;
        setIncomingAnnouncementStream({ streamId: String(message.streamId), sender, name: String(message.name || 'DJ') });
        setRadioListenNotice(`Anuncio de ${String(message.name || 'DJ')} en vivo.`);
        return;
      }
      if (message.type === 'radioAnnouncementStop') {
        if (incomingAnnouncementStream?.streamId === message.streamId) {
          setIncomingAnnouncementStream(null);
          radioPcmNextTimesRef.current.announcement = 0;
          setRadioListenNotice('Terminó el anuncio de Radio.');
        }
        return;
      }
      if (message.type === 'radioVoiceListenRequest') {
        const active = outgoingVoiceRef.current;
        const targetAddr = String(message.targetAddr || message._from || '');
        if (!active || !targetAddr || (message.streamId && message.streamId !== active.streamId)) return;
        try {
          realtime.send({ type: 'radioVoiceStart', roomId: RADIO_ROOM_ID, streamId: active.streamId,
            name: displayName, pcm: true, replay: true, targetAddr });
        } catch { /* The listener can request the stream again. */ }
        return;
      }
      if (message.type === 'radioVoiceStart') {
        const sender = String(message._from || '');
        if (!sender || sender === selfAddr || (message.targetAddr && message.targetAddr !== selfAddr)
          || !message.streamId || !authorizedVoiceSender(sender)) return;
        const stream = { streamId: String(message.streamId), sender, name: String(message.name || 'Jugador'), mime: String(message.mime || ''), pcm: message.pcm === true };
        setRemoteVoiceStatus({ streamId: stream.streamId, addr: sender, name: stream.name });
        if (!radioListening) return;
        voiceAudioQueueRef.current = [];
        voiceReadyRef.current = false;
        radioPcmNextTimesRef.current.voice = 0;
        setRemoteVoiceStream(stream);
        setVoiceNotice(`Conectado al micrófono de ${stream.name}.`);
        if (message.replay !== true) {
          try { realtime.send({ type: 'radioVoiceListenRequest', roomId: RADIO_ROOM_ID, streamId: stream.streamId, targetAddr: selfAddr }); }
          catch { /* A new listening request can retry. */ }
        }
        return;
      }
      if (message.type === 'radioVoiceStop') {
        if (remoteVoiceStatus?.streamId === message.streamId) setRemoteVoiceStatus(null);
        if (remoteVoiceStream?.streamId === message.streamId) {
          voiceReadyRef.current = false;
          voiceAudioQueueRef.current = [];
          setRemoteVoiceStream(null);
          setVoiceNotice('El micrófono dejó de transmitir.');
        }
        return;
      }
      if (message.type === 'radioAudioRequest' && canServeCurrentSong
        && message.songId === state.currentSong?.id) {
        const streamInfo = outgoingRadioRef.current;
        const targetAddr = String(message._from || '');
        if (!streamInfo || streamInfo.songId !== message.songId || !targetAddr) return;
        try {
          const chain = outgoingRadioSendChainRef.current.then(() => {
            // A PCM replay can make a new listener hear stale audio before the live stream.
            // MediaRecorder chunks remain buffered as a fallback for browsers using that path.
            const history = streamInfo.pcm === true ? [] : streamInfo.chunks.slice();
            realtime.send({ type: 'radioAudioStart', roomId: RADIO_ROOM_ID, songId: streamInfo.songId,
              sender: selfAddr, target: targetAddr, pcm: streamInfo.pcm === true,
              mime: streamInfo.mime || '', replay: true });
            history.forEach((packet) => realtime.sendBytes(packet));
          }).catch(() => {});
          outgoingRadioSendChainRef.current = chain;
        } catch { /* The listener can retry from its button. */ }
      }
      if (message.type === 'radioAudioStart' && message.songId === state.currentSong?.id
        && message.sender === state.currentSong?.startedBy
        && (message.replay !== true || String(message.target || '') === selfAddr) && radioListening) {
        listenerRadioReadyRef.current = true;
        listenerAudioQueueRef.current = [];
        radioPcmNextTimesRef.current.music = 0;
        setIncomingRadioStream({ songId: message.songId, mime: String(message.mime || ''), pcm: message.pcm === true });
        setRadioListenNotice('Conectado al audio en vivo del DJ.');
      }
    });
  }, [realtime, canServeCurrentSong, state.currentSong?.id, state.currentSong?.startedBy, state.onAir?.addr,
    state.sharedAdmins, state.djs, state.voiceGrants, selfAddr, radioListening, remoteVoiceStream?.streamId,
    remoteVoiceStatus?.streamId, incomingAnnouncementStream?.streamId, displayName, musicVolume]);

  useEffect(() => {
    if (!radioListening) {
      voiceReadyRef.current = false;
      voiceAudioQueueRef.current = [];
      setRemoteVoiceStream(null);
      setIncomingAnnouncementStream(null);
      radioPcmNextTimesRef.current.announcement = 0;
      return undefined;
    }
    try { realtime?.send({ type: 'radioVoiceListenRequest', roomId: RADIO_ROOM_ID, targetAddr: selfAddr }); }
    catch { setVoiceNotice('No se pudo conectar con el audio de voz de la sala.'); }
  }, [radioListening, realtime, selfAddr]);

  useEffect(() => {
    if (micBroadcasting && !mayBroadcastVoice) stopVoiceBroadcast();
  }, [micBroadcasting, mayBroadcastVoice]);

  useEffect(() => {
    if (remoteVoiceStatus && !authorizedVoiceSender(remoteVoiceStatus.addr)) setRemoteVoiceStatus(null);
    if (!remoteVoiceStream || !authorizedVoiceSender(remoteVoiceStream.sender)) {
      if (remoteVoiceStream) {
        voiceReadyRef.current = false;
        voiceAudioQueueRef.current = [];
        setRemoteVoiceStream(null);
      }
    }
  }, [remoteVoiceStatus?.streamId, remoteVoiceStream?.streamId, state.onAir?.addr, state.voiceGrants]);

  useEffect(() => {
    const songId = state.currentSong?.id;
    if (!radioListening || !songId || incomingRadioStream?.songId === songId) return undefined;
    listenerRadioReadyRef.current = false;
    listenerAudioQueueRef.current = [];
    setIncomingRadioStream(null);
    const requestStream = () => {
      try {
        realtime?.send({ type: 'radioAudioRequest', roomId: RADIO_ROOM_ID, songId });
        setRadioListenNotice('Solicitando el audio al DJ…');
      } catch {
        setRadioListenNotice('No se pudo conectar con la sala de audio.');
      }
    };
    requestStream();
    const retry = window.setInterval(requestStream, 1_000);
    return () => window.clearInterval(retry);
  }, [radioListening, state.currentSong?.id, realtime, incomingRadioStream?.songId]);

  useEffect(() => {
    if (!realtime) return undefined;
    return realtime.onBytes((packet) => {
      if (!radioListening) return;
      const bytes = packet instanceof Uint8Array ? packet : new Uint8Array(packet);
      const lineEnd = bytes.indexOf(10);
      if (lineEnd < 0) return;
      const header = new TextDecoder().decode(bytes.subarray(0, lineEnd));
      const chunk = bytes.subarray(lineEnd + 1);
      if (!chunk.length) return;

      if (header.startsWith(RADIO_PCM_PACKET_PREFIX)) {
        const parts = header.slice(RADIO_PCM_PACKET_PREFIX.length).split('|');
        const channel = parts[0];
        const streamId = parts[1];
        let target = '';
        try { target = decodeURIComponent(parts[2] || ''); } catch { return; }
        if ((target && target !== selfAddr) || !radioPcmContextRef.current) return;
        if (channel === 'announcement') {
          if (streamId !== incomingAnnouncementStream?.streamId
            || !isRadioHost(state, incomingAnnouncementStream?.sender)
            || !state.onAir || !radioListening) return;
          playPcmPacket(radioPcmContextRef.current, radioPcmNextTimesRef.current, 'announcement', chunk, musicVolume);
          return;
        }
        if (channel === 'voice') {
          if (streamId !== remoteVoiceStream?.streamId || !authorizedVoiceSender(remoteVoiceStream?.sender)) return;
        } else if (channel === 'music') {
          if (incomingAnnouncementStream?.streamId || streamId !== state.currentSong?.id || !listenerRadioReadyRef.current) return;
        } else return;
        playPcmPacket(radioPcmContextRef.current, radioPcmNextTimesRef.current, channel, chunk, channel === 'voice' ? 0.95 : musicVolume);
        return;
      }

      if (header.startsWith(RADIO_VOICE_PACKET_PREFIX)) {
        const parts = header.slice(RADIO_VOICE_PACKET_PREFIX.length).split('|');
        if (parts[0] !== remoteVoiceStream?.streamId || !authorizedVoiceSender(remoteVoiceStream?.sender)) return;
        let target = '';
        try { target = decodeURIComponent(parts[1] || ''); } catch { return; }
        if (target && target !== selfAddr) return;
        voiceAudioQueueRef.current.push(chunk);
        const sourceBuffer = voiceSourceBufferRef.current;
        if (!sourceBuffer || sourceBuffer.updating) return;
        const next = voiceAudioQueueRef.current.shift();
        if (next) {
          try { sourceBuffer.appendBuffer(next); }
          catch { voiceAudioQueueRef.current.unshift(next); }
        }
        return;
      }

      if (!header.startsWith(RADIO_AUDIO_PACKET_PREFIX) || !listenerRadioReadyRef.current || !state.currentSong?.id) return;
      const parts = header.slice(RADIO_AUDIO_PACKET_PREFIX.length).split('|');
      if (parts[0] !== state.currentSong.id) return;
      let target = '';
      try { target = decodeURIComponent(parts[1] || ''); } catch { return; }
      if (target && target !== selfAddr) return;
      listenerAudioQueueRef.current.push(chunk);
      const sourceBuffer = listenerSourceBufferRef.current;
      if (!sourceBuffer || sourceBuffer.updating) return;
      const next = listenerAudioQueueRef.current.shift();
      if (next) {
        try { sourceBuffer.appendBuffer(next); }
        catch { listenerAudioQueueRef.current.unshift(next); }
      }
    });
  }, [realtime, radioListening, state.currentSong?.id, state.currentSong?.startedBy, state.onAir?.addr, state.voiceGrants,
    remoteVoiceStream?.streamId, incomingAnnouncementStream?.streamId, selfAddr, musicVolume]);

  useEffect(() => {
    if (!radioListening || !incomingRadioStream?.mime || !listenerAudioRef.current) return undefined;
    const audio = listenerAudioRef.current;
    const MediaSourceType = window.MediaSource;
    if (!MediaSourceType || (MediaSourceType.isTypeSupported && !MediaSourceType.isTypeSupported(incomingRadioStream.mime))) {
      setRadioListenNotice('Este navegador no admite el formato de audio en vivo del DJ.');
      return undefined;
    }
    const mediaSource = new MediaSourceType();
    const objectUrl = URL.createObjectURL(mediaSource);
    listenerObjectUrlRef.current = objectUrl;
    listenerMediaSourceRef.current = mediaSource;
    listenerSourceBufferRef.current = null;
    audio.src = objectUrl;
    const flushQueue = () => {
      const sourceBuffer = listenerSourceBufferRef.current;
      if (!sourceBuffer || sourceBuffer.updating || !listenerAudioQueueRef.current.length) return;
      try { sourceBuffer.appendBuffer(listenerAudioQueueRef.current.shift()); }
      catch { /* updateend will retry after the current media segment finishes. */ }
    };
    const onSourceOpen = () => {
      try {
        const sourceBuffer = mediaSource.addSourceBuffer(incomingRadioStream.mime);
        sourceBuffer.mode = 'sequence';
        sourceBuffer.addEventListener('updateend', flushQueue);
        listenerSourceBufferRef.current = sourceBuffer;
        flushQueue();
        audio.volume = musicVolume;
        const playback = audio.play();
        if (playback && typeof playback.catch === 'function') playback.catch(() => {
          setRadioListenNotice('Pulsa reproducir en el control de audio para empezar a escuchar.');
        });
        setRadioListenNotice('Conectado al audio en vivo del DJ.');
      } catch {
        setRadioListenNotice('No se pudo iniciar el reproductor de audio en vivo.');
      }
    };
    mediaSource.addEventListener('sourceopen', onSourceOpen, { once: true });
    return () => {
      mediaSource.removeEventListener('sourceopen', onSourceOpen);
      listenerSourceBufferRef.current = null;
      listenerMediaSourceRef.current = null;
      audio.pause();
      audio.removeAttribute('src');
      audio.load();
      if (listenerObjectUrlRef.current) URL.revokeObjectURL(listenerObjectUrlRef.current);
      listenerObjectUrlRef.current = '';
    };
  }, [radioListening, incomingRadioStream?.songId, incomingRadioStream?.mime]);

  useEffect(() => {
    if (!radioListening || !remoteVoiceStream?.mime || !voiceAudioRef.current) return undefined;
    const audio = voiceAudioRef.current;
    const MediaSourceType = window.MediaSource;
    if (!MediaSourceType || (MediaSourceType.isTypeSupported && !MediaSourceType.isTypeSupported(remoteVoiceStream.mime))) {
      setVoiceNotice('Este navegador no admite el formato de audio del micrófono.');
      return undefined;
    }
    const mediaSource = new MediaSourceType();
    const objectUrl = URL.createObjectURL(mediaSource);
    voiceObjectUrlRef.current = objectUrl;
    voiceMediaSourceRef.current = mediaSource;
    voiceSourceBufferRef.current = null;
    audio.src = objectUrl;
    const flushQueue = () => {
      const sourceBuffer = voiceSourceBufferRef.current;
      if (!sourceBuffer || sourceBuffer.updating || !voiceAudioQueueRef.current.length) return;
      try { sourceBuffer.appendBuffer(voiceAudioQueueRef.current.shift()); }
      catch { /* updateend will retry once the browser is ready for another chunk. */ }
    };
    const onSourceOpen = () => {
      try {
        const sourceBuffer = mediaSource.addSourceBuffer(remoteVoiceStream.mime);
        sourceBuffer.mode = 'sequence';
        sourceBuffer.addEventListener('updateend', flushQueue);
        voiceSourceBufferRef.current = sourceBuffer;
        voiceReadyRef.current = true;
        flushQueue();
        audio.volume = musicVolume;
        const playback = audio.play();
        if (playback && typeof playback.catch === 'function') playback.catch(() => {
          setVoiceNotice('Pulsa reproducir en el control de audio para escuchar el micrófono.');
        });
        setVoiceNotice(`Escuchando a ${remoteVoiceStream.name}.`);
      } catch {
        setVoiceNotice('No se pudo iniciar el audio del micrófono.');
      }
    };
    mediaSource.addEventListener('sourceopen', onSourceOpen, { once: true });
    return () => {
      voiceReadyRef.current = false;
      mediaSource.removeEventListener('sourceopen', onSourceOpen);
      voiceSourceBufferRef.current = null;
      voiceMediaSourceRef.current = null;
      voiceAudioQueueRef.current = [];
      audio.pause();
      audio.removeAttribute('src');
      audio.load();
      if (voiceObjectUrlRef.current) URL.revokeObjectURL(voiceObjectUrlRef.current);
      voiceObjectUrlRef.current = '';
    };
  }, [radioListening, remoteVoiceStream?.streamId, remoteVoiceStream?.mime]);

  useEffect(() => {
    if (radioListening) return;
    listenerRadioReadyRef.current = false;
    listenerAudioQueueRef.current = [];
    setIncomingRadioStream(null);
  }, [radioListening]);

  useEffect(() => {
    if (!hostControlsVisible || state.currentSong || !autoAdvanceRequestId) return;
    if (songs[0]?.id !== autoAdvanceRequestId) return;
    const track = djTracks.find((item) => item.id === autoAdvanceRequestId);
    if (!track) {
      setAutoAdvanceRequestId('');
      setNotice('La siguiente canción no está en tu lista de DJ; agrégale su archivo para reproducirla.');
      return;
    }
    setAutoAdvanceRequestId('');
    startedLocalSongRef.current = '';
    setLocalPlaybackId(track.id);
    sendAction({ type: 'radioSongStart', songId: track.id, name: displayName });
  }, [hostControlsVisible, state.currentSong?.id, songs[0]?.id, autoAdvanceRequestId, djTracks]);

  useEffect(() => {
    if (!quizQuestion?.active || !Number(quizQuestion.deadline)) return undefined;
    const questionId = quizQuestion.id;
    const timer = window.setTimeout(() => {
      sendAction({ type: 'radioQuestionTimeout', questionId });
    }, Math.max(0, Number(quizQuestion.deadline) - Date.now()));
    return () => window.clearTimeout(timer);
  }, [quizQuestion?.id, quizQuestion?.active, quizQuestion?.deadline]);

  useEffect(() => {
    const winner = quizQuestion?.winner;
    if (!quizQuestion?.id || quizQuestion.active || !winner) return undefined;
    const questionId = quizQuestion.id;
    const clearResult = () => sendAction({ type: 'radioQuestionClear', questionId });
    const timer = window.setTimeout(clearResult, Math.max(0, (Number(winner.at) || 0) + 5_000 - Date.now()));
    return () => window.clearTimeout(timer);
  }, [quizQuestion?.id, quizQuestion?.active, quizQuestion?.winner?.at]);

  useEffect(() => {
    const winner = quizQuestion?.winner;
    if (!winner?.questionId) return undefined;
    const noticeId = `${winner.questionId}:${winner.addr}:${winner.at || 0}`;
    if (seenWinnerRef.current === noticeId) return undefined;
    seenWinnerRef.current = noticeId;
    const age = Date.now() - (Number(winner.at) || 0);
    // A replayed old result is shared history, not a new pop-up notification.
    if (!winner.at || age < 0 || age > 8_000) return undefined;
    setWinnerNotice(winner);
    const timer = window.setTimeout(() => {
      setWinnerNotice((current) => current?.questionId === winner.questionId ? null : current);
    }, 5_000);
    return () => window.clearTimeout(timer);
  }, [quizQuestion?.winner?.questionId, quizQuestion?.winner?.addr, quizQuestion?.winner?.at]);

  useEffect(() => {
    try { window.localStorage.setItem('trivia-radio-chat-font-step-v1', String(chatFontStep)); }
    catch { /* Keep the selected size for this page session if storage is unavailable. */ }
  }, [chatFontStep]);

  useEffect(() => {
    try { window.localStorage.setItem('radio-music-volume', String(musicVolume)); }
    catch { /* El volumen sigue aplicado durante esta sesión. */ }
    if (djAudioRef.current) djAudioRef.current.volume = musicVolume;
    if (listenerAudioRef.current) listenerAudioRef.current.volume = musicVolume;
    if (voiceAudioRef.current) voiceAudioRef.current.volume = musicVolume;
  }, [musicVolume, djTracks.length, autoDjPlaylist.length]);

  useEffect(() => {
    const audio = djAudioRef.current;
    if (!audio) return;
    const current = state.currentSong;
    const ownsCurrentTrack = !!current?.id && current.startedBy === selfAddr
      && current.id === localPlaybackId;
    if (micBroadcasting) {
      if (ownsCurrentTrack && !audio.paused) {
        musicPausedForMicRef.current = true;
        audio.pause();
      }
      return;
    }
    if (!musicPausedForMicRef.current) return;
    musicPausedForMicRef.current = false;
    if (!ownsCurrentTrack || !audio.paused || !audio.currentSrc) return;
    audio.volume = musicVolume;
    const playback = audio.play();
    if (playback && typeof playback.catch === 'function') playback.catch(() => {
      setNotice('No se pudo reanudar la música. Pulsa reproducir en la playlist privada.');
    });
  }, [micBroadcasting, state.currentSong?.id, state.currentSong?.startedBy, localPlaybackId, musicVolume]);

  return html`<section class=${`question-card radio-card ${hostControlsVisible ? '' : 'radio-card-user-view'}`} aria-label="Sala de radio Un Chin de Radio" style=${{ '--color-radio-voice': roomColor }}>
    <header class="radio-heading">
      <div class="radio-heading-copy">
        <div class=${`radio-title-row ${canPreviewAsUser && !adminPreview && previewAsUser ? 'radio-title-row-user-preview' : ''}`}>
          <strong>UN CHIN DE RADIO</strong>
          ${canPreviewAsUser && !adminPreview && html`<button type="button" class="radio-preview-button" aria-pressed=${previewAsUser} aria-label=${previewAsUser ? 'Volver al modo DJ' : 'Activar modo usuario'} onClick=${(event) => { event.preventDefault(); event.stopPropagation(); if (isAdmin || isDj) setPreviewAsUserLocal((current) => !current); }}>${previewAsUser ? 'MODO DJ' : 'MODO USUARIO'}</button>`}
          ${canPreviewAsUser && !adminPreview && previewAsUser && html`<div class="radio-room-widget radio-preview-room-widget">
            <button type="button" class="radio-room-button" aria-expanded=${roomOpen} aria-controls="radio-room-popover" onClick=${() => setRoomOpen((open) => !open)}>EN SALA <strong>${presenceEntries.length}</strong></button>
            <section class="radio-room-popover" id="radio-room-popover" role="region" aria-label="Personas en Un Chin de Radio" hidden=${!roomOpen}>
              <strong>EN SALA · UN CHIN DE RADIO</strong>
              <div class="radio-room-list">
                ${presenceEntries.length ? presenceEntries.map((person) => html`
                  <div key=${person.addr} style=${{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '6px' }}>
                    <button type="button" class="profile-link" style=${nameStyleFor(person.addr)} title=${`Ver perfil de ${person.name}`} onClick=${() => onOpenProfile(person.addr, person.name)}>${person.name}${person.addr === selfAddr ? ' · tú' : ''}${isAppAdmin(person.addr, state.sharedAdmins) ? ' · ADMIN' : assignedDjs[person.addr] ? ' · DJ' : ''}</button>
                  </div>
                `) : html`<span class="radio-empty">Actualizando la lista de sala…</span>`}
              </div>
            </section>
          </div>`}
          ${hostControlsVisible ? html`<div class="radio-dj-audio-actions">
            <button type="button" class=${`radio-live-badge radio-live-toggle ${radioIsOn ? 'is-active' : 'is-off'}`} aria-pressed=${radioIsOn} aria-label=${radioIsOn ? 'RADIO ON' : 'RADIO OFF'} title=${radioIsOn ? 'RADIO ON' : 'RADIO OFF'} disabled=${!roomReady || (!!state.onAir && state.onAir.addr !== selfAddr && !isDj && !isAdmin)} onClick=${toggleRadioOnAir}>${radioIsOn ? 'RADIO ON' : 'RADIO OFF'}</button>
            ${marqueeDj && html`<div class="radio-on-air-marquee radio-on-air-marquee-admin" role="status" aria-label=${`Un Chin de Radio · DJ ${marqueeDj.name || 'DJ'} · ${marqueeStatus.toLocaleLowerCase('es')}`}><div class="radio-on-air-marquee-track" aria-hidden="true"><span>UN CHIN DE RADIO · DJ <span style=${nameStyleFor(marqueeDj.addr)}>${marqueeDj.name || 'DJ'}</span> · ${marqueeStatus}</span><span>UN CHIN DE RADIO · DJ <span style=${nameStyleFor(marqueeDj.addr)}>${marqueeDj.name || 'DJ'}</span> · ${marqueeStatus}</span></div></div>`}
            <button type="button" class=${`radio-dj-mic-button ${micBroadcasting ? 'is-live' : ''} ${voiceStarting ? 'is-pending' : ''}`} aria-pressed=${micBroadcasting} aria-label=${micBroadcasting ? 'Apagar voz DJ' : voiceStarting ? 'Esperando permiso del micrófono' : 'Activar voz DJ'} title=${state.onAir?.addr === selfAddr ? (micBroadcasting ? 'Pulsa para apagar solo VOZ DJ; Radio ON/OFF es independiente' : 'Pulsa para activar VOZ DJ; Radio ON/OFF es independiente') : state.onAir ? `Emisión ocupada por ${state.onAir.name || 'otro DJ'}` : 'Activa RADIO ON antes de encender el micrófono'} disabled=${!roomReady || voiceStarting} onClick=${toggleHostMicrophone}>🎙 ${micBroadcasting ? 'VOZ DJ · APAGAR' : voiceStarting ? 'SOLICITANDO MICRÓFONO…' : 'VOZ DJ'}</button>
            ${radioIsOn && html`<div class="radio-room-effects-widget">
              <button type="button" class="radio-room-effects-toggle" aria-expanded=${roomEffectsOpen} aria-controls="radio-room-effects-popover" aria-label="Abrir efectos para toda la sala" title="Efectos de sonido para toda la sala" onClick=${() => setRoomEffectsOpen((open) => !open)}>✦</button>
              ${roomEffectsOpen && html`<section class="radio-room-effects-panel radio-room-effects-popover" id="radio-room-effects-popover" aria-label="Efectos de sonido para toda la sala">
                <div class="radio-room-effects-heading"><strong>EFECTOS Y SONIDOS PARA TODA LA SALA</strong><span>Toca un efecto o sonido; las personas conectadas a Radio lo verán u oirán.</span></div>
                <div class="radio-room-effects-grid">
                  ${RADIO_ROOM_EFFECTS.map((effect) => html`<button type="button" class="radio-room-effect-button" onClick=${() => { sendRoomEffect(effect.id); setRoomEffectsOpen(false); }} key=${effect.id}>
                    <span aria-hidden="true">${effect.emoji}</span><strong>${effect.label}</strong>
                  </button>`)}
                  ${djAccessories.filter((item) => item.kind === 'sound' && item.soundId).map((accessory) => html`
                    <button type="button" class="radio-room-effect-button radio-dj-shared-sound" title=${`Reproducir ${accessory.label} para la sala`} onClick=${() => playDjAccessorySound(accessory)} key=${accessory.id}>
                      <span aria-hidden="true">${accessory.symbol || '🔊'}</span><strong>${accessory.label}</strong>
                    </button>
                  `)}
                </div>
                ${hostControlsVisible && html`<details class="radio-dj-accessories-panel radio-dj-accessories-popover" aria-label="Elegir símbolo y nombre del DJ">
                  <summary class="radio-panel-fold-toggle">
                    <strong>ACCESORIOS PARA DJ</strong>
                    <span>Elegir y mostrar accesorio</span>
                    <span class="radio-panel-fold-icon" aria-hidden="true">+</span>
                  </summary>
                  <div class="radio-dj-accessories-heading"><span>El accesorio elegido aparece junto al nombre del DJ y en el chat.</span></div>
                  ${isAdmin && !previewAsUser && html`
                    <form class="radio-dj-accessory-form" onSubmit=${addDjAccessory}>
                      <label>SÍMBOLO
                        <input type="text" maxlength="8" value=${djAccessorySymbolDraft} placeholder="🎧" aria-label="Símbolo del accesorio DJ" onInput=${(event) => { setDjAccessorySymbolDraft(event.currentTarget.value); setDjAccessoryNotice(''); }} />
                      </label>
                      <label>NOMBRE DEL ACCESORIO
                        <input type="text" maxlength="28" value=${djAccessoryLabelDraft} placeholder="DJ estrella" aria-label="Nombre del accesorio DJ" onInput=${(event) => { setDjAccessoryLabelDraft(event.currentTarget.value); setDjAccessoryNotice(''); }} />
                      </label>
                      <button type="submit" disabled=${!djAccessorySymbolDraft.trim() || !djAccessoryLabelDraft.trim()}>AÑADIR ACCESORIO</button>
                      <span role="status">${djAccessoryNotice || 'Solo el administrador puede añadir accesorios compartidos.'}</span>
                    </form>
                  `}
                  <div class="radio-dj-accessory-options" role="group" aria-label="Elegir accesorio DJ">
                    <button type="button" class=${`radio-dj-accessory-option ${!state.djEquipped?.[selfAddr] ? 'is-selected' : ''}`} aria-pressed=${!state.djEquipped?.[selfAddr]} onClick=${() => equipDjAccessory('')}>
                      <span aria-hidden="true">○</span><strong>Sin accesorio</strong>
                    </button>
                    ${djAccessories.map((item) => html`<button type="button" class=${`radio-dj-accessory-option ${state.djEquipped?.[selfAddr] === item.id ? 'is-selected' : ''}`} aria-pressed=${state.djEquipped?.[selfAddr] === item.id} onClick=${() => equipDjAccessory(item.id)} key=${item.id}>
                      <span aria-hidden="true">${item.symbol}</span><strong>${item.label}${item.kind === 'sound' ? ' · SONIDO' : ''}</strong>
                    </button>`)}
                    ${!djAccessories.length && html`<span class="radio-dj-accessory-empty">Todavía no hay accesorios. El administrador puede añadirlos aquí.</span>`}
                  </div>
                  ${hostControlsVisible && equippedDjAccessory?.kind === 'sound' && html`<span class="radio-dj-accessory-note">Puedes reproducir «${equippedDjAccessory.label}» desde los botones de sonido de arriba.</span>`}
                  <span class="radio-dj-accessory-note" role="status">${djAccessoryNotice}</span>
                  <small class="radio-dj-accessory-note">Solo los administradores y DJs actualmente asignados pueden elegir y mostrar estos accesorios.</small>
                </details>`}
              </section>`}
            </div>`}

          </div>` : html`<span class=${`radio-live-badge ${state.onAir ? 'is-active' : 'is-off'}`} role="status" aria-label=${state.onAir ? `Radio ON, emite ${state.onAir.name || 'un DJ'}` : 'Radio OFF, no hay nadie emitiendo'}><i aria-hidden="true"></i>${state.onAir ? 'RADIO ON' : 'RADIO OFF'}</span>`}
        ${(!canHost || previewAsUser) && radioIsOn && currentVoiceStatus && html`<span class="radio-live-voice-tag" role="status" aria-live="polite">🎙 ${currentVoiceStatus.addr === state.onAir?.addr ? 'DJ' : currentVoiceStatus.name || 'USUARIO'} CON VOZ</span>`}
        </div>
        ${marqueeDj && !hostControlsVisible && html`<div class="radio-on-air-marquee" role="status" aria-label=${`Un Chin de Radio · DJ ${marqueeDj.name || 'DJ'} · ${marqueeStatus.toLocaleLowerCase('es')}`}>
          <div class="radio-on-air-marquee-track" aria-hidden="true">
            <span>UN CHIN DE RADIO · DJ <span style=${nameStyleFor(marqueeDj.addr)}>${marqueeDj.name || 'DJ'}</span> · ${marqueeStatus}</span>
            <span>UN CHIN DE RADIO · DJ <span style=${nameStyleFor(marqueeDj.addr)}>${marqueeDj.name || 'DJ'}</span> · ${marqueeStatus}</span>
          </div>
        </div>`}
      </div>
      <div class="radio-heading-actions">
        <div class="radio-effects-volume-widget">
          <button type="button" class="radio-room-button radio-effects-volume-toggle" aria-expanded=${effectsVolumeOpen} aria-controls="radio-effects-volume-popover" aria-label=${`Volumen local de efectos del DJ: ${Math.round(effectsVolume * 100)} por ciento`} onClick=${() => setEffectsVolumeOpen((open) => !open)}>🔊 EFECTOS ${Math.round(effectsVolume * 100)}%</button>
          ${effectsVolumeOpen && html`<section class="radio-effects-volume-popover" id="radio-effects-volume-popover" role="group" aria-label="Volumen personal de los efectos sonoros del DJ">
            <strong>VOLUMEN DE EFECTOS DEL DJ</strong>
            <label>Este ajuste solo cambia el volumen en tu dispositivo.
              <span>${Math.round(effectsVolume * 100)}%</span>
              <input type="range" min="0" max="100" step="1" value=${Math.round(effectsVolume * 100)} aria-label="Volumen local de los efectos sonoros del DJ" onInput=${(event) => setEffectsVolume(Number(event.currentTarget.value) / 100)} />
            </label>
          </section>`}
        </div>
        <div class="radio-color-widget">
          <button type="button" class="radio-room-button radio-color-toggle" aria-expanded=${roomColorOpen} aria-controls="radio-color-popover" onClick=${() => setRoomColorOpen((open) => !open)}>
            <span>COLOR</span><i style=${{ '--radio-swatch': roomColor }} aria-hidden="true"></i><span aria-hidden="true">⌄</span>
          </button>
          ${roomColorOpen && html`<section class="radio-color-popover" id="radio-color-popover" role="region" aria-label="Elegir color de la sala">
            ${RADIO_ROOM_COLORS.map((option) => html`<button type="button" class=${`radio-color-option ${roomColor === option.value ? 'is-selected' : ''}`} style=${{ '--radio-swatch': option.value }} aria-pressed=${roomColor === option.value} onClick=${() => {
              saveRadioRoomColor(resolvedColorKey, option.value);
              sendAction({ type: 'radioRoomColor', color: option.value });
              setRoomColor(option.value);
              setRoomColorOpen(false);
            }} key=${option.value}><i aria-hidden="true"></i><span>${option.label}</span></button>`)}
          </section>`}
        </div>
        ${radioIsOn && html`<button type="button" class=${`radio-listen-button ${radioListening ? 'is-listening' : ''}`} aria-pressed=${radioListening} disabled=${!roomReady || (!state.onAir && !radioListening)} title=${radioListening ? 'Dejar de escuchar' : state.onAir ? 'Escuchar la emisión de Radio' : 'Disponible cuando el admin o un DJ active la emisión'} onClick=${toggleRadioListening}>${radioListening ? 'DEJAR DE ESCUCHAR' : 'ESCUCHAR RADIO'}</button>`}
        ${(!canHost || previewAsUser) && radioIsOn && myMicGranted && html`<button type="button" class=${`radio-user-mic-button ${micBroadcasting ? 'is-live' : ''}`} aria-pressed=${micBroadcasting} onClick=${toggleGrantedMicrophone}>${micBroadcasting ? 'APAGAR MICRÓFONO' : 'ACTIVAR MICRÓFONO'}</button>`}
        ${(!canHost || previewAsUser) && radioIsOn && html`<div class="radio-user-mic-widget">
          <button type="button" class=${`radio-voice-button ${mine ? 'is-live' : ''}`} aria-pressed=${mine} disabled=${!roomReady || (!state.onAir && !mine)} title=${!state.onAir && !mine ? 'Disponible cuando el admin o un DJ active la emisión' : mine ? 'Cancelar petición de voz' : 'Pedir que te den voz'} onClick=${toggleVoiceRequest}>DAME VOZ${requests.length ? html`<span>${requests.length}</span>` : null}</button>
          ${userMicNotice && html`<span class="radio-user-mic-status radio-dj-mic-status" role="status" aria-live="polite">${userMicNotice}</span>`}
        </div>`}

        ${hostControlsVisible && radioIsOn && html`<div class="radio-mic-widget">
          <button type="button" class=${`radio-room-button radio-mic-toggle ${requests.length ? 'has-requests' : ''}`} aria-expanded=${micOpen} aria-controls="radio-mic-popover" aria-label="Gestionar peticiones de voz" onClick=${() => setMicOpen((open) => !open)}>PIDIÓ VOZ <strong>${requests.length}</strong></button>
          ${micOpen && html`<section class="radio-mic-popover" id="radio-mic-popover" role="region" aria-label="Permisos de micrófono">
            <strong>PETICIONES DE VOZ</strong>
            ${requests.length ? requests.map((request) => {
              const granted = !!state.voiceGrants?.[request.addr];
              return html`<div class="radio-mic-person" key=${request.addr}>
                <span><button type="button" class="profile-link" style=${nameStyleFor(request.addr)} title=${`Ver perfil de ${request.name}`} onClick=${() => onOpenProfile(request.addr, request.name)}>${request.name}${request.addr === selfAddr ? ' · tú' : ''}</button><small>${granted ? 'MICRÓFONO AUTORIZADO' : 'PIDE VOZ'}</small></span>
                <button type="button" class=${granted ? 'radio-admin-release' : 'radio-admin-claim'} onClick=${() => {
                  if (!granted && state.onAir && !radioListening) toggleRadioListening();
                  sendAction({ type: 'radioMicGrant', target: request.addr, active: !granted });
                }}>${granted ? 'RETIRAR' : 'DAR MIC'}</button>
              </div>`;
            }) : html`<span class="radio-mic-empty">Todavía no hay peticiones de voz.</span>`}
          </section>`}
        </div>`}
        ${isAdmin && !previewAsUser && html`<div class="radio-dj-assign-widget">
          <button type="button" class="radio-room-button radio-assign-dj-button" aria-expanded=${djAssignOpen} aria-controls="radio-dj-assign-popover" onClick=${() => setDjAssignOpen((open) => !open)}>ASIGNAR DJ</button>
          ${djAssignOpen && html`<section class="radio-room-popover radio-dj-assign-popover" id="radio-dj-assign-popover" role="region" aria-label="Asignar el único puesto de DJ">
            <strong>DJ ASIGNADO · ${Object.keys(assignedDjs).length ? Object.values(assignedDjs)[0]?.name || 'DJ' : 'NINGUNO'}</strong>
            <div class="radio-room-list">
              ${presenceEntries.filter((person) => person.addr !== adminAddr).map((person) => {
                const assigned = !!assignedDjs[person.addr];
                const anotherAssigned = Object.keys(assignedDjs).some((assignedAddr) => assignedAddr !== person.addr);
                return html`<div class="radio-dj-assign-person" key=${person.addr}>
                  <span style=${nameStyleFor(person.addr)}>${person.name}${person.addr === selfAddr ? ' · tú' : ''}</span>
                  <button type="button" class=${assigned ? 'radio-admin-release' : 'radio-admin-claim'} onClick=${() => assignDj(person)}>${assigned ? 'QUITAR DJ' : anotherAssigned ? 'REEMPLAZAR DJ' : 'ASIGNAR DJ'}</button>
                </div>`;
              })}
              ${!presenceEntries.some((person) => person.addr !== adminAddr) && html`<span class="radio-empty">No hay otros usuarios presentes en esta sala.</span>`}
            </div>
          </section>`}
        </div>`}
        ${!(canPreviewAsUser && !adminPreview && previewAsUser) && html`<div class="radio-room-widget">
          <button type="button" class="radio-room-button" aria-expanded=${roomOpen} aria-controls="radio-room-popover" onClick=${() => setRoomOpen((open) => !open)}>EN SALA <strong>${presenceEntries.length}</strong></button>
          <section class="radio-room-popover" id="radio-room-popover" role="region" aria-label="Personas en Un Chin de Radio" hidden=${!roomOpen}>
            <strong>EN SALA · UN CHIN DE RADIO</strong>
            <div class="radio-room-list">
              ${presenceEntries.length ? presenceEntries.map((person) => html`
                <div key=${person.addr} style=${{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '6px' }}>
                  <button type="button" class="profile-link" style=${nameStyleFor(person.addr)} title=${`Ver perfil de ${person.name}`} onClick=${() => onOpenProfile(person.addr, person.name)}>${person.name}${person.addr === selfAddr ? ' · tú' : ''}${isAppAdmin(person.addr, state.sharedAdmins) ? ' · ADMIN' : assignedDjs[person.addr] ? ' · DJ' : ''}</button>

                </div>
              `) : html`<span class="radio-empty">Actualizando la lista de sala…</span>`}
            </div>
            ${isAdmin && !previewAsUser && html`<small class="radio-admin-note">Solo tú puedes asignar o quitar DJs.</small>`}
          </section>
        </div>`}
      </div>
    </header>

    ${state.currentSong && html`<section class=${`radio-autodj-now-playing ${state.currentSong.privatePlaylist ? 'is-playlist' : 'is-requested'}`} aria-label=${state.currentSong.privatePlaylist ? 'Pista actual de Auto DJ' : 'Pedido reproduciéndose'}>
      <div class="radio-autodj-now-playing-marquee" role="status" aria-label=${state.currentSong.privatePlaylist ? 'Auto DJ reproduciendo playlist' : 'DJ reproduciendo pedido'}>
        <div class="radio-autodj-now-playing-track" aria-hidden="true">
          <span>${state.currentSong.privatePlaylist ? 'AUTO DJ REPRODUCIENDO' : 'DJ · REPRODUCIENDO PEDIDO'}</span>
          <span>${state.currentSong.privatePlaylist ? 'AUTO DJ REPRODUCIENDO' : 'DJ · REPRODUCIENDO PEDIDO'}</span>
        </div>
      </div>
      <div class="radio-autodj-now-playing-copy">
        <span>SONANDO AHORA</span>
        <strong>${currentSongDisplay.title || 'Pista en reproducción'}</strong>
        ${currentSongDisplay.artist && html`<small>${currentSongDisplay.artist}</small>`}
        ${!state.currentSong.privatePlaylist && html`<span class="radio-autodj-requester">Pedido por <button type="button" class="profile-link" style=${nameStyleFor(state.currentSong.addr)} title=${`Ver perfil de ${state.currentSong.name || 'quien hizo el pedido'}`} onClick=${() => onOpenProfile(state.currentSong.addr, state.currentSong.name || 'Jugador')}>${state.currentSong.name || 'Jugador'}</button></span>`}
        ${currentSongDurationMs > 0 && html`<time class="radio-autodj-now-playing-countdown" role="timer" aria-label=${`Tiempo restante: ${currentSongRemainingLabel}`}>${currentSongRemainingLabel}</time>`}
      </div>
    </section>`}

    ${roomEffectPresentation && html`<aside class="radio-room-effect-overlay" key=${roomEffectPresentation.id} role="status" aria-live="assertive" aria-atomic="true">
      <span class="radio-room-effect-emoji" aria-hidden="true">${roomEffectPresentation.emoji}</span>
      <strong>${roomEffectPresentation.caption}</strong>
      <small>${roomEffectPresentation.sender} · Un Chin de Radio</small>
    </aside>`}

    <audio ref=${listenerAudioRef} class="radio-listener-audio" controls=${radioListening && !!incomingRadioStream?.mime} hidden=${!radioListening || !incomingRadioStream?.mime} aria-label="Audio de la música de Un Chin de Radio"></audio>
    <audio ref=${voiceAudioRef} class="radio-listener-audio radio-voice-listener-audio" controls=${radioListening && !!remoteVoiceStream?.mime} hidden=${!radioListening || !remoteVoiceStream?.mime} aria-label=${remoteVoiceStream ? `Micrófono en vivo de ${remoteVoiceStream.name}` : 'Micrófono en vivo'}></audio>

    ${!roomReady ? html`
      <section class="radio-quiz-panel" role="status" aria-live="polite">
        <strong class="radio-quiz-question">LA ROCOLA ESTÁ EN PAUSA</strong>
        <span class="radio-quiz-status">La sala se activa cuando está presente ${adminAddr ? 'la administradora o un DJ asignado' : 'la primera administradora'}.</span>
        ${isAdmin && html`<button type="button" class="radio-admin-room-count" aria-expanded=${roomOpen} aria-controls="radio-room-popover" onClick=${() => setRoomOpen((open) => !open)}><span>USUARIOS CONECTADOS</span><strong>${presenceEntries.length}</strong></button>`}
      </section>
    ` : html`
      ${radioIsOn && html`<section class=${`radio-quiz-panel ${!hostControlsVisible && quizQuestion?.active ? 'is-contest-live' : ''}`} aria-label="Concursos de La Rocola">
        <div class="radio-quiz-heading">
          <div>
            ${hostControlsVisible ? html`<button type="button" class="radio-quiz-fold-toggle" aria-expanded=${contestPanelOpen} aria-controls="radio-quiz-content" onClick=${() => setContestPanelOpen((open) => !open)}>
              <span class="radio-quiz-fold-copy"><strong>CONCURSOS DE LA RADIO</strong><small>${`DJ: ${isAdmin ? (state.adminName || displayName) : (assignedDjs[selfAddr]?.name || displayName)}`}</small></span>
              <span class="radio-quiz-fold-icon" aria-hidden="true">⌄</span>
            </button>` : html`<strong>CONCURSOS DE LA RADIO</strong><span>${`DJ EN SALA: ${activeHost?.name || '—'}`}</span>`}
          </div>
          ${quizQuestion?.active && html`<span class=${`radio-quiz-timer ${quizSecondsLeft <= 10 ? 'is-urgent' : ''}`} role="timer" aria-label=${`Quedan ${quizSecondsLeft} segundos`}>⏱ ${quizTimeLabel}</span>`}
          ${quizLeaders.length > 0 && html`<span class="radio-quiz-total">${quizLeaders.length} CON PUNTOS</span>`}
          ${hostControlsVisible && html`<label class="radio-quiz-mode-control">MODO
            <select aria-label="Modo del concurso de Radio" value=${state.contestMode || 'quiz'} disabled=${!!quizQuestion?.active || singSession?.status === 'active'} onChange=${(event) => {
              sendAction({ type: 'radioContestModeSet', mode: event.currentTarget.value });
              setQuizNotice('');
            }}>
              <option value="quiz">PREGUNTAS</option>
              <option value="sing">CANTA UN CHIN · 15 S</option>
            </select>
          </label>`}
        </div>
        <div class="radio-quiz-content" id="radio-quiz-content" hidden=${hostControlsVisible && !contestPanelOpen}>
        ${singSession?.status === 'active' ? html`
          <section class="radio-sing-session" role="timer" aria-live="polite" aria-label="Cuenta regresiva de Canta un chin">
            <span class="radio-sing-kicker">🎤 CANTA UN CHIN · EN VIVO</span>
            <strong class="radio-sing-name">${singSession.singerName || nameForSing(singSession.singerAddr)}</strong>
            <div class="radio-sing-countdown"><b>${singSecondsLeft}</b><span>segundos</span></div>
            <span class="radio-sing-copy">${singSession.singerAddr === selfAddr
              ? myMicGranted ? 'Pulsa ACTIVAR MICRÓFONO para cantar; tu turno termina al llegar a cero.' : 'Activa tu micrófono desde el botón de voz autorizado para cantar.'
              : `${singSession.singerName || 'La persona elegida'} tiene 15 segundos para cantar.`}</span>
          </section>
        ` : state.contestMode === 'sing' ? html`
          ${hostControlsVisible ? html`
            <div class="radio-sing-host-controls">
              <strong class="radio-sing-kicker">🎤 CANTA UN CHIN · TURNO DE 15 SEGUNDOS</strong>
              <label>ELIGE QUIÉN CANTA
                <select aria-label="Elegir a quién dar el turno para cantar" value=${selectedSinger?.addr || ''} onChange=${(event) => setSingTargetAddr(event.currentTarget.value)}>
                  <option value="">Elige a alguien en sala</option>
                  ${singerOptions.map((person) => html`<option value=${person.addr} key=${person.addr}>${person.name}${person.requested ? ' · PIDIÓ VOZ' : ''}${person.addr === selfAddr ? ' · tú' : ''}</option>`)}
                </select>
              </label>
              <button type="button" class="radio-sing-start-button" disabled=${!selectedSinger || !state.onAir} onClick=${startSingSession}>INICIAR CANTA UN CHIN · 15 S</button>
              <span class="radio-sing-copy" role="status">${Object.keys(state.singRequests || {}).length
                ? `${Object.values(state.singRequests).map((request) => request.name).join(' · ')} ${Object.keys(state.singRequests).length === 1 ? 'pidió' : 'pidieron'} voz para cantar.`
                : singerOptions.length ? 'Elige a una persona presente o espera una solicitud de voz.' : 'Aún no hay personas presentes para elegir.'}</span>
            </div>
          ` : html`
            <div class="radio-sing-request-panel">
              <strong class="radio-sing-kicker">🎤 CANTA UN CHIN</strong>
              <span class="radio-sing-copy">Pide voz para cantar. El admin o DJ elegirá quién tiene el turno de 15 segundos.</span>
              <button type="button" class="radio-sing-request-button" aria-pressed=${mySingRequest} disabled=${!selfAddr || !state.onAir} onClick=${requestSingVoice}>${mySingRequest ? 'CANCELAR PEDIDO DE VOZ' : 'PEDIR VOZ PARA CANTAR'}</button>
              <span class="radio-quiz-status" role="status">${mySingRequest ? 'Tu solicitud está en la lista del admin o DJ.' : quizNotice}</span>
            </div>
          `}
        ` : quizQuestion ? html`
          <div class="radio-quiz-current">
            <strong class="radio-quiz-question">${quizQuestion.text}</strong>
            ${quizQuestion.active ? html`
              ${hostControlsVisible ? html`
                <div class="radio-quiz-status">${quizQuestion.prizeType === 'item' ? `Concurso abierto · premio: ${quizQuestion.prizeItemEmoji || '🎁'} ${quizQuestion.prizeItemName}. La primera respuesta correcta recibe automáticamente el artículo. · ${quizTimeLabel}` : `Concurso abierto · premio ${quizQuestion.points} puntos · ${quizTimeLabel}. La primera respuesta correcta gana automáticamente.`}</div>
                <div class="radio-quiz-attempts">
                  ${(quizQuestion.attempts || []).length ? quizQuestion.attempts.map((attempt, index) => html`
                    <div class="radio-quiz-attempt" key=${attempt.id || `${attempt.addr}-${index}`}>
                      <span><button type="button" class="profile-link" style=${nameStyleFor(attempt.addr)} title=${`Ver perfil de ${attempt.name}`} onClick=${() => onOpenProfile(attempt.addr, attempt.name)}>${attempt.name}</button>: ${attempt.answer}${attempt.correct ? ' · CORRECTA' : ' · incorrecta'}</span>
                    </div>
                  `) : html`<span class="radio-quiz-status">Esperando respuestas…</span>`}
                </div>
                <button type="button" class="radio-quiz-close" onClick=${closeRadioQuestion}>CERRAR CONCURSO</button>
              ` : html`
                <form class="radio-quiz-answer-form" onSubmit=${submitRadioQuizAnswer}>
                  <input type="text" maxlength="120" autocomplete="off" value=${quizAnswerInput} placeholder="Tu respuesta…" aria-label="Respuesta al concurso de radio" onInput=${(event) => setQuizAnswerInput(event.currentTarget.value)} />
                  <button type="submit" disabled=${!quizAnswerInput.trim() || (canHost && !previewAsUser)}>RESPONDER</button>
                </form>
                <span class=${`radio-quiz-status ${lastQuizAttempt && !lastQuizAttempt.correct ? 'is-wrong' : ''}`} role="status">${lastQuizAttempt ? lastQuizAttempt.correct ? '¡Respuesta correcta!' : 'Aún no es correcta; prueba otra respuesta.' : quizNotice || `La primera respuesta correcta gana ${quizQuestion.points} puntos.`}</span>
              `}
            ` : quizQuestion.winner ? html`
              <div class="radio-quiz-winner"><button type="button" class="profile-link" style=${nameStyleFor(quizQuestion.winner.addr)} title=${`Ver perfil de ${quizQuestion.winner.name}`} onClick=${() => onOpenProfile(quizQuestion.winner.addr, quizQuestion.winner.name)}>${quizQuestion.winner.name}</button><span>${quizQuestion.prizeType === 'item' ? `ganó ${quizQuestion.prizeItemEmoji || '🎁'} ${quizQuestion.prizeItemName} al responder «${quizQuestion.winner.answer}»; el artículo se entregó automáticamente en su perfil.` : `recibió ${quizQuestion.winner.points} puntos por responder «${quizQuestion.winner.answer}»`}</span></div>
              ${hostControlsVisible && html`<button type="button" class="radio-quiz-clear-result" aria-label="Borrar resultado del concurso" title="Borrar resultado del concurso" onClick=${() => sendAction({ type: 'radioQuestionClear', questionId: quizQuestion.id })}>× BORRAR RESULTADO</button>`}
            ` : html`<div class="radio-quiz-status">${quizQuestion.expired ? 'Tiempo agotado. Nadie acertó en el plazo.' : 'El DJ cerró este concurso sin ganador.'}</div>`}
          </div>
        ` : html`<div class="radio-quiz-status">${canHost ? 'Publica un concurso para comenzar.' : hostAvailable ? 'El DJ publicará el próximo concurso.' : 'La sala está abierta: puedes chatear mientras llega un DJ.'}</div>`}
        ${hostControlsVisible && state.contestMode !== 'sing' && html`
          <details class="radio-admin-tools">
            <summary>${quizQuestion?.active ? 'CONCURSO EN CURSO' : 'PUBLICAR CONCURSO'}</summary>
            <form class="radio-admin-form" onSubmit=${startRadioQuestion}>
              <input type="text" maxlength="240" value=${quizQuestionDraft} placeholder="Escribe la pregunta…" aria-label="Pregunta para el concurso" onInput=${(event) => setQuizQuestionDraft(event.currentTarget.value)} />
              <input type="text" maxlength="240" value=${quizAnswerDraft} placeholder="Respuesta correcta · variantes con |" aria-label="Respuesta correcta, variantes con barra vertical" onInput=${(event) => setQuizAnswerDraft(event.currentTarget.value)} />
              <label class="radio-quiz-prize-field">PREMIO
                <select value=${quizPrizeType} aria-label="Tipo de premio del concurso" onChange=${(event) => { setQuizPrizeType(event.currentTarget.value); setQuizNotice(''); }}>
                  <option value="points">Puntos</option>
                  <option value="item" disabled=${!isAdmin}>Artículo de la tienda${!isAdmin ? ' · solo admin' : ''}</option>
                </select>
              </label>
              ${quizPrizeType === 'item' && html`<label class="radio-quiz-prize-field">ARTÍCULO A SORTEAR
                <select value=${quizPrizeItemId} aria-label="Artículo que recibirá quien responda correctamente" onChange=${(event) => { setQuizPrizeItemId(event.currentTarget.value); setQuizNotice(''); }}>
                  <option value="">Elige un artículo</option>
                  ${raffleItems.map((item) => html`<option value=${item.id} key=${item.id}>${item.emoji || '🎁'} ${item.name}</option>`)}
                </select>
                <small class="radio-quiz-prize-item-note">No se elige a nadie al azar: gana quien dé primero una respuesta correcta.</small>
              </label>`}
              <div class="radio-admin-form-actions">
                ${quizPrizeType === 'points' && html`<label>PUNTOS <input type="number" min="1" max="5000" step="1" value=${quizPointsDraft} aria-label="Puntos del concurso" onInput=${(event) => setQuizPointsDraft(event.currentTarget.value)} /></label>`}
                <label>TIEMPO (S) <input type="number" min="5" max="300" step="1" value=${quizDurationDraft} aria-label="Duración del concurso en segundos" onInput=${(event) => setQuizDurationDraft(event.currentTarget.value)} /></label>
                <button type="submit" disabled=${!!quizQuestion?.active}>${quizQuestion?.active ? 'CIERRA EL CONCURSO ACTUAL' : quizPrizeType === 'item' ? 'PUBLICAR Y SORTEAR ARTÍCULO' : 'PUBLICAR'}</button>
              </div>
              <span class="radio-quiz-status" role="status">${quizNotice}</span>
            </form>
          </details>
        `}
        ${quizLeaders.length > 0 && html`
          <div class="radio-quiz-leaders" aria-label="Puntuación del concurso">
            <strong>TOP DEL CONCURSO</strong>
            ${quizLeaders.map((entry, index) => html`<span key=${entry.addr}>${index + 1}. <button type="button" class="profile-link" style=${nameStyleFor(entry.addr)} title=${`Ver perfil de ${entry.name}`} onClick=${() => onOpenProfile(entry.addr, entry.name)}>${entry.name}</button> <b>${entry.points}</b></span>`)}
          </div>
        `}
        </div>
      </section>`}
      ${radioIsOn && quizPrizePreviewItem && html`
        <section class="radio-quiz-prize-preview" aria-label="Vista previa del premio del concurso">
          <span class="radio-quiz-prize-kicker">${quizPrizePreviewWinner ? 'PREMIO ENTREGADO' : quizPrizePreviewPublished ? 'PREMIO DEL CONCURSO' : 'VISTA PREVIA DEL ARTÍCULO'}</span>
          <span class="radio-quiz-prize-art"><${ShopProductArtwork} item=${quizPrizePreviewItem} /></span>
          <div class="radio-quiz-prize-copy">
            <strong>${quizPrizePreviewItem.name}</strong>
            <p>${quizPrizePreviewItem.description || quizQuestion?.prizeItemDescription || 'Artículo de la tienda.'}</p>
            <span role="status">${quizPrizePreviewWinner
              ? `Ganó ${quizPrizePreviewWinner.name}; el artículo se añadió automáticamente a su perfil.`
              : quizPrizePreviewPublished
                ? quizQuestion?.active
                  ? 'Se entrega automáticamente a la primera respuesta correcta.'
                  : quizQuestion?.expired ? 'El concurso terminó sin ganador.' : 'Premio de la pregunta publicada.'
                : 'Vista previa para el admin. El premio se mostrará a todos al publicar la pregunta.'}</span>
          </div>
        </section>
      `}

      <div class=${`radio-main ${radioIsOn ? '' : 'radio-main-chat-only'} ${chatPanelOpen ? '' : 'radio-main-chat-collapsed'}`}>
        ${radioIsOn && html`<section class=${`radio-panel radio-songs-panel ${songsPanelOpen ? '' : 'is-songs-collapsed'}`} aria-label="Canciones pedidas">
          <div class="radio-panel-heading radio-song-heading">
            <button type="button" class="radio-panel-fold-toggle" aria-expanded=${songsPanelOpen} aria-controls="radio-song-list" onClick=${() => setSongsPanelOpen((open) => !open)}>
              <strong>CANCIONES PEDIDAS</strong><span>${songs.length}/10</span><span class="radio-panel-fold-icon" aria-hidden="true">${songsPanelOpen ? '−' : '+'}</span>
            </button>

    
          </div>
          <div class="radio-song-list" id="radio-song-list" hidden=${!songsPanelOpen} aria-live="polite">
            ${songs.length ? songs.map((song, index) => html`
              <article class=${`radio-song-item ${state.currentSong?.id === song.id ? 'is-playing' : ''}`} key=${song.id}>
                <div class="radio-song-row">
                  <div class="radio-song-title-line"><span class="radio-song-number">${index + 1}.</span><strong>${song.title}</strong></div>
                  <span class="radio-song-artist-line"><span>${song.artist}</span></span>
                  <small>PEDIDO POR <button type="button" class="profile-link radio-song-requester" style=${nameStyleFor(song.addr)} title=${`Ver perfil de ${song.name}`} onClick=${() => onOpenProfile(song.addr, song.name)}>${song.name}</button></small>
                </div>
                ${(hostControlsVisible || (song.addr === selfAddr && state.currentSong?.id !== song.id)) && html`
                  <div class="radio-song-actions" aria-label=${`Opciones para ${song.title}`}>
                    <div class=${`radio-track-action-buttons ${hostControlsVisible ? '' : 'radio-user-request-actions'}`}>
                      ${hostControlsVisible && html`
                        ${!djTracks.some((track) => track.id === song.id) && html`<button type="button" class="radio-song-picker-toggle radio-icon-action" aria-label=${`Buscar archivo para ${song.title}`} title="Buscar archivo" onClick=${() => addRequestFile(song)}>🔍</button>`}
                        <button type="button" class="radio-song-picker-toggle radio-icon-action" aria-label=${state.currentSong?.id === song.id && !djAudioPaused ? `Pausar ${song.title}` : `Reproducir ${song.title}`} title=${state.currentSong?.id === song.id && !djAudioPaused ? 'Pausar' : 'Reproducir'} disabled=${requestedSongActionDisabled(song)} onClick=${() => requestedSongAction(song)}>${requestedSongActionLabel(song)}</button>
                      `}
                      <button type="button" class="radio-song-cancel radio-icon-action" aria-label=${state.currentSong?.id === song.id ? `Detener ${song.title}` : `Cancelar pedido de ${song.title}`} title=${state.currentSong?.id === song.id ? 'Detener canción' : 'Cancelar pedido'} onClick=${() => cancelRequestedSong(song)}>×</button>
                    </div>
                  </div>
                `}
              </article>
            `) : html`<div class="radio-empty">Todavía no hay canciones. ¡Pide la primera!</div>`}
          </div>
          ${(canHost || autoDjAvailable) && html`
            <section class=${`radio-dj-library ${privatePlaylistOpen ? 'is-playlist-open' : 'is-playlist-collapsed'}`} aria-label=${autoDjAvailable ? 'Playlist local del Auto DJ' : 'Lista privada de canciones del DJ'} hidden=${previewAsUser}>
              <div class="radio-dj-library-heading">
                <button type="button" class="radio-panel-fold-toggle" aria-expanded=${privatePlaylistOpen} aria-controls="radio-dj-library-content" onClick=${() => setPrivatePlaylistOpen((open) => !open)}>
                  <strong>PLAYLIST DEL DJ</strong><span class="radio-panel-fold-icon" aria-hidden="true">${privatePlaylistOpen ? '−' : '+'}</span>
                </button>
              </div>
              ${hostControlsVisible && html`
                <div class="radio-private-playlist-controls">
                  <button type="button" class="radio-song-picker-toggle radio-private-playlist-single" aria-label="Buscar un archivo de audio para la playlist" title="Buscar archivo de audio" onClick=${openAutoDjSingleFilePicker}><span aria-hidden="true">🔍📄</span></button>
                  <input ref=${autoDjSingleFileInputRef} class="radio-playlist-file-input" type="file" accept="audio/*,.mp3,.wav,.ogg,.oga,.m4a,.aac,.flac,.opus,.weba,.webm" aria-label="Elegir un archivo de audio para la playlist privada" onChange=${chooseAutoDjSingleFile} />
                  <button type="button" class="radio-song-picker-toggle radio-private-playlist-add" aria-label=${supportsDirectoryPicker ? 'Buscar carpeta de canciones o seleccionar varios archivos' : 'Seleccionar varias canciones para la playlist'} title=${supportsDirectoryPicker ? 'Elige una carpeta; también puedes seleccionar varios archivos' : 'Selecciona varias canciones a la vez'} onClick=${openAutoDjFolderPicker}><span aria-hidden="true">${supportsDirectoryPicker ? '🔍📁' : mobilePicker ? '🎵' : '🔍📁'}</span></button>
                  <input ref=${autoDjFileInputRef} class="radio-playlist-file-input" type="file" multiple webkitdirectory directory accept="audio/*,.mp3,.wav,.ogg,.oga,.m4a,.aac,.flac,.opus,.weba,.webm" aria-label="Buscar carpeta de canciones o elegir varios archivos de audio para la playlist privada" onChange=${chooseAutoDjFiles} />
                  <button type="button" class=${`radio-autodj-toggle ${autoDjEnabled ? 'is-on' : ''}`} aria-pressed=${autoDjEnabled} aria-label=${autoDjEnabled ? 'Desactivar Auto DJ' : 'Activar Auto DJ'} title=${autoDjEnabled ? 'La playlist privada se reproducirá automáticamente. Pulsa para desactivar.' : !radioIsOn ? 'Activa RADIO ON antes de iniciar Auto DJ.' : !autoDjPlaylist.length ? 'Agrega canciones a la playlist antes de iniciar Auto DJ.' : 'Pulsa para reproducir automáticamente tu playlist privada.'} onClick=${toggleAutoDj}>AUTO DJ ${autoDjEnabled ? 'ON' : 'OFF'}</button>
                  <button type="button" class="radio-announcement-add" aria-label=${announcementFileDraft ? 'Guardar anuncio' : announcementClip ? 'Reproducir anuncio; haz doble clic para buscar otro audio' : 'Buscar audio para el anuncio'} title=${announcementFileDraft ? 'Guardar el audio seleccionado como anuncio' : announcementClip ? 'Un clic reproduce el anuncio; dos clics rápidos permiten buscar otro audio' : 'Buscar un audio para guardar como anuncio'} onClick=${handleAnnouncementButtonClick}>
                    ${announcementFileDraft ? 'GUARDAR' : 'ANUNCIO'}
                  </button>
                  <input ref=${announcementPickerInputRef} class="radio-playlist-file-input" type="file" accept="audio/*,.mp3,.wav,.ogg,.oga,.m4a,.aac,.flac,.opus,.weba,.webm" aria-label="Seleccionar audio para el anuncio del DJ" onChange=${chooseAnnouncementAudio} />
                </div>
                <div class="radio-announcement-tools" aria-label="Anuncio de audio del DJ">
                  <input ref=${announcementFileInputRef} class="radio-playlist-file-input" type="file" accept="audio/*,.mp3,.wav,.ogg,.oga,.m4a,.aac,.flac,.opus,.weba,.webm" aria-label="Seleccionar archivo de audio para el anuncio del DJ" onChange=${chooseAnnouncementAudio} />
                  <button type="button" class="radio-announcement-add" aria-label=${announcementClip ? 'Cambiar el anuncio de audio del DJ' : 'Buscar audio para guardar como anuncio del DJ'} title=${announcementClip ? 'Buscar otro archivo y reemplazar el anuncio guardado' : 'Buscar un audio corto para guardar como anuncio'} onClick=${openAnnouncementFilePicker}>📣 ${announcementClip ? 'CAMBIAR ANUNCIO' : 'AÑADIR ANUNCIO'}</button>
                  ${announcementFileDraft && html`<div class="radio-announcement-save-row"><span>${announcementFileDraft.title}${announcementFileDraft.artist ? ` · ${announcementFileDraft.artist}` : ''}</span><button type="button" onClick=${saveAnnouncementAudio}>GUARDAR</button><button type="button" class="radio-announcement-cancel" onClick=${() => { setAnnouncementFileDraft(null); setAnnouncementNotice(''); }}>CANCELAR</button></div>`}
                  ${announcementClip && !announcementFileDraft && html`<div class="radio-announcement-saved"><span title=${announcementClip.name}>ANUNCIO · ${announcementClip.title || 'Audio guardado'}${announcementClip.artist ? ` · ${announcementClip.artist}` : ''}</span><button type="button" class="radio-announcement-play" disabled=${!radioIsOn || announcementPlaying} title=${!radioIsOn ? 'Activa RADIO ON antes de emitir el anuncio' : 'Transmitir el anuncio a quienes están escuchando Radio'} onClick=${startAnnouncementBroadcast}>${announcementPlaying ? 'ANUNCIO EN VIVO' : '▶ REPRODUCIR ANUNCIO'}</button><button type="button" class="radio-announcement-stop" disabled=${!announcementPlaying} onClick=${() => stopAnnouncementBroadcast()}>DETENER</button><button type="button" class="radio-announcement-stop" onClick=${clearAnnouncementAudio}>QUITAR</button></div>`}
                  <span class="radio-announcement-notice" role="status">${announcementNotice}</span>
                </div>
                <audio ref=${announcementAudioRef} class="radio-announcement-audio" hidden preload="auto" aria-label="Reproductor local del anuncio del DJ" onEnded=${finishAnnouncementBroadcast} onError=${() => { if (announcementClip) setAnnouncementNotice('No se pudo cargar el archivo de anuncio. Selecciona otro audio.'); }}></audio>
                <div class="radio-announcement-tools" aria-label="Anuncio de audio del DJ">
                  <input ref=${announcementFileInputRef} class="radio-playlist-file-input" type="file" accept="audio/*,.mp3,.wav,.ogg,.oga,.m4a,.aac,.flac,.opus,.weba,.webm" aria-label="Seleccionar archivo de audio para el anuncio del DJ" onChange=${chooseAnnouncementAudio} />
                  <button type="button" class="radio-announcement-add" aria-label=${announcementClip ? 'Cambiar el anuncio de audio del DJ' : 'Buscar audio para guardar como anuncio del DJ'} title=${announcementClip ? 'Buscar otro archivo y reemplazar el anuncio guardado' : 'Buscar un audio corto para guardar como anuncio'} onClick=${openAnnouncementFilePicker}>📣 ${announcementClip ? 'CAMBIAR ANUNCIO' : 'AÑADIR ANUNCIO'}</button>
                  ${announcementFileDraft && html`<div class="radio-announcement-save-row"><span>${announcementFileDraft.title}${announcementFileDraft.artist ? ` · ${announcementFileDraft.artist}` : ''}</span><button type="button" onClick=${saveAnnouncementAudio}>GUARDAR</button><button type="button" class="radio-announcement-cancel" onClick=${() => { setAnnouncementFileDraft(null); setAnnouncementNotice(''); }}>CANCELAR</button></div>`}
                  ${announcementClip && !announcementFileDraft && html`<div class="radio-announcement-saved"><span title=${announcementClip.name}>ANUNCIO · ${announcementClip.title || 'Audio guardado'}${announcementClip.artist ? ` · ${announcementClip.artist}` : ''}</span><button type="button" class="radio-announcement-play" disabled=${!radioIsOn || announcementPlaying} title=${!radioIsOn ? 'Activa RADIO ON antes de emitir el anuncio' : 'Transmitir el anuncio a quienes están escuchando Radio'} onClick=${startAnnouncementBroadcast}>▶ ${announcementPlaying ? 'ANUNCIO EN VIVO' : 'REPRODUCIR ANUNCIO'}</button><button type="button" class="radio-announcement-stop" disabled=${!announcementPlaying} onClick=${() => stopAnnouncementBroadcast()}>DETENER</button><button type="button" class="radio-announcement-stop" onClick=${clearAnnouncementAudio}>QUITAR</button></div>`}
                  <span class="radio-announcement-notice" role="status">${announcementNotice}</span>
                </div>
                <audio ref=${announcementAudioRef} class="radio-announcement-audio" hidden preload="auto" aria-label="Reproductor local del anuncio del DJ" onEnded=${finishAnnouncementBroadcast} onError=${() => { if (announcementClip) setAnnouncementNotice('No se pudo cargar el archivo de anuncio. Selecciona otro audio.'); }}></audio>
                <div class="radio-private-playlist-list" aria-label="Canciones de la playlist privada">
                  ${autoDjPlaylist.length ? autoDjPlaylist.map((track, index) => html`
                    <div class="radio-private-playlist-track" key=${track.id}>
                      <span><strong>${autoDjPlaylist.length - index}. ${track.title}</strong><small>${track.artist}</small></span>
                      <div class="radio-track-action-buttons">
                        <button type="button" class="radio-song-picker-toggle radio-icon-action" aria-label=${state.currentSong?.id === track.id && !djAudioPaused ? `Pausar ${track.title}` : `Reproducir ${track.title}`} disabled=${!hostControlsVisible} title=${state.currentSong?.id === track.id && !djAudioPaused ? 'Pausar pista' : 'Reproducir pista'} onClick=${() => state.currentSong?.id === track.id ? toggleRequestedSongPlayback(track.id) : startPrivatePlaylistTrack(track, true)}>${state.currentSong?.id === track.id && localPlaybackId === track.id && !djAudioPaused ? 'Ⅱ' : '▶'}</button>
                        <button type="button" class="radio-song-cancel radio-icon-action" aria-label=${`Quitar ${track.title} de la playlist`} disabled=${state.currentSong?.id === track.id} title=${state.currentSong?.id === track.id ? 'No puedes quitar la pista que está sonando' : 'Quitar de la playlist'} onClick=${() => removeAutoDjTrack(track)}>×</button>
                      </div>
                    </div>
                  `) : html`<span class="radio-private-playlist-empty">Playlist vacía</span>`}
                </div>
              `}
              <input ref=${audioFileInputRef} class="radio-audio-file-input" type="file" accept="audio/*,.mp3,.wav,.ogg,.oga,.m4a,.aac,.flac,.opus,.weba,.webm" aria-label="Elegir archivo local para la canción seleccionada" onChange=${chooseLocalAudio} />
              ${djTracks.length || (canHost && autoDjPlaylist.length) ? html`
                <audio ref=${djAudioRef} class="radio-dj-audio" controls preload="none" aria-label="Reproductor privado del DJ" onPlay=${(event) => { syncCurrentSongPosition(event); setDjAudioPaused(false); }} onPause=${(event) => { syncCurrentSongPosition(event); setDjAudioPaused(true); }} onSeeked=${syncCurrentSongPosition} onEnded=${() => state.currentSong?.id && finishDjTrack(state.currentSong.id)} onError=${() => { if (localPlaybackId) setNotice('No se pudo reproducir ese archivo de audio.'); }}></audio>
              ` : html`<span class="radio-local-audio-note">${autoDjAvailable ? 'No hay admin ni DJ conectado. Añade el archivo local de una canción pedida para que Auto DJ la reproduzca y la transmita a quienes escuchan.' : 'Agrega archivos locales para reproducir los pedidos en orden.'}</span>`}
            </section>
          `}
          ${songs.length >= 10 && !hostControlsVisible && html`<span class="radio-queue-full" role="status" hidden=${!songsPanelOpen}>Cola completa: espera a que el DJ termine una canción.</span>`}
          ${!hostControlsVisible && html`
            <form class="radio-song-form" hidden=${!songsPanelOpen} onSubmit=${requestSong}>
              <input type="text" maxlength="200" autocomplete="off" value=${songDraft} placeholder=${hostAvailable ? 'pido [tema] de [artista]' : 'Pedidos pausados: espera a un admin o DJ'} aria-label="Pide una canción: pido tema de artista, sin comas" disabled=${!hostAvailable || songs.length >= 10} onInput=${(event) => setSongDraft(event.currentTarget.value)} />
              <button type="submit" disabled=${!hostAvailable || !songDraft.trim() || songs.length >= 10}>PEDIR</button>
            </form>
          `}
          ${!hostControlsVisible && html`<div class="radio-song-room-note" role="status" hidden=${!songsPanelOpen}>
            <span class="radio-request-format-note"><strong>FORMATO PARA PEDIR CANCIONES:</strong> pido [tema] de [artista] (sin comas).</span>
            ${!hostAvailable && html`<span>No hay admin ni DJ conectado. La radio y los pedidos se habilitarán cuando vuelva alguien del equipo.</span>`}
          </div>`}
        </section>`}

        <section class=${`radio-panel radio-chat-panel ${chatPanelOpen ? '' : 'is-chat-collapsed'}`} aria-label="Chat de La Rocola" style=${{ '--radio-chat-font-size': `${chatFontSize}px` }}>
          <div class="radio-panel-heading">
            <button type="button" class="radio-panel-fold-toggle" aria-expanded=${chatPanelOpen} aria-controls="radio-chat-list" onClick=${() => setChatPanelOpen((open) => !open)}>
              <strong>CHAT DE LA SALA</strong><span class="radio-panel-fold-icon" aria-hidden="true">${chatPanelOpen ? '−' : '+'}</span>
            </button>
          </div>
          <div class="radio-chat-list" id="radio-chat-list" ref=${chatListRef} aria-live="polite" hidden=${!chatPanelOpen}>
            ${visibleChatMessages.length ? visibleChatMessages.map((message) => html`
              <article class=${`radio-chat-message ${message.addr === selfAddr ? 'is-self' : ''} ${(message.mentions || []).includes(selfAddr) ? 'is-mentioned' : ''}`} key=${message.id}>
                <div><button type="button" class="profile-link radio-chat-author" style=${nameStyleFor(message.addr)} title=${`Ver perfil de ${message.name}`} onClick=${() => onOpenProfile(message.addr, message.name)}>${message.name}${djAccessoryFor(message.addr) && html` <span class="radio-chat-dj-accessory" title=${djAccessoryFor(message.addr).label}>${djAccessoryFor(message.addr).symbol}</span>`}</button><time>${timeLabel(message.at)}</time></div>
                ${message.text && html`<p>${radioChatParts(message, nameStyleFor, [...presenceEntries, ...Object.entries(state.identifierNames || {}).map(([personAddr, personName]) => ({ addr: personAddr, name: personName }))])}</p>`}
                ${message.stickerId && html`<${StickerDisplay} stickerId=${message.stickerId} />`}
              </article>
            `) : html`<div class="radio-empty">${viewActive && hasChatJoin ? 'Aún no hay mensajes desde que iniciaste sesión.' : 'Preparando el chat…'}</div>`}
          </div>
          <div class="radio-chat-compose" hidden=${!chatPanelOpen}>
            <form class="radio-chat-form" onSubmit=${sendChat}>
              <input type="text" maxlength="280" autocomplete="off" value=${chatDraft} placeholder="Chat o pedido: pido [tema] de [artista]" aria-label="Mensaje para el chat de Radio; escribe pido tema de artista para pedir una canción, o arroba para mencionar a alguien" onInput=${(event) => {
                const value = event.currentTarget.value;
                setChatDraft(value);
                const lowerValue = value.toLocaleLowerCase('es');
                setChatMentions((current) => current.filter((person) => lowerValue.includes(`@${String(person.name || '').toLocaleLowerCase('es')}`)));
              }} />
              <div class="radio-chat-send-stack">
                <div class="radio-chat-size-controls" role="group" aria-label="Tamaño de letra del chat">
                  <button type="button" class="radio-chat-size-toggle" aria-label=${`Reducir tamaño de letra; actual ${chatFontSize}px`} title="Reducir tamaño de letra" disabled=${chatFontStep === 0} onClick=${() => setChatFontStep((step) => Math.max(0, step - 1))}>−</button>
                  <span class="radio-chat-size-value" aria-live="polite">${chatFontSize}px</span>
                  <button type="button" class="radio-chat-size-toggle" aria-label=${`Aumentar tamaño de letra; actual ${chatFontSize}px`} title="Aumentar tamaño de letra" disabled=${chatFontStep === 3} onClick=${() => setChatFontStep((step) => Math.min(3, step + 1))}>+</button>
                </div>
                <button type="submit" disabled=${!chatDraft.trim()}>ENVIAR</button>
              </div>
            </form>
            <${StickerPicker} inventory=${stickers} bonusUses=${radioStickerUses} onSelect=${sendSticker} label="ENVIAR STICKER" />
            ${mentionQueryMatch && html`<div class="radio-mention-suggestions" role="listbox" aria-label="Usuarios para mencionar">
              ${mentionSuggestions.length ? mentionSuggestions.map((person) => html`
                <button type="button" class="radio-mention-option" role="option" aria-label=${`Mencionar a ${person.name}`} onMouseDown=${(event) => event.preventDefault()} onClick=${() => insertChatMention(person)} key=${person.addr}>
                  <strong>@${person.name}</strong><small>ETIQUETAR</small>
                </button>
              `) : html`<span class="radio-mention-empty">No hay usuarios conectados que coincidan.</span>`}
            </div>`}
          </div>
        </section>
      </div>
      ${false && hostControlsVisible && radioIsOn && html`
        <details class="radio-dj-accessories-panel" aria-label="Accesorios para DJ">
          <summary class="radio-panel-fold-toggle">
            <strong>ACCESORIOS PARA DJ</strong>
            <span>Elegir y mostrar accesorio</span>
            <span class="radio-panel-fold-icon" aria-hidden="true">+</span>
          </summary>
          <div class="radio-dj-accessories-heading"><span>El accesorio elegido aparece junto al nombre del DJ y en el chat.</span></div>
          ${isAdmin && !previewAsUser && html`
            <form class="radio-dj-accessory-form" onSubmit=${addDjAccessory}>
              <label>SÍMBOLO
                <input type="text" maxlength="8" value=${djAccessorySymbolDraft} placeholder="🎧" aria-label="Símbolo del accesorio DJ" onInput=${(event) => { setDjAccessorySymbolDraft(event.currentTarget.value); setDjAccessoryNotice(''); }} />
              </label>
              <label>NOMBRE DEL ACCESORIO
                <input type="text" maxlength="28" value=${djAccessoryLabelDraft} placeholder="DJ estrella" aria-label="Nombre del accesorio DJ" onInput=${(event) => { setDjAccessoryLabelDraft(event.currentTarget.value); setDjAccessoryNotice(''); }} />
              </label>
              <button type="submit" disabled=${!djAccessorySymbolDraft.trim() || !djAccessoryLabelDraft.trim()}>AÑADIR ACCESORIO</button>
              <span role="status">${djAccessoryNotice || 'Solo el administrador puede añadir accesorios compartidos.'}</span>
            </form>
          `}
          <div class="radio-dj-accessory-options" role="group" aria-label="Elegir accesorio DJ">
            <button type="button" class=${`radio-dj-accessory-option ${!state.djEquipped?.[selfAddr] ? 'is-selected' : ''}`} aria-pressed=${!state.djEquipped?.[selfAddr]} onClick=${() => equipDjAccessory('')}>
              <span aria-hidden="true">○</span><strong>Sin accesorio</strong>
            </button>
            ${djAccessories.map((item) => html`<button type="button" class=${`radio-dj-accessory-option ${state.djEquipped?.[selfAddr] === item.id ? 'is-selected' : ''}`} aria-pressed=${state.djEquipped?.[selfAddr] === item.id} onClick=${() => equipDjAccessory(item.id)} key=${item.id}>
              <span aria-hidden="true">${item.symbol}</span><strong>${item.label}${item.kind === 'sound' ? ' · SONIDO' : ''}</strong>
            </button>`)}
            ${!djAccessories.length && html`<span class="radio-dj-accessory-empty">Todavía no hay accesorios. El administrador puede añadirlos aquí.</span>`}
          </div>
          ${hostControlsVisible && equippedDjAccessory?.kind === 'sound' && html`<button type="button" class="radio-dj-accessory-play" onClick=${playEquippedDjAccessorySound}>▶ REPRODUCIR «${equippedDjAccessory.label}» EN RADIO</button>`}
          <span class="radio-dj-accessory-note" role="status">${djAccessoryNotice}</span>
          <small class="radio-dj-accessory-note">Solo los administradores y DJs actualmente asignados pueden elegir y mostrar estos accesorios.</small>
        </details>
      `}
      ${false && isAdmin && !previewAsUser && html`
        <details class="radio-item-raffle-panel" aria-label="Entrega de artículos ganados en concursos">
          <summary class="radio-panel-fold-toggle">
            <strong>🎁 SORTEO DE ARTÍCULOS</strong>
            <span>Entregar un artículo a alguien en sala</span>
            <span class="radio-panel-fold-icon" aria-hidden="true">+</span>
          </summary>
          <div class="radio-item-raffle-heading"><span>El artículo se asigna a la primera persona que responda correctamente en un concurso con premio de artículo. No se elige a nadie al azar.</span></div>
          <form class="radio-item-raffle-form" onSubmit=${runItemRaffle}>

            <label>NICK DEL GANADOR
              <input type="text" maxlength="40" value=${itemRaffle?.winnerName || ''}
                placeholder="Se completa al acertar en el concurso" aria-label="Nick de la persona ganadora" readOnly />
            </label>
            <span class="radio-item-raffle-note">Solo se puede elegir a una persona conectada en Un Chin de Radio. Los efectos de administrador y premios restringidos no aparecen aquí.</span>
            <button type="submit" class="radio-item-raffle-button" disabled=${itemRaffle?.status !== 'drawn' || itemRaffleDrawing}>🎁 ${itemRaffle?.status === 'drawn' ? itemRaffleDrawing ? 'SORTEANDO…' : 'ENTREGAR' : 'ESPERANDO GANADOR'}</button>
            <span class="radio-item-raffle-notice" role="status">${raffleNotice}</span>
          </form>
        </details>
      `}
      ${false && itemRaffle && html`
        <section class=${`radio-item-raffle-result ${itemRaffleDrawing ? 'is-drawing' : 'is-revealed'}`} aria-live="polite" aria-atomic="true">
          ${raffleResultItem && html`<span class="radio-item-raffle-art"><${ShopProductArtwork} item=${raffleResultItem} /></span>`}
          <span class="radio-item-raffle-kicker">${itemRaffleDrawing ? 'SORTEANDO ARTÍCULO…' : itemRaffle.status === 'delivered' ? 'ARTÍCULO ENTREGADO' : 'ARTÍCULO SORTEADO'}</span>
          <strong>${itemRaffleDrawing ? '¡Mucha suerte!' : itemRaffle.winnerName}</strong>
          <span>${itemRaffleDrawing ? `Premio: ${itemRaffle.itemName}` : itemRaffle.status === 'delivered' ? `¡${itemRaffle.winnerName} ganó ${itemRaffle.itemName} y ya está en su perfil!` : `¡${itemRaffle.winnerName} ganó ${itemRaffle.itemName}! Pulsa ENTREGAR para añadirlo a su perfil.`}</span>
          ${itemRaffle.itemDescription && html`<small class="radio-item-raffle-effect"><b>EFECTO</b> · ${itemRaffle.itemDescription}</small>`}
        </section>
      `}
    `}
    <div class="radio-notice" role="status">
      ${state.onAir?.addr && html`<strong class="radio-on-air-status">● AL AIRE · ${state.onAir.name || 'DJ'}</strong>`}
      <span>${voiceNotice || radioListenNotice || (micBroadcasting ? 'Tu micrófono está transmitiendo en vivo.' : notice) || (myMicGranted ? 'El DJ te autorizó a usar el micrófono. Pulsa ACTIVAR MICRÓFONO para hablar.' : requests.length ? `${requests.map((request) => request.name).join(', ')} ${requests.length === 1 ? 'pide' : 'piden'} que le den voz.` : hostAvailable ? state.onAir ? `AL AIRE · ${activeHost.name}.` : `Sala disponible · RADIO OFF hasta que ${activeHost.name} active la emisión.` : 'Chat de Un Chin de Radio.')}</span>
    </div>
    ${winnerNotice && html`
      <div class="radio-winner-backdrop" onClick=${() => setWinnerNotice(null)}>
        <section class="radio-winner-dialog" role="dialog" aria-modal="true" aria-labelledby="radio-winner-title" onClick=${(event) => event.stopPropagation()}>
          <button type="button" class="result-window-close" aria-label="Cerrar resultado" title="Cerrar resultado" onClick=${() => setWinnerNotice(null)}>×</button>
          <span class="radio-winner-icon" aria-hidden="true">🏆</span>
          <span class="radio-winner-kicker">GANADOR DEL CONCURSO</span>
          <h2 id="radio-winner-title">${winnerNotice.name}</h2>
          <p>Respondió: <strong>«${winnerNotice.answer}»</strong></p>
          <strong class="radio-winner-prize">${quizQuestion?.id === winnerNotice.questionId && quizQuestion?.prizeType === 'item' ? `🎁 ${quizQuestion.prizeItemName || 'Pegatina'}` : `+${winnerNotice.points} puntos`}</strong>
          <button type="button" class="radio-winner-close" onClick=${() => setWinnerNotice(null)}>CERRAR</button>
        </section>
      </div>
    `}
  </section>`;
}
